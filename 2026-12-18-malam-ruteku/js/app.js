/* RuteKu UI — CRUD titik, peta canvas, perbandingan strategi, localStorage. */
(function () {
  'use strict';
  const C = window.RuteKuCore;
  const KEY = 'ruteku-v1';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rp = (n) => 'Rp' + Math.round(n).toLocaleString('id-ID');

  let state = load() || {
    depot: C.SAMPLE.depot, stops: C.SAMPLE.stops,
    settings: { startTime: '08:00', speedKmh: 30, kmPerLiter: 35, fuelPrice: 10000, returnToDepot: true },
  };
  function load() {
    try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; }
    catch { return null; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* penuh */ } }

  function compute() {
    const opt = C.optimize(state.depot, state.stops, { returnToDepot: state.settings.returnToDepot });
    const sched = C.schedule(state.depot, opt.stops, state.settings);
    const est = C.estimate(opt.km, state.settings);
    const stats = C.routeStats(state.depot, opt.stops, state.settings.returnToDepot);
    return { opt, sched, est, stats };
  }

  function render() {
    save();
    const { opt, sched, est, stats } = compute();
    const active = state.stops.filter((s) => !s.done).length;
    $('#stat-cards').innerHTML = [
      [opt.km.toFixed(2) + ' km', 'jarak rute optimal', ''],
      [opt.savingsPct + '%', 'hemat vs urutan input (' + opt.naiveKm.toFixed(1) + ' km)', 'good'],
      [sched.finishTime, 'perkiraan selesai (' + Math.round(sched.totalMin) + ' mnt)', sched.lateCount ? 'warn' : ''],
      [rp(est.fuelCost), 'BBM ±' + est.liters + ' liter · ' + est.co2Kg + ' kg CO₂', ''],
      [active + ' titik', state.stops.length - active + ' sudah diantar', ''],
      [stats.longestKm + ' km', 'kaki terpanjang · rata-rata ' + stats.avgLegKm + ' km', ''],
    ].map(([v, l, cls]) => `<div class="card ${cls}"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');

    const rows = [
      ['Urutan input apa adanya', opt.naiveKm],
      ['Nearest-neighbor saja', opt.nnKm],
      ['RuteKu (multi-start NN + 2-opt + or-opt)', opt.km],
    ];
    if (opt.optimalKm != null) rows.push(['Optimal eksak (brute-force, n ≤ 9)', opt.optimalKm]);
    $('#compare').innerHTML = '<table><thead><tr><th>Strategi</th><th>Jarak</th><th>Selisih vs terbaik</th></tr></thead><tbody>' +
      rows.map(([name, km]) => `<tr class="${Math.abs(km - opt.km) < 1e-9 ? 'best' : ''}">
        <td>${esc(name)}</td><td>${km.toFixed(2)} km</td>
        <td>${opt.km ? '+' + ((km / opt.km - 1) * 100).toFixed(1) + '%' : '—'}</td></tr>`).join('') +
      '</tbody></table>' +
      (opt.gapPct != null ? `<p class="hint">RuteKu hanya ${opt.gapPct}% dari rute optimal eksak.</p>` : '');

    $('#route-empty').hidden = opt.stops.length > 0;
    $('#route-list').innerHTML = sched.rows.map((r, i) => `<li>
      <strong>${esc(r.stop.name)}</strong>
      <span class="badge p${r.stop.priority}">P${r.stop.priority}</span>
      ${r.lateMin > 0 ? `<span class="badge late">telat ${r.lateMin} mnt</span>` : ''}
      <div class="meta">${i === 0 ? 'dari depot' : 'dari titik sebelumnya'} · ${r.kmFromPrev} km ·
        tiba ${r.arrive}${r.waitMin > 0 ? ' (tunggu ' + r.waitMin + ' mnt)' : ''} · berangkat ${r.depart}
        ${r.stop.windowEnd ? ' · batas ' + r.stop.windowEnd : ''}
        ${r.stop.notes ? ' · ' + esc(r.stop.notes) : ''}</div></li>`).join('') +
      (opt.stops.length && state.settings.returnToDepot
        ? `<li><strong>Kembali ke ${esc(state.depot.name)}</strong>
           <div class="meta">${sched.backKm} km · tiba ${sched.finishTime}</div></li>` : '');

    const visible = C.searchStops(state.stops, $('#search').value, $('#filter').value);
    $('#stop-list').innerHTML = visible.length ? visible.map((s) => `<li class="${s.done ? 'done' : ''}">
      <input type="checkbox" data-act="toggle" data-id="${s.id}" ${s.done ? 'checked' : ''}
        aria-label="Tandai sudah diantar">
      <div class="grow"><strong>${esc(s.name)}</strong> <span class="badge p${s.priority}">P${s.priority}</span>
        <div class="meta">${s.lat}, ${s.lng} · layanan ${s.serviceMin} mnt
        ${s.windowStart || s.windowEnd ? ' · jendela ' + (s.windowStart || '…') + '–' + (s.windowEnd || '…') : ''}
        ${s.notes ? ' · ' + esc(s.notes) : ''}</div></div>
      <button type="button" data-act="edit" data-id="${s.id}">Edit</button>
      <button type="button" data-act="del" data-id="${s.id}">Hapus</button></li>`).join('')
      : '<li class="empty">Tidak ada titik yang cocok.</li>';

    drawMap(opt);
    fillSettings();
  }

  function drawMap(opt) {
    const canvas = $('#map'), ctx = canvas.getContext('2d');
    const dark = document.body.classList.contains('dark');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const pts = [state.depot, ...opt.stops];
    if (pts.length < 2) {
      ctx.fillStyle = dark ? '#9aa5b5' : '#667085'; ctx.font = '16px system-ui';
      ctx.fillText('Tambahkan titik antar untuk melihat rute.', 24, 40); return;
    }
    const xy = C.project(pts, canvas.width, canvas.height, 48);
    ctx.strokeStyle = dark ? '#3d4657' : '#e8dfca'; ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke(); }
    for (let y = 0; y < canvas.height; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke(); }
    ctx.strokeStyle = '#e8590c'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath();
    xy.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    if (state.settings.returnToDepot) ctx.lineTo(xy[0].x, xy[0].y);
    ctx.stroke();
    xy.forEach((p, i) => {
      ctx.beginPath(); ctx.arc(p.x, p.y, i === 0 ? 13 : 12, 0, Math.PI * 2);
      ctx.fillStyle = i === 0 ? '#1d2430' : '#e8590c'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(i === 0 ? '★' : String(i), p.x, p.y + 4);
      ctx.fillStyle = dark ? '#eef1f6' : '#1d2430'; ctx.font = '12px system-ui';
      ctx.fillText(pts[i].name.slice(0, 26), p.x, p.y - 18);
    });
  }

  function fillSettings() {
    const f = $('#settings-form');
    if (document.activeElement && f.contains(document.activeElement)) return;
    f.depotName.value = state.depot.name; f.depotLat.value = state.depot.lat;
    f.depotLng.value = state.depot.lng; f.startTime.value = state.settings.startTime;
    f.speedKmh.value = state.settings.speedKmh; f.kmPerLiter.value = state.settings.kmPerLiter;
    f.fuelPrice.value = state.settings.fuelPrice; f.returnToDepot.checked = state.settings.returnToDepot;
  }

  $('#settings-form').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    state.depot = { name: f.depotName.value.trim() || 'Depot', lat: +f.depotLat.value, lng: +f.depotLng.value };
    state.settings = { startTime: f.startTime.value || '08:00', speedKmh: +f.speedKmh.value || 30,
      kmPerLiter: +f.kmPerLiter.value || 35, fuelPrice: +f.fuelPrice.value || 0,
      returnToDepot: f.returnToDepot.checked };
    render();
  });

  $('#stop-form').addEventListener('submit', (e) => {
    e.preventDefault(); const f = e.target;
    const raw = { id: f.id.value || undefined, name: f.name.value, lat: f.lat.value, lng: f.lng.value,
      priority: f.priority.value, serviceMin: f.serviceMin.value,
      windowStart: f.windowStart.value, windowEnd: f.windowEnd.value, notes: f.notes.value };
    const errs = C.validateStop(raw);
    if (errs.length) { $('#form-error').textContent = errs.join('; '); return; }
    $('#form-error').textContent = '';
    const stop = C.normalizeStop(raw);
    const idx = state.stops.findIndex((s) => s.id === stop.id);
    if (idx >= 0) { stop.done = state.stops[idx].done; state.stops[idx] = stop; }
    else state.stops.push(stop);
    resetForm(); render();
  });
  function resetForm() {
    const f = $('#stop-form'); f.reset(); f.id.value = ''; f.serviceMin.value = 10;
    $('#form-title').textContent = 'Tambah titik antar';
    $('#btn-save').textContent = 'Tambah titik'; $('#btn-cancel').hidden = true;
  }
  $('#btn-cancel').addEventListener('click', resetForm);

  $('#stop-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const stop = state.stops.find((s) => s.id === btn.dataset.id); if (!stop) return;
    if (btn.dataset.act === 'toggle') { stop.done = btn.checked; render(); }
    if (btn.dataset.act === 'del' && confirm('Hapus titik "' + stop.name + '"?')) {
      state.stops = state.stops.filter((s) => s.id !== stop.id); render();
    }
    if (btn.dataset.act === 'edit') {
      const f = $('#stop-form');
      f.id.value = stop.id; f.name.value = stop.name; f.lat.value = stop.lat; f.lng.value = stop.lng;
      f.priority.value = stop.priority; f.serviceMin.value = stop.serviceMin;
      f.windowStart.value = stop.windowStart; f.windowEnd.value = stop.windowEnd; f.notes.value = stop.notes;
      $('#form-title').textContent = 'Edit titik'; $('#btn-save').textContent = 'Simpan perubahan';
      $('#btn-cancel').hidden = false; f.name.focus();
    }
  });
  $('#search').addEventListener('input', render);
  $('#filter').addEventListener('change', render);

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
    URL.revokeObjectURL(a.href);
  }
  $('#btn-export-json').addEventListener('click', () =>
    download('ruteku.json', JSON.stringify({ depot: state.depot, stops: state.stops }, null, 2), 'application/json'));
  $('#btn-export-csv').addEventListener('click', () =>
    download('ruteku.csv', C.stopsToCsv(state.stops), 'text/csv'));
  $('#btn-sample').addEventListener('click', () => {
    if (!confirm('Ganti titik saat ini dengan data contoh Bandar Lampung?')) return;
    state.depot = C.SAMPLE.depot; state.stops = C.SAMPLE.stops.map((s) => ({ ...s })); render();
  });
  $('#file-import').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const { stops, errors } = C.parseCsv(text);
        if (!stops.length) throw new Error(errors.join('; ') || 'tidak ada baris valid');
        state.stops = stops;
        if (errors.length) alert('Sebagian baris dilewati:\n' + errors.join('\n'));
      } else {
        const data = C.sanitizeImport(JSON.parse(text));
        state.depot = data.depot; state.stops = data.stops;
      }
      render();
    } catch (err) { alert('Impor gagal: ' + err.message); }
    e.target.value = '';
  });
  $('#btn-theme').addEventListener('click', () => {
    document.body.classList.toggle('dark');
    $('#btn-theme').textContent = document.body.classList.contains('dark') ? '☀️' : '🌙';
    render();
  });

  render();
})();
