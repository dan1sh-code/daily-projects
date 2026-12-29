'use strict';
/* LogikaKu core: parser logika proposisional, tabel kebenaran, klasifikasi,
   ekuivalensi, bentuk normal kanonik. Tanpa dependensi. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LogikaCore = api;
})(typeof self !== 'undefined' ? self : this, function () {

  class ParseError extends Error {
    constructor(msg, pos) { super(msg); this.pos = pos; }
  }

  const OPS = {
    '!': 'not', '~': 'not', '¬': 'not',
    '&': 'and', '∧': 'and', '*': 'and',
    '|': 'or', '∨': 'or', '+': 'or',
    '^': 'xor', '⊕': 'xor',
  };

  function tokenize(src) {
    const tokens = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (src.startsWith('<->', i) || src.startsWith('↔', i)) {
        tokens.push({ type: 'iff', pos: i }); i += src.startsWith('<->', i) ? 3 : 1; continue;
      }
      if (src.startsWith('->', i) || src.startsWith('→', i) || src.startsWith('=>', i)) {
        tokens.push({ type: 'implies', pos: i }); i += (c === '→') ? 1 : 2; continue;
      }
      if (c === '(' || c === ')') { tokens.push({ type: c, pos: i }); i++; continue; }
      if (OPS[c]) { tokens.push({ type: OPS[c], pos: i }); i++; continue; }
      if (/[A-Za-z_]/.test(c)) {
        let j = i;
        while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
        const word = src.slice(i, j);
        const low = word.toLowerCase();
        if (low === 'true' || low === 'benar') tokens.push({ type: 'const', value: true, pos: i });
        else if (low === 'false' || low === 'salah') tokens.push({ type: 'const', value: false, pos: i });
        else if (low === 'and' || low === 'dan') tokens.push({ type: 'and', pos: i });
        else if (low === 'or' || low === 'atau') tokens.push({ type: 'or', pos: i });
        else if (low === 'not' || low === 'tidak') tokens.push({ type: 'not', pos: i });
        else if (low === 'xor') tokens.push({ type: 'xor', pos: i });
        else tokens.push({ type: 'var', name: word, pos: i });
        i = j; continue;
      }
      if (c === '0' || c === '1') { tokens.push({ type: 'const', value: c === '1', pos: i }); i++; continue; }
      throw new ParseError(`Karakter tidak dikenal: "${c}"`, i);
    }
    tokens.push({ type: 'eof', pos: src.length });
    return tokens;
  }

  /* Precedence (longgar -> ketat): <-> , -> (kanan), | , ^ , & , ! */
  function parse(src) {
    if (typeof src !== 'string' || !src.trim()) throw new ParseError('Rumus kosong', 0);
    const toks = tokenize(src);
    let p = 0;
    const peek = () => toks[p];
    const eat = (t) => { if (toks[p].type === t) { p++; return true; } return false; };

    function parseIff() {
      let left = parseImplies();
      while (peek().type === 'iff') { p++; left = { type: 'iff', left, right: parseImplies() }; }
      return left;
    }
    function parseImplies() {
      const left = parseOr();
      if (peek().type === 'implies') { p++; return { type: 'implies', left, right: parseImplies() }; }
      return left;
    }
    function parseOr() {
      let left = parseXor();
      while (peek().type === 'or') { p++; left = { type: 'or', left, right: parseXor() }; }
      return left;
    }
    function parseXor() {
      let left = parseAnd();
      while (peek().type === 'xor') { p++; left = { type: 'xor', left, right: parseAnd() }; }
      return left;
    }
    function parseAnd() {
      let left = parseUnary();
      while (peek().type === 'and') { p++; left = { type: 'and', left, right: parseUnary() }; }
      return left;
    }
    function parseUnary() {
      if (peek().type === 'not') { p++; return { type: 'not', child: parseUnary() }; }
      return parseAtom();
    }
    function parseAtom() {
      const t = peek();
      if (t.type === 'var') { p++; return { type: 'var', name: t.name }; }
      if (t.type === 'const') { p++; return { type: 'const', value: t.value }; }
      if (t.type === '(') {
        p++;
        const inner = parseIff();
        if (peek().type !== ')') throw new ParseError('Kurung tutup ")" tidak ditemukan', peek().pos);
        p++; return inner;
      }
      throw new ParseError(t.type === 'eof' ? 'Rumus berakhir tiba-tiba, operand hilang'
        : `Operand diharapkan, ketemu "${t.type}"`, t.pos);
    }
    const ast = parseIff();
    if (peek().type !== 'eof') throw new ParseError('Sisa rumus tidak terpakai — operator hilang?', peek().pos);
    return ast;
  }

  function variables(ast) {
    const set = new Set();
    (function walk(n) {
      if (n.type === 'var') set.add(n.name);
      if (n.child) walk(n.child);
      if (n.left) { walk(n.left); walk(n.right); }
    })(ast);
    return [...set].sort();
  }

  function evaluate(ast, env) {
    switch (ast.type) {
      case 'var': return !!env[ast.name];
      case 'const': return ast.value;
      case 'not': return !evaluate(ast.child, env);
      case 'and': return evaluate(ast.left, env) && evaluate(ast.right, env);
      case 'or': return evaluate(ast.left, env) || evaluate(ast.right, env);
      case 'xor': return evaluate(ast.left, env) !== evaluate(ast.right, env);
      case 'implies': return !evaluate(ast.left, env) || evaluate(ast.right, env);
      case 'iff': return evaluate(ast.left, env) === evaluate(ast.right, env);
      default: throw new Error('Node tidak dikenal: ' + ast.type);
    }
  }

  const SYMBOL = { and: '∧', or: '∨', xor: '⊕', implies: '→', iff: '↔' };
  const PREC = { iff: 1, implies: 2, or: 3, xor: 4, and: 5, not: 6, var: 7, const: 7 };
  function pretty(ast, parentPrec) {
    parentPrec = parentPrec || 0;
    let s;
    if (ast.type === 'var') s = ast.name;
    else if (ast.type === 'const') s = ast.value ? '1' : '0';
    else if (ast.type === 'not') s = '¬' + pretty(ast.child, PREC.not);
    else s = pretty(ast.left, PREC[ast.type]) + ' ' + SYMBOL[ast.type] + ' ' + pretty(ast.right, PREC[ast.type] + (ast.type === 'implies' ? 0 : 1));
    return PREC[ast.type] < parentPrec ? '(' + s + ')' : s;
  }

  /* Sub-rumus unik (selain variabel/konstanta), urut dari yang terkecil,
     untuk kolom-kolom tabel kebenaran. */
  function subformulas(ast) {
    const seen = new Map();
    (function walk(n) {
      if (n.child) walk(n.child);
      if (n.left) { walk(n.left); walk(n.right); }
      if (n.type !== 'var' && n.type !== 'const') seen.set(pretty(n), n);
    })(ast);
    return [...seen.entries()].map(([label, node]) => ({ label, node }))
      .sort((a, b) => a.label.length - b.label.length);
  }

  function assignments(vars) {
    const rows = [];
    for (let mask = 0; mask < (1 << vars.length); mask++) {
      const env = {};
      vars.forEach((v, idx) => { env[v] = !!(mask & (1 << (vars.length - 1 - idx))); });
      rows.push({ mask, env });
    }
    return rows;
  }

  function truthTable(ast, maxVars) {
    const vars = variables(ast);
    if (vars.length > (maxVars || 8)) throw new Error(`Terlalu banyak variabel (${vars.length}); maksimum ${maxVars || 8} untuk tabel kebenaran.`);
    const subs = subformulas(ast);
    const rows = assignments(vars).map(({ mask, env }) => ({
      mask, env,
      subValues: subs.map(s => evaluate(s.node, env)),
      value: evaluate(ast, env),
    }));
    return { vars, subs, rows };
  }

  function classify(ast) {
    const { rows } = truthTable(ast);
    const trues = rows.filter(r => r.value).length;
    const kind = trues === rows.length ? 'tautologi' : trues === 0 ? 'kontradiksi' : 'kontingen';
    return { kind, trueCount: trues, total: rows.length,
      satisfying: rows.filter(r => r.value).map(r => r.env),
      falsifying: rows.filter(r => !r.value).map(r => r.env) };
  }

  function compare(astA, astB) {
    const vars = [...new Set([...variables(astA), ...variables(astB)])].sort();
    if (vars.length > 10) throw new Error('Terlalu banyak variabel gabungan (maks 10).');
    let counterexample = null, aImpliesB = true, bImpliesA = true, diffCount = 0;
    for (const { env } of assignments(vars)) {
      const a = evaluate(astA, env), b = evaluate(astB, env);
      if (a !== b) { diffCount++; if (!counterexample) counterexample = { env, a, b }; }
      if (a && !b) aImpliesB = false;
      if (b && !a) bImpliesA = false;
    }
    return { equivalent: diffCount === 0, vars, counterexample, aImpliesB, bImpliesA, diffCount };
  }

  function minterms(ast) {
    const vars = variables(ast);
    return { vars, terms: assignments(vars).filter(({ env }) => evaluate(ast, env)).map(r => r.mask) };
  }
  function maxterms(ast) {
    const vars = variables(ast);
    return { vars, terms: assignments(vars).filter(({ env }) => !evaluate(ast, env)).map(r => r.mask) };
  }

  function literal(varName, positive) { return positive ? varName : '¬' + varName; }
  function canonicalDNF(ast) {
    const { vars, terms } = minterms(ast);
    if (!terms.length) return '0';
    if (terms.length === (1 << vars.length)) return '1';
    return terms.map(m => '(' + vars.map((v, i) =>
      literal(v, !!(m & (1 << (vars.length - 1 - i))))).join(' ∧ ') + ')').join(' ∨ ');
  }
  function canonicalCNF(ast) {
    const { vars, terms } = maxterms(ast);
    if (!terms.length) return '1';
    if (terms.length === (1 << vars.length)) return '0';
    return terms.map(m => '(' + vars.map((v, i) =>
      literal(v, !(m & (1 << (vars.length - 1 - i))))).join(' ∨ ') + ')').join(' ∧ ');
  }

  /* Negation normal form: dorong negasi ke daun, hilangkan -> dan <->. */
  function toNNF(ast, negate) {
    negate = !!negate;
    switch (ast.type) {
      case 'var': return negate ? { type: 'not', child: ast } : ast;
      case 'const': return { type: 'const', value: negate ? !ast.value : ast.value };
      case 'not': return toNNF(ast.child, !negate);
      case 'and': case 'or': {
        const type = negate ? (ast.type === 'and' ? 'or' : 'and') : ast.type;
        return { type, left: toNNF(ast.left, negate), right: toNNF(ast.right, negate) };
      }
      case 'implies': // A->B == ¬A ∨ B ; negasinya A ∧ ¬B
        return negate
          ? { type: 'and', left: toNNF(ast.left, false), right: toNNF(ast.right, true) }
          : { type: 'or', left: toNNF(ast.left, true), right: toNNF(ast.right, false) };
      case 'iff': { // (A∧B)∨(¬A∧¬B) ; negasi = xor
        const a = ast.left, b = ast.right;
        return negate
          ? { type: 'or', left: { type: 'and', left: toNNF(a, false), right: toNNF(b, true) },
                          right: { type: 'and', left: toNNF(a, true), right: toNNF(b, false) } }
          : { type: 'or', left: { type: 'and', left: toNNF(a, false), right: toNNF(b, false) },
                          right: { type: 'and', left: toNNF(a, true), right: toNNF(b, true) } };
      }
      case 'xor': return toNNF({ type: 'iff', left: ast.left, right: ast.right }, !negate);
      default: throw new Error('Node tidak dikenal: ' + ast.type);
    }
  }

  function countOperators(ast) {
    let n = 0;
    (function walk(x) {
      if (x.type !== 'var' && x.type !== 'const') n++;
      if (x.child) walk(x.child);
      if (x.left) { walk(x.left); walk(x.right); }
    })(ast);
    return n;
  }

  function envToString(env, vars) {
    return vars.map(v => `${v}=${env[v] ? 1 : 0}`).join(', ');
  }

  return { ParseError, tokenize, parse, variables, evaluate, pretty, subformulas,
    assignments, truthTable, classify, compare, minterms, maxterms,
    canonicalDNF, canonicalCNF, toNNF, countOperators, envToString };
});
