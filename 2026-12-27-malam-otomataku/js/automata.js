// Mesin automata OtomataKu: konstruksi Thompson (epsilon-NFA), subset
// construction (DFA), minimisasi DFA, simulasi, analisis bahasa, dan
// pemeriksaan ekuivalensi dua regex. Murni logika, tanpa DOM.

import { parseRegex, compressChars } from './regex.js';

export { compressChars };

// ---------------------------------------------------------------- NFA ----

class NFABuilder {
  constructor() {
    this.states = []; // {id, transitions:[{to, symbols:null|Array<char>}]}
  }

  newState() {
    const id = this.states.length;
    this.states.push({ id, transitions: [] });
    return id;
  }

  addTransition(from, to, symbols) {
    this.states[from].transitions.push({ to, symbols });
  }

  epsilon(from, to) {
    this.addTransition(from, to, null);
  }

  // Membangun fragmen Thompson untuk node AST; mengembalikan {start, accept}
  // dengan tepat satu accept state per fragmen.
  build(node) {
    switch (node.type) {
      case 'empty': {
        const start = this.newState();
        const accept = this.newState();
        this.epsilon(start, accept);
        return { start, accept };
      }
      case 'char': {
        const start = this.newState();
        const accept = this.newState();
        this.addTransition(start, accept, [node.char]);
        return { start, accept };
      }
      case 'class': {
        const start = this.newState();
        const accept = this.newState();
        // Kelas kosong (mis. [^a-z0-9_]) => tidak ada transisi: fragmen mati.
        if (node.chars.length > 0) {
          this.addTransition(start, accept, [...node.chars]);
        }
        return { start, accept };
      }
      case 'concat': {
        let frag = this.build(node.parts[0] ?? { type: 'empty' });
        for (let i = 1; i < node.parts.length; i++) {
          const next = this.build(node.parts[i]);
          this.epsilon(frag.accept, next.start);
          frag = { start: frag.start, accept: next.accept };
        }
        return frag;
      }
      case 'alt': {
        const start = this.newState();
        const accept = this.newState();
        for (const option of node.options) {
          const frag = this.build(option);
          this.epsilon(start, frag.start);
          this.epsilon(frag.accept, accept);
        }
        return { start, accept };
      }
      case 'repeat':
        return this.buildRepeat(node);
      default:
        throw new Error(`Node AST tidak dikenal: ${node.type}`);
    }
  }

  buildStar(inner) {
    const start = this.newState();
    const accept = this.newState();
    const frag = this.build(inner);
    this.epsilon(start, frag.start);
    this.epsilon(start, accept);
    this.epsilon(frag.accept, frag.start);
    this.epsilon(frag.accept, accept);
    return { start, accept };
  }

  buildOptional(inner) {
    const start = this.newState();
    const accept = this.newState();
    const frag = this.build(inner);
    this.epsilon(start, frag.start);
    this.epsilon(start, accept);
    this.epsilon(frag.accept, accept);
    return { start, accept };
  }

  chain(fragments) {
    if (fragments.length === 0) return this.build({ type: 'empty' });
    let result = fragments[0];
    for (let i = 1; i < fragments.length; i++) {
      this.epsilon(result.accept, fragments[i].start);
      result = { start: result.start, accept: fragments[i].accept };
    }
    return result;
  }

  // {m,n}: m salinan wajib, lalu (n-m) salinan opsional, atau bintang bila
  // n tak terbatas. Setiap salinan dibangun ulang agar state-nya terpisah.
  buildRepeat(node) {
    const fragments = [];
    for (let i = 0; i < node.min; i++) fragments.push(this.build(node.node));
    if (node.max === null) {
      if (node.min === 0) return this.buildStar(node.node);
      fragments.push(this.buildStar(node.node));
    } else {
      for (let i = node.min; i < node.max; i++) {
        fragments.push(this.buildOptional(node.node));
      }
    }
    return this.chain(fragments);
  }
}

export function buildNFA(ast) {
  const builder = new NFABuilder();
  const frag = builder.build(ast);
  return {
    kind: 'nfa',
    states: builder.states,
    start: frag.start,
    accept: frag.accept, // tepat satu accept state
    alphabet: alphabetOfNFA(builder.states),
  };
}

