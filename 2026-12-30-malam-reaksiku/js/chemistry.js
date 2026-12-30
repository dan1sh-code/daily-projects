// Inti kimia ReaksiKu — murni, tanpa DOM, diuji unit test.
// Parser rumus, penyetaraan reaksi eksak (eliminasi Gauss rasional),
// stoikiometri/pereaksi pembatas, rumus empiris, dan solver pH titrasi
// dari kesetimbangan muatan (bisection), bukan aproksimasi per wilayah.
import { BY_SYMBOL } from './elements.js';

export class ChemError extends Error {}

/* ---------- Parser rumus ---------- */

// parseFormula("Ca(OH)2") -> Map {Ca:1, O:2, H:2}
// Mendukung kurung () [] {} bersarang dan hidrat "CuSO4·5H2O" / "CuSO4.5H2O".
export function parseFormula(input) {
  if (typeof input !== 'string' || !input.trim()) throw new ChemError('Rumus kosong.');
  const s = input.trim().replace(/\s+/g, '');
  const total = new Map();
  for (const segment of s.split(/[·•.]/)) {
    if (!segment) throw new ChemError(`Segmen hidrat kosong pada "${input}".`);
    let i = 0, mult = 1;
    const lead = segment.match(/^\d+/);
    if (lead && s.includes('·') || lead && s.includes('.') || lead && s.includes('•')) {
      // koefisien hanya bermakna pada segmen hidrat, mis. "5H2O"
      if (segment !== s) { mult = parseInt(lead[0], 10); i = lead[0].length; }
    }
    const counts = parseSequence(segment, i);
    for (const [el, n] of counts) total.set(el, (total.get(el) || 0) + n * mult);
  }
  if (!total.size) throw new ChemError(`Rumus "${input}" tidak mengandung unsur.`);
  return total;
}

function parseSequence(s, start) {
  let i = start;
  function readNumber() {
    const m = s.slice(i).match(/^\d+/);
    if (!m) return 1;
    i += m[0].length;
    const n = parseInt(m[0], 10);
    if (n === 0) throw new ChemError(`Subskrip 0 tidak masuk akal pada "${s}".`);
    return n;
  }
  // Baca rangkaian unsur/grup sampai kurung tutup `close` (atau akhir string).
  function parseInner(close) {
    const counts = new Map();
    const add = (el, n) => counts.set(el, (counts.get(el) || 0) + n);
    while (i < s.length) {
      const ch = s[i];
      if (close && ch === close) { i++; return counts; }
      if (ch === '(' || ch === '[' || ch === '{') {
        const c2 = { '(': ')', '[': ']', '{': '}' }[ch]; i++;
        const sub = parseInner(c2);
        if (!sub.size) throw new ChemError(`Grup kosong pada rumus "${s}".`);
        const mult = readNumber();
        for (const [el, n] of sub) add(el, n * mult);
      } else if (ch >= 'A' && ch <= 'Z') {
        let sym = ch; i++;
        if (i < s.length && s[i] >= 'a' && s[i] <= 'z') { sym += s[i]; i++; }
        if (!BY_SYMBOL.has(sym))
          throw new ChemError(`Unsur "${sym}" tidak dikenal pada "${s}". Perhatikan huruf besar/kecil, mis. "Co" kobalt vs "CO" karbon monoksida.`);
        add(sym, readNumber());
      } else if (ch === ')' || ch === ']' || ch === '}') {
        throw new ChemError(`Kurung tutup "${ch}" tanpa pasangan pada "${s}".`);
      } else {
        throw new ChemError(`Karakter tak terduga "${ch}" pada rumus "${s}".`);
      }
    }
    if (close) throw new ChemError(`Kurung "${close}" tidak ditutup pada "${s}".`);
    return counts;
  }
  return parseInner(null);
}

export function molarMass(counts) {
  let m = 0;
  for (const [el, n] of counts) m += BY_SYMBOL.get(el).mass * n;
  return m;
}

export function composition(counts) {
  const total = molarMass(counts);
  return [...counts.entries()].map(([el, n]) => ({
    symbol: el, name: BY_SYMBOL.get(el).name, count: n,
    mass: BY_SYMBOL.get(el).mass * n,
    percent: BY_SYMBOL.get(el).mass * n / total * 100,
  })).sort((a, b) => b.percent - a.percent);
}

