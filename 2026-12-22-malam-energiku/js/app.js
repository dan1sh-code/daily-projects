/* EnergiKu — lapisan UI. Semua hitungan ada di js/core.js (teruji unit test). */
(function () {
  'use strict';
  var C = window.EnergiCore;
  var STORAGE_KEY = 'energiku-v1';

  var state = load() || {
    appliances: C.sampleData(),
    settings: Object.assign({}, C.DEFAULT_SETTINGS)
  };

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    stats: $('stats'), categoryBars: $('categoryBars'), categoryHint: $('categoryHint'),
    insights: $('insights'), rows: $('applianceRows'), empty: $('emptyState'),
    search: $('search'), filterCategory: $('filterCategory'), sortBy: $('sortBy'),
    peakHint: $('peakHint'), chart: $('profileChart'),
    budgetBox: $('budgetBox'), budgetPlan: $('budgetPlan'),
    scenarioResult: $('scenarioResult'), toast: $('toast'),
    dialog: $('applianceDialog')
  };

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!Array.isArray(data.appliances)) return null;
      return {
        appliances: data.appliances.map(function (a) { return C.normalizeAppliance(a); }),
        settings: C.normalizeSettings(data.settings)
      };
    } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { /* storage penuh: abaikan */ }
  }
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { els.toast.classList.remove('show'); }, 3200);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() { return 'a-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- inisialisasi kontrol ---------- */
  function initControls() {
    var planSel = $('setPlan');
    planSel.innerHTML = C.PLANS.map(function (p) {
      return '<option value="' + p.id + '">' + esc(p.label) + ' — ' + C.formatRp(p.rate) + '/kWh</option>';
    }).join('');
    planSel.addEventListener('change', function () {
      var plan = C.planById(planSel.value);
      $('setRate').value = plan.rate;
      state.settings.va = plan.va;
    });

    $('fCategory').innerHTML = C.CATEGORIES.map(function (c) {
      return '<option>' + esc(c) + '</option>';
    }).join('');
    els.filterCategory.innerHTML = '<option value="">Semua kategori</option>' +
      C.CATEGORIES.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

    syncSettingsForm();
  }

  function syncSettingsForm() {
    var s = state.settings;
    $('setPlan').value = s.planId;
    $('setRate').value = s.rate;
    $('setPpj').value = s.ppjPercent;
    $('setAdmin').value = s.adminFee;
    $('setDays').value = s.daysInMonth;
    $('setBudget').value = s.budget;
  }

  /* ---------- render ---------- */
  function render() {
    var sum = C.summarize(state.appliances, state.settings);
    var peak = C.peakAnalysis(state.appliances, state.settings);
    var eff = C.efficiencyScore(state.appliances, state.settings);
    renderStats(sum, peak, eff);
    renderCategories(sum);
    els.insights.innerHTML = C.insights(state.appliances, state.settings)
      .map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    renderTable(sum);
    renderBudget(sum);
    renderBudgetPlan();
    renderScenarioOptions();
    drawProfile(peak);
    els.peakHint.textContent = 'Puncak ±' + Math.round(peak.peakWatt) + ' W jam ' +
      String(peak.peakHour).padStart(2, '0') + '.00 · kapasitas ±' + Math.round(peak.capacityWatt) +
      ' W · ' + peak.status.toUpperCase();
    save();
  }

  function stat(label, value, sub, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="label">' + label +
      '</div><div class="value">' + value + '</div><div class="sub">' + sub + '</div></div>';
  }

  function renderStats(sum, peak, eff) {
    var over = sum.budget > 0 && sum.totalCost > sum.budget;
    els.stats.innerHTML =
      stat('Perkiraan tagihan / bulan', C.formatRp(sum.totalCost),
        'energi ' + C.formatRp(sum.energyCost) + ' + PPJ ' + C.formatRp(sum.ppjCost) +
        (sum.adminFee ? ' + admin ' + C.formatRp(sum.adminFee) : ''), over ? 'warn' : 'good') +
      stat('Pemakaian', C.formatKwh(sum.kwhMonth) + '/bln',
        C.formatKwh(sum.kwhDay) + '/hari · ' + C.formatKwh(sum.kwhYear) + '/tahun') +
      stat('Standby tersembunyi', C.formatKwh(sum.kwhStandbyMonth) + '/bln',
        sum.standbySharePercent.toFixed(1).replace('.', ',') + '% dari total pemakaian',
        sum.standbySharePercent > 10 ? 'warn' : '') +
      stat('Beban puncak', Math.round(peak.peakWatt) + ' W',
        'jam ' + String(peak.peakHour).padStart(2, '0') + '.00 · ' +
        peak.utilizationPercent.toFixed(0) + '% kapasitas ' + peak.va + ' VA',
        peak.status === 'aman' ? 'good' : 'warn') +
      stat('Skor efisiensi', eff.score + '/100', eff.grade) +
      stat('Emisi CO₂', Math.round(sum.co2KgMonth) + ' kg/bln',
        'setara ±' + Math.round(sum.co2KgMonth * 12) + ' kg/tahun · ' + sum.unitCount + ' unit alat');
  }

  function renderCategories(sum) {
    if (!sum.categories.length) {
      els.categoryBars.innerHTML = '<p class="note">Belum ada data.</p>';
      els.categoryHint.textContent = '';
      return;
    }
    var max = sum.categories[0].kwhMonth || 1;
    els.categoryHint.textContent = sum.categories.length + ' kategori aktif';
    els.categoryBars.innerHTML = sum.categories.map(function (c) {
      return '<div class="bar-row"><span>' + esc(c.category) + '</span>' +
        '<div class="bar-track"><div class="bar-fill" style="width:' + (c.kwhMonth / max * 100) + '%"></div></div>' +
        '<span class="bar-val">' + C.formatKwh(c.kwhMonth) + ' · ' + c.sharePercent.toFixed(0) + '%</span></div>';
    }).join('');
  }

  function visibleRows(sum) {
    var q = els.search.value.trim().toLowerCase();
    var cat = els.filterCategory.value;
    var rows = sum.rows.filter(function (r) {
      return (!q || r.appliance.name.toLowerCase().indexOf(q) >= 0) &&
             (!cat || r.appliance.category === cat);
    });
    var sorters = {
      'cost-desc': function (a, b) { return b.costMonth - a.costMonth; },
      'cost-asc': function (a, b) { return a.costMonth - b.costMonth; },
      'name-asc': function (a, b) { return a.appliance.name.localeCompare(b.appliance.name); },
      'watt-desc': function (a, b) { return b.appliance.watt * b.appliance.qty - a.appliance.watt * a.appliance.qty; },
      'kwh-desc': function (a, b) { return b.kwhMonth - a.kwhMonth; }
    };
    return rows.sort(sorters[els.sortBy.value] || sorters['cost-desc']);
  }

  function renderTable(sum) {
    var rows = visibleRows(sum);
    els.empty.hidden = state.appliances.length > 0;
    if (!rows.length && state.appliances.length) {
      els.rows.innerHTML = '<tr><td colspan="8" class="note">Tidak ada peralatan yang cocok dengan pencarian/filter.</td></tr>';
      return;
    }
    els.rows.innerHTML = rows.map(function (r) {
      var a = r.appliance;
      return '<tr><td><strong>' + esc(a.name) + '</strong>' +
        (a.qty > 1 ? ' <span class="badge">×' + a.qty + '</span>' : '') +
        '<div class="note">' + esc(a.priority) + ' · mulai ' + String(a.startHour).padStart(2, '0') + '.00</div></td>' +
        '<td>' + esc(a.category) + '</td>' +
        '<td class="num">' + a.watt + ' W' + (a.standbyWatt ? '<div class="note">standby ' + a.standbyWatt + ' W</div>' : '') + '</td>' +
        '<td class="num">' + a.hoursPerDay + ' jam × ' + a.daysPerWeek + ' hari</td>' +
        '<td class="num">' + C.formatKwh(r.kwhMonth) + '</td>' +
        '<td class="num"><strong>' + C.formatRp(r.costMonth) + '</strong></td>' +
        '<td class="num">' + r.sharePercent.toFixed(1).replace('.', ',') + '%' +
        '<div class="share-bar"><div style="width:' + Math.min(100, r.sharePercent) + '%"></div></div></td>' +
        '<td><div class="row-actions">' +
        '<button class="btn small" data-edit="' + a.id + '">Ubah</button>' +
        '<button class="btn small danger" data-del="' + a.id + '">Hapus</button></div></td></tr>';
    }).join('');
  }

  function renderBudget(sum) {
    if (sum.budget <= 0) {
      els.budgetBox.innerHTML = 'Atur anggaran bulanan untuk melihat progres dan rencana penghematan.';
      return;
    }
    var pct = Math.min(100, sum.budgetUsedPercent);
    var over = sum.totalCost > sum.budget;
    els.budgetBox.innerHTML =
      '<strong>Anggaran ' + C.formatRp(sum.budget) + '/bulan</strong> — terpakai ' +
      sum.budgetUsedPercent.toFixed(0) + '%' +
      '<div class="progress' + (over ? ' over' : '') + '"><div style="width:' + pct + '%"></div></div>' +
      (over
        ? 'Melebihi anggaran sebesar <strong>' + C.formatRp(-sum.budgetDiff) + '</strong>. Lihat rencana di bawah.'
        : 'Masih ada ruang <strong>' + C.formatRp(sum.budgetDiff) + '</strong> bulan ini.');
  }

  function renderBudgetPlan() {
    var plan = C.budgetPlan(state.appliances, state.settings);
    if (!state.appliances.length) {
      els.budgetPlan.textContent = 'Tambahkan peralatan dulu.';
      return;
    }
    if (!plan.steps.length) {
      els.budgetPlan.innerHTML = '<strong>' + esc(plan.reason) + '</strong><br>Tagihan perkiraan ' +
        C.formatRp(plan.start.totalCost) + ' vs anggaran ' + C.formatRp(state.settings.budget) + '.';
      return;
    }
    els.budgetPlan.innerHTML =
      '<strong>' + esc(plan.reason) + '</strong> Total hemat <span class="save">' +
      C.formatRp(plan.savingMonth) + '/bulan</span> → tagihan jadi ' + C.formatRp(plan.projected.totalCost) + '.' +
      '<ol class="steps">' + plan.steps.map(function (s) {
        return '<li>' + esc(s.label) + ' — hemat <span class="save">' + C.formatRp(s.savingMonth) +
          '/bln</span> <span class="note">(tagihan → ' + C.formatRp(s.projectedTotal) + ')</span></li>';
      }).join('') + '</ol>';
  }

  function renderScenarioOptions() {
    var sel = $('scAppliance');
    var current = sel.value;
    var sorted = state.appliances.slice().sort(function (a, b) {
      return C.applianceMonthlyCost(b, state.settings) - C.applianceMonthlyCost(a, state.settings);
    });
    sel.innerHTML = sorted.map(function (a) {
      return '<option value="' + a.id + '">' + esc(a.name) + ' (' + a.watt + ' W, ' +
        a.hoursPerDay + ' jam/hari)</option>';
    }).join('');
    if (current && state.appliances.some(function (a) { return a.id === current; })) sel.value = current;
    syncScenarioDefaults();
  }

  function syncScenarioDefaults() {
    var a = state.appliances.find(function (x) { return x.id === $('scAppliance').value; });
    if (!a) return;
    $('scWatt').value = a.watt;
    $('scHours').value = a.hoursPerDay;
    $('scKillStandby').checked = false;
  }

  /* ---------- grafik profil 24 jam (canvas, tanpa library) ---------- */
  function drawProfile(peak) {
    var canvas = els.chart;
    var dpr = window.devicePixelRatio || 1;
    var width = canvas.clientWidth || 900, height = 240;
    canvas.width = width * dpr; canvas.height = height * dpr;
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    var padL = 52, padR = 12, padT = 16, padB = 30;
    var plotW = width - padL - padR, plotH = height - padT - padB;
    var maxY = Math.max(peak.capacityWatt * 1.15, peak.peakWatt * 1.15, 100);
    var x = function (h) { return padL + plotW * h / 24; };
    var y = function (v) { return padT + plotH * (1 - v / maxY); };

    ctx.clearRect(0, 0, width, height);
    ctx.font = '11px system-ui';
    // grid + label sumbu Y
    ctx.strokeStyle = '#24365a'; ctx.fillStyle = '#9db1d6'; ctx.lineWidth = 1;
    for (var i = 0; i <= 4; i++) {
      var v = maxY * i / 4, yy = y(v);
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(width - padR, yy); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(Math.round(v) + ' W', padL - 6, yy + 4);
    }
    // batang per jam
    var barW = plotW / 24;
    peak.profile.forEach(function (v, h) {
      var over = v > peak.capacityWatt;
      ctx.fillStyle = over ? '#fb7185' : (h === peak.peakHour ? '#ffb020' : '#2dd4bf');
      ctx.fillRect(x(h) + 1, y(v), barW - 2, y(0) - y(v));
      if (h % 3 === 0) {
        ctx.fillStyle = '#9db1d6'; ctx.textAlign = 'center';
        ctx.fillText(String(h).padStart(2, '0'), x(h) + barW / 2, height - 10);
      }
    });
    // garis kapasitas
    ctx.strokeStyle = '#fb7185'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(padL, y(peak.capacityWatt)); ctx.lineTo(width - padR, y(peak.capacityWatt)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#fb7185'; ctx.textAlign = 'left';
    ctx.fillText('kapasitas ±' + Math.round(peak.capacityWatt) + ' W', padL + 4, y(peak.capacityWatt) - 5);
  }

  /* ---------- dialog peralatan ---------- */
  function readForm() {
    return {
      id: $('fId').value || uid(),
      name: $('fName').value, category: $('fCategory').value,
      qty: Number($('fQty').value), watt: Number($('fWatt').value),
      standbyWatt: Number($('fStandby').value), hoursPerDay: Number($('fHours').value),
      daysPerWeek: Number($('fDaysPerWeek').value), startHour: Number($('fStartHour').value),
      priority: $('fPriority').value
    };
  }
  function updatePreview() {
    var a = readForm();
    var errs = C.validateAppliance(a);
    $('formError').textContent = '';
    if (errs.length) { $('formPreview').textContent = ''; return; }
    var m = C.monthlyKwh(C.normalizeAppliance(a), state.settings);
    $('formPreview').textContent = 'Perkiraan: ' + C.formatKwh(m.total) + '/bulan ≈ ' +
      C.formatRp(C.applianceMonthlyCost(a, state.settings)) + '/bulan' +
      (m.standby > 0 ? ' (standby ' + C.formatKwh(m.standby) + ')' : '');
  }
  function openDialog(appliance) {
    $('dialogTitle').textContent = appliance ? 'Ubah peralatan' : 'Tambah peralatan';
    var a = appliance || { id: '', name: '', category: 'Lainnya', qty: 1, watt: 100, standbyWatt: 0, hoursPerDay: 4, daysPerWeek: 7, startHour: 19, priority: 'normal' };
    $('fId').value = a.id; $('fName').value = a.name; $('fCategory').value = a.category;
    $('fQty').value = a.qty; $('fWatt').value = a.watt; $('fStandby').value = a.standbyWatt;
    $('fHours').value = a.hoursPerDay; $('fDaysPerWeek').value = a.daysPerWeek;
    $('fStartHour').value = a.startHour; $('fPriority').value = a.priority;
    updatePreview();
    els.dialog.showModal();
  }

  /* ---------- event ---------- */
  $('btnAdd').addEventListener('click', function () { openDialog(null); });
  $('btnCancel').addEventListener('click', function () { els.dialog.close(); });
  $('applianceForm').addEventListener('input', updatePreview);
  $('applianceForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var raw = readForm();
    var errs = C.validateAppliance(raw);
    if (errs.length) { $('formError').textContent = errs.join(' '); return; }
    var a = C.normalizeAppliance(raw);
    var idx = state.appliances.findIndex(function (x) { return x.id === a.id; });
    if (idx >= 0) state.appliances[idx] = a; else state.appliances.push(a);
    els.dialog.close();
    render();
    toast('Peralatan "' + a.name + '" disimpan.');
  });

  els.rows.addEventListener('click', function (ev) {
    var editId = ev.target.getAttribute('data-edit');
    var delId = ev.target.getAttribute('data-del');
    if (editId) openDialog(state.appliances.find(function (a) { return a.id === editId; }));
    if (delId) {
      var target = state.appliances.find(function (a) { return a.id === delId; });
      if (target && confirm('Hapus "' + target.name + '" dari daftar?')) {
        state.appliances = state.appliances.filter(function (a) { return a.id !== delId; });
        render();
        toast('"' + target.name + '" dihapus.');
      }
    }
  });

  [els.search, els.filterCategory, els.sortBy].forEach(function (el) {
    el.addEventListener('input', function () {
      renderTable(C.summarize(state.appliances, state.settings));
    });
  });

  $('settingsForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var plan = C.planById($('setPlan').value);
    state.settings = C.normalizeSettings({
      planId: plan.id, va: plan.va, rate: Number($('setRate').value),
      ppjPercent: Number($('setPpj').value), adminFee: Number($('setAdmin').value),
      daysInMonth: Number($('setDays').value), budget: Number($('setBudget').value)
    });
    render();
    toast('Pengaturan tarif disimpan.');
  });

  $('scAppliance').addEventListener('change', syncScenarioDefaults);
  $('scenarioForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var id = $('scAppliance').value;
    var a = state.appliances.find(function (x) { return x.id === id; });
    if (!a) { els.scenarioResult.textContent = 'Belum ada peralatan.'; return; }
    var change = {};
    change[id] = {
      watt: Number($('scWatt').value), hoursPerDay: Number($('scHours').value),
      standbyWatt: $('scKillStandby').checked ? 0 : a.standbyWatt
    };
    var cmp = C.compareScenario(state.appliances, change, state.settings, Number($('scInvestment').value));
    if (cmp.savingMonth <= 0) {
      els.scenarioResult.innerHTML = 'Skenario ini <strong>tidak menghemat</strong> (' +
        C.formatRp(cmp.savingMonth) + '/bulan). Coba watt lebih kecil atau jam pakai lebih sedikit.';
      return;
    }
    els.scenarioResult.innerHTML =
      'Hemat <span class="big-save">' + C.formatRp(cmp.savingMonth) + '/bulan</span> (' +
      cmp.savingPercent.toString().replace('.', ',') + '%) = ' + C.formatRp(cmp.savingYear) + '/tahun, ' +
      C.formatKwh(cmp.savingKwhMonth) + '/bulan, CO₂ turun ±' + cmp.co2SavingKgMonth.toString().replace('.', ',') + ' kg/bulan.' +
      '<br>Tagihan: ' + C.formatRp(cmp.before.totalCost) + ' → <strong>' + C.formatRp(cmp.after.totalCost) + '</strong>/bulan.' +
      (cmp.paybackMonths !== null
        ? '<br>Investasi ' + C.formatRp(cmp.investment) + ' balik modal dalam <strong>±' +
          cmp.paybackMonths.toString().replace('.', ',') + ' bulan</strong>.'
        : '');
  });

  function loadSample() {
    if (state.appliances.length && !confirm('Ganti data saat ini dengan data contoh rumah tangga?')) return;
    state.appliances = C.sampleData();
    render();
    toast('Data contoh dimuat (' + state.appliances.length + ' peralatan).');
  }
  $('btnSample').addEventListener('click', loadSample);
  $('btnSample2').addEventListener('click', loadSample);

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url; link.download = filename;
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 500);
  }
  $('btnExportJson').addEventListener('click', function () {
    download('energiku-data.json', C.serialize(state.appliances, state.settings), 'application/json');
  });
  $('btnExportCsv').addEventListener('click', function () {
    download('energiku-peralatan.csv', C.toCSV(state.appliances, state.settings), 'text/csv');
  });
  $('fileImport').addEventListener('change', function (ev) {
    var file = ev.target.files[0];
    if (!file) return;
    file.text().then(function (text) {
      try {
        var result = C.parseImport(text);
        state.appliances = result.appliances;
        if (result.settings) { state.settings = result.settings; syncSettingsForm(); }
        render();
        toast('Impor berhasil: ' + result.appliances.length + ' peralatan' +
          (result.skipped.length ? ' (' + result.skipped.length + ' baris dilewati)' : '') + '.');
      } catch (e) {
        toast('Impor gagal: ' + e.message);
      }
      ev.target.value = '';
    });
  });

  window.addEventListener('resize', function () {
    drawProfile(C.peakAnalysis(state.appliances, state.settings));
  });

  initControls();
  render();
})();
