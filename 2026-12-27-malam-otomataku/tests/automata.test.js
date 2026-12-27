import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseRegex, RegexParseError, astToString, compressChars } from '../js/regex.js';
import {
  buildNFA,
  epsilonClosure,
  simulateNFA,
  nfaAccepts,
  subsetConstruction,
  completeDFA,
  minimizeDFA,
  simulateDFA,
  dfaAccepts,
  compileRegex,
  shortestAcceptedString,
  enumerateAccepted,
  isLanguageEmpty,
  checkEquivalence,
} from '../js/automata.js';

// Semua string atas alfabet sampai panjang tertentu (untuk uji enumerasi).
function allStrings(alphabet, maxLength) {
  const result = [''];
  let frontier = [''];
  for (let len = 1; len <= maxLength; len++) {
    const next = [];
    for (const prefix of frontier) {
      for (const char of alphabet) next.push(prefix + char);
    }
    result.push(...next);
    frontier = next;
  }
  return result;
}

function accepts(pattern, input) {
  return dfaAccepts(compileRegex(pattern).dfa, input);
}

// ---------------------------------------------------------------- parser ----

test('parser: precedence konkatenasi di atas alternasi', () => {
  const ast = parseRegex('ab|c');
  assert.equal(ast.type, 'alt');
  assert.equal(ast.options[0].type, 'concat');
  assert.equal(ast.options[1].type, 'char');
  assert.equal(astToString(parseRegex('(ab|c)*')), '(ab|c)*');
});

test('parser: kuantifier menempel pada atom/grup sebelumnya', () => {
  assert.equal(accepts('ab*', 'a'), true);
  assert.equal(accepts('ab*', 'abbb'), true);
  assert.equal(accepts('ab*', 'abab'), false);
  assert.equal(accepts('(ab)*', 'abab'), true);
  assert.equal(accepts('(ab)*', 'aba'), false);
});

test('parser: kelas karakter, rentang, dan negasi atas semesta a-z0-9_', () => {
  assert.equal(accepts('[abc]x', 'bx'), true);
  assert.equal(accepts('[a-z]+', 'halo'), true);
  assert.equal(accepts('[a-z]+', 'halo1'), false);
  assert.equal(accepts('[^a-z]', '7'), true);
  assert.equal(accepts('[^a-z]', '_'), true);
  assert.equal(accepts('[^a-z]', 'q'), false);
  // Negasi tidak pernah menghasilkan karakter di luar semesta.
  assert.equal(accepts('[^a]', '@'), false);
  assert.equal(accepts('[]a]', ']'), true);
  assert.equal(accepts('[a-]', '-'), true);
  assert.equal(accepts('[\\d]', '5'), true);
});

test('parser: escape \\d \\w \\s, escape literal, dan titik', () => {
  assert.equal(accepts('\\d+', '123'), true);
  assert.equal(accepts('\\d+', '12a'), false);
  assert.equal(accepts('\\w+', 'abc_9'), true);
  assert.equal(accepts('a\\sb', 'a b'), true);
  assert.equal(accepts('a\\.b', 'a.b'), true);
  assert.equal(accepts('a\\.b', 'axb'), false);
  assert.equal(accepts('.', 'a'), true);
  assert.equal(accepts('.', '9'), true);
  assert.equal(accepts('.', '_'), false); // titik = a-z0-9 saja
  assert.equal(accepts('.', ' '), false);
});

test('parser: pengulangan {m} {m,} {m,n}', () => {
  assert.equal(accepts('a{3}', 'aaa'), true);
  assert.equal(accepts('a{3}', 'aa'), false);
  assert.equal(accepts('a{2,}', 'aaaaa'), true);
  assert.equal(accepts('a{2,}', 'a'), false);
  assert.equal(accepts('a{2,4}', 'aaa'), true);
  assert.equal(accepts('a{2,4}', 'aaaaa'), false);
  assert.equal(accepts('(ab){2,3}', 'ababab'), true);
  assert.equal(accepts('(ab){2,3}', 'ab'), false);
  assert.equal(accepts('a{0}', ''), true);
  assert.equal(accepts('a{0}b', 'b'), true);
});

