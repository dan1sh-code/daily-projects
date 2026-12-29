'use strict';
/* Minimisasi Boolean: Quine–McCluskey (prime implicant) + cover eksak
   branch-and-bound (setara Petrick), dukungan don't-care, peta Karnaugh. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LogikaMinimize = api;
})(typeof self !== 'undefined' ? self : this, function () {

  /* Implicant: {bits, dash} — bit pada posisi dash = don't care dalam pola.
     Posisi bit mengikuti mask minterm: variabel pertama = bit tertinggi. */
  function covers(imp, minterm) {
    return ((minterm ^ imp.bits) & ~imp.dash) === 0;
  }
  function literalCount(imp, nVars) {
    let d = 0, x = imp.dash;
    while (x) { d += x & 1; x >>= 1; }
    return nVars - d;
  }
  function implicantKey(imp) { return imp.bits + '/' + imp.dash; }

  function primeImplicants(minterms, dontCares, nVars) {
    let current = [...new Set([...minterms, ...(dontCares || [])])]
      .map(m => ({ bits: m, dash: 0, terms: [m] }));
    const primes = [];
    while (current.length) {
      const used = new Set();
      const next = new Map();
      for (let i = 0; i < current.length; i++) {
        for (let j = i + 1; j < current.length; j++) {
          const a = current[i], b = current[j];
          if (a.dash !== b.dash) continue;
          const diff = a.bits ^ b.bits;
          if (diff && (diff & (diff - 1)) === 0) { // beda tepat 1 bit
            used.add(i); used.add(j);
            const merged = { bits: a.bits & ~diff, dash: a.dash | diff,
              terms: [...new Set([...a.terms, ...b.terms])].sort((x, y) => x - y) };
            next.set(implicantKey(merged), merged);
          }
        }
      }
      current.forEach((imp, i) => { if (!used.has(i)) primes.push(imp); });
      current = [...next.values()];
    }
    // Prime yang hanya menutup don't-care tidak berguna untuk cover.
    return primes.filter(p => p.terms.some(t => minterms.includes(t)));
  }

  /* Cover eksak: essential dulu, sisanya branch-and-bound meminimalkan
     (jumlah suku, lalu total literal). */
  function exactCover(primes, minterms, nVars) {
    if (!minterms.length) return { selected: [], essential: [] };
    const chart = new Map(minterms.map(m => [m, primes.filter(p => covers(p, m))]));
    const essential = [];
    const covered = new Set();
    for (const m of minterms) {
      const ps = chart.get(m);
      if (ps.length === 1 && !essential.includes(ps[0])) essential.push(ps[0]);
    }
    essential.forEach(p => minterms.forEach(m => { if (covers(p, m)) covered.add(m); }));
    const remaining = minterms.filter(m => !covered.has(m));
    if (!remaining.length) return { selected: essential, essential };

    const candidates = primes.filter(p => !essential.includes(p) &&
      remaining.some(m => covers(p, m)));
    let best = null;
    const cost = (sel) => [sel.length, sel.reduce((s, p) => s + literalCount(p, nVars), 0)];
    function search(uncovered, chosen) {
      if (!uncovered.length) {
        if (!best || cost(chosen)[0] < cost(best)[0] ||
            (cost(chosen)[0] === cost(best)[0] && cost(chosen)[1] < cost(best)[1])) best = [...chosen];
        return;
      }
      if (best && chosen.length >= best.length) return; // pruning
      const m = uncovered[0];
      for (const p of candidates.filter(c => covers(c, m))) {
        search(uncovered.filter(x => !covers(p, x)), [...chosen, p]);
      }
    }
    search(remaining, []);
    return { selected: [...essential, ...(best || [])], essential };
  }

  function implicantToTerm(imp, vars) {
    const lits = [];
    vars.forEach((v, i) => {
      const bit = 1 << (vars.length - 1 - i);
      if (imp.dash & bit) return;
      lits.push((imp.bits & bit) ? v : '¬' + v);
    });
    return lits.length ? lits.join('∧') : '1';
  }

  function minimizeSOP(vars, minterms, dontCares) {
    const n = vars.length;
    if (!minterms.length) return { expression: '0', primes: [], selected: [], essential: [],
      termCount: 0, literalTotal: 0, gateEstimate: 0 };
    if (minterms.length + (dontCares || []).length >= (1 << n) && minterms.length === (1 << n))
      return { expression: '1', primes: [], selected: [], essential: [],
        termCount: 1, literalTotal: 0, gateEstimate: 0 };
    const primes = primeImplicants(minterms, dontCares, n);
    const { selected, essential } = exactCover(primes, minterms, n);
    const sorted = [...selected].sort((a, b) =>
      literalCount(a, n) - literalCount(b, n) || a.bits - b.bits);
    const literalTotal = sorted.reduce((s, p) => s + literalCount(p, n), 0);
    const andGates = sorted.filter(p => literalCount(p, n) > 1).length;
    const notGates = new Set();
    sorted.forEach(p => vars.forEach((v, i) => {
      const bit = 1 << (n - 1 - i);
      if (!(p.dash & bit) && !(p.bits & bit)) notGates.add(v);
    }));
    return {
      expression: sorted.map(p => implicantToTerm(p, vars)).join(' ∨ '),
      primes, selected: sorted, essential,
      termCount: sorted.length, literalTotal,
      gateEstimate: andGates + (sorted.length > 1 ? 1 : 0) + notGates.size,
    };
  }

  /* POS minimal: minimisasi komplemen (maxterm) lalu De Morgan. */
  function minimizePOS(vars, maxterms, dontCares) {
    if (!maxterms.length) return { expression: '1', termCount: 0, literalTotal: 0 };
    const comp = minimizeSOP(vars, maxterms, dontCares);
    if (comp.expression === '1') return { expression: '0', termCount: 1, literalTotal: 0 };
    const clauses = comp.selected.map(p => {
      const lits = [];
      vars.forEach((v, i) => {
        const bit = 1 << (vars.length - 1 - i);
        if (p.dash & bit) return;
        lits.push((p.bits & bit) ? '¬' + v : v); // dibalik (De Morgan)
      });
      return '(' + lits.join(' ∨ ') + ')';
    });
    return { expression: clauses.join(' ∧ '), termCount: comp.termCount,
      literalTotal: comp.literalTotal, selected: comp.selected };
  }

  const GRAY2 = [0, 1, 3, 2];
  /* Peta Karnaugh 2–4 variabel. Mengembalikan grid sel {minterm, value}
     dengan urutan Gray, plus grup dari implicant terpilih. */
  function karnaugh(vars, minterms, dontCares, selected) {
    const n = vars.length;
    if (n < 2 || n > 4) return null;
    const rowVars = vars.slice(0, Math.floor(n / 2));
    const colVars = vars.slice(Math.floor(n / 2));
    const rowOrder = rowVars.length === 1 ? [0, 1] : GRAY2;
    const colOrder = colVars.length === 1 ? [0, 1] : GRAY2;
    const dc = new Set(dontCares || []);
    const ones = new Set(minterms);
    const cells = rowOrder.map(r => colOrder.map(c => {
      const minterm = (r << colVars.length) | c;
      return { minterm, value: ones.has(minterm) ? 1 : dc.has(minterm) ? 'x' : 0 };
    }));
    const groups = (selected || []).map((imp, gi) => ({
      index: gi, term: implicantToTerm(imp, vars),
      minterms: cells.flat().map(c => c.minterm).filter(m => covers(imp, m)),
    }));
    return { rowVars, colVars, rowOrder, colOrder, cells, groups };
  }

  function grayLabel(value, width) {
    return value.toString(2).padStart(width, '0');
  }

  return { covers, literalCount, primeImplicants, exactCover, implicantToTerm,
    minimizeSOP, minimizePOS, karnaugh, grayLabel };
});
