// StatistikKu — inti statistik dari nol, tanpa dependensi.
// Semua fungsi murni (pure) supaya bisa diuji dengan node --test
// dan dipakai ulang oleh UI di browser.

export const clean = (arr) => (arr || []).map(Number).filter((x) => Number.isFinite(x));
export const sortAsc = (arr) => [...clean(arr)].sort((a, b) => a - b);
export const sum = (arr) => clean(arr).reduce((a, b) => a + b, 0);

export function mean(arr) {
  const a = clean(arr);
  return a.length ? sum(a) / a.length : NaN;
}

export function quantile(arr, q) {
  const a = sortAsc(arr);
  if (!a.length) return NaN;
  if (a.length === 1) return a[0];
  const pos = (a.length - 1) * Math.min(1, Math.max(0, q));
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return lo === hi ? a[lo] : a[lo] + (a[hi] - a[lo]) * (pos - lo);
}

export const median = (arr) => quantile(arr, 0.5);

export function mode(arr) {
  const a = clean(arr);
  if (!a.length) return { values: [], count: 0 };
  const freq = new Map();
  for (const x of a) freq.set(x, (freq.get(x) || 0) + 1);
  const count = Math.max(...freq.values());
  const values = [...freq.entries()].filter(([, c]) => c === count).map(([v]) => v).sort((x, y) => x - y);
  return { values: count > 1 ? values : [], count };
}

export function variance(arr, sample = true) {
  const a = clean(arr);
  const n = a.length;
  if (n === 0 || (sample && n < 2)) return NaN;
  const m = mean(a);
  const ss = a.reduce((s, x) => s + (x - m) ** 2, 0);
  return ss / (sample ? n - 1 : n);
}

export const stdev = (arr, sample = true) => Math.sqrt(variance(arr, sample));

export function skewness(arr) {
  const a = clean(arr), n = a.length;
  if (n < 3) return NaN;
  const m = mean(a), s = stdev(a);
  if (!s) return 0;
  const g = a.reduce((acc, x) => acc + ((x - m) / s) ** 3, 0);
  return (n / ((n - 1) * (n - 2))) * g; // Fisher–Pearson terkoreksi
}

export function kurtosis(arr) {
  const a = clean(arr), n = a.length;
  if (n < 4) return NaN;
  const m = mean(a), s = stdev(a);
  if (!s) return 0;
  const g = a.reduce((acc, x) => acc + ((x - m) / s) ** 4, 0);
  return ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * g
    - (3 * (n - 1) ** 2) / ((n - 2) * (n - 3)); // excess kurtosis
}

export function describe(arr) {
  const a = sortAsc(arr), n = a.length;
  if (!n) return null;
  const q1 = quantile(a, 0.25), q3 = quantile(a, 0.75), iqr = q3 - q1;
  const loFence = q1 - 1.5 * iqr, hiFence = q3 + 1.5 * iqr;
  const outliers = a.filter((x) => x < loFence || x > hiFence);
  const m = mean(a), sd = stdev(a);
  return {
    n, sum: sum(a), mean: m, median: median(a), mode: mode(a),
    min: a[0], max: a[n - 1], range: a[n - 1] - a[0],
    q1, q3, iqr, variance: variance(a), stdev: sd,
    sem: n > 1 ? sd / Math.sqrt(n) : NaN,
    cv: m !== 0 ? (sd / Math.abs(m)) * 100 : NaN,
    skewness: skewness(a), kurtosis: kurtosis(a),
    loFence, hiFence, outliers,
    whiskerLo: a.find((x) => x >= loFence) ?? a[0],
    whiskerHi: [...a].reverse().find((x) => x <= hiFence) ?? a[n - 1],
  };
}

export const zScores = (arr) => {
  const a = clean(arr), m = mean(a), s = stdev(a, false);
  return s ? a.map((x) => (x - m) / s) : a.map(() => 0);
};

export function histogram(arr, binsWanted = 0) {
  const a = sortAsc(arr), n = a.length;
  if (!n) return [];
  const min = a[0], max = a[n - 1];
  if (min === max) return [{ lo: min, hi: max, count: n, mid: min }];
  let k = binsWanted;
  if (!k) {
    // Freedman–Diaconis, jatuh ke Sturges bila IQR nol.
    const iqr = quantile(a, 0.75) - quantile(a, 0.25);
    const width = iqr > 0 ? (2 * iqr) / Math.cbrt(n) : 0;
    k = width > 0 ? Math.ceil((max - min) / width) : Math.ceil(Math.log2(n)) + 1;
    k = Math.min(30, Math.max(4, k));
  }
  const w = (max - min) / k;
  const bins = Array.from({ length: k }, (_, i) => ({
    lo: min + i * w, hi: min + (i + 1) * w, count: 0, mid: min + (i + 0.5) * w,
  }));
  for (const x of a) bins[Math.min(k - 1, Math.floor((x - min) / w))].count++;
  return bins;
}