// Sistem Hill: C dulu, H kedua, sisanya alfabetis.
export function hillFormula(counts) {
  const els = [...counts.keys()];
  const order = [];
  if (counts.has('C')) { order.push('C'); if (counts.has('H')) order.push('H'); }
  for (const el of els.sort()) if (!order.includes(el)) order.push(el);
  return order.map(el => el + (counts.get(el) > 1 ? counts.get(el) : '')).join('');
}

const SUB = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉' };
export const subscript = f => f.replace(/\d/g, d => SUB[d]);

/* ---------- Rumus empiris & molekul ---------- */

// percents: {C: 40.0, H: 6.7, O: 53.3} -> Map rumus empiris
export function empiricalFromPercent(percents) {
  const entries = Object.entries(percents).filter(([, v]) => v > 0);
  if (entries.length < 1) throw new ChemError('Masukkan minimal satu unsur beserta persen massanya.');
  for (const [el] of entries) if (!BY_SYMBOL.has(el)) throw new ChemError(`Unsur "${el}" tidak dikenal.`);
  const moles = entries.map(([el, p]) => [el, p / BY_SYMBOL.get(el).mass]);
  const min = Math.min(...moles.map(([, m]) => m));
  const ratio = moles.map(([el, m]) => [el, m / min]);
  // cari pengali 1..12 yang membuat semua rasio dekat bilangan bulat
  for (let k = 1; k <= 12; k++) {
    if (ratio.every(([, r]) => Math.abs(r * k - Math.round(r * k)) < 0.08)) {
      const counts = new Map(ratio.map(([el, r]) => [el, Math.round(r * k)]));
      const g = [...counts.values()].reduce(gcd);
      for (const [el, n] of counts) counts.set(el, n / g);
      return counts;
    }
  }
  throw new ChemError('Persen massa tidak menghasilkan rasio bilangan bulat sederhana — periksa kembali datanya.');
}

export function molecularFormula(empirical, targetMolarMass) {
  const base = molarMass(empirical);
  const k = Math.round(targetMolarMass / base);
  if (k < 1 || Math.abs(k * base - targetMolarMass) / targetMolarMass > 0.03)
    throw new ChemError(`Massa molar ${targetMolarMass} bukan kelipatan bulat massa empiris ${base.toFixed(2)} g/mol.`);
  return new Map([...empirical.entries()].map(([el, n]) => [el, n * k]));
}

/* ---------- Penyetaraan reaksi (eksak, rasional) ---------- */

const gcd = (a, b) => b === 0 ? Math.abs(a) : gcd(b, a % b);
const lcm = (a, b) => a / gcd(a, b) * b;

// Pecahan sederhana {n, d} agar eliminasi Gauss bebas galat floating.
function frac(n, d = 1) {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d) || 1;
  return { n: n / g, d: d / g };
}
const fAdd = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
const fMul = (a, b) => frac(a.n * b.n, a.d * b.d);
const fDiv = (a, b) => frac(a.n * b.d, a.d * b.n);
const fNeg = a => frac(-a.n, a.d);
const fZero = a => a.n === 0;

export function parseEquation(input) {
  if (!input || !input.trim()) throw new ChemError('Persamaan reaksi kosong.');
  const parts = input.split(/->|=>|→|=/);
  if (parts.length !== 2) throw new ChemError('Tulis reaksi dengan satu panah, mis. "CH4 + O2 -> CO2 + H2O".');
  const parseSide = side => side.split('+').map(tok => {
    let t = tok.trim().replace(/\((aq|s|l|g)\)$/i, '').trim();
    t = t.replace(/^\d+\s*/, ''); // koefisien lama diabaikan, dihitung ulang
    if (!t) throw new ChemError('Ada spesi kosong — periksa tanda "+" pada persamaan.');
    parseFormula(t); // validasi dini dengan pesan jelas
    return t;
  });
  const reactants = parseSide(parts[0]);
  const products = parseSide(parts[1]);
  if (new Set([...reactants, ...products]).size !== reactants.length + products.length)
    throw new ChemError('Ada spesi yang muncul dua kali; gabungkan dulu jadi satu.');
  return { reactants, products };
}