test('parser: ^ di awal dan $ di akhir ditoleransi, regex kosong', () => {
  assert.equal(accepts('^abc$', 'abc'), true);
  assert.equal(accepts('^abc$', 'xabc'), false);
  assert.equal(accepts('', ''), true);
  assert.equal(accepts('', 'a'), false);
  assert.equal(accepts('()', ''), true);
  assert.equal(accepts('a|', ''), true);
});

test('parser: error membawa posisi dan pesan Bahasa Indonesia', () => {
  const cases = [
    ['(ab', /belum ditutup/],
    ['ab)', /tidak memiliki pasangan/],
    ['[a-z', /belum ditutup/],
    ['*a', /tidak memiliki elemen/],
    ['a{3,2}', /lebih besar/],
    ['a{21}', /maksimum 20/],
    ['a\\', /tidak lengkap/],
    ['[z-a]', /terbalik/],
  ];
  for (const [pattern, message] of cases) {
    assert.throws(
      () => parseRegex(pattern),
      (err) => {
        assert.ok(err instanceof RegexParseError, pattern);
        assert.equal(typeof err.pos, 'number', pattern);
        assert.match(err.message, message, pattern);
        return true;
      },
      pattern,
    );
  }
  // Posisi error menunjuk karakter yang bermasalah.
  try {
    parseRegex('ab)');
    assert.fail('seharusnya melempar error');
  } catch (err) {
    assert.equal(err.pos, 2);
  }
});

test('compressChars mengompresi range', () => {
  assert.equal(compressChars(['c', 'a', 'b', 'x']), 'a-c,x');
  assert.equal(compressChars(['a', 'b']), 'a,b');
  assert.equal(compressChars([]), '');
});

// ------------------------------------------------------- Thompson + NFA ----

test('Thompson: satu accept state dan epsilon closure benar', () => {
  const nfa = buildNFA(parseRegex('(a|b)*abb'));
  assert.equal(typeof nfa.accept, 'number');
  const closure = epsilonClosure(nfa, [nfa.start]);
  assert.ok(closure.has(nfa.start));
  // Dari start, epsilon harus menjangkau awal fragmen a dan b.
  assert.ok(closure.size >= 3);
  // Closure bersifat idempoten.
  assert.deepEqual(epsilonClosure(nfa, closure), closure);
});

test('simulasi NFA menerima/menolak beberapa pola', () => {
  const cases = [
    ['(a|b)*abb', ['abb', 'aabb', 'bababb'], ['', 'ab', 'abba', 'b']],
    ['[a-z][a-z0-9_]*', ['a', 'nama_1', 'x9'], ['', '1abc', '_a', 'a-b']],
    ['a+b?', ['a', 'aaab', 'ab'], ['', 'b', 'aba']],
    ['(0|1(01*0)*1)*', ['0', '11', '110', '1001'], ['1', '10', '111']],
  ];
  for (const [pattern, yes, no] of cases) {
    const nfa = buildNFA(parseRegex(pattern));
    for (const s of yes) assert.equal(nfaAccepts(nfa, s), true, `${pattern} ~ ${s}`);
    for (const s of no) assert.equal(nfaAccepts(nfa, s), false, `${pattern} !~ ${s}`);
  }
});

test('trace simulasi NFA mencatat subset aktif per langkah', () => {
  const nfa = buildNFA(parseRegex('ab'));
  const { accepted, trace } = simulateNFA(nfa, 'ab');
  assert.equal(accepted, true);
  assert.equal(trace.length, 3);
  assert.equal(trace[0].char, null);
  assert.equal(trace[1].char, 'a');
  assert.ok(trace[2].states.includes(nfa.accept));
  const dead = simulateNFA(nfa, 'ax');
  assert.equal(dead.accepted, false);
  assert.deepEqual(dead.trace[2].states, []);
});

// --------------------------------------------------- subset construction ----

