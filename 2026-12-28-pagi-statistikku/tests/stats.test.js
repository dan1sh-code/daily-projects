import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mean, median, quantile, variance, stdev, describe, histogram, zScores,
  normalCdf, normalQuantile, tCdf, tQuantile, chiSquareCdf, fCdf,
  pearson, spearman, linearRegression, oneSampleT, welchT, pairedT,
  anova, chiSquareIndependence, meanCI, wilsonCI, sampleSizeForProportion,
  parseNumbers, parseCsv, toCsv, skewness,
} from '../js/stats.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} !≈ ${b}`);

test('deskriptif dasar dataset buku teks [2,4,4,4,5,5,7,9]', () => {
  const d = describe([2, 4, 4, 4, 5, 5, 7, 9]);
  near(d.mean, 5); near(d.median, 4.5);
  assert.deepEqual(d.mode.values, [4]);
  near(d.variance, 32 / 7); near(d.stdev, Math.sqrt(32 / 7));
  near(d.q1, 4); near(d.q3, 5.5); near(d.iqr, 1.5);
  assert.deepEqual(d.outliers, [9]); // pagar atas 7,75
  near(d.whiskerHi, 7);
});

test('kuantil interpolasi linear & median genap', () => {
  near(quantile([1, 2, 3, 4], 0.25), 1.75);
  near(median([1, 2, 3, 4]), 2.5);
  near(quantile([10], 0.9), 10);
});

test('varians sampel vs populasi', () => {
  near(variance([2, 4, 6], true), 4);
  near(variance([2, 4, 6], false), 8 / 3);
  near(stdev([2, 4, 6]), 2);
});

test('dataset kosong ditangani', () => {
  assert.equal(describe([]), null);
  assert.ok(Number.isNaN(mean([])));
  assert.deepEqual(histogram([]), []);
});

test('skewness simetris nol, miring kanan positif', () => {
  near(skewness([1, 2, 3, 4, 5]), 0, 1e-9);
  assert.ok(skewness([1, 1, 1, 2, 10]) > 1);
});

test('histogram: total bin = n, bin eksplisit dihormati', () => {
  const data = Array.from({ length: 100 }, (_, i) => i);
  const auto = histogram(data);
  assert.equal(auto.reduce((s, b) => s + b.count, 0), 100);
  assert.equal(histogram(data, 5).length, 5);
  assert.equal(histogram([7, 7, 7]).length, 1);
});

test('z-score populasi berata-rata 0 dan sd 1', () => {
  const z = zScores([3, 5, 7, 9, 11]);
  near(mean(z), 0, 1e-9);
  near(stdev(z, false), 1, 1e-9);
});

test('CDF normal cocok tabel baku', () => {
  near(normalCdf(0), 0.5, 1e-6);
  near(normalCdf(1.96), 0.975, 1e-4);
  near(normalCdf(-1), 0.158655, 1e-4);
  near(normalQuantile(0.975), 1.959964, 1e-4);
  near(normalQuantile(0.5), 0, 1e-6);
});

test('CDF t cocok tabel baku', () => {
  near(tCdf(2.306, 8), 0.975, 1e-4);   // t kritis df=8
  near(tCdf(2.228, 10), 0.975, 1e-4);  // df=10
  near(tCdf(0, 5), 0.5, 1e-9);
  near(tQuantile(0.975, 10), 2.228, 1e-3);
});

test('CDF chi-square & F cocok tabel baku', () => {
  near(chiSquareCdf(3.841, 1), 0.95, 1e-3);
  near(chiSquareCdf(5.991, 2), 0.95, 1e-3);
  near(fCdf(4.9646, 1, 10), 0.95, 1e-3);
  near(fCdf(3.8853, 2, 12), 0.95, 1e-3);
});