export function balanceEquation(input) {
  const { reactants, products } = typeof input === 'string' ? parseEquation(input) : input;
  const species = [...reactants, ...products];
  const parsed = species.map(f => parseFormula(f));
  const elements = [...new Set(parsed.flatMap(m => [...m.keys()]))];
  // Matriks unsur × spesi; produk bertanda negatif. Cari vektor nullspace.
  const rows = elements.map(el => parsed.map((m, j) =>
    frac((m.get(el) || 0) * (j < reactants.length ? 1 : -1))));
  const nCols = species.length;
  const pivotColOfRow = [];
  let r = 0;
  for (let c = 0; c < nCols && r < rows.length; c++) {
    const piv = rows.findIndex((row, i) => i >= r && !fZero(row[c]));
    if (piv === -1) continue;
    [rows[r], rows[piv]] = [rows[piv], rows[r]];
    const pv = rows[r][c];
    rows[r] = rows[r].map(v => fDiv(v, pv));
    for (let i = 0; i < rows.length; i++) {
      if (i !== r && !fZero(rows[i][c])) {
        const factor = rows[i][c];
        rows[i] = rows[i].map((v, j) => fAdd(v, fNeg(fMul(factor, rows[r][j]))));
      }
    }
    pivotColOfRow[r] = c;
    r++;
  }
  const pivotCols = new Set(pivotColOfRow);
  const freeCols = [...Array(nCols).keys()].filter(c => !pivotCols.has(c));
  if (freeCols.length === 0)
    throw new ChemError('Reaksi ini tidak bisa disetarakan — jumlah atom tidak mungkin sama di kedua sisi. Periksa rumus spesi-nya.');
  if (freeCols.length > 1)
    throw new ChemError('Reaksi ini punya lebih dari satu penyelesaian bebas (sebenarnya gabungan dua reaksi). Pisahkan jadi reaksi-reaksi yang lebih sederhana.');
  const free = freeCols[0];
  const sol = Array.from({ length: nCols }, () => frac(0));
  sol[free] = frac(1);
  pivotColOfRow.forEach((c, row) => { sol[c] = fNeg(rows[row][free]); });
  if (sol.some(v => v.n <= 0))
    throw new ChemError('Penyetaraan menghasilkan koefisien nol/negatif — salah satu spesi sebenarnya berada di sisi yang salah.');
  const scale = sol.reduce((acc, v) => lcm(acc, v.d), 1);
  let coeffs = sol.map(v => v.n * scale / v.d);
  const g = coeffs.reduce(gcd);
  coeffs = coeffs.map(c => c / g);
  // Verifikasi atom per unsur (harus persis sama).
  const check = elements.map(el => ({
    element: el,
    left: reactants.reduce((sum, _f, j) => sum + coeffs[j] * (parsed[j].get(el) || 0), 0),
    right: products.reduce((sum, _f, j) => sum + coeffs[reactants.length + j] * (parsed[reactants.length + j].get(el) || 0), 0),
  }));
  return {
    reactants, products, coefficients: coeffs, check,
    text: formatBalanced(reactants, products, coeffs),
  };
}

export function formatBalanced(reactants, products, coeffs) {
  const side = (list, offset) => list.map((f, i) =>
    (coeffs[offset + i] > 1 ? coeffs[offset + i] + ' ' : '') + subscript(f)).join(' + ');
  return side(reactants, 0) + ' → ' + side(products, reactants.length);
}

/* ---------- Stoikiometri ---------- */

// grams: massa tiap pereaksi (gram, sejajar reactants; null/0 = tidak dibatasi data)
// Mengembalikan extent reaksi, pereaksi pembatas, sisa, dan hasil semua spesi.
export function limitingReagent(balanced, grams) {
  const { reactants, products, coefficients } = balanced;
  const species = [...reactants, ...products];
  const masses = species.map(f => molarMass(parseFormula(f)));
  let extent = Infinity, limitingIndex = -1;
  reactants.forEach((_f, j) => {
    const g = grams[j];
    if (g == null || !(g > 0)) return;
    const e = (g / masses[j]) / coefficients[j];
    if (e < extent) { extent = e; limitingIndex = j; }
  });
  if (limitingIndex === -1) throw new ChemError('Isi massa minimal satu pereaksi (gram) untuk menghitung pereaksi pembatas.');
  const rows = species.map((f, j) => {
    const isReactant = j < reactants.length;
    const molesReacted = coefficients[j] * extent;
    const initialGrams = isReactant ? (grams[j] > 0 ? grams[j] : null) : 0;
    const reactedGrams = molesReacted * masses[j];
    return {
      formula: f, coefficient: coefficients[j], molarMass: masses[j], isReactant,
      initialGrams, reactedGrams,
      finalGrams: isReactant
        ? (initialGrams == null ? null : Math.max(0, initialGrams - reactedGrams))
        : reactedGrams,
      moles: molesReacted,
      isLimiting: j === limitingIndex,
    };
  });
  return { extent, limitingIndex, rows };
}

export const percentYield = (actual, theoretical) => {
  if (!(theoretical > 0)) throw new ChemError('Hasil teoretis harus positif.');
  return actual / theoretical * 100;
};