test('DFA hasil subset setara NFA pada enumerasi banyak string', () => {
  const patterns = [
    '(a|b)*abb',
    '(a|b)*a(a|b)',
    'a(b|c)*d',
    '(ab|ba)+',
    'a{2,4}b?',
    '[^a]b*',
  ];
  for (const pattern of patterns) {
    const { nfa, dfa } = compileRegex(pattern);
    const alphabet = [...new Set([...dfa.alphabet, 'a', 'b', 'c', 'd', 'x'])];
    for (const s of allStrings(alphabet.slice(0, 3), 6)) {
      assert.equal(dfaAccepts(dfa, s), nfaAccepts(nfa, s), `${pattern} ~ ${JSON.stringify(s)}`);
    }
    for (const s of allStrings(['a', 'b'], 8)) {
      assert.equal(dfaAccepts(dfa, s), nfaAccepts(nfa, s), `${pattern} ~ ${s}`);
    }
  }
});

test('DFA hanya berisi state terjangkau; complete menambah dead state', () => {
  const { dfa } = compileRegex('ab');
  const complete = completeDFA(dfa);
  assert.equal(complete.states.length, dfa.states.length + 1);
  assert.notEqual(complete.deadStateId, null);
  for (const state of complete.states) {
    for (const char of complete.alphabet) {
      assert.notEqual(state.transitions[char], undefined);
    }
  }
  // Dead state menyerap semua simbol dan menolak.
  const dead = complete.states[complete.deadStateId];
  assert.equal(dead.accept, false);
  for (const char of complete.alphabet) assert.equal(dead.transitions[char], dead.id);
  assert.equal(dfaAccepts(complete, 'ax'), false);
  assert.equal(dfaAccepts(complete, 'ab'), true);
});

test('trace simulasi DFA dan transisi hilang menuju dead', () => {
  const { dfa } = compileRegex('ab');
  const ok = simulateDFA(dfa, 'ab');
  assert.equal(ok.accepted, true);
  assert.equal(ok.trace.length, 3);
  const bad = simulateDFA(dfa, 'axxb');
  assert.equal(bad.accepted, false);
  assert.equal(bad.finalState, null);
  assert.equal(bad.trace[2].state, null);
});

// ------------------------------------------------------------- minimisasi ----

test('minimisasi: (a|b)*abb menjadi tepat 4 state', () => {
  const { minDfa } = compileRegex('(a|b)*abb');
  assert.equal(minDfa.states.length, 4);
  assert.equal(minDfa.states.filter((s) => s.accept).length, 1);
});

test('minimisasi: jumlah state contoh yang diketahui', () => {
  assert.equal(compileRegex('a*').minDfa.states.length, 1);
  assert.equal(compileRegex('(a|b)*a').minDfa.states.length, 2);
  assert.equal(compileRegex('[a-z][a-z0-9_]*').minDfa.states.length, 2);
  assert.equal(compileRegex('(0|1(01*0)*1)*').minDfa.states.length, 3); // sisa mod 3
  assert.equal(compileRegex('').minDfa.states.length, 1);
  assert.equal(compileRegex('a').minDfa.states.length, 2); // sink dibuang
});

test('minimisasi tidak mengubah bahasa', () => {
  for (const pattern of ['(a|b)*abb', 'a(b|a)*b', '(aa|bb)*', 'a{1,3}b{2}']) {
    const { dfa, minDfa } = compileRegex(pattern);
    for (const s of allStrings(['a', 'b'], 7)) {
      assert.equal(dfaAccepts(minDfa, s), dfaAccepts(dfa, s), `${pattern} ~ ${s}`);
    }
  }
});

test('minimisasi dengan sink dipertahankan bila diminta', () => {
  const { dfa } = compileRegex('a');
  const withSink = minimizeDFA(dfa, { removeSink: false });
  assert.equal(withSink.states.length, 3); // start, accept, sink
  for (const state of withSink.states) {
    assert.notEqual(state.transitions.a, undefined);
  }
});

// ---------------------------------------------------------------- analisis ----

