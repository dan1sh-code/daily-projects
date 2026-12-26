/* SinyalKu — lapisan UI: kontrol, canvas waveform/spektrum/spektrogram,
 * pemutaran WebAudio, impor CSV, dan koleksi eksperimen di localStorage.
 * Semua hitungan DSP ada di dsp.js (window.SinyalKu) supaya bisa diuji Node. */
(function () {
  'use strict';
  const D = window.SinyalKu;
  const $ = (id) => document.getElementById(id);
  const LS_KEY = 'sinyalku-eksperimen-v1';

  const els = {
    type: $('in-type'), freq: $('in-freq'), freq2: $('in-freq2'),
    amp: $('in-amp'), amp2: $('in-amp2'), noise: $('in-noise'),
    sr: $('in-sr'), dur: $('in-dur'), window: $('in-window'),
    filter: $('in-filter'), cutoff: $('in-cutoff'), taps: $('in-taps'), q: $('in-q'),
    overlay: $('in-overlay'),
    rowFreq2: $('row-freq2'), rowAmp2: $('row-amp2'),
    rowCutoff: $('row-cutoff'), rowTaps: $('row-taps'), rowQ: $('row-q'),
  };

  let imported = null; // {samples, name} bila pengguna memuat CSV
  let current = null;  // hasil analyze terakhir (atau analisis impor)
  let audioCtx = null, audioSource = null;

  const TYPE_LABEL = {
    sine: 'Sinus', mix: 'Dua nada', square: 'Kotak', sawtooth: 'Gergaji',
    triangle: 'Segitiga', noise: 'Noise', chirp: 'Chirp', am: 'AM', fm: 'FM',
  };

  function readCfg() {
    return D.sanitizeCfg({
      type: els.type.value,
      freq: Number(els.freq.value), freq2: Number(els.freq2.value),
      amplitude: Number(els.amp.value), amplitude2: Number(els.amp2.value),
      noiseLevel: Number(els.noise.value),
      sampleRate: Number(els.sr.value), duration: Number(els.dur.value),
      seed: 42,
    });
  }

  function readFilter() {
    return {
      type: els.filter.value,
      cutoff: Number(els.cutoff.value),
      taps: Number(els.taps.value),
      q: Number(els.q.value),
      maWindow: 8,
    };
  }

  function applyCfgToControls(cfg, filter, windowName) {
    const c = D.sanitizeCfg(cfg);
    els.type.value = c.type;
    els.freq.value = Math.min(8000, c.freq);
    els.freq2.value = Math.min(8000, c.freq2);
    els.amp.value = c.amplitude;
    els.amp2.value = c.amplitude2;
    els.noise.value = c.noiseLevel;
    if ([8000, 16000, 22050, 44100].includes(c.sampleRate)) els.sr.value = String(c.sampleRate);
    if ([0.1, 0.25, 0.5, 1].includes(c.duration)) els.dur.value = String(c.duration);
    if (windowName) els.window.value = windowName;
    if (filter) {
      els.filter.value = filter.type || 'none';
      if (filter.cutoff) els.cutoff.value = filter.cutoff;
      if (filter.taps) els.taps.value = filter.taps;
      if (filter.q) els.q.value = filter.q;
    }
  }

  function syncLabels() {
    const cfg = readCfg(), f = readFilter();
    $('val-freq').textContent = D.formatHz(cfg.freq);
    $('val-freq2').textContent = D.formatHz(cfg.freq2);
    $('val-amp').textContent = cfg.amplitude.toFixed(2);
    $('val-amp2').textContent = cfg.amplitude2.toFixed(2);
    $('val-noise').textContent = cfg.noiseLevel.toFixed(2);
    $('val-cutoff').textContent = D.formatHz(f.cutoff);
    $('val-taps').textContent = `${f.taps} tap`;
    $('val-q').textContent = f.q.toFixed(2);
    const usesFreq2 = ['mix', 'chirp', 'am', 'fm'].includes(cfg.type);
    els.rowFreq2.style.display = usesFreq2 ? '' : 'none';
    els.rowAmp2.style.display = cfg.type === 'mix' ? '' : 'none';
    const isFir = f.type.startsWith('fir-');
    const isBiquad = f.type.startsWith('biquad-');
    els.rowCutoff.style.display = isFir || isBiquad ? '' : 'none';
    els.rowTaps.style.display = isFir ? '' : 'none';
    els.rowQ.style.display = isBiquad ? '' : 'none';
    // cutoff tidak boleh melewati Nyquist
    els.cutoff.max = Math.floor(cfg.sampleRate / 2 - 50);
  }

  function analyzeCurrent() {
    const cfg = readCfg();
    const filter = readFilter();
    const win = els.window.value;
    if (imported) {
      const samples = imported.samples;
      const filtered = D.applyFilter(samples, cfg.sampleRate, filter);
      const spec = D.spectrum(filtered.samples, cfg.sampleRate, win);
      const peaks = D.findPeaks(spec, { maxPeaks: 8 });
      const stats = D.signalStats(filtered.samples);
      const rawStats = D.signalStats(samples);
      const fundamental = peaks.length ? peaks.reduce((a, b) => (b.mag > a.mag ? b : a)).freq : cfg.freq;
      const thd = D.thd(filtered.samples, cfg.sampleRate, fundamental, win);
      return {
        cfg, samples, filtered, spec, peaks, stats, rawStats, fundamental, thd,
        insights: [
          { level: 'info', text: `Menampilkan sampel impor "${imported.name}" (${samples.length.toLocaleString('id-ID')} sampel, diasumsikan fs ${D.formatHz(cfg.sampleRate)}). Ubah sample rate di panel bila asumsinya salah.` },
          ...D.generateInsights({ ...cfg, type: 'sine', freq: fundamental, freq2: fundamental, noiseLevel: 0 }, rawStats, peaks, thd),
        ],
      };
    }
    return D.analyze(cfg, win, filter);
  }

  /* ---------- canvas helpers ---------- */
  function setupCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || cv.parentElement.clientWidth - 36;
    const h = Number(cv.getAttribute('height')) || 200;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.height = `${h}px`;
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function axes(ctx, w, h, pad) {
    ctx.strokeStyle = '#24355a'; ctx.lineWidth = 1;
    ctx.strokeRect(pad.l, pad.t, w - pad.l - pad.r, h - pad.t - pad.b);
    ctx.fillStyle = '#93a5c4'; ctx.font = '11px system-ui, sans-serif';
  }

  function drawWave(result) {
    const cv = $('cv-wave');
    const { ctx, w, h } = setupCanvas(cv);
    const pad = { l: 38, r: 10, t: 10, b: 24 };
    axes(ctx, w, h, pad);
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const midY = pad.t + ih / 2;
    const scale = Math.max(1, result.rawStats.peak) * 1.08;
    ctx.strokeStyle = '#334a7d';
    ctx.beginPath(); ctx.moveTo(pad.l, midY); ctx.lineTo(pad.l + iw, midY); ctx.stroke();
    // garis skala penuh ±1
    ctx.setLineDash([4, 4]); ctx.strokeStyle = '#5b3a3a';
    for (const s of [1, -1]) {
      const y = midY - (s / scale) * (ih / 2);
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + iw, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.fillText('+1', 8, midY - ih / 2 / scale + 4);
    ctx.fillText('0', 16, midY + 4);
    ctx.fillText('−1', 8, midY + ih / 2 / scale + 4);

    const plot = (samples, color, width) => {
      // desimasi min/max per kolom piksel supaya puncak tidak hilang
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath();
      const n = samples.length;
      for (let x = 0; x < iw; x++) {
        const start = Math.floor((x / iw) * n);
        const end = Math.max(start + 1, Math.floor(((x + 1) / iw) * n));
        let lo = Infinity, hi = -Infinity;
        for (let i = start; i < end && i < n; i++) {
          if (samples[i] < lo) lo = samples[i];
          if (samples[i] > hi) hi = samples[i];
        }
        const px = pad.l + x;
        ctx.moveTo(px, midY - (hi / scale) * (ih / 2));
        ctx.lineTo(px, midY - (lo / scale) * (ih / 2) + 0.5);
      }
      ctx.stroke();
    };
    if (els.overlay.checked && result.filtered.label !== 'Tanpa filter') {
      plot(result.samples, 'rgba(147,165,196,0.45)', 1);
    }
    plot(result.filtered.samples, '#38bdf8', 1.4);
    const durMs = (result.samples.length / result.cfg.sampleRate) * 1000;
    ctx.fillText('0 ms', pad.l, h - 8);
    const label = `${durMs.toFixed(0)} ms`;
    ctx.fillText(label, pad.l + iw - ctx.measureText(label).width, h - 8);
    $('wave-info').textContent =
      `${result.samples.length.toLocaleString('id-ID')} sampel @ ${D.formatHz(result.cfg.sampleRate)} · ${result.filtered.label}`;
  }

  function drawSpectrum(result) {
    const cv = $('cv-spec');
    const { ctx, w, h } = setupCanvas(cv);
    const pad = { l: 44, r: 10, t: 10, b: 26 };
    axes(ctx, w, h, pad);
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const { dbs, freqs } = result.spec;
    const dbTop = 6, dbBot = -100;
    const yOf = (db) => pad.t + ((dbTop - Math.max(dbBot, db)) / (dbTop - dbBot)) * ih;
    ctx.font = '11px system-ui, sans-serif';
    for (const db of [0, -20, -40, -60, -80, -100]) {
      const y = yOf(db);
      ctx.strokeStyle = db === 0 ? '#5b3a3a' : '#1a2947';
      ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + iw, y); ctx.stroke();
      ctx.fillStyle = '#93a5c4';
      ctx.fillText(`${db}`, 12, y + 4);
    }
    ctx.fillText('dBFS', 8, pad.t + 4);
    // sumbu frekuensi log-ish: linear sampai Nyquist, label tiap 1/4
    const nyq = result.cfg.sampleRate / 2;
    for (let i = 0; i <= 4; i++) {
      const x = pad.l + (iw * i) / 4;
      const label = D.formatHz((nyq * i) / 4);
      ctx.fillText(label, x - ctx.measureText(label).width / 2, h - 8);
    }
    // area spektrum: max per kolom
    ctx.beginPath();
    ctx.moveTo(pad.l, yOf(dbBot));
    for (let x = 0; x < iw; x++) {
      const start = Math.floor((x / iw) * dbs.length);
      const end = Math.max(start + 1, Math.floor(((x + 1) / iw) * dbs.length));
      let best = dbBot;
      for (let i = start; i < end && i < dbs.length; i++) if (dbs[i] > best) best = dbs[i];
      ctx.lineTo(pad.l + x, yOf(best));
    }
    ctx.lineTo(pad.l + iw, yOf(dbBot));
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ih);
    grad.addColorStop(0, 'rgba(56,189,248,0.85)');
    grad.addColorStop(1, 'rgba(167,139,250,0.25)');
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.2; ctx.stroke();
    // penanda puncak
    ctx.fillStyle = '#fbbf24';
    for (const p of result.peaks) {
      const x = pad.l + (p.freq / nyq) * iw;
      const y = yOf(p.db);
      ctx.beginPath(); ctx.arc(x, y, 3.2, 0, Math.PI * 2); ctx.fill();
      const label = D.formatHz(p.freq);
      ctx.fillText(label, Math.min(x + 5, pad.l + iw - ctx.measureText(label).width), Math.max(y - 6, pad.t + 10));
    }
    void freqs;
    $('spec-info').textContent =
      `FFT ${result.spec.size.toLocaleString('id-ID')} titik · resolusi bin ${result.spec.binHz.toFixed(2)} Hz · jendela ${els.window.value}`;
  }

  function drawSpectrogram(result) {
    const cv = $('cv-spectro');
    const { ctx, w, h } = setupCanvas(cv);
    const pad = { l: 44, r: 10, t: 10, b: 26 };
    axes(ctx, w, h, pad);
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const sg = D.spectrogram(result.filtered.samples, result.cfg.sampleRate, {
      frameSize: 256, hop: 64, window: els.window.value,
    });
    const cols = sg.frames.length;
    const rows = sg.frames[0] ? sg.frames[0].length : 0;
    if (!cols || !rows) return;
    const cellW = iw / cols, cellH = ih / rows;
    const floor = sg.maxDb - 80;
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const db = sg.frames[c][r];
        const t = Math.max(0, Math.min(1, (db - floor) / 80));
        if (t < 0.03) continue;
        // palet biru -> cyan -> kuning -> merah
        const hue = 240 - 240 * t;
        ctx.fillStyle = `hsl(${hue} 90% ${12 + 48 * t}%)`;
        ctx.fillRect(pad.l + c * cellW, pad.t + ih - (r + 1) * cellH, Math.ceil(cellW), Math.ceil(cellH));
      }
    }
    ctx.fillStyle = '#93a5c4'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText(D.formatHz(sg.nyquist), 2, pad.t + 10);
    ctx.fillText('0 Hz', 8, pad.t + ih);
    const durMs = (result.samples.length / result.cfg.sampleRate) * 1000;
    ctx.fillText('0 ms', pad.l, h - 8);
    const label = `${durMs.toFixed(0)} ms`;
    ctx.fillText(label, pad.l + iw - ctx.measureText(label).width, h - 8);
  }

  /* ---------- panel hasil ---------- */
  function metric(k, v, s, cls) {
    return `<div class="metric ${cls || ''}"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
  }

  function renderPanels(result) {
    const st = result.stats, raw = result.rawStats;
    const top = result.peaks.length
      ? result.peaks.reduce((a, b) => (b.mag > a.mag ? b : a)) : null;
    $('metrics').innerHTML = [
      metric('Puncak terkuat', top ? D.formatHz(top.freq) : '—',
        top ? `amplitudo ${top.mag.toFixed(3)} · ${D.formatDb(top.db)}FS` : 'tidak terdeteksi'),
      metric('RMS', st.rms.toFixed(3),
        `asli ${raw.rms.toFixed(3)} · crest ${st.crestDb.toFixed(1)} dB`),
      metric('Puncak sampel', st.peak.toFixed(3),
        st.peak > 1 ? 'melewati skala penuh!' : `headroom ${(20 * Math.log10(1 / Math.max(st.peak, 1e-9))).toFixed(1)} dB`,
        st.peak > 1 ? 'bad' : st.peak > 0.95 ? 'warn' : ''),
      metric('THD', `${result.thd.percent.toFixed(2)}%`,
        `fundamental ${D.formatHz(result.fundamental)} · ${D.formatDb(result.thd.db)}`),
      metric('Nyquist', D.formatHz(result.cfg.sampleRate / 2),
        `fs ${D.formatHz(result.cfg.sampleRate)} · bin ${result.spec.binHz.toFixed(2)} Hz`),
      metric('Offset DC', st.mean.toFixed(4),
        Math.abs(st.mean) > 0.02 ? 'cukup besar, pertimbangkan DC-blocker' : 'kecil, aman'),
    ].join('');

    const body = $('peaks-body');
    body.innerHTML = result.peaks.map((p) => `<tr>
      <td>${D.formatHz(p.freq)}</td><td>${p.mag.toFixed(4)}</td>
      <td>${p.db.toFixed(1)}</td><td>${p.phaseDeg.toFixed(0)}°</td></tr>`).join('');
    $('peaks-empty').hidden = result.peaks.length > 0;

    $('insights').innerHTML = result.insights.length
      ? result.insights.map((i) => `<li class="${i.level}">${i.text}</li>`).join('')
      : '<li>Tidak ada temuan khusus — sinyal bersih dalam batas analisis ini.</li>';

    const harms = result.thd.harmonics.slice(0, 6);
    $('harmonics').innerHTML = harms.length ? harms.map((hh) => {
      const pct = Math.max(0, Math.min(100, (hh.dbBelowFundamental + 80) / 80 * 100));
      return `<div class="harm-row"><span>H${hh.harmonic} · ${D.formatHz(hh.freq)}</span>
        <div class="harm-bar"><div style="width:${pct.toFixed(1)}%"></div></div>
        <span>${hh.dbBelowFundamental.toFixed(1)} dB</span></div>`;
    }).join('') : '<p class="hint">Harmonik di atas Nyquist semua.</p>';
  }

  function render() {
    syncLabels();
    current = analyzeCurrent();
    drawWave(current);
    drawSpectrum(current);
    drawSpectrogram(current);
    renderPanels(current);
  }

  /* ---------- preset ---------- */
  function renderPresets() {
    $('presets').innerHTML = D.PRESETS.map((p) =>
      `<button type="button" class="btn" data-preset="${p.id}">${p.name}</button>`).join('');
    $('presets').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-preset]');
      if (!btn) return;
      const preset = D.PRESETS.find((p) => p.id === btn.dataset.preset);
      if (!preset) return;
      imported = null; updateImportUi();
      applyCfgToControls({ ...D.DEFAULT_CFG, ...preset.cfg }, { type: 'none', cutoff: 900, taps: 63, q: 0.71, ...preset.filter });
      document.querySelectorAll('#presets .btn').forEach((b) => b.classList.toggle('active', b === btn));
      render();
    });
  }

  /* ---------- koleksi eksperimen ---------- */
  function loadExperiments() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
      return Array.isArray(raw) ? raw.map(D.validateExperiment).filter(Boolean) : [];
    } catch { return []; }
  }
  function saveExperiments(list) {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  }

  function renderExperiments() {
    const query = $('in-search').value.trim().toLowerCase();
    const typeFilter = $('in-filter-type').value;
    const sort = $('in-sort').value;
    let list = loadExperiments().filter((e) =>
      (!query || e.name.toLowerCase().includes(query)) &&
      (!typeFilter || e.cfg.type === typeFilter));
    if (sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'freq') list.sort((a, b) => a.cfg.freq - b.cfg.freq);
    else list.sort((a, b) => b.createdAt - a.createdAt);

    $('exp-empty').hidden = loadExperiments().length > 0;
    $('exp-list').innerHTML = list.map((e) => `<li class="exp-item">
      <div>
        <div class="name">${escapeHtml(e.name)}</div>
        <div class="meta">${TYPE_LABEL[e.cfg.type] || e.cfg.type} · ${D.formatHz(e.cfg.freq)}${['mix', 'chirp', 'am', 'fm'].includes(e.cfg.type) ? ` / ${D.formatHz(e.cfg.freq2)}` : ''}
        · fs ${D.formatHz(e.cfg.sampleRate)} · filter ${e.filter.type} · jendela ${e.window}
        · ${new Date(e.createdAt).toLocaleDateString('id-ID')}</div>
      </div>
      <div class="actions">
        <button type="button" class="btn small" data-load="${e.id}">Muat</button>
        <button type="button" class="btn small" data-rename="${e.id}">Ganti nama</button>
        <button type="button" class="btn small danger" data-del="${e.id}">Hapus</button>
      </div>
    </li>`).join('') || (loadExperiments().length
      ? '<li class="hint">Tidak ada eksperimen yang cocok dengan pencarian/filter.</li>' : '');
  }

  function escapeHtml(s) {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function setExpStatus(msg) { $('exp-status').textContent = msg; }

  /* ---------- unduhan & audio ---------- */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function togglePlay() {
    const btn = $('btn-play');
    if (audioSource) {
      try { audioSource.stop(); } catch { /* sudah berhenti */ }
      audioSource = null;
      btn.textContent = '▶ Putar sinyal';
      return;
    }
    if (!current) return;
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const samples = current.filtered.samples;
    const buffer = audioCtx.createBuffer(1, samples.length, current.cfg.sampleRate);
    const ch = buffer.getChannelData(0);
    // normalisasi lembut supaya tidak clipping di speaker, tanpa mengubah data analisis
    const gain = current.stats.peak > 0.9 ? 0.9 / current.stats.peak : 1;
    for (let i = 0; i < samples.length; i++) ch[i] = samples[i] * gain;
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = buffer;
    audioSource.connect(audioCtx.destination);
    audioSource.onended = () => { audioSource = null; btn.textContent = '▶ Putar sinyal'; };
    audioSource.start();
    btn.textContent = '⏹ Berhenti';
  }

  function updateImportUi() {
    $('btn-clear-import').hidden = !imported;
    $('import-info').textContent = imported
      ? `Sampel impor aktif: ${imported.name} (${imported.samples.length.toLocaleString('id-ID')} sampel).`
      : '';
  }

  /* ---------- wiring ---------- */
  function init() {
    const typeFilter = $('in-filter-type');
    for (const t of D.TYPES) {
      const opt = document.createElement('option');
      opt.value = t; opt.textContent = TYPE_LABEL[t] || t;
      typeFilter.appendChild(opt);
    }
    renderPresets();
    applyCfgToControls({ ...D.DEFAULT_CFG }, { type: 'none' });
    render();
    renderExperiments();

    for (const el of [els.type, els.freq, els.freq2, els.amp, els.amp2, els.noise,
      els.sr, els.dur, els.window, els.filter, els.cutoff, els.taps, els.q, els.overlay]) {
      el.addEventListener('input', () => {
        document.querySelectorAll('#presets .btn.active').forEach((b) => b.classList.remove('active'));
        render();
      });
    }
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(render, 150);
    });

    $('btn-play').addEventListener('click', togglePlay);
    $('btn-wav').addEventListener('click', () => {
      if (!current) return;
      const wav = D.encodeWav(current.filtered.samples, current.cfg.sampleRate);
      download(new Blob([wav], { type: 'audio/wav' }), 'sinyalku.wav');
    });
    $('btn-csv').addEventListener('click', () => {
      if (!current) return;
      download(new Blob([D.samplesToCsv(current.filtered.samples, current.cfg.sampleRate)],
        { type: 'text/csv' }), 'sinyalku.csv');
    });

    $('in-csv-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      const text = await file.text();
      const { samples, skipped } = D.parseCsvSignal(text);
      if (samples.length < 16) {
        $('import-info').textContent = `Gagal: hanya ${samples.length} angka terbaca dari ${file.name} (butuh minimal 16).`;
        return;
      }
      imported = { samples: samples.slice(0, 200000), name: file.name };
      updateImportUi();
      $('import-info').textContent += skipped ? ` ${skipped} baris non-angka dilewati.` : '';
      render();
      ev.target.value = '';
    });
    $('btn-clear-import').addEventListener('click', () => {
      imported = null; updateImportUi(); render();
    });

    $('save-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const name = $('in-exp-name').value.trim();
      if (!name) return;
      const exp = D.validateExperiment({
        name, cfg: readCfg(), filter: readFilter(), window: els.window.value,
      });
      const list = loadExperiments();
      list.push(exp);
      saveExperiments(list);
      $('in-exp-name').value = '';
      setExpStatus(`Eksperimen "${name}" tersimpan (${list.length} total).`);
      renderExperiments();
    });
    for (const id of ['in-search', 'in-filter-type', 'in-sort']) {
      $(id).addEventListener('input', renderExperiments);
    }
    $('exp-list').addEventListener('click', (ev) => {
      const load = ev.target.closest('[data-load]');
      const rename = ev.target.closest('[data-rename]');
      const del = ev.target.closest('[data-del]');
      const list = loadExperiments();
      if (load) {
        const exp = list.find((e) => e.id === load.dataset.load);
        if (!exp) return;
        imported = null; updateImportUi();
        applyCfgToControls(exp.cfg, exp.filter, exp.window);
        render();
        setExpStatus(`Eksperimen "${exp.name}" dimuat.`);
      } else if (rename) {
        const exp = list.find((e) => e.id === rename.dataset.rename);
        if (!exp) return;
        const name = window.prompt('Nama baru eksperimen:', exp.name);
        if (name && name.trim()) {
          exp.name = name.trim().slice(0, 80);
          saveExperiments(list);
          renderExperiments();
          setExpStatus(`Nama diubah menjadi "${exp.name}".`);
        }
      } else if (del) {
        const exp = list.find((e) => e.id === del.dataset.del);
        saveExperiments(list.filter((e) => e.id !== del.dataset.del));
        renderExperiments();
        setExpStatus(exp ? `Eksperimen "${exp.name}" dihapus.` : 'Eksperimen dihapus.');
      }
    });

    $('btn-export-json').addEventListener('click', () => {
      download(new Blob([JSON.stringify({ app: 'sinyalku', version: 1, experiments: loadExperiments() }, null, 2)],
        { type: 'application/json' }), 'sinyalku-eksperimen.json');
    });
    $('in-json-file').addEventListener('change', async (ev) => {
      const file = ev.target.files[0];
      if (!file) return;
      try {
        const parsed = JSON.parse(await file.text());
        const arr = Array.isArray(parsed) ? parsed : parsed.experiments;
        if (!Array.isArray(arr)) throw new Error('format tidak dikenal');
        const valid = arr.map(D.validateExperiment).filter(Boolean);
        const existing = loadExperiments();
        const ids = new Set(existing.map((e) => e.id));
        const added = valid.filter((e) => !ids.has(e.id));
        saveExperiments(existing.concat(added));
        setExpStatus(`Impor selesai: ${added.length} eksperimen ditambahkan, ${arr.length - valid.length} entri tidak valid dilewati.`);
        renderExperiments();
      } catch (err) {
        setExpStatus(`Impor gagal: ${err.message}. Pastikan file JSON hasil ekspor SinyalKu.`);
      }
      ev.target.value = '';
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