// ---------- Fungsi distribusi (dari nol) ----------

// Lanczos log-gamma.
export function logGamma(x) {
  const c = [0.9999999999998099, 676.5203681218851, -1259.1392167224028,
    771.3234287776531, -176.6150291621406, 12.5073432786869,
    -0.1385710952657201, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < c.length; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

// Fungsi beta tak-lengkap teregulasi I_x(a,b) via pecahan berlanjut (Numerical Recipes).
function betaCf(a, b, x) {
  const MAXIT = 200, EPS = 3e-12, FPMIN = 1e-300;
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

export function regularizedBeta(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b)
    + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (bt * betaCf(a, b, x)) / a
    : 1 - (bt * betaCf(b, a, 1 - x)) / b;
}

// Fungsi gamma tak-lengkap bawah teregulasi P(a,x): deret / pecahan berlanjut.
export function regularizedGammaP(a, x) {
  if (x <= 0) return 0;
  if (x < a + 1) {
    let ap = a, term = 1 / a, total = term;
    for (let n = 0; n < 500; n++) {
      ap += 1; term *= x / ap; total += term;
      if (Math.abs(term) < Math.abs(total) * 1e-13) break;
    }
    return total * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  const FPMIN = 1e-300;
  let b = x + 1 - a, c = 1 / FPMIN, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < FPMIN) d = FPMIN;
    c = b + an / c; if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-13) break;
  }
  return 1 - Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

// CDF normal standar (aproksimasi erf Abramowitz–Stegun 7.1.26, |ε| < 1.5e-7).
export function normalCdf(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  const tail = Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI) * poly;
  return z >= 0 ? 1 - tail : tail;
}

export const normalPdf = (x, mu = 0, sigma = 1) =>
  Math.exp(-((x - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));

// Kuantil normal (Acklam) untuk interval kepercayaan z.
export function normalQuantile(p) {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285984469534e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const plow = 0.02425, phigh = 1 - plow;
  let q, r;
  if (p < plow) {
    q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > phigh) {
    q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5])
      / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  q = p - 0.5; r = q * q;
  let x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q
    / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  // Satu langkah Newton memakai CDF/pdf untuk akurasi ~1e-9.
  x -= (normalCdf(x) - p) / normalPdf(x);
  return x;
}

// CDF t Student lewat fungsi beta.
export function tCdf(t, df) {
  const x = df / (df + t * t);
  const ib = regularizedBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - ib / 2 : ib / 2;
}

export const chiSquareCdf = (x, df) => regularizedGammaP(df / 2, x / 2);

// CDF F lewat fungsi beta.
export const fCdf = (f, d1, d2) =>
  (f <= 0 ? 0 : regularizedBeta((d1 * f) / (d1 * f + d2), d1 / 2, d2 / 2));

