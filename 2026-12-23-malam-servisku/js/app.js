'use strict';
/* ServisKu app — DOM wiring, localStorage persistence. Logic lives in core.js. */
(function () {
  const C = window.ServisCore, CH = window.ServisCharts;
  const KEY = 'servisku-v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = p => p + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  let state;
  try {
    const raw = localStorage.getItem(KEY);
    state = raw ? C.normalizeState(JSON.parse(raw)) : C.seedState();
  } catch (e) { state = C.seedState(); }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full/blocked: keep running in-memory */ } }
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function ctx() {
    const usage = C.usageRate(C.collectReadings(state));
    return {
      today: C.todayStr(),
      currentOdometer: +state.vehicle.currentOdometer,
      kmPerDay: usage.kmPerDay,
      usage,
    };
  }

  /* ---------- render ---------- */
  function render() {
    const c = ctx();
    const board = C.maintenanceBoard(state.items, c);
    const fuel = C.fuelStats(state.fuelLogs);
    const costs = C.costStats(state.fuelLogs, state.services, C.readingsSpanKm(state));
    const health = C.healthScore(board, fuel, c.usage);
    const fc180 = C.forecastMaintenance(state.items, c, 180);

    $('#vehicle-name').textContent = state.vehicle.name;
    $('#vehicle-meta').textContent = [state.vehicle.plate, state.vehicle.year, 'tangki ' + state.vehicle.tankCapacity + ' L'].filter(Boolean).join(' · ');
    const odoInput = $('#odo-input');
    if (document.activeElement !== odoInput) odoInput.value = state.vehicle.currentOdometer;
    $('#odo-hint').textContent = c.usage.kmPerDay
      ? 'Laju pemakaian ' + c.usage.kmPerDay + ' km/hari (±' + c.usage.kmPerMonth + ' km/bulan) dari ' + c.usage.points + ' titik odometer, R²=' + c.usage.r2 + '.'
      : 'Catat minimal 2 pengisian/servis agar laju pemakaian bisa dihitung.';
    const vf = $('#form-vehicle');
    if (!vf.contains(document.activeElement)) {
      vf.name.value = state.vehicle.name; vf.plate.value = state.vehicle.plate;
      vf.year.value = state.vehicle.year || ''; vf.tankCapacity.value = state.vehicle.tankCapacity;
    }

    const next = board.nextDue;
    const stats = [
      { label: 'Skor kesehatan', value: health.score + '/100', sub: health.label, cls: health.score >= 65 ? 'good' : health.score >= 40 ? 'warn' : 'bad' },
      { label: 'Lewat jadwal', value: board.overdue, sub: board.soon + ' segera jatuh tempo', cls: board.overdue ? 'bad' : board.soon ? 'warn' : 'good' },
      { label: 'Perawatan berikutnya', value: next ? next.name : '—', sub: next ? next.dueDate + ' · pemicu ' + next.basis : 'belum ada jadwal', cls: '' },
      { label: 'Konsumsi BBM', value: fuel.avgKmPerLiter ? fuel.avgKmPerLiter + ' km/L' : '—', sub: fuel.intervals.length + ' interval full-to-full', cls: '' },
      { label: 'Biaya per km', value: costs.costPerKm ? C.formatRupiah(costs.costPerKm) : '—', sub: 'BBM ' + (costs.fuelCostPerKm ? C.formatRupiah(costs.fuelCostPerKm) : '—') + ' + servis ' + (costs.serviceCostPerKm ? C.formatRupiah(costs.serviceCostPerKm) : '—'), cls: '' },
      { label: 'Ramalan 6 bulan', value: C.formatRupiah(fc180.totalCost), sub: fc180.events.length + ' perawatan · sisihkan ' + C.formatRupiah(fc180.totalCost / 6) + '/bln', cls: '' },
    ];
    $('#stats').innerHTML = stats.map(s =>
      '<div class="stat ' + s.cls + '"><div class="label">' + esc(s.label) + '</div><div class="value">' + esc(s.value) + '</div><div class="sub">' + esc(s.sub) + '</div></div>').join('');

    const ins = C.insights(state, c);
    $('#insights').innerHTML = ins.length
      ? ins.map(i => '<li class="' + i.level + '">' + esc(i.text) + '</li>').join('')
      : '<li>Semua perawatan aman dan data belum menunjukkan masalah. 🎉</li>';

    renderBoard(board);
    renderFuel(fuel);
    renderServices(costs);
    renderForecast(c);
  }

  const STATUS_LABEL = { lewat: 'Lewat jadwal', segera: 'Segera', pantau: 'Pantau', aman: 'Aman' };
  function renderBoard(board) {
    const q = $('#item-search').value.trim().toLowerCase();
    const f = $('#item-filter').value;
    const itemsById = Object.fromEntries(state.items.map(i => [i.id, i]));
    const rows = board.rows.filter(r =>
      (!f || r.status === f) && (!q || (r.name + ' ' + r.category).toLowerCase().includes(q)));
    $('#board-empty').hidden = rows.length > 0;
    $('#board').innerHTML = rows.map(r => {
      const it = itemsById[r.id];
      const lines = [];
      lines.push('Terakhir: <b>' + esc(it.lastDate) + '</b> @ ' + C.formatKm(it.lastOdometer));
      if (r.dueOdometer !== null) lines.push('Batas jarak: <b>' + C.formatKm(r.dueOdometer) + '</b> (' + (r.kmLeft >= 0 ? 'sisa ' + C.formatKm(r.kmLeft) : 'lewat ' + C.formatKm(-r.kmLeft)) + ')');
      if (r.dueDateByTime) lines.push('Batas waktu: <b>' + esc(r.dueDateByTime) + '</b>');
      if (r.dueDate) lines.push('Jatuh tempo: <b>' + esc(r.dueDate) + '</b> via ' + r.basis + (r.daysLeft >= 0 ? ' (' + r.daysLeft + ' hari lagi)' : ' (' + (-r.daysLeft) + ' hari terlambat)'));
      lines.push('Estimasi biaya: <b>' + C.formatRupiah(r.estCost) + '</b>');
      return '<article class="item-card ' + r.status + '">' +
        '<div class="item-head"><h3>' + esc(r.name) + '</h3><span class="badge ' + r.status + '">' + STATUS_LABEL[r.status] + '</span></div>' +
        '<div class="muted small">' + esc(r.category) + ' · tiap ' +
          [it.intervalKm ? C.formatKm(it.intervalKm) : null, it.intervalMonths ? it.intervalMonths + ' bulan' : null].filter(Boolean).join(' / ') + '</div>' +
        '<div class="progress"><div style="width:' + Math.min(100, r.usedPct) + '%"></div></div>' +
        '<div class="muted small">' + r.usedPct + '% interval terpakai' +
          (r.kmUsedPct !== null ? ' · jarak ' + r.kmUsedPct + '%' : '') +
          (r.timeUsedPct !== null ? ' · waktu ' + r.timeUsedPct + '%' : '') + '</div>' +
        '<div class="item-meta">' + lines.map(l => '<span>' + l + '</span>').join('') + '</div>' +
        '<div class="item-actions">' +
          '<button class="btn small-btn primary" data-act="done" data-id="' + r.id + '">✓ Sudah dikerjakan</button>' +
          '<button class="btn small-btn" data-act="edit" data-id="' + r.id + '">Edit</button>' +
          '<button class="btn small-btn" data-act="del" data-id="' + r.id + '">Hapus</button>' +
        '</div></article>';
    }).join('');
  }

  function renderFuel(fuel) {
    CH.fuelChart($('#chart-fuel'), fuel.intervals, fuel.medianKmPerLiter);
    const cells = [
      ['Rata-rata (tertimbang jarak)', fuel.avgKmPerLiter ? fuel.avgKmPerLiter + ' km/L' : '—'],
      ['Median', fuel.medianKmPerLiter ? fuel.medianKmPerLiter + ' km/L' : '—'],
      ['Terbaik / terburuk', fuel.bestKmPerLiter ? fuel.bestKmPerLiter + ' / ' + fuel.worstKmPerLiter + ' km/L' : '—'],
      ['Tren per interval', fuel.trendPerInterval === null ? '—' : (fuel.trendPerInterval > 0 ? '+' : '') + fuel.trendPerInterval + ' km/L'],
      ['Total BBM tercatat', fuel.totalLiters + ' L · ' + C.formatRupiah(fuel.totalCost)],
      ['Jarak terukur full-to-full', C.formatKm(fuel.totalDistanceKm)],
    ];
    $('#fuel-summary').innerHTML = cells.map(([k, v]) => '<div class="cell"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>').join('');

    const q = $('#fuel-search').value.trim().toLowerCase();
    const rows = [...state.fuelLogs].sort((a, b) => b.date < a.date ? -1 : 1)
      .filter(e => !q || ((e.station || '') + ' ' + (e.note || '') + ' ' + e.date).toLowerCase().includes(q));
    $('#fuel-empty').hidden = rows.length > 0;
    $('#fuel-table tbody').innerHTML = rows.map(e =>
      '<tr><td>' + esc(e.date) + '</td><td>' + C.formatKm(e.odometer) + '</td><td>' + e.liters + ' L</td>' +
      '<td>' + C.formatRupiah(e.pricePerLiter) + '</td><td>' + C.formatRupiah(e.liters * e.pricePerLiter) + '</td>' +
      '<td>' + (e.fullTank ? 'Penuh' : 'Sebagian') + '</td><td>' + esc(e.station || '—') + '</td>' +
      '<td><div class="row-actions"><button class="btn small-btn" data-fuel-edit="' + e.id + '">Edit</button>' +
      '<button class="btn small-btn" data-fuel-del="' + e.id + '">Hapus</button></div></td></tr>').join('');
  }

  function renderServices(costs) {
    CH.costChart($('#chart-cost'), costs.byMonth, C.formatRupiah);
    const cells = [
      ['Total biaya tercatat', C.formatRupiah(costs.totalCost)],
      ['BBM', C.formatRupiah(costs.fuelCost) + (costs.fuelSharePct !== null ? ' (' + costs.fuelSharePct + '%)' : '')],
      ['Servis & perawatan', C.formatRupiah(costs.serviceCost)],
      ['Rata-rata per bulan', costs.avgMonthly ? C.formatRupiah(costs.avgMonthly) : '—'],
      ['Kategori servis terbesar', costs.byCategory.length ? costs.byCategory[0].category + ' · ' + C.formatRupiah(costs.byCategory[0].total) : '—'],
      ['Biaya per km', costs.costPerKm ? C.formatRupiah(costs.costPerKm) + '/km' : '—'],
    ];
    $('#cost-summary').innerHTML = cells.map(([k, v]) => '<div class="cell"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>').join('');

    const q = $('#svc-search').value.trim().toLowerCase();
    const rows = [...state.services].sort((a, b) => b.date < a.date ? -1 : 1)
      .filter(e => !q || (e.title + ' ' + e.category + ' ' + (e.note || '')).toLowerCase().includes(q));
    $('#svc-empty').hidden = rows.length > 0;
    $('#svc-table tbody').innerHTML = rows.map(e =>
      '<tr><td>' + esc(e.date) + '</td><td>' + C.formatKm(e.odometer) + '</td><td>' + esc(e.title) + '</td>' +
      '<td>' + esc(e.category) + '</td><td>' + C.formatRupiah(e.cost) + '</td><td>' + esc(e.note || '—') + '</td>' +
      '<td><div class="row-actions"><button class="btn small-btn" data-svc-edit="' + e.id + '">Edit</button>' +
      '<button class="btn small-btn" data-svc-del="' + e.id + '">Hapus</button></div></td></tr>').join('');
  }

  function renderForecast(c) {
    const horizon = +$('#forecast-horizon').value;
    const fc = C.forecastMaintenance(state.items, c, horizon);
    CH.forecastChart($('#chart-forecast'), fc.byMonth, C.formatRupiah);
    const months = Math.max(1, Math.round(horizon / 30.44));
    const cells = [
      ['Total estimasi', C.formatRupiah(fc.totalCost)],
      ['Jumlah perawatan', fc.events.length + ' kali'],
      ['Sisihkan per bulan', C.formatRupiah(fc.totalCost / months)],
      ['Bulan termahal', fc.byMonth.length ? fc.byMonth.reduce((a, b) => b.total > a.total ? b : a).month : '—'],
    ];
    $('#forecast-summary').innerHTML = cells.map(([k, v]) => '<div class="cell"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>').join('');
    $('#forecast-empty').hidden = fc.events.length > 0;
    $('#forecast-table tbody').innerHTML = fc.events.map(e =>
      '<tr><td>' + esc(e.date) + (e.overdue ? ' <span class="badge lewat">lewat</span>' : '') + '</td><td>' + esc(e.name) + '</td>' +
      '<td>' + e.basis + '</td><td>' + (e.odometer !== null ? C.formatKm(e.odometer) : '—') + '</td>' +
      '<td>' + C.formatRupiah(e.estCost) + '</td></tr>').join('');
  }

  /* ---------- tabs ---------- */
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.tab-panel').forEach(p => p.hidden = p.id !== 'tab-' + tab.dataset.tab);
      render(); // canvases need visible size
    });
  });

  /* ---------- vehicle & odometer ---------- */
  $('#btn-odo').addEventListener('click', () => {
    const v = +$('#odo-input').value;
    if (!(v >= 0)) return toast('Odometer tidak valid.');
    if (v < state.vehicle.currentOdometer && !confirm('Odometer baru lebih kecil dari sebelumnya (' + C.formatKm(state.vehicle.currentOdometer) + '). Tetap simpan?')) return;
    state.vehicle.currentOdometer = v;
    state.vehicle.odometerDate = C.todayStr();
    save(); render(); toast('Odometer diperbarui: ' + C.formatKm(v));
  });
  $('#form-vehicle').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target;
    const v = { name: f.name.value.trim(), plate: f.plate.value.trim(), year: +f.year.value || null, tankCapacity: +f.tankCapacity.value };
    const errs = C.validateVehicle({ ...v, currentOdometer: state.vehicle.currentOdometer });
    if (errs.length) return toast(errs[0]);
    Object.assign(state.vehicle, v);
    save(); render(); toast('Data kendaraan disimpan.');
  });

  /* ---------- maintenance CRUD ---------- */
  const itemForm = $('#form-item');
  function resetItemForm() {
    itemForm.reset(); itemForm.id.value = '';
    itemForm.lastDate.value = C.todayStr();
    itemForm.lastOdometer.value = state.vehicle.currentOdometer;
    $('#item-form-title').textContent = 'Tambah perawatan berkala';
    $('#item-cancel').hidden = true; $('#item-error').textContent = '';
  }
  itemForm.addEventListener('submit', e => {
    e.preventDefault();
    const f = itemForm;
    const row = {
      id: f.id.value || uid('item'), name: f.name.value.trim(), category: f.category.value,
      intervalKm: +f.intervalKm.value || 0, intervalMonths: +f.intervalMonths.value || 0,
      lastDate: f.lastDate.value, lastOdometer: +f.lastOdometer.value, estCost: +f.estCost.value || 0,
    };
    const errs = C.validateItem(row);
    if (errs.length) { $('#item-error').textContent = errs.join(' '); return; }
    const idx = state.items.findIndex(i => i.id === row.id);
    if (idx >= 0) state.items[idx] = row; else state.items.push(row);
    save(); resetItemForm(); render(); toast('Perawatan "' + row.name + '" disimpan.');
  });
  $('#item-cancel').addEventListener('click', resetItemForm);
  $('#board').addEventListener('click', e => {
    const btn = e.target.closest('button[data-act]'); if (!btn) return;
    const item = state.items.find(i => i.id === btn.dataset.id); if (!item) return;
    if (btn.dataset.act === 'del') {
      if (!confirm('Hapus jadwal "' + item.name + '"? Riwayat servisnya tetap tersimpan.')) return;
      state.items = state.items.filter(i => i.id !== item.id);
      save(); render(); toast('Jadwal dihapus.');
    } else if (btn.dataset.act === 'edit') {
      const f = itemForm;
      f.id.value = item.id; f.name.value = item.name; f.category.value = item.category;
      f.intervalKm.value = item.intervalKm; f.intervalMonths.value = item.intervalMonths;
      f.lastDate.value = item.lastDate; f.lastOdometer.value = item.lastOdometer; f.estCost.value = item.estCost;
      $('#item-form-title').textContent = 'Edit perawatan: ' + item.name;
      $('#item-cancel').hidden = false;
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (btn.dataset.act === 'done') {
      const costStr = prompt('"' + item.name + '" dikerjakan hari ini pada ' + C.formatKm(state.vehicle.currentOdometer) +
        '.\nBiaya aktual (Rp)?', item.estCost);
      if (costStr === null) return;
      const { item: updated, record } = C.completeMaintenance(item, C.todayStr(), state.vehicle.currentOdometer, +costStr);
      state.items = state.items.map(i => i.id === item.id ? updated : i);
      state.services.push(record);
      save(); render(); toast('✓ ' + item.name + ' tercatat. Siklus berikutnya mulai hari ini.');
    }
  });
  $('#item-search').addEventListener('input', render);
  $('#item-filter').addEventListener('change', render);

  /* ---------- fuel CRUD ---------- */
  const fuelForm = $('#form-fuel');
  function resetFuelForm() {
    fuelForm.reset(); fuelForm.id.value = '';
    fuelForm.date.value = C.todayStr();
    fuelForm.odometer.value = state.vehicle.currentOdometer;
    const last = [...state.fuelLogs].sort((a, b) => b.date < a.date ? -1 : 1)[0];
    if (last) fuelForm.pricePerLiter.value = last.pricePerLiter;
    fuelForm.fullTank.checked = true;
    $('#fuel-form-title').textContent = 'Catat pengisian BBM';
    $('#fuel-cancel').hidden = true; $('#fuel-error').textContent = '';
  }
  fuelForm.addEventListener('submit', e => {
    e.preventDefault();
    const f = fuelForm;
    const row = {
      id: f.id.value || uid('fuel'), date: f.date.value, odometer: +f.odometer.value,
      liters: +f.liters.value, pricePerLiter: +f.pricePerLiter.value,
      station: f.station.value.trim(), note: f.note.value.trim(), fullTank: f.fullTank.checked,
    };
    const errs = C.validateFuel(row);
    if (row.liters > state.vehicle.tankCapacity * 1.05) errs.push('Liter melebihi kapasitas tangki (' + state.vehicle.tankCapacity + ' L) — periksa lagi.');
    if (errs.length) { $('#fuel-error').textContent = errs.join(' '); return; }
    const idx = state.fuelLogs.findIndex(x => x.id === row.id);
    if (idx >= 0) state.fuelLogs[idx] = row; else state.fuelLogs.push(row);
    if (row.odometer > state.vehicle.currentOdometer) {
      state.vehicle.currentOdometer = row.odometer; state.vehicle.odometerDate = row.date;
    }
    save(); resetFuelForm(); render(); toast('Pengisian BBM tercatat.');
  });
  $('#fuel-cancel').addEventListener('click', resetFuelForm);
  $('#fuel-search').addEventListener('input', render);
  $('#fuel-table').addEventListener('click', e => {
    const edit = e.target.closest('[data-fuel-edit]'), del = e.target.closest('[data-fuel-del]');
    if (del) {
      if (!confirm('Hapus catatan pengisian ini?')) return;
      state.fuelLogs = state.fuelLogs.filter(x => x.id !== del.dataset.fuelDel);
      save(); render(); toast('Catatan dihapus.');
    } else if (edit) {
      const x = state.fuelLogs.find(v => v.id === edit.dataset.fuelEdit); if (!x) return;
      const f = fuelForm;
      f.id.value = x.id; f.date.value = x.date; f.odometer.value = x.odometer; f.liters.value = x.liters;
      f.pricePerLiter.value = x.pricePerLiter; f.station.value = x.station || ''; f.note.value = x.note || '';
      f.fullTank.checked = !!x.fullTank;
      $('#fuel-form-title').textContent = 'Edit pengisian ' + x.date;
      $('#fuel-cancel').hidden = false;
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  /* ---------- service CRUD ---------- */
  const svcForm = $('#form-service');
  function resetSvcForm() {
    svcForm.reset(); svcForm.id.value = '';
    svcForm.date.value = C.todayStr();
    svcForm.odometer.value = state.vehicle.currentOdometer;
    $('#svc-form-title').textContent = 'Catat servis';
    $('#svc-cancel').hidden = true; $('#svc-error').textContent = '';
  }
  svcForm.addEventListener('submit', e => {
    e.preventDefault();
    const f = svcForm;
    const existing = state.services.find(x => x.id === f.id.value);
    const row = {
      id: f.id.value || uid('svc'), date: f.date.value, odometer: +f.odometer.value,
      title: f.title.value.trim(), category: f.category.value, cost: +f.cost.value || 0,
      note: f.note.value.trim(), itemId: existing ? existing.itemId : null,
    };
    const errs = C.validateService(row);
    if (errs.length) { $('#svc-error').textContent = errs.join(' '); return; }
    const idx = state.services.findIndex(x => x.id === row.id);
    if (idx >= 0) state.services[idx] = row; else state.services.push(row);
    save(); resetSvcForm(); render(); toast('Servis tercatat.');
  });
  $('#svc-cancel').addEventListener('click', resetSvcForm);
  $('#svc-search').addEventListener('input', render);
  $('#svc-table').addEventListener('click', e => {
    const edit = e.target.closest('[data-svc-edit]'), del = e.target.closest('[data-svc-del]');
    if (del) {
      if (!confirm('Hapus riwayat servis ini?')) return;
      state.services = state.services.filter(x => x.id !== del.dataset.svcDel);
      save(); render(); toast('Riwayat dihapus.');
    } else if (edit) {
      const x = state.services.find(v => v.id === edit.dataset.svcEdit); if (!x) return;
      const f = svcForm;
      f.id.value = x.id; f.date.value = x.date; f.odometer.value = x.odometer; f.title.value = x.title;
      f.category.value = x.category; f.cost.value = x.cost; f.note.value = x.note || '';
      $('#svc-form-title').textContent = 'Edit servis: ' + x.title;
      $('#svc-cancel').hidden = false;
      f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  /* ---------- forecast / export / import ---------- */
  $('#forecast-horizon').addEventListener('change', render);
  $('#btn-fuel-csv').addEventListener('click', () => download('servisku-bbm.csv', C.fuelCsv(state.fuelLogs), 'text/csv'));
  $('#btn-svc-csv').addEventListener('click', () => download('servisku-servis.csv', C.serviceCsv(state.services), 'text/csv'));
  $('#btn-export-json').addEventListener('click', () => {
    download('servisku-' + C.todayStr() + '.json', JSON.stringify(state, null, 2), 'application/json');
    toast('JSON diekspor.');
  });
  $('#input-import').addEventListener('change', e => {
    const file = e.target.files[0]; if (!file) return;
    file.text().then(text => {
      try {
        const next = C.normalizeState(JSON.parse(text));
        if (!confirm('Impor akan mengganti data saat ini (' + next.items.length + ' perawatan, ' + next.fuelLogs.length + ' pengisian, ' + next.services.length + ' servis). Lanjut?')) return;
        state = next; save(); resetItemForm(); resetFuelForm(); resetSvcForm(); render();
        toast('Impor berhasil.');
      } catch (err) { toast('Impor gagal: ' + err.message); }
      e.target.value = '';
    });
  });
  $('#btn-reset').addEventListener('click', () => {
    if (!confirm('Ganti semua data dengan data contoh? Data saat ini akan hilang (ekspor dulu kalau perlu).')) return;
    state = C.seedState(); save(); resetItemForm(); resetFuelForm(); resetSvcForm(); render();
    toast('Data contoh dimuat.');
  });
  window.addEventListener('resize', () => render());

  resetItemForm(); resetFuelForm(); resetSvcForm();
  render();
})();