test('analisis: alfabet, string kosong, bahasa kosong, terpendek', () => {
  const a = compileRegex('(a|b)*abb').analysis;
  assert.deepEqual(a.alphabet, ['a', 'b']);
  assert.equal(a.acceptsEmpty, false);
  assert.equal(a.languageEmpty, false);
  assert.equal(a.shortest, 'abb');
  assert.ok(a.nfaStates > a.minStates);

  assert.equal(compileRegex('a*').analysis.acceptsEmpty, true);
  assert.equal(compileRegex('a*').analysis.shortest, '');
  assert.equal(compileRegex('').analysis.shortest, '');

  const empty = compileRegex('[^a-z0-9_]').analysis;
  assert.equal(empty.languageEmpty, true);
  assert.equal(empty.shortest, null);
  assert.equal(isLanguageEmpty(compileRegex('[^a-z0-9_]').dfa), true);
});

test('string diterima terpendek via BFS', () => {
  assert.equal(shortestAcceptedString(compileRegex('b*a').dfa), 'a');
  assert.equal(shortestAcceptedString(compileRegex('(ab|ba)+').dfa), 'ab');
  assert.equal(shortestAcceptedString(compileRegex('[0-9]{3}').dfa), '000');
});

test('enumerasi string diterima sampai panjang tertentu dengan batas', () => {
  const { dfa } = compileRegex('(a|b)*abb');
  const { strings, truncated } = enumerateAccepted(dfa, 4, 100);
  assert.deepEqual(strings, ['abb', 'aabb', 'babb']);
  assert.equal(truncated, false);

  const many = enumerateAccepted(compileRegex('(a|b)*').dfa, 6, 10);
  assert.equal(many.strings.length, 10);
  assert.equal(many.truncated, true);
  assert.equal(many.strings[0], '');

  assert.deepEqual(enumerateAccepted(compileRegex('[^a-z0-9_]').dfa, 3).strings, []);
});

// ------------------------------------------------------------- ekuivalensi ----

test('ekuivalensi: pasangan yang setara', () => {
  assert.equal(checkEquivalence('a(b|c)', 'ab|ac').equivalent, true);
  assert.equal(checkEquivalence('(a|b)*', '(b|a)*').equivalent, true);
  assert.equal(checkEquivalence('a+', 'aa*').equivalent, true);
  assert.equal(checkEquivalence('[a-c]', 'a|b|c').equivalent, true);
  assert.equal(checkEquivalence('(a|b)*abb', '(b|a)*abb').equivalent, true);
});

test('ekuivalensi: string pembeda terpendek dan pemiliknya', () => {
  const r1 = checkEquivalence('a*', 'a+');
  assert.equal(r1.equivalent, false);
  assert.equal(r1.distinguishingString, '');
  assert.equal(r1.acceptedBy, 'first');

  const r2 = checkEquivalence('ab', 'ac');
  assert.equal(r2.distinguishingString, 'ab');
  assert.equal(r2.acceptedBy, 'first');

  const r3 = checkEquivalence('a', 'a|b');
  assert.equal(r3.distinguishingString, 'b');
  assert.equal(r3.acceptedBy, 'second');

  const r5 = checkEquivalence('(a|b)*abb', '(a|b)*ab+b');
  assert.equal(r5.equivalent, false);
  assert.equal(r5.distinguishingString, 'abbb');
  assert.equal(r5.acceptedBy, 'second');

  // String pembeda benar-benar membedakan kedua bahasa.
  const r4 = checkEquivalence('(a|b)*abb', '(a|b)*ab');
  assert.equal(r4.equivalent, false);
  const s = r4.distinguishingString;
  assert.notEqual(accepts('(a|b)*abb', s), accepts('(a|b)*ab', s));
});

test('preset email sederhana dan desimal berperilaku benar', () => {
  assert.equal(accepts('[a-z0-9]+@[a-z]+\\.[a-z]{2,3}', 'budi@mail.com'), true);
  assert.equal(accepts('[a-z0-9]+@[a-z]+\\.[a-z]{2,3}', 'budi@mail'), false);
  assert.equal(accepts('[a-z0-9]+@[a-z]+\\.[a-z]{2,3}', '@mail.com'), false);
  assert.equal(accepts('[0-9]+(\\.[0-9]+)?', '3.14'), true);
  assert.equal(accepts('[0-9]+(\\.[0-9]+)?', '42'), true);
  assert.equal(accepts('[0-9]+(\\.[0-9]+)?', '3.'), false);
});
