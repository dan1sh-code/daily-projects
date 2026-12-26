/* Unit test inti DSP SinyalKu — jalankan: node --test tests/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../assets/dsp.js');

const approx = (a, b, tol, msg) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg || 'approx'}: ${a} vs ${b} (tol ${tol})`);

test('generator sinus: panjang, puncak, dan RMS = A/√2', () => {
  const s = D.generateSignal({ type: 'sine', freq: 440, amplitude: 0.8, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  assert.equal(s.length, 2000);
  const st = D.signalStats(s);
  approx(st.peak, 0.8, 0.01, 'peak');
  approx(st.rms, 0.8 / Math.SQRT2, 0.01, 'rms');
  approx(st.mean, 0, 0.01, 'mean');
  approx(st.crestDb, 3.01, 0.2, 'crest sinus');
});

test('noise ber-seed deterministik dan berbeda antar seed', () => {
  const a = D.generateSignal({ type: 'noise', seed: 7, sampleRate: 8000, duration: 0.1 });
  const b = D.generateSignal({ type: 'noise', seed: 7, sampleRate: 8000, duration: 0.1 });
  const c = D.generateSignal({ type: 'noise', seed: 8, sampleRate: 8000, duration: 0.1 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('FFT menolak panjang bukan pangkat 2', () => {
  assert.throws(() => D.fft([1, 2, 3], [0, 0, 0]), /pangkat 2/);
});

test('FFT impuls: semua bin bermagnitudo sama', () => {
  const re = [1, 0, 0, 0, 0, 0, 0, 0], im = new Array(8).fill(0);
  D.fft(re, im);
  for (let k = 0; k < 8; k++) approx(Math.hypot(re[k], im[k]), 1, 1e-12, `bin ${k}`);
});

test('spektrum sinus tepat di bin terbaca amplitudonya (jendela Hann)', () => {
  // fs 8000, 0.25 dtk -> FFT 2048, bin 3.90625 Hz; pilih 500 Hz = bin 128 tepat
  const s = D.generateSignal({ type: 'sine', freq: 500, amplitude: 0.6, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const spec = D.spectrum(s, 8000, 'hann');
  const peaks = D.findPeaks(spec);
  assert.equal(peaks.length >= 1, true);
  approx(peaks[0].freq, 500, 1, 'freq puncak');
  approx(peaks[0].mag, 0.6, 0.03, 'amplitudo puncak');
});

test('interpolasi parabolik menemukan nada di antara dua bin', () => {
  const s = D.generateSignal({ type: 'sine', freq: 443, amplitude: 0.9, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const peaks = D.findPeaks(D.spectrum(s, 8000, 'hann'));
  approx(peaks[0].freq, 443, 1.5, 'freq interpolasi');
});

test('campuran dua nada: dua puncak terpisah dengan urutan amplitudo benar', () => {
  const s = D.generateSignal({ type: 'mix', freq: 440, freq2: 1320, amplitude: 0.7, amplitude2: 0.3, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const peaks = D.findPeaks(D.spectrum(s, 8000, 'hann'));
  assert.ok(peaks.length >= 2);
  approx(peaks[0].freq, 440, 3); approx(peaks[0].mag, 0.7, 0.05);
  approx(peaks[1].freq, 1320, 3); approx(peaks[1].mag, 0.3, 0.05);
});

test('aliasing: 7 kHz pada fs 8 kHz terlipat ke 1 kHz', () => {
  assert.equal(D.aliasFrequency(7000, 8000), 1000);
  assert.equal(D.aliasFrequency(440, 8000), 440);
  const s = D.generateSignal({ type: 'sine', freq: 7000, amplitude: 0.8, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const peaks = D.findPeaks(D.spectrum(s, 8000, 'hann'));
  approx(peaks[0].freq, 1000, 3, 'puncak alias');
});

test('jendela: Hann nol di tepi, rect semua satu, Blackman lebih kecil di tepi', () => {
  const hann = D.windowFunction('hann', 101);
  approx(hann[0], 0, 1e-12); approx(hann[50], 1, 1e-9); approx(hann[100], 0, 1e-12);
  assert.ok(D.windowFunction('rect', 10).every((v) => v === 1));
  assert.ok(Math.abs(D.windowFunction('blackman', 101)[0]) < 0.001);
});

test('THD sinus murni kecil, gelombang kotak besar (~48%)', () => {
  const sine = D.generateSignal({ type: 'sine', freq: 500, amplitude: 0.8, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  assert.ok(D.thd(sine, 8000, 500).percent < 0.5, 'THD sinus');
  const square = D.generateSignal({ type: 'square', freq: 500, amplitude: 0.8, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const t = D.thd(square, 8000, 500);
  // teori: sqrt(pi^2/8 - 1) ≈ 48.3% untuk harmonik tak terbatas
  assert.ok(t.percent > 35 && t.percent < 55, `THD kotak ${t.percent}`);
  // harmonik genap kotak ideal ~nol, ganjil kuat
  const h2 = t.harmonics.find((h) => h.harmonic === 2);
  const h3 = t.harmonics.find((h) => h.harmonic === 3);
  assert.ok(h3.mag > h2.mag * 5);
});

test('FIR lowpass: gain DC 1 dan meredam nada jauh di atas cutoff', () => {
  const h = D.designFirLowpass(900, 8000, 63);
  assert.equal(h.length, 63);
  approx(h.reduce((a, b) => a + b, 0), 1, 1e-9, 'gain DC');
  const low = D.generateSignal({ type: 'sine', freq: 200, amplitude: 1, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const high = D.generateSignal({ type: 'sine', freq: 3000, amplitude: 1, sampleRate: 8000, duration: 0.25, noiseLevel: 0 });
  const rmsMid = (s) => D.signalStats(s.slice(200, 1800)).rms;
  assert.ok(rmsMid(D.applyFir(low, h)) > 0.95 * rmsMid(low), 'nada rendah lolos');
  assert.ok(rmsMid(D.applyFir(high, h)) < 0.02 * rmsMid(high), 'nada tinggi teredam >34 dB');
});

test('FIR highpass membuang DC dan meloloskan nada tinggi', () => {
  const h = D.designFirHighpass(900, 8000, 63);
  approx(h.reduce((a, b) => a + b, 0), 0, 1e-9, 'gain DC nol');
  const dc = new Array(2000).fill(0.5);
  assert.ok(Math.abs(D.applyFir(dc, h)[1000]) < 1e-6);
});

test('biquad lowpass RBJ: DC lolos, Nyquist teredam', () => {
  const c = D.biquadCoefficients('lowpass', 500, 8000, 0.7071);
  const dcOut = D.applyBiquad(new Array(4000).fill(1), c);
  approx(dcOut[3999], 1, 1e-6, 'gain DC biquad');
  const high = D.generateSignal({ type: 'sine', freq: 3500, amplitude: 1, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const out = D.applyBiquad(high, c);
  assert.ok(D.signalStats(out.slice(1000)).rms < 0.05, 'nada 3.5kHz teredam');
});

test('biquad bandpass menguatkan sekitar cutoff dibanding jauh dari cutoff', () => {
  const c = D.biquadCoefficients('bandpass', 1000, 8000, 2);
  const at = D.generateSignal({ type: 'sine', freq: 1000, amplitude: 1, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const far = D.generateSignal({ type: 'sine', freq: 200, amplitude: 1, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const rmsTail = (s) => D.signalStats(s.slice(2000)).rms;
  assert.ok(rmsTail(D.applyBiquad(at, c)) > 3 * rmsTail(D.applyBiquad(far, c)));
});

test('moving average meratakan dan mempertahankan DC', () => {
  const out = D.movingAverage([0, 0, 0, 8, 8, 8, 8], 4);
  assert.equal(out[out.length - 1], 8);
  assert.ok(D.movingAverage(new Array(100).fill(0.3), 8).every((v) => Math.abs(v - 0.3) < 1e-12));
});

test('applyFilter none mengembalikan salinan identik', () => {
  const s = [0.1, -0.2, 0.3];
  const r = D.applyFilter(s, 8000, { type: 'none' });
  assert.deepEqual(r.samples, s);
  assert.notEqual(r.samples, s);
});

test('chirp: frekuensi sesaat naik — zero crossing paruh akhir lebih rapat', () => {
  const s = D.generateSignal({ type: 'chirp', freq: 100, freq2: 3000, amplitude: 0.8, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const half = Math.floor(s.length / 2);
  const zc = (arr) => D.signalStats(arr).zeroCrossings;
  // rata-rata frekuensi paruh pertama ≈825 Hz, paruh akhir ≈2275 Hz (rasio ≈2,76)
  assert.ok(zc(s.slice(half)) > zc(s.slice(0, half)) * 2.5);
});

test('AM menghasilkan sideband di pembawa ± modulator', () => {
  const s = D.generateSignal({ type: 'am', freq: 1000, freq2: 100, amplitude: 0.5, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const peaks = D.findPeaks(D.spectrum(s, 8000, 'hann'), { maxPeaks: 6 });
  const freqs = peaks.map((p) => Math.round(p.freq));
  for (const f of [900, 1000, 1100]) {
    assert.ok(freqs.some((x) => Math.abs(x - f) <= 4), `sideband ${f} ada di ${freqs}`);
  }
});

test('spektrogram: dimensi frame dan jejak chirp naik', () => {
  const s = D.generateSignal({ type: 'chirp', freq: 200, freq2: 3000, amplitude: 0.8, sampleRate: 8000, duration: 0.5, noiseLevel: 0 });
  const sg = D.spectrogram(s, 8000, { frameSize: 256, hop: 128 });
  assert.equal(sg.frameSize, 256);
  assert.ok(sg.frames.length > 20);
  assert.equal(sg.frames[0].length, 129);
  const argmax = (frame) => frame.indexOf(Math.max(...frame));
  assert.ok(argmax(sg.frames[sg.frames.length - 1]) > argmax(sg.frames[0]) + 20);
});

test('parseCsvSignal: header dilewati, dua kolom, desimal koma titik-koma', () => {
  const a = D.parseCsvSignal('waktu,nilai\n0,0.5\n0.001,-0.25\n');
  assert.deepEqual(a.samples, [0.5, -0.25]);
  assert.equal(a.skipped, 1);
  const b = D.parseCsvSignal('0;0,5\n1;-1,25\n');
  assert.deepEqual(b.samples, [0.5, -1.25]);
  const c = D.parseCsvSignal('0.1\n0.2\nbukan angka\n');
  assert.deepEqual(c.samples, [0.1, 0.2]);
  assert.equal(c.skipped, 1);
});

test('encodeWav: header RIFF benar dan sampel ter-clamp', () => {
  const wav = D.encodeWav([0, 0.5, -0.5, 2, -2], 8000);
  const str = (o, n) => String.fromCharCode(...wav.slice(o, o + n));
  assert.equal(str(0, 4), 'RIFF');
  assert.equal(str(8, 4), 'WAVE');
  assert.equal(str(36, 4), 'data');
  const view = new DataView(wav.buffer);
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(wav.length, 44 + 5 * 2);
  assert.equal(view.getInt16(44 + 3 * 2, true), 32767, 'clamp atas');
  assert.equal(view.getInt16(44 + 4 * 2, true), -32767, 'clamp bawah');
});

test('samplesToCsv round-trip lewat parseCsvSignal', () => {
  const s = D.generateSignal({ type: 'sine', freq: 440, sampleRate: 8000, duration: 0.05, noiseLevel: 0 });
  const back = D.parseCsvSignal(D.samplesToCsv(s, 8000));
  assert.equal(back.samples.length, s.length);
  approx(back.samples[10], s[10], 1e-6);
});

test('statistik clipping dan insight aliasing/clipping muncul', () => {
  const cfg = { type: 'mix', freq: 7000, freq2: 880, amplitude: 0.9, amplitude2: 0.5, sampleRate: 8000, duration: 0.25, noiseLevel: 0 };
  const r = D.analyze(cfg, 'hann', { type: 'none' });
  assert.ok(r.rawStats.peak > 1);
  assert.ok(r.insights.some((i) => i.text.includes('alias')));
  assert.ok(r.insights.some((i) => i.text.includes('clipping')));
});

test('validateExperiment menolak sampah dan menormalkan nilai liar', () => {
  assert.equal(D.validateExperiment(null), null);
  assert.equal(D.validateExperiment({ name: '', cfg: {} }), null);
  assert.equal(D.validateExperiment({ name: 'x' }), null);
  const ok = D.validateExperiment({
    name: '  Uji  ', cfg: { type: 'aneh', freq: 999999, sampleRate: 5 },
    filter: { type: 'aneh', cutoff: -5 }, window: 'aneh',
  });
  assert.equal(ok.name, 'Uji');
  assert.equal(ok.cfg.type, 'sine');
  assert.ok(ok.cfg.freq <= 40000 && ok.cfg.sampleRate >= 1000);
  assert.equal(ok.filter.type, 'none');
  assert.equal(ok.window, 'hann');
});

test('semua preset valid dan bisa dianalisis tanpa error', () => {
  assert.ok(D.PRESETS.length >= 6);
  for (const p of D.PRESETS) {
    const r = D.analyze({ ...D.DEFAULT_CFG, ...p.cfg }, 'hann', p.filter);
    assert.ok(r.samples.length >= 16, p.id);
    assert.ok(r.spec.dbs.every(Number.isFinite), p.id);
    assert.ok(D.validateExperiment({ name: p.name, cfg: p.cfg, filter: p.filter }), p.id);
  }
});

test('formatHz dan formatDb', () => {
  assert.equal(D.formatHz(440), '440 Hz');
  assert.equal(D.formatHz(1500), '1.5 kHz');
  assert.equal(D.formatHz(8000), '8 kHz');
  assert.equal(D.formatDb(-6.02), '-6.0 dB');
  assert.equal(D.formatDb(-Infinity), '−∞ dB');
});