test('Pearson: linear sempurna r=1, contoh hitung tangan', () => {
  near(pearson([1, 2, 3, 4], [2, 4, 6, 8]).r, 1, 1e-9);
  const r = pearson([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
  near(r.r, 0.7746, 1e-3);
  assert.ok(r.p > 0.05 && r.p < 0.2);
});

test('Spearman menangani ties dengan peringkat rata-rata', () => {
  near(spearman([1, 2, 3, 4], [10, 20, 30, 40]).rho, 1, 1e-9);
  // monotonic tapi tidak linear -> rho tetap 1, Pearson < 1
  near(spearman([1, 2, 3, 4, 5], [1, 4, 9, 16, 25]).rho, 1, 1e-9);
  assert.ok(pearson([1, 2, 3, 4, 5], [1, 4, 9, 16, 25]).r < 0.99);
});

test('regresi linear: slope, intercept, R², prediksi', () => {
  const reg = linearRegression([1, 2, 3, 4], [2, 4, 5, 8]);
  near(reg.slope, 1.9, 1e-9);
  near(reg.intercept, 0, 1e-9);
  near(reg.r2, 0.9627, 1e-3);
  near(reg.predict(10), 19, 1e-9);
  assert.ok(reg.pSlope < 0.05);
});

test('uji t satu sampel', () => {
  const r = oneSampleT([5, 6, 7, 8, 9], 5);
  near(r.mean, 7);
  near(r.t, 2 / (Math.sqrt(2.5) / Math.sqrt(5)), 1e-9);
  assert.equal(r.df, 4);
  assert.ok(r.p < 0.05);
  assert.ok(r.ci95[0] < 7 && r.ci95[1] > 7);
});

test('uji t Welch dua sampel', () => {
  const r = welchT([5, 6, 7, 8], [2, 3, 4, 5]);
  near(r.diff, 3);
  near(r.df, 6, 1e-6); // varians sama -> df Welch = 6
  near(r.p, 0.0167, 1e-3);
  assert.ok(r.cohenD > 2);
});

test('uji t berpasangan = t satu sampel pada selisih', () => {
  const r = pairedT([10, 12, 14, 16], [8, 10, 11, 13]);
  near(r.mean, 2.5);
  assert.equal(r.n, 4);
  assert.ok(r.p < 0.05);
});

test('ANOVA: F dan eta² contoh eksak', () => {
  const r = anova([[1, 2, 3], [4, 5, 6], [7, 8, 9]]);
  near(r.ssBetween, 54); near(r.ssWithin, 6);
  near(r.f, 27); near(r.etaSquared, 0.9);
  near(r.p, 0.001, 1e-4);
});

test('chi-square independensi 2×2', () => {
  const r = chiSquareIndependence([[10, 20], [20, 10]]);
  near(r.chi2, 20 / 3, 1e-9);
  assert.equal(r.df, 1);
  near(r.p, 0.0098, 1e-3);
  near(r.cramersV, 1 / 3, 1e-6);
  assert.equal(r.lowExpected, false);
  assert.equal(chiSquareIndependence([[1, 2], [3, 40]]).lowExpected, true);
});

test('interval kepercayaan rata-rata & Wilson', () => {
  const ci = meanCI([10, 12, 14, 16, 18]);
  near(ci.mean, 14);
  assert.ok(ci.lo < 14 && ci.hi > 14);
  const w = wilsonCI(50, 100);
  near(w.p, 0.5);
  near(w.lo, 0.4038, 1e-3); near(w.hi, 0.5962, 1e-3);
  // Wilson tidak pernah keluar [0,1] walau p ekstrem
  assert.ok(wilsonCI(0, 10).lo >= 0 && wilsonCI(10, 10).hi <= 1);
});

test('ukuran sampel survei: margin 5% -> 385, FPC mengecilkan', () => {
  assert.equal(sampleSizeForProportion(0.05), 385);
  assert.ok(sampleSizeForProportion(0.05, 0.95, 0.5, 1000) < 385);
  assert.equal(sampleSizeForProportion(0.05, 0.95, 0.5, 1000), 278);
});

test('parsing angka: desimal koma, pemisah campuran, sampah dibuang', () => {
  assert.deepEqual(parseNumbers('1,5 2; 3\n4,5'), [1.5, 2, 3, 4.5]);
  assert.deepEqual(parseNumbers('1,2,3'), [1, 2, 3]);
  assert.deepEqual(parseNumbers('abc 5 xyz'), [5]);
  assert.deepEqual(parseNumbers(''), []);
});

test('CSV: header, titik-koma, desimal koma, round-trip', () => {
  const { headers, columns } = parseCsv('a;b\n1,5;2\n3;4,5');
  assert.deepEqual(headers, ['a', 'b']);
  assert.deepEqual(columns.a, [1.5, 3]);
  assert.deepEqual(columns.b, [2, 4.5]);
  const noHeader = parseCsv('1,2\n3,4');
  assert.deepEqual(noHeader.columns['Kolom 1'], [1, 3]);
  const csv = toCsv(['x', 'y'], { x: [1, 2], y: [3] });
  assert.equal(csv, 'x,y\n1,3\n2,');
});