// Kuantil t via bisection pada tCdf (cukup untuk interval kepercayaan).
export function tQuantile(p, df) {
  let lo = -100, hi = 100;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

const pTwoSidedT = (t, df) => 2 * (1 - tCdf(Math.abs(t), df));

// ---------- Korelasi & regresi ----------

function ranks(arr) {
  const idx = clean(arr).map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(idx.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1; // peringkat rata-rata untuk ties
    for (let k = i; k <= j; k++) out[idx[k][1]] = avg;
    i = j + 1;
  }
  return out;
}

export function pearson(xs, ys) {
  const x = clean(xs), y = clean(ys), n = Math.min(x.length, y.length);
  if (n < 3) return { r: NaN, n, p: NaN };
  const mx = mean(x.slice(0, n)), my = mean(y.slice(0, n));
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  const r = sxx && syy ? sxy / Math.sqrt(sxx * syy) : NaN;
  const t = Math.abs(r) >= 1 ? Infinity : r * Math.sqrt((n - 2) / (1 - r * r));
  return { r, n, t, p: Number.isFinite(t) ? pTwoSidedT(t, n - 2) : 0 };
}

export const spearman = (xs, ys) => {
  const n = Math.min(clean(xs).length, clean(ys).length);
  const res = pearson(ranks(clean(xs).slice(0, n)), ranks(clean(ys).slice(0, n)));
  return { rho: res.r, n: res.n, p: res.p };
};

export function linearRegression(xs, ys) {
  const x = clean(xs), y = clean(ys), n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const X = x.slice(0, n), Y = y.slice(0, n);
  const mx = mean(X), my = mean(Y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (X[i] - mx) * (Y[i] - my);
    sxx += (X[i] - mx) ** 2;
    syy += (Y[i] - my) ** 2;
  }
  if (!sxx) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  const residuals = Y.map((yi, i) => yi - (intercept + slope * X[i]));
  const sse = residuals.reduce((s, e) => s + e * e, 0);
  const r2 = syy ? 1 - sse / syy : NaN;
  const rmse = Math.sqrt(sse / (n - 2));
  const seSlope = rmse / Math.sqrt(sxx);
  const tSlope = seSlope ? slope / seSlope : NaN;
  return {
    n, slope, intercept, r2, adjR2: 1 - (1 - r2) * ((n - 1) / (n - 2)),
    rmse, seSlope, tSlope, pSlope: pTwoSidedT(tSlope, n - 2),
    residuals, predict: (xv) => intercept + slope * xv,
  };
}

// ---------- Uji hipotesis ----------

export function oneSampleT(arr, mu0 = 0) {
  const a = clean(arr), n = a.length;
  if (n < 2) return null;
  const m = mean(a), sd = stdev(a), sem = sd / Math.sqrt(n);
  const t = sem ? (m - mu0) / sem : NaN;
  const df = n - 1;
  const crit = tQuantile(0.975, df);
  return {
    n, mean: m, sd, mu0, t, df, p: pTwoSidedT(t, df),
    cohenD: sd ? (m - mu0) / sd : NaN,
    ci95: [m - crit * sem, m + crit * sem],
  };
}

// Uji t dua sampel independen (Welch — tidak mengasumsikan varians sama).
export function welchT(aArr, bArr) {
  const a = clean(aArr), b = clean(bArr);
  if (a.length < 2 || b.length < 2) return null;
  const ma = mean(a), mb = mean(b), va = variance(a), vb = variance(b);
  const se = Math.sqrt(va / a.length + vb / b.length);
  const t = se ? (ma - mb) / se : NaN;
  const df = (va / a.length + vb / b.length) ** 2
    / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
  const pooled = Math.sqrt(((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2));
  const crit = tQuantile(0.975, df);
  return {
    nA: a.length, nB: b.length, meanA: ma, meanB: mb, diff: ma - mb,
    t, df, p: pTwoSidedT(t, df),
    cohenD: pooled ? (ma - mb) / pooled : NaN,
    ci95: [(ma - mb) - crit * se, (ma - mb) + crit * se],
  };
}

export function pairedT(aArr, bArr) {
  const a = clean(aArr), b = clean(bArr), n = Math.min(a.length, b.length);
  if (n < 2) return null;
  const diffs = Array.from({ length: n }, (_, i) => a[i] - b[i]);
  const res = oneSampleT(diffs, 0);
  return { ...res, diffs };
}

// ANOVA satu arah untuk >= 2 grup.
export function anova(groups) {
  const gs = groups.map(clean).filter((g) => g.length >= 2);
  if (gs.length < 2) return null;
  const all = gs.flat(), grand = mean(all);
  const ssBetween = gs.reduce((s, g) => s + g.length * (mean(g) - grand) ** 2, 0);
  const ssWithin = gs.reduce((s, g) => s + g.reduce((acc, x) => acc + (x - mean(g)) ** 2, 0), 0);
  const dfB = gs.length - 1, dfW = all.length - gs.length;
  const msB = ssBetween / dfB, msW = ssWithin / dfW;
  const f = msW ? msB / msW : NaN;
  return {
    k: gs.length, n: all.length, ssBetween, ssWithin, dfB, dfW, msB, msW, f,
    p: 1 - fCdf(f, dfB, dfW),
    etaSquared: ssBetween / (ssBetween + ssWithin),
    groupMeans: gs.map(mean),
  };
}

// Uji chi-square independensi dari tabel kontingensi (array of array).
export function chiSquareIndependence(table) {
  const rows = table.map((r) => r.map(Number));
  const R = rows.length, C = rows[0]?.length || 0;
  if (R < 2 || C < 2) return null;
  const rowTot = rows.map((r) => sum(r));
  const colTot = Array.from({ length: C }, (_, j) => sum(rows.map((r) => r[j])));
  const total = sum(rowTot);
  if (!total) return null;
  let chi2 = 0;
  const expected = rows.map((r, i) => r.map((_, j) => (rowTot[i] * colTot[j]) / total));
  let minExpected = Infinity;
  rows.forEach((r, i) => r.forEach((o, j) => {
    const e = expected[i][j];
    minExpected = Math.min(minExpected, e);
    if (e > 0) chi2 += (o - e) ** 2 / e;
  }));
  const df = (R - 1) * (C - 1);
  return {
    chi2, df, p: 1 - chiSquareCdf(chi2, df), expected, total, minExpected,
    cramersV: Math.sqrt(chi2 / (total * Math.min(R - 1, C - 1))),
    lowExpected: minExpected < 5,
  };
}

// Interval kepercayaan rata-rata (t) dan proporsi (Wilson).
export function meanCI(arr, level = 0.95) {
  const a = clean(arr), n = a.length;
  if (n < 2) return null;
  const m = mean(a), sem = stdev(a) / Math.sqrt(n);
  const crit = tQuantile(1 - (1 - level) / 2, n - 1);
  return { mean: m, lo: m - crit * sem, hi: m + crit * sem, margin: crit * sem, level };
}

export function wilsonCI(successes, n, level = 0.95) {
  if (!n) return null;
  const z = normalQuantile(1 - (1 - level) / 2);
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { p, lo: Math.max(0, centre - margin), hi: Math.min(1, centre + margin), level };
}

// Ukuran sampel minimum untuk margin of error proporsi (populasi tak hingga / FPC).
export function sampleSizeForProportion(margin, level = 0.95, p = 0.5, population = 0) {
  const z = normalQuantile(1 - (1 - level) / 2);
  let n = (z * z * p * (1 - p)) / (margin * margin);
  if (population > 0) n = n / (1 + (n - 1) / population);
  return Math.ceil(n);
}

// Parsing teks bebas / CSV satu kolom: terima koma desimal Indonesia.
export function parseNumbers(text) {
  if (!text) return [];
  return String(text)
    .split(/[\s;]+/)
    .flatMap((tok) => {
      // "1,5" desimal koma; "1,2,3" daftar koma — bedakan dari jumlah koma.
      if (/^-?\d+,\d+$/.test(tok)) return [tok.replace(',', '.')];
      return tok.split(',');
    })
    .map((tok) => Number(tok.trim()))
    .filter((x) => Number.isFinite(x));
}

// CSV multi-kolom -> { headers, columns: Map nama -> angka[] }
export function parseCsv(text) {
  const lines = String(text || '').trim().split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return { headers: [], columns: {} };
  const delim = lines[0].includes(';') ? ';' : ',';
  const split = (l) => l.split(delim).map((s) => s.trim());
  const first = split(lines[0]);
  const hasHeader = first.some((c) => Number.isNaN(Number(c.replace(',', '.'))));
  const headers = hasHeader ? first : first.map((_, i) => `Kolom ${i + 1}`);
  const body = hasHeader ? lines.slice(1) : lines;
  const columns = {};
  headers.forEach((h) => { columns[h] = []; });
  for (const line of body) {
    const cells = split(line);
    headers.forEach((h, i) => {
      const v = Number(String(cells[i] ?? '').replace(',', '.'));
      if (Number.isFinite(v)) columns[h].push(v);
    });
  }
  return { headers, columns };
}

export function toCsv(headers, columns) {
  const maxLen = Math.max(0, ...headers.map((h) => (columns[h] || []).length));
  const rows = [headers.join(',')];
  for (let i = 0; i < maxLen; i++) {
    rows.push(headers.map((h) => columns[h]?.[i] ?? '').join(','));
  }
  return rows.join('\n');
}

// Interpretasi ukuran efek Cohen d / korelasi dalam Bahasa Indonesia.
export function effectLabel(d) {
  const a = Math.abs(d);
  if (!Number.isFinite(a)) return '-';
  if (a < 0.2) return 'sangat kecil';
  if (a < 0.5) return 'kecil';
  if (a < 0.8) return 'sedang';
  return 'besar';
}

export function correlationLabel(r) {
  const a = Math.abs(r);
  if (!Number.isFinite(a)) return '-';
  const strength = a < 0.1 ? 'hampir tidak ada' : a < 0.3 ? 'lemah'
    : a < 0.5 ? 'sedang' : a < 0.7 ? 'kuat' : 'sangat kuat';
  return `${strength} ${r >= 0 ? 'positif' : 'negatif'}`;
}
