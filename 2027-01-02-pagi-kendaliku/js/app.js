/* KendaliKu UI — mengikat core.js ke DOM & canvas. */
(function () {
  'use strict';
  const K = window.KendaliCore;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d) => (v === null || v === undefined || !Number.isFinite(v))
    ? '—' : v.toFixed(d === undefined ? 3 : d).replace('.', ',');
  const LS_KEY = 'kendaliku-experiments-v1';

  // ---------- preset plant ----------
  const presetRow = $('presetRow');
  K.PLANTS.forEach((p) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = p.name; b.title = p.note; b.dataset.id = p.id;
    b.addEventListener('click', () => {
      $('numInput').value = p.num.join(' ');
      $('denInput').value = p.den.join(' ');
      markPreset(p.id);
      update();
    });
    presetRow.appendChild(b);
  });
  function markPreset(id) {
    presetRow.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.id === id));
  }
  markPreset('orde3');

  // ---------- sinkron slider <-> angka PID ----------
  [['kpRange', 'kpNum', 'kpVal'], ['kiRange', 'kiNum', 'kiVal'], ['kdRange', 'kdNum', 'kdVal']]
    .forEach(([range, num, val]) => {
      $(range).addEventListener('input', () => { $(num).value = $(range).value; update(); });
      $(num).addEventListener('input', () => { $(range).value = $(num).value; update(); });
      $(val).textContent = '';
    });
  ['numInput', 'denInput', 'tEndInput', 'uMaxInput', 'distInput'].forEach((id) =>
    $(id).addEventListener('input', () => { if (id === 'numInput' || id === 'denInput') markPreset(null); update(); }));

  function readPlant() {
    const num = K.parseCoeffs($('numInput').value);
    const den = K.parseCoeffs($('denInput').value);
    K.stateSpace(num, den); // validasi proper & orde
    return { num, den };
  }
  function readPID() {
    return { kp: Number($('kpNum').value) || 0, ki: Number($('kiNum').value) || 0, kd: Number($('kdNum').value) || 0 };
  }
  function setPID(pid) {
    [['kp', pid.kp], ['ki', pid.ki], ['kd', pid.kd]].forEach(([k, v]) => {
      $(k + 'Num').value = Math.round(v * 1000) / 1000;
      $(k + 'Range').value = Math.min(Number($(k + 'Range').max), v);
    });
  }

  // ---------- desainer orde-2 ----------
  function secondOrderHint() {
    const wn = Number($('wnInput').value), z = Number($('zetaInput').value);
    if (!(wn > 0) || !(z >= 0)) { $('secondOrderHint').textContent = ''; return; }
    const s = K.secondOrder(wn, z);
    $('secondOrderHint').textContent =
      `Prediksi teori: overshoot ${fmt(s.overshootPct, 1)}%, t_puncak ${fmt(s.peakTime, 2)} s, ` +
      `t_settling ≈ ${fmt(s.settlingApprox, 2)} s, ω_d = ${fmt(s.wd, 2)} rad/s.`;
  }
  ['wnInput', 'zetaInput'].forEach((id) => $(id).addEventListener('input', secondOrderHint));
  $('applySecondOrder').addEventListener('click', () => {
    const s = K.secondOrder(Number($('wnInput').value), Number($('zetaInput').value));
    $('numInput').value = s.num.join(' ');
    $('denInput').value = s.den.map((v) => Math.round(v * 10000) / 10000).join(' ');
    markPreset(null); update();
  });
  secondOrderHint();

  // ---------- Ziegler–Nichols ----------
  function applyZN(kind) {
    try {
      const { num, den } = readPlant();
      const zn = K.zieglerNichols(num, den);
      if (!zn) {
        $('znInfo').textContent = 'Fase plant tidak pernah mencapai −180° — metode ultimat tidak berlaku untuk plant ini.';
        return;
      }
      setPID(zn[kind]);
      $('znInfo').textContent =
        `Ku = ${fmt(zn.Ku, 2)} pada ωu = ${fmt(zn.wu, 2)} rad/s, Pu = ${fmt(zn.Pu, 2)} s → ${kind} diterapkan. ` +
        'ZN cenderung agresif (overshoot besar) — turunkan Kp/Ki untuk respons lebih tenang.';
      update();
    } catch (e) { $('znInfo').textContent = e.message; }
  }
  $('znBtn').addEventListener('click', () => applyZN('PID'));
  $('znPiBtn').addEventListener('click', () => applyZN('PI'));

  // ---------- helper canvas ----------
  function setupCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.width, h = cv.height;
    cv.width = w * dpr; cv.height = h * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    return { ctx, w, h };
  }
  function axes(ctx, box, xTicks, yTicks, xLabel, yLabel) {
    ctx.strokeStyle = '#2a3c66'; ctx.fillStyle = '#9db1d8';
    ctx.font = '11px system-ui'; ctx.lineWidth = 1;
    yTicks.forEach(({ y, label }) => {
      ctx.beginPath(); ctx.moveTo(box.x0, y); ctx.lineTo(box.x1, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(label, box.x0 - 6, y + 4);
    });
    xTicks.forEach(({ x, label }) => {
      ctx.beginPath(); ctx.moveTo(x, box.y0); ctx.lineTo(x, box.y1); ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillText(label, x, box.y1 + 16);
    });
    ctx.textAlign = 'center';
    if (xLabel) ctx.fillText(xLabel, (box.x0 + box.x1) / 2, box.y1 + 32);
    if (yLabel) {
      ctx.save(); ctx.translate(14, (box.y0 + box.y1) / 2); ctx.rotate(-Math.PI / 2);
      ctx.fillText(yLabel, 0, 0); ctx.restore();
    }
  }
  function polyline(ctx, pts, color, width, dash) {
    ctx.strokeStyle = color; ctx.lineWidth = width || 2; ctx.setLineDash(dash || []);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
    ctx.stroke(); ctx.setLineDash([]);
  }
  const niceTicks = (min, max, n) => {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(min + (max - min) * i / n);
    return out;
  };

  function drawStep(open, closed, tEnd) {
    const { ctx, w, h } = setupCanvas($('stepChart'));
    const box = { x0: 52, x1: w - 16, y0: 14, y1: h - 44 };
    const allY = open.y.concat(closed.y).filter(Number.isFinite);
    let yMin = Math.min(0, ...allY), yMax = Math.max(1.15, ...allY);
    const pad = (yMax - yMin) * 0.08 || 0.1; yMin -= pad; yMax += pad;
    const X = (t) => box.x0 + (t / tEnd) * (box.x1 - box.x0);
    const Y = (v) => box.y1 - ((v - yMin) / (yMax - yMin)) * (box.y1 - box.y0);
    axes(ctx, box,
      niceTicks(0, tEnd, 6).map((t) => ({ x: X(t), label: fmt(t, tEnd <= 12 ? 0 : 1) })),
      niceTicks(yMin, yMax, 5).map((v) => ({ y: Y(v), label: fmt(v, 2) })),
      'waktu (s)', 'keluaran y(t)');
    polyline(ctx, [[box.x0, Y(1)], [box.x1, Y(1)]], '#7d8fb5', 1.5, [6, 5]);
    polyline(ctx, open.t.map((t, i) => [X(t), Y(Math.max(yMin, Math.min(yMax, open.y[i])))]), '#38e1c6', 2);
    polyline(ctx, closed.t.map((t, i) => [X(t), Y(Math.max(yMin, Math.min(yMax, closed.y[i])))]), '#ffb340', 2.6);
  }

  function drawBode(num, den) {
    const { ctx, w, h } = setupCanvas($('bodeChart'));
    const pts = K.bode(num, den, 0.01, 100, 300);
    const half = (h - 40) / 2;
    const drawPanel = (yTop, values, label, zeroLine) => {
      const box = { x0: 52, x1: w - 14, y0: yTop, y1: yTop + half - 8 };
      let vMin = Math.min(...values), vMax = Math.max(...values);
      if (zeroLine !== null) { vMin = Math.min(vMin, zeroLine); vMax = Math.max(vMax, zeroLine); }
      const pad = (vMax - vMin) * 0.1 || 1; vMin -= pad; vMax += pad;
      const X = (ww) => box.x0 + ((Math.log10(ww) + 2) / 4) * (box.x1 - box.x0);
      const Y = (v) => box.y1 - ((v - vMin) / (vMax - vMin)) * (box.y1 - box.y0);
      axes(ctx, box,
        [-2, -1, 0, 1, 2].map((e) => ({ x: X(Math.pow(10, e)), label: '10' + '⁻²⁻¹⁰¹²'.slice((e + 2) * 2, (e + 2) * 2 + 2) })),
        niceTicks(vMin, vMax, 3).map((v) => ({ y: Y(v), label: fmt(v, 0) })),
        null, label);
      if (zeroLine !== null) polyline(ctx, [[box.x0, Y(zeroLine)], [box.x1, Y(zeroLine)]], '#7d8fb5', 1, [5, 4]);
      polyline(ctx, pts.map((p, i) => [X(p.w), Y(values[i])]), '#ffb340', 2.2);
    };
    drawPanel(10, pts.map((p) => p.magDb), '|G| dB', 0);
    drawPanel(10 + half, pts.map((p) => p.phaseDeg), 'fase °', -180);
  }

  function drawLocus(num, den) {
    const { ctx, w, h } = setupCanvas($('locusChart'));
    const gains = [];
    for (let i = 0; i <= 60; i++) gains.push(0.01 * Math.pow(10, i / 12)); // 0,01 .. ~3162
    const locus = K.rootLocus(num, den, gains);
    const { poles, zeros } = K.polesZeros(num, den);
    const all = poles.concat(zeros, ...locus.map((l) => l.roots));
    let reMin = Math.min(-0.5, ...all.map((r) => r.re)), reMax = Math.max(0.5, ...all.map((r) => r.re));
    let imMax = Math.max(1, ...all.map((r) => Math.abs(r.im)));
    // batasi rentang agar cabang ke tak-hingga tidak mengecilkan gambar
    reMin = Math.max(reMin, -12); reMax = Math.min(reMax, 4); imMax = Math.min(imMax, 10);
    const box = { x0: 44, x1: w - 14, y0: 14, y1: h - 40 };
    const X = (re) => box.x0 + ((re - reMin) / (reMax - reMin)) * (box.x1 - box.x0);
    const Y = (im) => (box.y0 + box.y1) / 2 - (im / imMax) * ((box.y1 - box.y0) / 2);
    axes(ctx, box,
      niceTicks(reMin, reMax, 5).map((v) => ({ x: X(v), label: fmt(v, 1) })),
      niceTicks(-imMax, imMax, 4).map((v) => ({ y: Y(v), label: fmt(v, 1) })),
      'Re(s)', 'Im(s)');
    // sumbu imajiner ditebalkan (batas kestabilan)
    polyline(ctx, [[X(0), box.y0], [X(0), box.y1]], '#ff6b7a', 1.6);
    // lintasan per cabang: urutkan akar tiap gain mengikuti kedekatan cabang
    const nPoles = poles.length;
    let branches = poles.map((p) => [[X(p.re), Y(p.im)]]);
    let prev = poles;
    locus.forEach(({ roots }) => {
      const used = new Set();
      const ordered = prev.map((p) => {
        let best = -1, bestD = Infinity;
        roots.forEach((r, i) => {
          if (used.has(i)) return;
          const d = Math.hypot(r.re - p.re, r.im - p.im);
          if (d < bestD) { bestD = d; best = i; }
        });
        used.add(best);
        return roots[best];
      });
      ordered.forEach((r, i) => {
        if (r.re >= reMin - 1 && r.re <= reMax + 1 && Math.abs(r.im) <= imMax + 1) {
          branches[i].push([X(Math.max(reMin, Math.min(reMax, r.re))), Y(Math.max(-imMax, Math.min(imMax, r.im)))]);
        }
      });
      prev = ordered;
    });
    branches.forEach((pts) => polyline(ctx, pts, 'rgba(56,225,198,.75)', 1.8));
    ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb340';
    poles.forEach((p) => ctx.fillText('×', X(p.re), Y(p.im) + 5));
    ctx.fillStyle = '#38e1c6';
    zeros.forEach((z) => ctx.fillText('○', X(z.re), Y(z.im) + 5));
    void nPoles;
  }

  // ---------- render utama ----------
  let lastMetrics = null;
  function update() {
    const pid = readPID();
    $('kpVal').textContent = '= ' + fmt(pid.kp, 2);
    $('kiVal').textContent = '= ' + fmt(pid.ki, 2);
    $('kdVal').textContent = '= ' + fmt(pid.kd, 2);
    let plant;
    try {
      plant = readPlant();
      $('plantError').hidden = true;
    } catch (e) {
      $('plantError').textContent = '⚠ ' + e.message;
      $('plantError').hidden = false;
      return;
    }
    const { num, den } = plant;
    $('tfDisplay').innerHTML =
      'G(s) = <span class="frac"><span class="top">' + K.formatPoly(num) +
      '</span><span class="bot">' + K.formatPoly(den) + '</span></span>';

    const tEnd = Math.max(1, Number($('tEndInput').value) || 12);
    const uMax = Number($('uMaxInput').value) || 0;
    const dist = Number($('distInput').value) || 0;
    const open = K.simulateStep(num, den, { tEnd, dt: tEnd / 2400 });
    const closed = K.simulatePID(num, den, pid, {
      tEnd, dt: tEnd / 2400,
      uMin: uMax > 0 ? -uMax : -Infinity, uMax: uMax > 0 ? uMax : Infinity,
      disturbance: dist, disturbanceAt: dist !== 0 ? tEnd * 0.6 : Infinity,
    });
    drawStep(open, closed, tEnd);
    drawBode(num, den);
    drawLocus(num, den);

    const mOpen = K.stepMetrics(open.t, open.y, 1);
    const mPid = K.stepMetrics(closed.t, closed.y, 1);
    lastMetrics = mPid;
    const row = (label, a, b, unit) =>
      `<tr><td>${label}</td><td>${a}</td><td>${b}</td><td>${unit || ''}</td></tr>`;
    $('metricsTable').innerHTML =
      '<tr><th>Metrik</th><th>Plant terbuka</th><th>Loop PID</th><th></th></tr>' +
      row('Nilai akhir', fmt(mOpen.finalValue), fmt(mPid.finalValue)) +
      row('Error tunak', fmt(mOpen.steadyError), fmt(mPid.steadyError)) +
      row('Overshoot', fmt(mOpen.overshootPct, 1), fmt(mPid.overshootPct, 1), '%') +
      row('Waktu puncak', fmt(mOpen.peakTime, 2), fmt(mPid.peakTime, 2), 's') +
      row('Rise time 10–90%', fmt(mOpen.riseTime, 2), fmt(mPid.riseTime, 2), 's') +
      row('Settling time 2%', fmt(mOpen.settlingTime, 2), fmt(mPid.settlingTime, 2), 's') +
      row('IAE ∫|e|dt', fmt(mOpen.iae, 2), fmt(mPid.iae, 2)) +
      row('ITAE ∫t|e|dt', fmt(mOpen.itae, 2), fmt(mPid.itae, 2));

    const { poles, zeros } = K.polesZeros(num, den);
    const stable = K.isStable(den);
    const badge = $('stabilityBadge');
    badge.textContent = stable ? '✓ Plant stabil' : '⚠ Plant tidak stabil / marginal';
    badge.className = 'hero-badge ' + (stable ? 'ok' : 'bad');
    const list = (arr) => arr.length
      ? arr.map((r) => '<code>' + K.formatComplex(r) + '</code>').join(' · ')
      : '<em>tidak ada</em>';
    $('pzInfo').innerHTML =
      `<p><b>Pole:</b> ${list(poles)}</p><p><b>Zero:</b> ${list(zeros)}</p>` +
      `<p><b>Gain DC G(0):</b> ${Number.isFinite(K.dcGain(num, den)) ? fmt(K.dcGain(num, den), 4) : '∞ (ada integrator)'}</p>` +
      `<p><b>Orde:</b> ${den.length - 1} · <b>Tipe sistem:</b> ${poles.filter((p) => Math.abs(p.re) < 1e-9 && Math.abs(p.im) < 1e-9).length}</p>`;

    const m = K.margins(num, den);
    $('marginInfo').textContent =
      `Gain margin: ${m.gainMarginDb === null ? '∞ (fase tak mencapai −180°)' : fmt(m.gainMarginDb, 1) + ' dB'}` +
      (m.phaseCrossover ? ` pada ω = ${fmt(m.phaseCrossover, 2)} rad/s` : '') +
      ` · Phase margin: ${m.phaseMargin === null ? '— (|G| tak memotong 0 dB)' : fmt(m.phaseMargin, 1) + '°'}` +
      (m.gainCrossover ? ` pada ω = ${fmt(m.gainCrossover, 2)} rad/s` : '') + '.';

    const rh = K.routhHurwitz(den);
    $('routhTable').innerHTML = rh.table.map((r, i) =>
      `<tr><td>s<sup>${den.length - 1 - i}</sup></td>` +
      r.map((v) => `<td class="${v < 0 ? 'neg' : ''}">${fmt(v, 3)}</td>`).join('') + '</tr>').join('');
    $('routhInfo').textContent = rh.stable
      ? 'Semua kolom pertama se-tanda → tidak ada pole di bidang kanan (stabil).'
      : `${rh.signChanges} perubahan tanda di kolom pertama → ${rh.signChanges} pole di bidang kanan (tidak stabil).`;
  }

  // ---------- eksperimen (localStorage CRUD) ----------
  function loadExperiments() {
    try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; }
  }
  function saveExperiments(list) { localStorage.setItem(LS_KEY, JSON.stringify(list)); }
  function renderExperiments() {
    const list = K.sortExperiments(
      K.filterExperiments(loadExperiments(), $('expSearch').value), $('expSort').value);
    const box = $('expList');
    if (!list.length) {
      box.innerHTML = '<div class="empty">Belum ada eksperimen tersimpan. Atur plant &amp; PID, lalu simpan konfigurasinya di sini untuk dibandingkan.</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach((e) => {
      const div = document.createElement('div');
      div.className = 'exp-item';
      const m = e.metrics || {};
      div.innerHTML =
        `<div><b></b><small>G(s) = (${K.formatPoly(K.parseCoeffs(e.num))}) / (${K.formatPoly(K.parseCoeffs(e.den))}) · ` +
        `Kp ${fmt(e.pid.kp, 2)} Ki ${fmt(e.pid.ki, 2)} Kd ${fmt(e.pid.kd, 2)} · ` +
        `overshoot ${fmt(m.overshootPct, 1)}% · settling ${fmt(m.settlingTime, 2)} s · IAE ${fmt(m.iae, 2)}` +
        (e.note ? ' · ' + e.note.replace(/</g, '&lt;') : '') + '</small></div>';
      div.querySelector('b').textContent = e.name;
      const actions = document.createElement('div');
      actions.className = 'exp-actions';
      const load = document.createElement('button');
      load.type = 'button'; load.textContent = 'Muat';
      load.addEventListener('click', () => {
        $('numInput').value = K.parseCoeffs(e.num).join(' ');
        $('denInput').value = K.parseCoeffs(e.den).join(' ');
        setPID(e.pid); markPreset(null); update();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      const del = document.createElement('button');
      del.type = 'button'; del.textContent = 'Hapus'; del.className = 'ghost';
      del.addEventListener('click', () => {
        saveExperiments(loadExperiments().filter((x) => x.id !== e.id));
        renderExperiments();
      });
      actions.append(load, del);
      div.appendChild(actions);
      box.appendChild(div);
    });
  }
  $('saveExp').addEventListener('click', () => {
    try {
      const { num, den } = readPlant();
      const name = $('expName').value.trim() ||
        'Eksperimen ' + new Date().toLocaleString('id-ID');
      const exp = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
        name, note: $('expNote').value.trim(), num, den, pid: readPID(),
        metrics: lastMetrics, createdAt: Date.now(),
      };
      const err = K.validateExperiment(exp);
      if (err) throw new Error(err);
      const list = loadExperiments(); list.push(exp); saveExperiments(list);
      $('expName').value = ''; $('expNote').value = '';
      $('expError').hidden = true;
      renderExperiments();
    } catch (e) {
      $('expError').textContent = '⚠ ' + e.message;
      $('expError').hidden = false;
    }
  });
  ['expSearch', 'expSort'].forEach((id) => $(id).addEventListener('input', renderExperiments));

  function download(filename, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  $('exportJson').addEventListener('click', () =>
    download('kendaliku-eksperimen.json', JSON.stringify(loadExperiments(), null, 2), 'application/json'));
  $('exportCsv').addEventListener('click', () =>
    download('kendaliku-eksperimen.csv', K.experimentsToCSV(loadExperiments()), 'text/csv'));
  $('importJson').addEventListener('change', (ev) => {
    const file = ev.target.files[0];
    if (!file) return;
    file.text().then((text) => {
      const data = JSON.parse(text);
      if (!Array.isArray(data)) throw new Error('File harus berisi array eksperimen');
      const valid = data.filter((e) => !K.validateExperiment(e))
        .map((e) => Object.assign({ id: Math.random().toString(36).slice(2), createdAt: Date.now() }, e));
      if (!valid.length) throw new Error('Tidak ada eksperimen valid di file itu');
      saveExperiments(loadExperiments().concat(valid));
      $('expError').hidden = true;
      renderExperiments();
    }).catch((e) => {
      $('expError').textContent = '⚠ Impor gagal: ' + e.message;
      $('expError').hidden = false;
    });
    ev.target.value = '';
  });

  update();
  renderExperiments();
})();
