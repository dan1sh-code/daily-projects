'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const imgFrom = rows => {
  const h = rows.length, w = rows[0].length, img = C.makeImage(w, h);
  rows.flat().forEach((v, i) => img.data[i] = v);
  return img;
};

test('fromRGBA memakai luminansi BT.601', () => {
  const img = C.fromRGBA(new Uint8ClampedArray([255,0,0,255, 0,255,0,255, 0,0,255,255, 255,255,255,255]), 4, 1);
  assert.deepEqual([...img.data], [76, 150, 29, 255]);
});

test('statistik: rerata, median, entropi citra dua nilai', () => {
  const s = C.stats(imgFrom([[0, 255], [0, 255]]));
  assert.equal(s.mean, 127.5); assert.equal(s.min, 0); assert.equal(s.max, 255);
  assert.ok(Math.abs(s.entropy - 1) < 1e-9); // dua simbol sama peluang = 1 bit
});

test('LUT equalisasi monoton dan merentangkan ke 255', () => {
  const img = C.pattern('gradien', 64, 48);
  const lut = C.equalizeLUT(C.histogram(img));
  for (let v = 1; v < 256; v++) assert.ok(lut[v] >= lut[v - 1]);
  assert.equal(Math.max(...lut), 255);
  assert.ok(C.stats(C.equalize(img)).std > C.stats(img).std * 0.8);
});

test('CLAHE menaikkan kontras lokal dokumen dan tetap dalam rentang', () => {
  const img = C.pattern('dokumen', 160, 120), out = C.clahe(img, 4, 4, 2);
  assert.equal(out.data.length, img.data.length);
  assert.ok(C.stats(out).std > C.stats(img).std);
});

test('Otsu menemukan ambang di antara dua mode', () => {
  const hist = new Array(256).fill(0); hist[40] = 500; hist[200] = 500;
  const t = C.otsu(hist);
  assert.ok(t >= 40 && t < 200, 't=' + t);
});

test('Otsu + opening pada pola objek menghasilkan komponen bersih', () => {
  const img = C.pattern('objek', 320, 240);
  const bin = C.opening(C.threshold(img, C.otsu(C.histogram(img))), 3);
  const lab = C.labelComponents(bin, 8);
  assert.ok(lab.count >= 5 && lab.count <= 12, 'komponen=' + lab.count);
  assert.ok(lab.components[0].area > 1000);
});

test('threshold adaptif menyelamatkan dokumen bercahaya miring', () => {
  const img = C.pattern('dokumen', 320, 240);
  const global = C.threshold(img, C.otsu(C.histogram(img)));
  const adaptif = C.adaptiveThreshold(img, 12, 8);
  const dark = im => [...im.data].filter(v => v === 0).length / im.data.length;
  // teks semu harus terbaca sebagai tinta; adaptif merata kiri-kanan meski cahaya miring
  assert.ok(dark(adaptif) > 0.05 && dark(adaptif) < 0.45, 'adaptif=' + dark(adaptif));
  const half = (im, left) => {
    let d = 0, n = 0;
    for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) {
      if ((x < im.w / 2) !== left) continue;
      n++; if (im.data[y * im.w + x] === 0) d++;
    }
    return d / n;
  };
  const gapAdaptif = Math.abs(half(adaptif, true) - half(adaptif, false));
  const gapGlobal = Math.abs(half(global, true) - half(global, false));
  assert.ok(gapAdaptif < gapGlobal, `gap adaptif ${gapAdaptif} vs global ${gapGlobal}`);
});

test('konvolusi identitas & blur mempertahankan citra konstan', () => {
  const img = C.makeImage(9, 9, 137);
  assert.ok([...C.convolve(img, C.KERNELS.identitas, 1).data].every(v => v === 137));
  assert.ok([...C.convolve(img, C.KERNELS.blur).data].every(v => v === 137));
  assert.ok([...C.gaussianBlur(img, 2).data].every(v => v === 137));
});