export function alphabetOfNFA(states) {
  const set = new Set();
  for (const state of states) {
    for (const t of state.transitions) {
      if (t.symbols) for (const c of t.symbols) set.add(c);
    }
  }
  return [...set].sort();
}

export function epsilonClosure(nfa, stateIds) {
  const closure = new Set(stateIds);
  const stack = [...stateIds];
  while (stack.length > 0) {
    const id = stack.pop();
    for (const t of nfa.states[id].transitions) {
      if (t.symbols === null && !closure.has(t.to)) {
        closure.add(t.to);
        stack.push(t.to);
      }
    }
  }
  return closure;
}

export function moveNFA(nfa, stateIds, char) {
  const result = new Set();
  for (const id of stateIds) {
    for (const t of nfa.states[id].transitions) {
      if (t.symbols && t.symbols.includes(char)) result.add(t.to);
    }
  }
  return result;
}

export function simulateNFA(nfa, input) {
  let current = epsilonClosure(nfa, [nfa.start]);
  const trace = [{ index: 0, char: null, states: [...current].sort((a, b) => a - b) }];
  const chars = [...input];
  chars.forEach((char, i) => {
    current = epsilonClosure(nfa, moveNFA(nfa, current, char));
    trace.push({ index: i + 1, char, states: [...current].sort((a, b) => a - b) });
  });
  return { accepted: current.has(nfa.accept), trace };
}

export function nfaAccepts(nfa, input) {
  return simulateNFA(nfa, input).accepted;
}

export function countNFATransitions(nfa) {
  return nfa.states.reduce((sum, s) => sum + s.transitions.length, 0);
}

// ---------------------------------------------------------------- DFA ----

// Subset construction: hanya state terjangkau yang dibuat. Dengan
// complete=true, dead state ditambahkan dan semua transisi dilengkapi.
export function subsetConstruction(nfa, options = {}) {
  const alphabet = options.alphabet ?? nfa.alphabet;
  const states = [];
  const byKey = new Map();

  function intern(nfaStateSet) {
    const sorted = [...nfaStateSet].sort((a, b) => a - b);
    const key = sorted.join(',');
    if (byKey.has(key)) return byKey.get(key);
    const id = states.length;
    const state = {
      id,
      name: `q${id}`,
      nfaStates: sorted,
      accept: nfaStateSet.has(nfa.accept),
      transitions: {},
    };
    states.push(state);
    byKey.set(key, id);
    return id;
  }

  const startSet = epsilonClosure(nfa, [nfa.start]);
  const start = intern(startSet);
  const queue = [start];
  const processed = new Set();
  while (queue.length > 0) {
    const id = queue.shift();
    if (processed.has(id)) continue;
    processed.add(id);
    const state = states[id];
    for (const char of alphabet) {
      const moved = moveNFA(nfa, state.nfaStates, char);
      if (moved.size === 0) continue;
      const targetSet = epsilonClosure(nfa, moved);
      const targetId = intern(targetSet);
      state.transitions[char] = targetId;
      if (!processed.has(targetId)) queue.push(targetId);
    }
  }

  const dfa = { kind: 'dfa', states, start, alphabet: [...alphabet] };
  return options.complete ? completeDFA(dfa, alphabet) : dfa;
}

// Melengkapi DFA atas alfabet tertentu dengan satu dead (sink) state.
export function completeDFA(dfa, alphabet = dfa.alphabet) {
  const states = dfa.states.map((s) => ({ ...s, transitions: { ...s.transitions } }));
  let deadId = states.findIndex(
    (s) =>
      !s.accept &&
      alphabet.every((c) => s.transitions[c] === s.id) &&
      Object.keys(s.transitions).length === alphabet.length,
  );
  const needsDead = states.some((s) => alphabet.some((c) => s.transitions[c] === undefined));
  if (needsDead && deadId === -1) {
    deadId = states.length;
    const transitions = {};
    for (const c of alphabet) transitions[c] = deadId;
    states.push({
      id: deadId,
      name: `q${deadId}`,
      nfaStates: [],
      accept: false,
      transitions,
      isDead: true,
    });
  }
  if (deadId !== -1) {
    for (const state of states) {
      for (const c of alphabet) {
        if (state.transitions[c] === undefined) state.transitions[c] = deadId;
      }
      if (state.id === deadId) state.isDead = true;
    }
  }
  return { kind: 'dfa', states, start: dfa.start, alphabet: [...alphabet], deadStateId: deadId === -1 ? null : deadId };
}