// Ekonomi atom: massa produk yang diinginkan / massa semua pereaksi (×100%).
export function atomEconomy(balanced, productIndex) {
  const { reactants, products, coefficients } = balanced;
  const desired = coefficients[reactants.length + productIndex] *
    molarMass(parseFormula(products[productIndex]));
  const total = reactants.reduce((sum, f, j) =>
    sum + coefficients[j] * molarMass(parseFormula(f)), 0);
  return desired / total * 100;
}

export function dilution(c1, v1, c2, v2) {
  const known = [c1, v1, c2, v2].filter(v => v != null && v > 0).length;
  if (known !== 3) throw new ChemError('Isi tepat tiga dari C1, V1, C2, V2 — yang kosong dihitung.');
  if (!(c1 > 0)) return { c1: c2 * v2 / v1, v1, c2, v2 };
  if (!(v1 > 0)) return { c1, v1: c2 * v2 / c1, c2, v2 };
  if (!(c2 > 0)) return { c1, v1, c2: c1 * v1 / v2, v2 };
  return { c1, v1, c2, v2: c1 * v1 / c2 };
}

/* ---------- Titrasi: solver kesetimbangan muatan ---------- */

export const INDICATORS = [
  { name: 'Metil jingga', low: 3.1, high: 4.4, from: 'merah', to: 'kuning' },
  { name: 'Metil merah', low: 4.4, high: 6.2, from: 'merah', to: 'kuning' },
  { name: 'Bromotimol biru', low: 6.0, high: 7.6, from: 'kuning', to: 'biru' },
  { name: 'Fenolftalein', low: 8.2, high: 10.0, from: 'tak berwarna', to: 'merah muda' },
  { name: 'Timolftalein', low: 9.3, high: 10.5, from: 'tak berwarna', to: 'biru' },
];

const KW = 1e-14;

// config: { analyte: 'acid'|'base', strength: 'strong'|'weak',
//           analyteConc (M), analyteVol (mL), titrantConc (M), pK (pKa/pKb bila lemah) }
// Titran selalu basa kuat (untuk analit asam) atau asam kuat (untuk analit basa).
export function titrationPH(cfg, titrantVol) {
  const { analyte, strength, analyteConc, analyteVol, titrantConc, pK } = cfg;
  const totalVol = analyteVol + titrantVol;
  const ct = analyteConc * analyteVol / totalVol;      // konsentrasi total analit terencerkan
  const ctit = titrantConc * titrantVol / totalVol;     // konsentrasi titran terencerkan
  // f(H) = muatan positif - muatan negatif; monoton naik terhadap H.
  let f;
  if (analyte === 'acid') {
    const Ka = strength === 'strong' ? 1e7 : Math.pow(10, -pK);
    // Na+ dari titran basa kuat; A- dari disosiasi HA
    f = H => H + ctit - KW / H - ct * Ka / (Ka + H);
  } else if (strength === 'strong') {
    // Na+ dari analit basa kuat; Cl- dari titran asam kuat
    f = H => H + ct - KW / H - ctit;
  } else {
    const Kb = Math.pow(10, -pK);
    const KaConj = KW / Kb; // asam konjugat BH+
    f = H => H + ct * H / (H + KaConj) - KW / H - ctit;
  }
  // Bisection pada log10[H] agar stabil dari pH 0 sampai 14+.
  let lo = -16, hi = 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(Math.pow(10, mid)) > 0) hi = mid; else lo = mid;
  }
  return -(lo + hi) / 2;
}

export function titrationSummary(cfg) {
  const vEq = cfg.analyteConc * cfg.analyteVol / cfg.titrantConc;
  const pHEq = titrationPH(cfg, vEq);
  const pHStart = titrationPH(cfg, 0);
  const pHHalf = titrationPH(cfg, vEq / 2);
  const scored = INDICATORS.map(ind => ({
    ...ind,
    contains: pHEq >= ind.low && pHEq <= ind.high,
    distance: Math.abs((ind.low + ind.high) / 2 - pHEq),
  })).sort((a, b) => (b.contains - a.contains) || (a.distance - b.distance));
  return { vEq, pHEq, pHStart, pHHalf, indicator: scored[0], indicators: scored };
}

export function titrationCurve(cfg, points = 141) {
  const { vEq } = titrationSummary(cfg);
  const vMax = vEq * 2;
  return Array.from({ length: points }, (_, i) => {
    const v = vMax * i / (points - 1);
    return { v, pH: titrationPH(cfg, v) };
  });
}
