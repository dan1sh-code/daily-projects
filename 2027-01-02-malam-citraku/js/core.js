/* CitraKu core — pengolahan citra digital grayscale murni (tanpa DOM).
   Citra = { w, h, data: Uint8ClampedArray } nilai 0..255 per piksel.
   Berjalan di browser (window.CitraCore) dan Node (module.exports) untuk test. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CitraCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;

  function makeImage(w, h, fill) {
    const data = new Uint8ClampedArray(w * h);
    if (fill) data.fill(fill);
    return { w, h, data };
  }
  function clone(img) { return { w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) }; }
  const idx = (img, x, y) => y * img.w + x;
  function px(img, x, y) { // tepi direplikasi (replicate border)
    x = clamp(x, 0, img.w - 1); y = clamp(y, 0, img.h - 1);
    return img.data[y * img.w + x];
  }

  /* ---------- konversi & statistik ---------- */
  function fromRGBA(rgba, w, h) { // luminansi BT.601
    const img = makeImage(w, h);
    for (let i = 0, j = 0; i < img.data.length; i++, j += 4)
      img.data[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
    return img;
  }
  function toRGBA(img) {
    const out = new Uint8ClampedArray(img.w * img.h * 4);
    for (let i = 0, j = 0; i < img.data.length; i++, j += 4) {
      out[j] = out[j + 1] = out[j + 2] = img.data[i]; out[j + 3] = 255;
    }
    return out;
  }
  function histogram(img) {
    const hist = new Array(256).fill(0);
    for (const v of img.data) hist[v]++;
    return hist;
  }
  function stats(img) {
    const hist = histogram(img), n = img.data.length;
    let sum = 0, min = 255, max = 0;
    for (let v = 0; v < 256; v++) { sum += v * hist[v]; if (hist[v]) { min = Math.min(min, v); max = Math.max(max, v); } }
    const mean = sum / n;
    let varSum = 0, entropy = 0, cum = 0, median = 0;
    for (let v = 0; v < 256; v++) {
      if (!hist[v]) continue;
      varSum += hist[v] * (v - mean) ** 2;
      const p = hist[v] / n; entropy -= p * Math.log2(p);
      cum += hist[v]; if (cum >= n / 2 && !median) median = v;
    }
    const variance = varSum / n;
    return { mean, variance, std: Math.sqrt(variance), min, max, median, entropy, hist };
  }
  function mse(a, b) {
    let s = 0; for (let i = 0; i < a.data.length; i++) s += (a.data[i] - b.data[i]) ** 2;
    return s / a.data.length;
  }
  function psnr(a, b) { const m = mse(a, b); return m === 0 ? Infinity : 10 * Math.log10(255 * 255 / m); }

  /* ---------- transformasi intensitas ---------- */
  function applyLUT(img, lut) {
    const out = clone(img);
    for (let i = 0; i < out.data.length; i++) out.data[i] = lut[img.data[i]];
    return out;
  }
  function equalizeLUT(hist) {
    const n = hist.reduce((a, b) => a + b, 0), lut = new Array(256);
    let cdf = 0, cdfMin = 0;
    for (let v = 0; v < 256; v++) { cdf += hist[v]; if (!cdfMin && cdf) cdfMin = cdf; }
    cdf = 0;
    for (let v = 0; v < 256; v++) {
      cdf += hist[v];
      lut[v] = n === cdfMin ? v : Math.round((cdf - cdfMin) / (n - cdfMin) * 255);
    }
    return lut;
  }
  const equalize = img => applyLUT(img, equalizeLUT(histogram(img)));
  const invert = img => applyLUT(img, Array.from({ length: 256 }, (_, v) => 255 - v));
  const gamma = (img, g) => applyLUT(img,
    Array.from({ length: 256 }, (_, v) => 255 * Math.pow(v / 255, g)));
  const brightnessContrast = (img, b, c) => applyLUT(img,
    Array.from({ length: 256 }, (_, v) => clamp((v - 128) * c + 128 + b, 0, 255)));
  function stretch(img) { // rentangkan min..max ke 0..255
    const { min, max } = stats(img);
    if (max === min) return clone(img);
    return applyLUT(img, Array.from({ length: 256 }, (_, v) => (v - min) * 255 / (max - min)));
  }

  /* CLAHE: equalisasi per-tile dengan clip histogram + interpolasi bilinear antar tile. */
  function clahe(img, tilesX = 4, tilesY = 4, clipLimit = 2.0) {
    const tw = Math.ceil(img.w / tilesX), th = Math.ceil(img.h / tilesY), luts = [];
    for (let ty = 0; ty < tilesY; ty++) {
      luts.push([]);
      for (let tx = 0; tx < tilesX; tx++) {
        const hist = new Array(256).fill(0); let count = 0;
        for (let y = ty * th; y < Math.min(img.h, (ty + 1) * th); y++)
          for (let x = tx * tw; x < Math.min(img.w, (tx + 1) * tw); x++) { hist[px(img, x, y)]++; count++; }
        const clip = Math.max(1, clipLimit * count / 256);
        let excess = 0;
        for (let v = 0; v < 256; v++) if (hist[v] > clip) { excess += hist[v] - clip; hist[v] = clip; }
        const add = excess / 256;
        for (let v = 0; v < 256; v++) hist[v] += add;
        luts[ty].push(equalizeLUT(hist.map(Math.round)));
      }
    }
    const out = makeImage(img.w, img.h);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const gx = clamp(x / tw - 0.5, 0, tilesX - 1), gy = clamp(y / th - 0.5, 0, tilesY - 1);
      const x0 = Math.floor(gx), y0 = Math.floor(gy);
      const x1 = Math.min(tilesX - 1, x0 + 1), y1 = Math.min(tilesY - 1, y0 + 1);
      const fx = gx - x0, fy = gy - y0, v = img.data[idx(img, x, y)];
      const top = luts[y0][x0][v] * (1 - fx) + luts[y0][x1][v] * fx;
      const bot = luts[y1][x0][v] * (1 - fx) + luts[y1][x1][v] * fx;
      out.data[idx(img, x, y)] = top * (1 - fy) + bot * fy;
    }
    return out;
  }

  /* ---------- threshold ---------- */
  function otsu(hist) { // ambang yang memaksimalkan variansi antar-kelas
    const total = hist.reduce((a, b) => a + b, 0);
    let sumAll = 0; for (let v = 0; v < 256; v++) sumAll += v * hist[v];
    let wB = 0, sumB = 0, best = -1, bestT = 0;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue;
      const wF = total - wB; if (!wF) break;
      sumB += t * hist[t];
      const mB = sumB / wB, mF = (sumAll - sumB) / wF;
      const between = wB * wF * (mB - mF) ** 2;
      if (between > best) { best = between; bestT = t; }
    }
    return bestT;
  }
  function threshold(img, t, invertBin = false) {
    const out = makeImage(img.w, img.h);
    for (let i = 0; i < img.data.length; i++) {
      const on = img.data[i] > t;
      out.data[i] = (on !== invertBin) ? 255 : 0;
    }
    return out;
  }
  function integralImage(img) {
    const W = img.w + 1, S = new Float64Array(W * (img.h + 1));
    for (let y = 0; y < img.h; y++) {
      let row = 0;
      for (let x = 0; x < img.w; x++) {
        row += img.data[y * img.w + x];
        S[(y + 1) * W + x + 1] = S[y * W + x + 1] + row;
      }
    }
    return { S, W };
  }
  function boxSum({ S, W }, x0, y0, x1, y1) { // inklusif, sudah di-clamp pemanggil
    return S[(y1 + 1) * W + x1 + 1] - S[y0 * W + x1 + 1] - S[(y1 + 1) * W + x0] + S[y0 * W + x0];
  }
  function adaptiveThreshold(img, radius = 8, C = 7) {
    const ii = integralImage(img), out = makeImage(img.w, img.h);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      const x0 = Math.max(0, x - radius), x1 = Math.min(img.w - 1, x + radius);
      const y0 = Math.max(0, y - radius), y1 = Math.min(img.h - 1, y + radius);
      const mean = boxSum(ii, x0, y0, x1, y1) / ((x1 - x0 + 1) * (y1 - y0 + 1));
      out.data[idx(img, x, y)] = img.data[idx(img, x, y)] > mean - C ? 255 : 0;
    }
    return out;
  }

  /* ---------- konvolusi & filter ---------- */
  function convolve(img, kernel, divisor, offset = 0) {
    const k = Math.sqrt(kernel.length) | 0, r = (k - 1) / 2;
    const div = divisor ?? (kernel.reduce((a, b) => a + b, 0) || 1);
    const out = makeImage(img.w, img.h);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      let s = 0;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++)
        s += kernel[(j + r) * k + (i + r)] * px(img, x + i, y + j);
      out.data[idx(img, x, y)] = s / div + offset;
    }
    return out;
  }
  const KERNELS = {
    identitas: [0,0,0, 0,1,0, 0,0,0],
    blur: [1,1,1, 1,1,1, 1,1,1],
    gaussian: [1,2,1, 2,4,2, 1,2,1],
    tajam: [0,-1,0, -1,5,-1, 0,-1,0],
    laplacian: [0,1,0, 1,-4,1, 0,1,0],
    emboss: [-2,-1,0, -1,1,1, 0,1,2],
    sobelX: [-1,0,1, -2,0,2, -1,0,1],
    sobelY: [-1,-2,-1, 0,0,0, 1,2,1],
  };
  function gaussianKernel(sigma, size) {
    size = size || (Math.ceil(sigma * 3) * 2 + 1);
    const r = (size - 1) / 2, k = [];
    let sum = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const v = Math.exp(-(i * i + j * j) / (2 * sigma * sigma)); k.push(v); sum += v;
    }
    return k.map(v => v / sum);
  }
  const gaussianBlur = (img, sigma = 1.4) => convolve(img, gaussianKernel(sigma), 1);
  function sobel(img) { // magnitudo gradien + arah dominan per piksel
    const gx = convolve(img, KERNELS.sobelX, 1), gy = convolve(img, KERNELS.sobelY, 1);
    // convolve meng-clamp ke 0..255, jadi hitung ulang mentah untuk magnitudo yang benar:
    const out = makeImage(img.w, img.h), dir = new Float32Array(img.data.length);
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      let sx = 0, sy = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const v = px(img, x + i, y + j);
        sx += KERNELS.sobelX[(j + 1) * 3 + i + 1] * v;
        sy += KERNELS.sobelY[(j + 1) * 3 + i + 1] * v;
      }
      const id = idx(img, x, y);
      out.data[id] = Math.hypot(sx, sy);
      dir[id] = Math.atan2(sy, sx);
    }
    return { magnitude: out, direction: dir, gx, gy };
  }
  function rankFilter(img, size, pick) { // pick(sortedArray) -> nilai
    const r = (size - 1) / 2, out = makeImage(img.w, img.h), win = [];
    for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
      win.length = 0;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) win.push(px(img, x + i, y + j));
      win.sort((a, b) => a - b);
      out.data[idx(img, x, y)] = pick(win);
    }
    return out;
  }
  const medianFilter = (img, size = 3) => rankFilter(img, size, w => w[(w.length - 1) >> 1]);
  const minFilter = (img, size = 3) => rankFilter(img, size, w => w[0]);
  const maxFilter = (img, size = 3) => rankFilter(img, size, w => w[w.length - 1]);

  /* ---------- morfologi biner (foreground = 255) ---------- */
  function erode(img, size = 3) { return minFilter(threshold(img, 127), size); }
  function dilate(img, size = 3) { return maxFilter(threshold(img, 127), size); }
  const opening = (img, size = 3) => dilate(erode(img, size), size);
  const closing = (img, size = 3) => erode(dilate(img, size), size);
  function morphGradient(img, size = 3) {
    const d = dilate(img, size), e = erode(img, size), out = makeImage(img.w, img.h);
    for (let i = 0; i < out.data.length; i++) out.data[i] = d.data[i] - e.data[i];
    return out;
  }

  /* ---------- pelabelan komponen terhubung (union-find dua lintasan) ---------- */
  function labelComponents(img, connectivity = 8) {
    const { w, h } = img, labels = new Int32Array(w * h), parent = [0];
    const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
    const neigh = connectivity === 8 ? [[-1,0],[0,-1],[-1,-1],[1,-1]] : [[-1,0],[0,-1]];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (img.data[y * w + x] < 128) continue;
      const seen = [];
      for (const [dx, dy] of neigh) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && labels[ny * w + nx]) seen.push(labels[ny * w + nx]);
      }
      if (!seen.length) { parent.push(parent.length); labels[y * w + x] = parent.length - 1; }
      else { labels[y * w + x] = Math.min(...seen); seen.forEach(l => union(l, labels[y * w + x])); }
    }
    const remap = new Map(), comps = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const l = labels[y * w + x]; if (!l) continue;
      const root = find(l);
      if (!remap.has(root)) {
        remap.set(root, comps.length + 1);
        comps.push({ id: comps.length + 1, area: 0, minX: x, maxX: x, minY: y, maxY: y, sumX: 0, sumY: 0 });
      }
      const c = comps[remap.get(root) - 1];
      labels[y * w + x] = c.id; c.area++; c.sumX += x; c.sumY += y;
      c.minX = Math.min(c.minX, x); c.maxX = Math.max(c.maxX, x);
      c.minY = Math.min(c.minY, y); c.maxY = Math.max(c.maxY, y);
    }
    comps.forEach(c => { c.centroid = { x: c.sumX / c.area, y: c.sumY / c.area }; delete c.sumX; delete c.sumY; });
    comps.sort((a, b) => b.area - a.area);
    return { labels, count: comps.length, components: comps };
  }
  function colorizeLabels(lab, w, h) { // label -> RGBA pseudo-warna deterministik
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0, j = 0; i < lab.labels.length; i++, j += 4) {
      const l = lab.labels[i];
      if (!l) { out[j + 3] = 255; continue; }
      const hue = (l * 137.508) % 360, c = 0.75, x = c * (1 - Math.abs((hue / 60) % 2 - 1));
      const rgb = hue < 60 ? [c,x,0] : hue < 120 ? [x,c,0] : hue < 180 ? [0,c,x]
        : hue < 240 ? [0,x,c] : hue < 300 ? [x,0,c] : [c,0,x];
      out[j] = (rgb[0] + 0.2) * 255; out[j + 1] = (rgb[1] + 0.2) * 255; out[j + 2] = (rgb[2] + 0.2) * 255; out[j + 3] = 255;
    }
    return out;
  }

  /* ---------- noise deterministik (seeded) ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function saltPepper(img, amount = 0.05, seed = 42) {
    const rnd = mulberry32(seed), out = clone(img);
    for (let i = 0; i < out.data.length; i++) {
      const r = rnd();
      if (r < amount / 2) out.data[i] = 0; else if (r < amount) out.data[i] = 255;
    }
    return out;
  }
  function gaussianNoise(img, sigma = 18, seed = 42) {
    const rnd = mulberry32(seed), out = clone(img);
    for (let i = 0; i < out.data.length; i++) { // Box-Muller
      const u = Math.max(rnd(), 1e-9), v = rnd();
      out.data[i] = img.data[i] + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }
    return out;
  }

  /* ---------- pola uji ---------- */
  function pattern(name, w = 320, h = 240) {
    const img = makeImage(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0;
      if (name === 'gradien') v = (x / w * 0.7 + y / h * 0.3) * 255;
      else if (name === 'lingkaran') {
        const d = Math.hypot(x - w / 2, y - h / 2);
        v = 40 + 180 * Math.exp(-(((d % 46) - 23) ** 2) / 90);
      } else if (name === 'papan') v = ((x >> 4) + (y >> 4)) % 2 ? 225 : 35;
      else if (name === 'objek') { // latar gelap + beberapa objek terang untuk segmentasi
        v = 28 + 22 * Math.sin(x / 37) * Math.cos(y / 29);
        const shapes = [[70,60,34],[180,90,48],[265,55,26],[120,175,40],[240,180,55],[300,140,18]];
        for (const [cx, cy, r] of shapes) if (Math.hypot(x - cx * w / 320, y - cy * h / 240) < r * w / 320) v = 205;
        if (x > w * 0.42 && x < w * 0.55 && y > h * 0.62 && y < h * 0.9) v = 190;
      } else if (name === 'dokumen') { // baris teks semu di atas kertas dengan pencahayaan miring
        v = 118 + 112 * (x / w); // kertas 118..230
        const row = Math.floor(y / 22), inRow = y % 22 > 6 && y % 22 < 15;
        if (inRow && x > 24 && x < w - 24 - (row % 3) * 40 && (x % 9) < 6) v = 68 + 92 * (x / w); // tinta 68..160: tumpang tindih global
      }
      img.data[y * w + x] = v;
    }
    return img;
  }

  /* ---------- pipeline ---------- */
  const OPS = {
    equalize: { label: 'Equalisasi histogram', run: img => equalize(img) },
    clahe: { label: 'CLAHE', run: (img, p) => clahe(img, 4, 4, p.clip ?? 2) },
    stretch: { label: 'Rentang kontras', run: img => stretch(img) },
    invert: { label: 'Inversi', run: img => invert(img) },
    gamma: { label: 'Koreksi gamma', run: (img, p) => gamma(img, p.g ?? 0.6) },
    blur: { label: 'Blur Gaussian', run: (img, p) => gaussianBlur(img, p.sigma ?? 1.4) },
    median: { label: 'Filter median', run: (img, p) => medianFilter(img, p.size ?? 3) },
    tajam: { label: 'Penajaman', run: img => convolve(img, KERNELS.tajam, 1) },
    sobel: { label: 'Tepi Sobel', run: img => sobel(img).magnitude },
    laplacian: { label: 'Laplacian', run: img => convolve(img, KERNELS.laplacian, 1, 128) },
    emboss: { label: 'Emboss', run: img => convolve(img, KERNELS.emboss, 1, 128) },
    otsu: { label: 'Threshold Otsu', run: img => threshold(img, otsu(histogram(img))) },
    threshold: { label: 'Threshold manual', run: (img, p) => threshold(img, p.t ?? 128) },
    adaptif: { label: 'Threshold adaptif', run: (img, p) => adaptiveThreshold(img, p.radius ?? 10, p.C ?? 7) },
    erosi: { label: 'Erosi', run: (img, p) => erode(img, p.size ?? 3) },
    dilasi: { label: 'Dilasi', run: (img, p) => dilate(img, p.size ?? 3) },
    opening: { label: 'Opening', run: (img, p) => opening(img, p.size ?? 3) },
    closing: { label: 'Closing', run: (img, p) => closing(img, p.size ?? 3) },
    gradienMorf: { label: 'Gradien morfologi', run: (img, p) => morphGradient(img, p.size ?? 3) },
    saltPepper: { label: 'Noise salt & pepper', run: (img, p) => saltPepper(img, p.amount ?? 0.06, p.seed ?? 42) },
    noiseGaussian: { label: 'Noise Gaussian', run: (img, p) => gaussianNoise(img, p.sigma ?? 18, p.seed ?? 42) },
  };
  function applyPipeline(img, steps) {
    let cur = img;
    for (const s of steps) {
      const op = OPS[s.op];
      if (!op) throw new Error('Operasi tidak dikenal: ' + s.op);
      cur = op.run(cur, s.params || {});
    }
    return cur;
  }

  return { makeImage, clone, fromRGBA, toRGBA, histogram, stats, mse, psnr,
    applyLUT, equalizeLUT, equalize, clahe, invert, gamma, brightnessContrast, stretch,
    otsu, threshold, integralImage, adaptiveThreshold, convolve, KERNELS, gaussianKernel,
    gaussianBlur, sobel, medianFilter, minFilter, maxFilter, erode, dilate, opening, closing,
    morphGradient, labelComponents, colorizeLabels, mulberry32, saltPepper, gaussianNoise,
    pattern, OPS, applyPipeline };
});