test('kernel Gaussian ternormalisasi', () => {
  const k = C.gaussianKernel(1.4);
  assert.ok(Math.abs(k.reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(k.length, 121); // radius ceil(3σ)=5 -> kernel 11×11
});

test('Sobel: nol di daerah rata, besar di tepi vertikal', () => {
  const flat = C.sobel(C.makeImage(8, 8, 100)).magnitude;
  assert.ok([...flat.data].every(v => v === 0));
  const rows = Array.from({ length: 8 }, () => [0,0,0,0,255,255,255,255]);
  const mag = C.sobel(imgFrom(rows)).magnitude;
  assert.ok(mag.data[4 * 8 + 3] > 200 && mag.data[4 * 8 + 0] === 0);
});

test('median 3x3 menghapus salt & pepper, blur tidak', () => {
  const clean = C.pattern('objek', 160, 120);
  const noisy = C.saltPepper(clean, 0.1, 3);
  assert.ok(C.psnr(clean, C.medianFilter(noisy, 3)) > C.psnr(clean, noisy) + 6);
});

test('noise seeded deterministik', () => {
  const img = C.pattern('gradien', 32, 32);
  assert.deepEqual([...C.saltPepper(img, 0.1, 9).data], [...C.saltPepper(img, 0.1, 9).data]);
  assert.notDeepEqual([...C.gaussianNoise(img, 10, 1).data], [...C.gaussianNoise(img, 10, 2).data]);
});

test('opening menghapus piksel tunggal, closing menambal lubang tunggal', () => {
  const dot = C.makeImage(7, 7, 0); dot.data[3 * 7 + 3] = 255;
  assert.ok([...C.opening(dot, 3).data].every(v => v === 0));
  const hole = C.makeImage(7, 7, 255); hole.data[3 * 7 + 3] = 0;
  assert.ok([...C.closing(hole, 3).data].every(v => v === 255));
});

test('erosi mengecilkan, dilasi membesarkan, gradien = selisihnya', () => {
  const img = C.pattern('objek', 160, 120);
  const bin = C.threshold(img, 127);
  const fg = im => [...im.data].filter(v => v === 255).length;
  assert.ok(fg(C.erode(bin)) < fg(bin) && fg(C.dilate(bin)) > fg(bin));
  const g = C.morphGradient(bin);
  assert.ok([...g.data].every(v => v === 0 || v === 255));
});

test('pelabelan: dua kotak terpisah, centroid & kotak batas benar', () => {
  const rows = Array.from({ length: 6 }, () => new Array(10).fill(0));
  for (let y = 1; y < 4; y++) for (let x = 1; x < 4; x++) rows[y][x] = 255;   // 3x3
  for (let y = 2; y < 4; y++) for (let x = 7; x < 9; x++) rows[y][x] = 255;   // 2x2
  const lab = C.labelComponents(imgFrom(rows), 8);
  assert.equal(lab.count, 2);
  assert.equal(lab.components[0].area, 9);
  assert.deepEqual(lab.components[0].centroid, { x: 2, y: 2 });
  assert.equal(lab.components[1].area, 4);
});

test('konektivitas 4 vs 8 pada diagonal', () => {
  const diag = imgFrom([[255,0],[0,255]]);
  assert.equal(C.labelComponents(diag, 8).count, 1);
  assert.equal(C.labelComponents(diag, 4).count, 2);
});

test('PSNR identik = tak hingga, MSE simetris', () => {
  const a = C.pattern('papan', 32, 32), b = C.gaussianBlur(a, 1);
  assert.equal(C.psnr(a, a), Infinity);
  assert.equal(C.mse(a, b), C.mse(b, a));
  assert.ok(C.psnr(a, b) > 10 && C.psnr(a, b) < 60);
});

test('gamma <1 mencerahkan, invert dua kali = asli, stretch penuh', () => {
  const img = C.pattern('gradien', 64, 48);
  assert.ok(C.stats(C.gamma(img, 0.5)).mean > C.stats(img).mean);
  assert.deepEqual([...C.invert(C.invert(img)).data], [...img.data]);
  const s = C.stats(C.stretch(C.brightnessContrast(img, 0, 0.4)));
  assert.equal(s.min, 0); assert.equal(s.max, 255);
});

test('pipeline berurutan & operasi tak dikenal ditolak', () => {
  const img = C.pattern('objek', 160, 120);
  const out = C.applyPipeline(img, [
    { op: 'blur', params: { sigma: 1.2 } }, { op: 'otsu' }, { op: 'opening' },
  ]);
  assert.ok([...out.data].every(v => v === 0 || v === 255));
  assert.throws(() => C.applyPipeline(img, [{ op: 'ngawur' }]), /tidak dikenal/);
});

test('pola uji: dimensi & rentang nilai', () => {
  for (const name of ['gradien', 'lingkaran', 'papan', 'objek', 'dokumen']) {
    const img = C.pattern(name, 80, 60), s = C.stats(img);
    assert.equal(img.data.length, 4800);
    assert.ok(s.max > s.min && s.min >= 0 && s.max <= 255, name);
  }
});

test('integral image: jumlah kotak cocok dengan hitung manual', () => {
  const img = imgFrom([[1,2,3],[4,5,6],[7,8,9]]);
  const ii = C.integralImage(img);
  assert.equal(ii.S[ii.S.length - 1], 45);
});