export function simulateDFA(dfa, input) {
  let current = dfa.start;
  const trace = [{ index: 0, char: null, state: current }];
  const chars = [...input];
  chars.forEach((char, i) => {
    if (current !== null) {
      const next = dfa.states[current].transitions[char];
      current = next === undefined ? null : next;
    }
    trace.push({ index: i + 1, char, state: current });
  });
  return {
    accepted: current !== null && dfa.states[current].accept,
    trace,
    finalState: current,
  };
}

export function dfaAccepts(dfa, input) {
  return simulateDFA(dfa, input).accepted;
}

export function countDFATransitions(dfa) {
  return dfa.states.reduce((sum, s) => sum + Object.keys(s.transitions).length, 0);
}

// ---------------------------------------------------------- Minimisasi ----

// Minimisasi dengan partition refinement di atas DFA lengkap. Sink
// non-accepting dibuang dari hasil bila aman (bukan start, dan membuangnya
// tidak mengubah bahasa karena transisi yang hilang = tolak).
export function minimizeDFA(dfa, options = {}) {
  const removeSink = options.removeSink !== false;
  const complete = completeDFA(dfa, dfa.alphabet);
  const alphabet = complete.alphabet;

  // Partisi awal: accepting vs non-accepting (yang tidak kosong).
  let partition = [];
  const accepting = complete.states.filter((s) => s.accept).map((s) => s.id);
  const rejecting = complete.states.filter((s) => !s.accept).map((s) => s.id);
  if (accepting.length) partition.push(accepting);
  if (rejecting.length) partition.push(rejecting);

  const blockOf = (part, id) => part.findIndex((block) => block.includes(id));

  for (;;) {
    const next = [];
    let changed = false;
    for (const block of partition) {
      const groups = new Map();
      for (const id of block) {
        const signature = alphabet
          .map((c) => blockOf(partition, complete.states[id].transitions[c]))
          .join(',');
        if (!groups.has(signature)) groups.set(signature, []);
        groups.get(signature).push(id);
      }
      if (groups.size > 1) changed = true;
      for (const group of groups.values()) next.push(group);
    }
    partition = next;
    if (!changed) break;
  }

  // Urutkan blok: blok start lebih dulu, lalu BFS agar penamaan stabil.
  const startBlock = blockOf(partition, complete.start);
  const order = [];
  const seen = new Set([startBlock]);
  const queue = [startBlock];
  while (queue.length > 0) {
    const b = queue.shift();
    order.push(b);
    const rep = complete.states[partition[b][0]];
    for (const c of alphabet) {
      const target = blockOf(partition, rep.transitions[c]);
      if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  for (let b = 0; b < partition.length; b++) {
    if (!seen.has(b)) order.push(b);
  }

  const newIdOfBlock = new Map(order.map((b, i) => [b, i]));
  const states = order.map((b, i) => {
    const rep = complete.states[partition[b][0]];
    const transitions = {};
    for (const c of alphabet) {
      transitions[c] = newIdOfBlock.get(blockOf(partition, rep.transitions[c]));
    }
    return {
      id: i,
      name: `q${i}`,
      nfaStates: partition[b].flatMap((id) => complete.states[id].nfaStates ?? []),
      sourceStates: [...partition[b]],
      accept: rep.accept,
      transitions,
    };
  });

  let result = {
    kind: 'dfa',
    states,
    start: newIdOfBlock.get(startBlock),
    alphabet: [...alphabet],
    minimized: true,
  };

  if (removeSink) {
    const sink = states.find(
      (s) =>
        !s.accept &&
        s.id !== result.start &&
        alphabet.every((c) => s.transitions[c] === s.id),
    );
    if (sink) {
      const kept = states.filter((s) => s.id !== sink.id);
      const remap = new Map(kept.map((s, i) => [s.id, i]));
      result = {
        ...result,
        start: remap.get(result.start),
        states: kept.map((s, i) => {
          const transitions = {};
          for (const c of alphabet) {
            const target = s.transitions[c];
            if (target !== sink.id) transitions[c] = remap.get(target);
          }
          return { ...s, id: i, name: `q${i}`, transitions };
        }),
      };
    }
  }
  return result;
}

// ------------------------------------------------------------- Analisis ----

// BFS pada DFA: string diterima terpendek, atau null bila bahasa kosong.
export function shortestAcceptedString(dfa) {
  if (dfa.states[dfa.start].accept) return '';
  const visited = new Set([dfa.start]);
  const queue = [{ id: dfa.start, text: '' }];
  while (queue.length > 0) {
    const { id, text } = queue.shift();
    for (const char of dfa.alphabet) {
      const target = dfa.states[id].transitions[char];
      if (target === undefined || visited.has(target)) continue;
      const nextText = text + char;
      if (dfa.states[target].accept) return nextText;
      visited.add(target);
      queue.push({ id: target, text: nextText });
    }
  }
  return null;
}

export function isLanguageEmpty(dfa) {
  return shortestAcceptedString(dfa) === null;
}

// Enumerasi string diterima sampai panjang maxLength, urut menurut panjang
// lalu alfabet, dibatasi `limit` hasil. Mengembalikan {strings, truncated}.
export function enumerateAccepted(dfa, maxLength = 5, limit = 100) {
  const strings = [];
  let truncated = false;
  const queue = [{ id: dfa.start, text: '' }];
  while (queue.length > 0) {
    const { id, text } = queue.shift();
    if (dfa.states[id].accept) {
      if (strings.length >= limit) {
        truncated = true;
        break;
      }
      strings.push(text);
    }
    if ([...text].length >= maxLength) continue;
    for (const char of dfa.alphabet) {
      const target = dfa.states[id].transitions[char];
      if (target !== undefined) queue.push({ id: target, text: text + char });
    }
  }
  return { strings, truncated };
}

export function analyzeAutomata(nfa, dfa, minDfa) {
  const shortest = shortestAcceptedString(dfa);
  return {
    alphabet: dfa.alphabet,
    nfaStates: nfa.states.length,
    nfaTransitions: countNFATransitions(nfa),
    dfaStates: dfa.states.length,
    dfaTransitions: countDFATransitions(dfa),
    minStates: minDfa.states.length,
    minTransitions: countDFATransitions(minDfa),
    acceptsEmpty: dfa.states[dfa.start].accept,
    shortest,
    languageEmpty: shortest === null,
  };
}

// Kompilasi satu pola menjadi seluruh representasi sekaligus.
export function compileRegex(pattern, options = {}) {
  const ast = parseRegex(pattern);
  const nfa = buildNFA(ast);
  const dfa = subsetConstruction(nfa);
  const minDfa = minimizeDFA(dfa, { removeSink: options.removeSink !== false });
  return { pattern, ast, nfa, dfa, minDfa, analysis: analyzeAutomata(nfa, dfa, minDfa) };
}

// ---------------------------------------------------------- Ekuivalensi ----

// Product BFS pada DFA lengkap atas gabungan alfabet: menemukan string
// pembeda terpendek, atau menyatakan kedua regex ekuivalen.
export function checkEquivalence(patternA, patternB) {
  const a = compileRegex(patternA);
  const b = compileRegex(patternB);
  const alphabet = [...new Set([...a.dfa.alphabet, ...b.dfa.alphabet])].sort();
  const dfaA = completeDFA(subsetConstruction(a.nfa, { alphabet }), alphabet);
  const dfaB = completeDFA(subsetConstruction(b.nfa, { alphabet }), alphabet);

  const startPair = [dfaA.start, dfaB.start];
  const visited = new Set([startPair.join(',')]);
  const queue = [{ pair: startPair, text: '' }];
  while (queue.length > 0) {
    const { pair, text } = queue.shift();
    const [ia, ib] = pair;
    const accA = dfaA.states[ia].accept;
    const accB = dfaB.states[ib].accept;
    if (accA !== accB) {
      return {
        equivalent: false,
        distinguishingString: text,
        acceptedBy: accA ? 'first' : 'second',
        alphabet,
      };
    }
    for (const char of alphabet) {
      const next = [dfaA.states[ia].transitions[char], dfaB.states[ib].transitions[char]];
      const key = next.join(',');
      if (!visited.has(key)) {
        visited.add(key);
        queue.push({ pair: next, text: text + char });
      }
    }
  }
  return { equivalent: true, distinguishingString: null, acceptedBy: null, alphabet };
}
