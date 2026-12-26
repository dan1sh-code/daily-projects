/*
 * SinyalKu — inti pengolahan sinyal digital (DSP), tanpa dependensi.
 * FFT radix-2 Cooley–Tukey iteratif, jendela, deteksi puncak dengan
 * interpolasi parabolik, THD, filter FIR windowed-sinc, biquad RBJ,
 * spektrogram STFT, CSV, dan encoder WAV PCM 16-bit.
 * Berjalan di browser (window.SinyalKu) dan Node (module.exports) untuk test.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SinyalKu = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TYPES = ['sine', 'mix', 'square', 'sawtooth', 'triangle', 'noise', 'chirp', 'am', 'fm'];
  const WINDOWS = ['rect', 'hann', 'hamming', 'blackman'];
  const FILTERS = ['none', 'fir-lowpass', 'fir-highpass', 'biquad-lowpass', 'biquad-highpass', 'biquad-bandpass', 'moving-average'];

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }

  const DEFAULT_CFG = {
    type: 'mix', sampleRate: 8000, duration: 0.25,
    freq: 440, freq2: 880, amplitude: 0.7, amplitude2: 0.35,
    noiseLevel: 0.03, seed: 42, phaseDeg: 0,
  };

  function sanitizeCfg(input) {
    const c = Object.assign({}, DEFAULT_CFG, input || {});
    if (!TYPES.includes(c.type)) c.type = 'sine';
    c.sampleRate = clamp(Math.round(isNum(c.sampleRate) ? c.sampleRate : 8000), 1000, 96000);
    c.duration = clamp(isNum(c.duration) ? c.duration : 0.25, 0.01, 2);
    c.freq = clamp(isNum(c.freq) ? c.freq : 440, 1, 40000);
    c.freq2 = clamp(isNum(c.freq2) ? c.freq2 : 880, 1, 40000);
    c.amplitude = clamp(isNum(c.amplitude) ? c.amplitude : 0.7, 0, 1.5);
    c.amplitude2 = clamp(isNum(c.amplitude2) ? c.amplitude2 : 0.35, 0, 1.5);
    c.noiseLevel = clamp(isNum(c.noiseLevel) ? c.noiseLevel : 0, 0, 1);
    c.seed = Math.round(isNum(c.seed) ? c.seed : 42);
    c.phaseDeg = clamp(isNum(c.phaseDeg) ? c.phaseDeg : 0, -360, 360);
    return c;
  }

  /** Hasilkan sampel sinyal sesuai konfigurasi. Frekuensi di atas Nyquist
   *  sengaja dibiarkan ter-alias persis seperti ADC sungguhan. */
  function generateSignal(input) {
    const c = sanitizeCfg(input);
    const n = Math.max(16, Math.round(c.sampleRate * c.duration));
    const rand = mulberry32(c.seed);
    const phase = (c.phaseDeg * Math.PI) / 180;
    const out = new Array(n);
    // fase chirp/FM/AM diakumulasi supaya frekuensi sesaatnya benar
    let ph = phase, phMod = 0;
    const f0 = c.freq, f1 = c.freq2;
    for (let i = 0; i < n; i++) {
      const t = i / c.sampleRate;
      let v = 0;
      switch (c.type) {
        case 'sine':
          v = c.amplitude * Math.sin(2 * Math.PI * c.freq * t + phase);
          break;
        case 'mix':
          v = c.amplitude * Math.sin(2 * Math.PI * c.freq * t + phase)
            + c.amplitude2 * Math.sin(2 * Math.PI * c.freq2 * t);
          break;
        case 'square': {
          const s = Math.sin(2 * Math.PI * c.freq * t + phase);
          v = c.amplitude * (s >= 0 ? 1 : -1);
          break;
        }
        case 'sawtooth': {
          const x = (c.freq * t + c.phaseDeg / 360) % 1;
          v = c.amplitude * (2 * (x < 0 ? x + 1 : x) - 1);
          break;
        }
        case 'triangle': {
          const x = ((c.freq * t + c.phaseDeg / 360) % 1 + 1) % 1;
          v = c.amplitude * (x < 0.5 ? 4 * x - 1 : 3 - 4 * x);
          break;
        }
        case 'noise':
          v = c.amplitude * (rand() * 2 - 1);
          break;
        case 'chirp': {
          const frac = n > 1 ? i / (n - 1) : 0;
          const fInst = f0 + (f1 - f0) * frac; // sapuan linear
          ph += (2 * Math.PI * fInst) / c.sampleRate;
          v = c.amplitude * Math.sin(ph);
          break;
        }
        case 'am': {
          // pembawa freq, modulator freq2 (dibatasi agar masuk akal), indeks 0.8
          const fm = Math.min(c.freq2, c.freq / 2);
          v = c.amplitude * (1 + 0.8 * Math.sin(2 * Math.PI * fm * t))
            * Math.sin(2 * Math.PI * c.freq * t + phase);
          break;
        }
        case 'fm': {
          const fm = Math.min(c.freq2, 1000);
          const dev = 0.5 * c.freq; // deviasi ±50% pembawa
          phMod += (2 * Math.PI * fm) / c.sampleRate;
          ph += (2 * Math.PI * (c.freq + dev * Math.sin(phMod))) / c.sampleRate;
          v = c.amplitude * Math.sin(ph);
          break;
        }
        default:
          v = 0;
      }
      if (c.noiseLevel > 0 && c.type !== 'noise') v += c.noiseLevel * (rand() * 2 - 1);
      out[i] = v;
    }
    return out;
  }

  function windowFunction(name, n) {
    const w = new Array(n);
    if (n === 1) return [1];
    for (let i = 0; i < n; i++) {
      const x = (2 * Math.PI * i) / (n - 1);
      switch (name) {
        case 'hann': w[i] = 0.5 - 0.5 * Math.cos(x); break;
        case 'hamming': w[i] = 0.54 - 0.46 * Math.cos(x); break;
        case 'blackman': w[i] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x); break;
        default: w[i] = 1;
      }
    }
    return w;
  }

  function nextPow2(n) {
    let p = 1;
    while (p < n) p <<= 1;
    return p;
  }

  /** FFT radix-2 iteratif in-place (bit-reversal + butterfly). Panjang harus pangkat 2. */
  function fft(re, im) {
    const n = re.length;
    if (n < 2 || (n & (n - 1)) !== 0) throw new Error('Panjang FFT harus pangkat 2 >= 2');
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (-2 * Math.PI) / len;
      const wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cwr = 1, cwi = 0;
        for (let k = 0; k < len / 2; k++) {
          const ur = re[i + k], ui = im[i + k];
          const vr = re[i + k + len / 2] * cwr - im[i + k + len / 2] * cwi;
          const vi = re[i + k + len / 2] * cwi + im[i + k + len / 2] * cwr;
          re[i + k] = ur + vr; im[i + k] = ui + vi;
          re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
          const nwr = cwr * wr - cwi * wi;
          cwi = cwr * wi + cwi * wr; cwr = nwr;
        }
      }
    }
    return { re, im };
  }

  /**
   * Spektrum satu sisi ternormalisasi: nada sinus amplitudo A yang tepat di bin
   * terbaca ≈ A (dikoreksi coherent gain jendela). Zero-padding ke pangkat 2.
   */
  function spectrum(samples, sampleRate, windowName) {
    const n = samples.length;
    const size = nextPow2(Math.max(16, n));
    const w = windowFunction(WINDOWS.includes(windowName) ? windowName : 'hann', n);
    let sumW = 0;
    const re = new Array(size).fill(0), im = new Array(size).fill(0);
    for (let i = 0; i < n; i++) { re[i] = samples[i] * w[i]; sumW += w[i]; }
    fft(re, im);
    const half = size / 2;
    const freqs = new Array(half + 1), mags = new Array(half + 1),
      dbs = new Array(half + 1), phases = new Array(half + 1);
    for (let k = 0; k <= half; k++) {
      const raw = Math.hypot(re[k], im[k]);
      const mag = (raw * (k === 0 || k === half ? 1 : 2)) / (sumW || 1);
      freqs[k] = (k * sampleRate) / size;
      mags[k] = mag;
      dbs[k] = mag > 0 ? Math.max(-140, 20 * Math.log10(mag)) : -140;
      phases[k] = (Math.atan2(im[k], re[k]) * 180) / Math.PI;
    }
    return { freqs, mags, dbs, phases, size, binHz: sampleRate / size, sampleRate };
  }

  /** Puncak lokal spektrum + interpolasi parabolik (domain dB) agar frekuensi
   *  di antara dua bin tetap terbaca akurat. */
  function findPeaks(spec, opts) {
    const o = Object.assign({ maxPeaks: 8, minDbBelow: 60 }, opts || {});
    const { dbs, mags, binHz } = spec;
    let maxDb = -Infinity;
    for (const d of dbs) if (d > maxDb) maxDb = d;
    const peaks = [];
    for (let k = 1; k < dbs.length - 1; k++) {
      if (dbs[k] > dbs[k - 1] && dbs[k] >= dbs[k + 1] && dbs[k] >= maxDb - o.minDbBelow) {
        const a = dbs[k - 1], b = dbs[k], c = dbs[k + 1];
        const denom = a - 2 * b + c;
        const delta = denom !== 0 ? clamp(0.5 * (a - c) / denom, -0.5, 0.5) : 0;
        const dbInterp = b - 0.25 * (a - c) * delta;
        peaks.push({
          bin: k,
          freq: (k + delta) * binHz,
          // magnitudo dari dB terinterpolasi: mengoreksi scalloping jendela
          // untuk nada yang jatuh di antara dua bin
          mag: Math.max(mags[k], Math.pow(10, dbInterp / 20)),
          db: dbInterp,
          phaseDeg: spec.phases[k],
        });
      }
    }
    peaks.sort((x, y) => y.mag - x.mag);
    // buang puncak yang terlalu berdekatan (< 3 bin) dari puncak lebih besar
    const kept = [];
    for (const p of peaks) {
      if (kept.every((q) => Math.abs(q.bin - p.bin) >= 3)) kept.push(p);
      if (kept.length >= o.maxPeaks) break;
    }
    return kept.sort((x, y) => x.freq - y.freq);
  }

  function signalStats(samples) {
    const n = samples.length;
    if (!n) return { n: 0, mean: 0, rms: 0, peak: 0, crestDb: 0, min: 0, max: 0, zeroCrossings: 0, clipping: 0 };
    let sum = 0, sq = 0, min = Infinity, max = -Infinity, zc = 0, clip = 0;
    for (let i = 0; i < n; i++) {
      const v = samples[i];
      sum += v; sq += v * v;
      if (v < min) min = v;
      if (v > max) max = v;
      if (Math.abs(v) >= 0.999) clip++;
      if (i > 0 && ((samples[i - 1] < 0 && v >= 0) || (samples[i - 1] >= 0 && v < 0))) zc++;
    }
    const rms = Math.sqrt(sq / n);
    const peak = Math.max(Math.abs(min), Math.abs(max));
    return {
      n, mean: sum / n, rms, peak, min, max,
      crestDb: rms > 0 ? 20 * Math.log10(peak / rms) : 0,
      zeroCrossings: zc, clipping: clip,
      clippingPct: (clip / n) * 100,
    };
  }

  function magNear(spec, freq) {
    const k = Math.round(freq / spec.binHz);
    let best = 0;
    for (let i = Math.max(1, k - 2); i <= Math.min(spec.mags.length - 1, k + 2); i++) {
      if (spec.mags[i] > best) best = spec.mags[i];
    }
    return best;
  }

  /** Total Harmonic Distortion: akar jumlah kuadrat harmonik 2..10 dibagi fundamental. */
  function thd(samples, sampleRate, fundamental, windowName) {
    const spec = spectrum(samples, sampleRate, windowName || 'hann');
    const f0 = magNear(spec, fundamental);
    if (f0 <= 0) return { ratio: 0, percent: 0, db: -Infinity, harmonics: [] };
    let sumSq = 0;
    const harmonics = [];
    for (let h = 2; h <= 10; h++) {
      const f = fundamental * h;
      if (f >= sampleRate / 2) break;
      const m = magNear(spec, f);
      harmonics.push({ harmonic: h, freq: f, mag: m, dbBelowFundamental: 20 * Math.log10(m / f0 || 1e-12) });
      sumSq += m * m;
    }
    const ratio = Math.sqrt(sumSq) / f0;
    return { ratio, percent: ratio * 100, db: ratio > 0 ? 20 * Math.log10(ratio) : -Infinity, harmonics };
  }

  /** Frekuensi hasil lipatan aliasing untuk nada di atas Nyquist. */
  function aliasFrequency(freq, sampleRate) {
    const nyq = sampleRate / 2;
    let f = Math.abs(freq) % sampleRate;
    if (f > nyq) f = sampleRate - f;
    return f;
  }

  function sinc(x) { return x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x); }

  /** FIR lowpass windowed-sinc; gain DC dinormalisasi tepat 1. */
  function designFirLowpass(cutoff, sampleRate, taps, windowName) {
    const m = Math.max(3, Math.round(taps) | 1); // paksa ganjil: fase linear simetris
    const fc = clamp(cutoff / sampleRate, 0.001, 0.499); // siklus/sampel
    const w = windowFunction(WINDOWS.includes(windowName) && windowName !== 'rect' ? windowName : 'hann', m);
    const h = new Array(m);
    let sum = 0;
    for (let i = 0; i < m; i++) {
      h[i] = 2 * fc * sinc(2 * fc * (i - (m - 1) / 2)) * w[i];
      sum += h[i];
    }
    for (let i = 0; i < m; i++) h[i] /= sum;
    return h;
  }

  function designFirHighpass(cutoff, sampleRate, taps, windowName) {
    const lp = designFirLowpass(cutoff, sampleRate, taps, windowName);
    const mid = (lp.length - 1) / 2;
    return lp.map((v, i) => (i === mid ? 1 : 0) - v); // inversi spektral
  }

  /** Konvolusi 'same' (keluaran sepanjang masukan, tepi zero-pad). */
  function applyFir(samples, coeffs) {
    const n = samples.length, m = coeffs.length, mid = (m - 1) / 2;
    const out = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let acc = 0;
      for (let j = 0; j < m; j++) {
        const idx = i + j - mid;
        if (idx >= 0 && idx < n) acc += coeffs[j] * samples[idx];
      }
      out[i] = acc;
    }
    return out;
  }

  /** Koefisien biquad RBJ Audio EQ Cookbook, ternormalisasi a0 = 1. */
  function biquadCoefficients(type, cutoff, sampleRate, q) {
    const f0 = clamp(cutoff, 10, sampleRate / 2 - 10);
    const Q = clamp(isNum(q) ? q : 0.7071, 0.1, 20);
    const w0 = (2 * Math.PI * f0) / sampleRate;
    const alpha = Math.sin(w0) / (2 * Q);
    const cos = Math.cos(w0);
    let b0, b1, b2;
    if (type === 'highpass') { b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2; }
    else if (type === 'bandpass') { b0 = alpha; b1 = 0; b2 = -alpha; }
    else { b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2; } // lowpass
    const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha;
    return { b: [b0 / a0, b1 / a0, b2 / a0], a: [1, a1 / a0, a2 / a0] };
  }

  function applyBiquad(samples, coeff) {
    const { b, a } = coeff;
    const out = new Array(samples.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < samples.length; i++) {
      const x = samples[i];
      const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
      out[i] = y;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
    }
    return out;
  }

  function movingAverage(samples, window) {
    const m = Math.max(1, Math.round(window));
    if (m === 1) return samples.slice();
    const out = new Array(samples.length);
    let acc = 0;
    for (let i = 0; i < samples.length; i++) {
      acc += samples[i];
      if (i >= m) acc -= samples[i - m];
      out[i] = acc / Math.min(i + 1, m);
    }
    return out;
  }

  /** Terapkan pilihan filter UI ke sampel; mengembalikan {samples, label, coeffs?}. */
  function applyFilter(samples, sampleRate, filter) {
    const f = Object.assign({ type: 'none', cutoff: 1000, taps: 63, q: 0.7071, maWindow: 8 }, filter || {});
    switch (f.type) {
      case 'fir-lowpass': {
        const h = designFirLowpass(f.cutoff, sampleRate, f.taps);
        return { samples: applyFir(samples, h), coeffs: h, label: `FIR lowpass ${h.length} tap @ ${formatHz(f.cutoff)}` };
      }
      case 'fir-highpass': {
        const h = designFirHighpass(f.cutoff, sampleRate, f.taps);
        return { samples: applyFir(samples, h), coeffs: h, label: `FIR highpass ${h.length} tap @ ${formatHz(f.cutoff)}` };
      }
      case 'biquad-lowpass':
      case 'biquad-highpass':
      case 'biquad-bandpass': {
        const kind = f.type.replace('biquad-', '');
        const c = biquadCoefficients(kind, f.cutoff, sampleRate, f.q);
        return { samples: applyBiquad(samples, c), coeffs: c, label: `Biquad ${kind} @ ${formatHz(f.cutoff)} Q=${Number(f.q).toFixed(2)}` };
      }
      case 'moving-average':
        return { samples: movingAverage(samples, f.maWindow), label: `Moving average ${Math.round(f.maWindow)} sampel` };
      default:
        return { samples: samples.slice(), label: 'Tanpa filter' };
    }
  }

  /** STFT: bingkai tumpang-tindih -> matriks dB (frame × bin) untuk heatmap. */
  function spectrogram(samples, sampleRate, opts) {
    const o = Object.assign({ frameSize: 256, hop: 128, window: 'hann' }, opts || {});
    const frameSize = nextPow2(clamp(o.frameSize, 32, 4096));
    const hop = clamp(Math.round(o.hop), 1, frameSize);
    const frames = [], times = [];
    let maxDb = -Infinity;
    for (let start = 0; start + frameSize <= samples.length; start += hop) {
      const spec = spectrum(samples.slice(start, start + frameSize), sampleRate, o.window);
      frames.push(spec.dbs);
      times.push((start + frameSize / 2) / sampleRate);
      for (const d of spec.dbs) if (d > maxDb) maxDb = d;
    }
    if (!frames.length && samples.length) {
      const spec = spectrum(samples, sampleRate, o.window);
      frames.push(spec.dbs); times.push(samples.length / sampleRate / 2);
      maxDb = Math.max(...spec.dbs);
    }
    return {
      frames, times, frameSize, hop, maxDb,
      binHz: sampleRate / frameSize,
      nyquist: sampleRate / 2,
    };
  }

  /** Parse CSV sampel: satu kolom nilai, atau dua kolom (waktu;nilai).
   *  Pemisah ';' berarti desimal koma; baris header non-angka dilewati. */
  function parseCsvSignal(text) {
    const samples = [];
    let skipped = 0;
    for (const rawLine of String(text || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const semi = line.includes(';');
      const parts = line.split(semi ? ';' : ',').map((p) => p.trim());
      const last = parts[parts.length - 1];
      const num = Number(semi ? last.replace(',', '.') : last);
      if (Number.isFinite(num) && last !== '') samples.push(num);
      else skipped++;
    }
    return { samples, skipped };
  }

  function samplesToCsv(samples, sampleRate) {
    const lines = ['waktu_detik,nilai'];
    for (let i = 0; i < samples.length; i++) {
      lines.push(`${(i / sampleRate).toFixed(6)},${samples[i].toFixed(6)}`);
    }
    return lines.join('\n');
  }

  /** Encoder WAV mono PCM 16-bit (RIFF), sampel di-clamp ke [-1, 1]. */
  function encodeWav(samples, sampleRate) {
    const n = samples.length;
    const buf = new ArrayBuffer(44 + n * 2);
    const view = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true);
    writeStr(8, 'WAVE'); writeStr(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true); // byte rate
    view.setUint16(32, 2, true); // block align
    view.setUint16(34, 16, true); // bits
    writeStr(36, 'data'); view.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) {
      view.setInt16(44 + i * 2, Math.round(clamp(samples[i], -1, 1) * 32767), true);
    }
    return new Uint8Array(buf);
  }

  function formatHz(f) {
    if (!isNum(f)) return '—';
    if (Math.abs(f) >= 1000) return `${(f / 1000).toFixed(2).replace(/\.?0+$/, '')} kHz`;
    return `${f.toFixed(f < 100 ? 1 : 0)} Hz`;
  }

  function formatDb(db) {
    if (!isNum(db) || db === -Infinity) return '−∞ dB';
    return `${db.toFixed(1)} dB`;
  }

  /** Insight otomatis dari konfigurasi + hasil analisis (bahasa santai, jujur). */
  function generateInsights(cfgInput, stats, peaks, thdResult) {
    const c = sanitizeCfg(cfgInput);
    const out = [];
    const nyq = c.sampleRate / 2;
    for (const [label, f] of [['Frekuensi utama', c.freq], ['Frekuensi kedua', c.freq2]]) {
      const used = label === 'Frekuensi utama' || ['mix', 'chirp', 'am', 'fm'].includes(c.type);
      if (used && f > nyq) {
        out.push({
          level: 'warn',
          text: `${label} ${formatHz(f)} di atas Nyquist (${formatHz(nyq)}): ter-alias menjadi ${formatHz(aliasFrequency(f, c.sampleRate))} — persis yang terjadi di ADC tanpa filter anti-alias.`,
        });
      }
    }
    if (stats.peak > 1) {
      out.push({ level: 'warn', text: `Puncak ${stats.peak.toFixed(2)} melewati skala penuh 1,0 — kalau disimpan ke WAV/ADC akan clipping (${stats.clippingPct.toFixed(1)}% sampel jenuh). Turunkan amplitudo.` });
    } else if (stats.peak > 0.95) {
      out.push({ level: 'info', text: `Puncak ${stats.peak.toFixed(2)} mepet skala penuh; headroom tinggal ${(20 * Math.log10(1 / stats.peak)).toFixed(1)} dB.` });
    }
    if (Math.abs(stats.mean) > 0.02) {
      out.push({ level: 'info', text: `Ada offset DC ${stats.mean.toFixed(3)} (rata-rata tidak nol) — biasanya dibuang dengan highpass/DC-blocker sebelum analisis.` });
    }
    if (peaks.length) {
      const top = peaks.reduce((a, b) => (b.mag > a.mag ? b : a));
      out.push({ level: 'info', text: `Komponen terkuat terdeteksi di ${formatHz(top.freq)} dengan amplitudo ${top.mag.toFixed(3)} (${formatDb(top.db)}FS).` });
    }
    if (thdResult && ['square', 'sawtooth', 'triangle'].includes(c.type)) {
      out.push({ level: 'info', text: `THD gelombang ${c.type} memang tinggi secara alami (${thdResult.percent.toFixed(1)}%) karena harmoniknya adalah bentuk gelombangnya sendiri, bukan distorsi alat.` });
    } else if (thdResult && c.type === 'sine' && thdResult.percent > 1) {
      out.push({ level: 'warn', text: `THD sinus ${thdResult.percent.toFixed(2)}% — di atas 1%, kemungkinan dari noise/clipping, bukan dari nada murninya.` });
    }
    if (c.type === 'chirp') {
      out.push({ level: 'info', text: `Chirp menyapu ${formatHz(c.freq)} → ${formatHz(c.freq2)}; spektrum FFT tunggal akan terlihat melebar — lihat spektrogram untuk jejak sapuannya.` });
    }
    if (c.noiseLevel > 0) {
      out.push({ level: 'info', text: `Noise ±${c.noiseLevel.toFixed(2)} menaikkan lantai spektrum; coba FIR lowpass untuk melihat seberapa banyak yang bisa dibuang tanpa memotong nada utama.` });
    }
    return out;
  }

  const PRESETS = [
    { id: 'nada-murni', name: 'Nada murni 440 Hz', cfg: { type: 'sine', freq: 440, amplitude: 0.8, noiseLevel: 0 }, filter: { type: 'none' } },
    { id: 'dua-nada', name: 'Dua nada 440 + 880', cfg: { type: 'mix', freq: 440, freq2: 880, amplitude: 0.7, amplitude2: 0.35, noiseLevel: 0.03 }, filter: { type: 'none' } },
    { id: 'kotak', name: 'Gelombang kotak 220 Hz', cfg: { type: 'square', freq: 220, amplitude: 0.7, noiseLevel: 0 }, filter: { type: 'none' } },
    { id: 'chirp', name: 'Chirp 100 Hz → 3 kHz', cfg: { type: 'chirp', freq: 100, freq2: 3000, amplitude: 0.8, noiseLevel: 0, duration: 0.5 }, filter: { type: 'none' } },
    { id: 'am', name: 'Modulasi AM 1 kHz', cfg: { type: 'am', freq: 1000, freq2: 100, amplitude: 0.55, noiseLevel: 0 }, filter: { type: 'none' } },
    { id: 'berisik', name: 'Nada berisik + FIR lowpass', cfg: { type: 'sine', freq: 500, amplitude: 0.7, noiseLevel: 0.25 }, filter: { type: 'fir-lowpass', cutoff: 900, taps: 63 } },
    { id: 'alias', name: 'Demo aliasing 7 kHz @ fs 8 kHz', cfg: { type: 'sine', freq: 7000, amplitude: 0.8, noiseLevel: 0, sampleRate: 8000 }, filter: { type: 'none' } },
  ];

  function validateExperiment(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : null;
    if (!name || !obj.cfg || typeof obj.cfg !== 'object') return null;
    const cfg = sanitizeCfg(obj.cfg);
    const f = obj.filter && typeof obj.filter === 'object' ? obj.filter : {};
    const filter = {
      type: FILTERS.includes(f.type) ? f.type : 'none',
      cutoff: clamp(isNum(f.cutoff) ? f.cutoff : 1000, 10, 20000),
      taps: clamp(Math.round(isNum(f.taps) ? f.taps : 63), 3, 255),
      q: clamp(isNum(f.q) ? f.q : 0.7071, 0.1, 20),
      maWindow: clamp(Math.round(isNum(f.maWindow) ? f.maWindow : 8), 1, 256),
    };
    return {
      id: typeof obj.id === 'string' && obj.id ? obj.id : `exp-${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
      name, cfg, filter,
      window: WINDOWS.includes(obj.window) ? obj.window : 'hann',
      createdAt: isNum(obj.createdAt) ? obj.createdAt : Date.now(),
    };
  }

  /** Analisis sekali jalan untuk UI: sampel, spektrum, puncak, statistik, THD, insight. */
  function analyze(cfgInput, windowName, filter) {
    const cfg = sanitizeCfg(cfgInput);
    const samples = generateSignal(cfg);
    const filtered = applyFilter(samples, cfg.sampleRate, filter);
    const spec = spectrum(filtered.samples, cfg.sampleRate, windowName || 'hann');
    const peaks = findPeaks(spec, { maxPeaks: 8 });
    const stats = signalStats(filtered.samples);
    const rawStats = signalStats(samples);
    const fundamental = peaks.length
      ? peaks.reduce((a, b) => (b.mag > a.mag ? b : a)).freq
      : cfg.freq;
    const thdResult = thd(filtered.samples, cfg.sampleRate, fundamental, windowName || 'hann');
    return {
      cfg, samples, filtered, spec, peaks, stats, rawStats,
      fundamental, thd: thdResult,
      insights: generateInsights(cfg, rawStats, peaks, thdResult),
    };
  }

  return {
    TYPES, WINDOWS, FILTERS, DEFAULT_CFG, PRESETS,
    mulberry32, sanitizeCfg, generateSignal, windowFunction, nextPow2, fft,
    spectrum, findPeaks, signalStats, thd, aliasFrequency,
    designFirLowpass, designFirHighpass, applyFir,
    biquadCoefficients, applyBiquad, movingAverage, applyFilter,
    spectrogram, parseCsvSignal, samplesToCsv, encodeWav,
    formatHz, formatDb, generateInsights, validateExperiment, analyze,
  };
});
