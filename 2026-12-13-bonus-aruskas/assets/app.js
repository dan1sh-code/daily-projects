/**
 * app.js — lapisan UI ArusKas.
 * Semua perhitungan memakai fungsi murni dari assets/finance.js;
 * file ini hanya mengurus state, localStorage, render, dan grafik canvas.
 */
(function () {
  'use strict';
  var F = window.ArusKasFinance;

  var CATEGORIES = ['Gaji', 'Freelance', 'Makanan', 'Transportasi', 'Belanja',
    'Tagihan', 'Hiburan', 'Kesehatan', 'Pendidikan', 'Lainnya'];
  var BUDGET_CATEGORIES = ['Makanan', 'Transportasi', 'Belanja', 'Tagihan', 'Hiburan'];
  var PALETTE = ['#0e7c6b', '#e8a13a', '#d9534f', '#4a7fc9', '#8a63c9',
    '#159a6c', '#c95d8f', '#5f7670', '#b98a52', '#3aa6a0'];
  var LS_TX = 'aruskas.transactions.v1';
  var LS_BUDGET = 'aruskas.budgets.v1';
  var LS_GOAL = 'aruskas.goal.v1';

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    transactions: [],
    budgets: { Makanan: 1500000, Transportasi: 600000, Belanja: 800000, Tagihan: 900000, Hiburan: 400000 },
    month: currentMonth(),
    search: '', category: '', type: '',
    goal: { saved: 0, target: 0 }
  };

  /* -------------------------------------------------------- data */

  function currentMonth() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function dayIn(month, day) {
    var max = F.daysInMonth(month);
    return month + '-' + String(Math.min(day, max)).padStart(2, '0');
  }

  /** Data contoh realistis dua bulan, relatif terhadap bulan berjalan. */
  function seedData() {
    var m = currentMonth(), p = F.previousMonth(m);
    var rows = [
      [p, 1, 'Gaji bulanan', 'Gaji', 'masuk', 6500000],
      [p, 3, 'Belanja bulanan supermarket', 'Belanja', 'keluar', 875000],
      [p, 5, 'Listrik + internet', 'Tagihan', 'keluar', 620000],
      [p, 8, 'Makan di luar bareng teman', 'Makanan', 'keluar', 240000],
      [p, 12, 'Bensin motor', 'Transportasi', 'keluar', 150000],
      [p, 15, 'Proyek freelance landing page', 'Freelance', 'masuk', 1500000],
      [p, 18, 'Nonton + popcorn', 'Hiburan', 'keluar', 180000],
      [p, 22, 'Kopi dan camilan kerja', 'Makanan', 'keluar', 135000],
      [m, 1, 'Gaji bulanan', 'Gaji', 'masuk', 6500000],
      [m, 2, 'Belanja bulanan supermarket', 'Belanja', 'keluar', 920000],
      [m, 3, 'Listrik + internet', 'Tagihan', 'keluar', 645000],
      [m, 4, 'Makan siang kantor', 'Makanan', 'keluar', 45000],
      [m, 5, 'Transportasi ojol', 'Transportasi', 'keluar', 68000],
      [m, 6, 'Kopi susu', 'Makanan', 'keluar', 28000],
      [m, 7, 'Buku pemrograman', 'Pendidikan', 'keluar', 210000],
      [m, 8, 'Makan malam keluarga', 'Makanan', 'keluar', 385000],
      [m, 9, 'Bensin motor', 'Transportasi', 'keluar', 150000],
      [m, 10, 'Langganan streaming', 'Hiburan', 'keluar', 79000],
      [m, 11, 'Vitamin dan obat', 'Kesehatan', 'keluar', 165000],
      [m, 12, 'Proyek freelance dashboard', 'Freelance', 'masuk', 2000000]
    ];
    return rows.map(function (r) {
      return { id: uid(), date: dayIn(r[0], r[1]), description: r[2], category: r[3], type: r[4], amount: r[5] };
    });
  }

  function load() {
    try {
      var rawTx = localStorage.getItem(LS_TX);
      state.transactions = rawTx ? JSON.parse(rawTx) : seedData();
      var rawBudget = localStorage.getItem(LS_BUDGET);
      if (rawBudget) state.budgets = Object.assign(state.budgets, JSON.parse(rawBudget));
      var rawGoal = localStorage.getItem(LS_GOAL);
      if (rawGoal) state.goal = Object.assign(state.goal, JSON.parse(rawGoal));
    } catch (e) {
      state.transactions = seedData();
    }
    save();
  }
  function save() {
    try {
      localStorage.setItem(LS_TX, JSON.stringify(state.transactions));
      localStorage.setItem(LS_BUDGET, JSON.stringify(state.budgets));
      localStorage.setItem(LS_GOAL, JSON.stringify(state.goal));
    } catch (e) { /* mode privat: aplikasi tetap jalan tanpa persistensi */ }
  }

  /* ------------------------------------------------------ render */

  function monthRows() {
    return state.transactions.filter(function (tx) { return tx.date.slice(0, 7) === state.month; });
  }
  function visibleRows() {
    return monthRows()
      .filter(function (tx) { return !state.category || tx.category === state.category; })
      .filter(function (tx) { return !state.type || tx.type === state.type; })
      .filter(function (tx) {
        return !state.search ||
          tx.description.toLowerCase().indexOf(state.search.toLowerCase()) !== -1;
      })
      .sort(function (a, b) { return b.date.localeCompare(a.date); });
  }

  function renderSummary() {
    var s = F.summarize(state.transactions, state.month);
    $('sum-income').textContent = F.formatRupiah(s.income);
    $('sum-expense').textContent = F.formatRupiah(s.expense);
    $('sum-balance').textContent = F.formatRupiah(s.balance);
    $('sum-avg').textContent = F.formatRupiah(s.avgDailyExpense);
    $('sum-income-note').textContent = s.count + ' transaksi tercatat bulan ini';
    $('sum-expense-note').textContent = s.income > 0
      ? Math.round((s.expense / s.income) * 100) + '% dari pemasukan' : 'belum ada pemasukan';
    $('sum-balance-note').textContent = 'savings rate ' + Math.round(s.savingsRate * 100) + '%';
    $('sum-avg-note').textContent = 'dihitung dari ' + F.daysInMonth(state.month) + ' hari';
    document.querySelector('.card-balance').classList.toggle('negative', s.balance < 0);
  }

  function setupCanvas(canvas) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var width = canvas.clientWidth || canvas.parentElement.clientWidth - 40;
    var height = Number(canvas.getAttribute('height'));
    canvas.width = width * dpr; canvas.height = height * dpr;
    canvas.style.height = height + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, width: width, height: height };
  }

  function renderDailyChart() {
    var canvas = $('chart-daily');
    var series = F.dailySeries(state.transactions, state.month);
    var hasData = series.some(function (d) { return d.income || d.expense; });
    canvas.hidden = !hasData;
    $('chart-daily-empty').hidden = hasData;
    if (!hasData) return;

    var c = setupCanvas(canvas), ctx = c.ctx;
    var padL = 8, padR = 8, padT = 14, padB = 24;
    var plotW = c.width - padL - padR, plotH = c.height - padT - padB;
    var maxBar = Math.max.apply(null, series.map(function (d) { return Math.max(d.income, d.expense); }).concat([1]));
    var maxCum = Math.max.apply(null, series.map(function (d) { return d.cumulative; }).concat([1]));
    var minCum = Math.min.apply(null, series.map(function (d) { return d.cumulative; }).concat([0]));
    var step = plotW / series.length;
    var barW = Math.max(2, step * 0.32);

    ctx.strokeStyle = '#dce7e2'; ctx.lineWidth = 1;
    for (var g = 0; g <= 3; g++) {
      var gy = padT + (plotH / 3) * g;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(c.width - padR, gy); ctx.stroke();
    }

    series.forEach(function (d, i) {
      var x = padL + step * i + step / 2;
      ctx.fillStyle = '#159a6c';
      var hi = (d.income / maxBar) * plotH * 0.92;
      ctx.fillRect(x - barW - 1, padT + plotH - hi, barW, hi);
      ctx.fillStyle = '#d9534f';
      var he = (d.expense / maxBar) * plotH * 0.92;
      ctx.fillRect(x + 1, padT + plotH - he, barW, he);
      if (d.day === 1 || d.day % 5 === 0) {
        ctx.fillStyle = '#5f7670'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
        ctx.fillText(String(d.day), x, c.height - 8);
      }
    });

    ctx.strokeStyle = '#0e7c6b'; ctx.lineWidth = 2.4; ctx.beginPath();
    series.forEach(function (d, i) {
      var x = padL + step * i + step / 2;
      var y = padT + plotH - ((d.cumulative - minCum) / (maxCum - minCum || 1)) * plotH * 0.92;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function renderCategoryChart() {
    var canvas = $('chart-category');
    var groups = F.groupByCategory(monthRows(), 'keluar');
    canvas.hidden = groups.length === 0;
    $('category-empty').hidden = groups.length > 0;
    $('category-list').innerHTML = groups.map(function (g, i) {
      return '<li><span><i class="dot" style="background:' + PALETTE[i % PALETTE.length] + '"></i>' +
        escapeHtml(g.category) + '</span><span>' + F.formatRupiah(g.total) +
        ' <span class="share">(' + Math.round(g.share * 100) + '%)</span></span></li>';
    }).join('');
    if (!groups.length) return;

    var c = setupCanvas(canvas), ctx = c.ctx;
    var cx = c.width / 2, cy = c.height / 2;
    var radius = Math.min(cx, cy) - 14, inner = radius * 0.58;
    var start = -Math.PI / 2;
    groups.forEach(function (g, i) {
      var sweep = g.share * Math.PI * 2;
      ctx.fillStyle = PALETTE[i % PALETTE.length];
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + sweep);
      ctx.arc(cx, cy, inner, start + sweep, start, true);
      ctx.closePath(); ctx.fill();
      start += sweep;
    });
    var total = groups.reduce(function (sum, g) { return sum + g.total; }, 0);
    ctx.fillStyle = '#16302a'; ctx.textAlign = 'center';
    ctx.font = '700 17px system-ui';
    ctx.fillText(F.formatRupiah(total), cx, cy + 2);
    ctx.fillStyle = '#5f7670'; ctx.font = '11px system-ui';
    ctx.fillText('total pengeluaran', cx, cy + 20);
  }

  function renderInsights() {
    var ins = F.insights(state.transactions, state.month);
    var items = [];
    if (ins.topCategory) {
      items.push('Pengeluaran terbesar: <b>' + escapeHtml(ins.topCategory) + '</b> sebesar <b>' +
        F.formatRupiah(ins.topCategoryAmount) + '</b> (' + Math.round(ins.topCategoryShare * 100) +
        '% dari total pengeluaran).');
    }
    if (ins.trendPct === null) {
      items.push('Belum ada data bulan sebelumnya untuk dibandingkan — tren akan muncul mulai bulan depan.');
    } else {
      var pct = Math.abs(Math.round(ins.trendPct * 100));
      if (ins.trendDirection === 'naik') {
        items.push('Pengeluaran <span class="warn">naik ' + pct + '%</span> dibanding bulan lalu (' +
          F.formatRupiah(ins.previousExpense) + ' → ' + F.formatRupiah(ins.expense) + ').');
      } else if (ins.trendDirection === 'turun') {
        items.push('Pengeluaran <b>turun ' + pct + '%</b> dibanding bulan lalu (' +
          F.formatRupiah(ins.previousExpense) + ' → ' + F.formatRupiah(ins.expense) + '). Pertahankan!');
      } else {
        items.push('Pengeluaran stabil dibanding bulan lalu (selisih ' + pct + '%).');
      }
    }
    if (ins.biggestDay) {
      items.push('Hari terboros: <b>' + formatDate(ins.biggestDay.date) + '</b> dengan pengeluaran <b>' +
        F.formatRupiah(ins.biggestDay.amount) + '</b>.');
    }
    items.push(ins.balance >= 0
      ? 'Saldo bulan ini positif <b>' + F.formatRupiah(ins.balance) + '</b> — savings rate ' +
        Math.round(ins.savingsRate * 100) + '%.'
      : 'Saldo bulan ini <span class="warn">minus ' + F.formatRupiah(-ins.balance) +
        '</span> — pengeluaran melebihi pemasukan.');
    $('insights').innerHTML = items.map(function (t) { return '<li>' + t + '</li>'; }).join('');
  }

  function renderBudgets() {
    var statuses = F.budgetStatus(state.transactions, state.budgets, state.month);
    $('budget-list').innerHTML = BUDGET_CATEGORIES.map(function (cat) {
      var s = statuses.find(function (x) { return x.category === cat; }) ||
        { category: cat, budget: state.budgets[cat] || 0, spent: 0, remaining: state.budgets[cat] || 0, ratio: 0, over: false, nearLimit: false };
      var pct = Math.min(100, Math.round(s.ratio * 100));
      var alert = s.over
        ? '⚠ Lewat anggaran sebesar ' + F.formatRupiah(-s.remaining)
        : s.nearLimit ? '⚠ Sudah ' + pct + '% — hati-hati, sisa ' + F.formatRupiah(s.remaining)
        : 'Sisa ' + F.formatRupiah(s.remaining);
      return '<div class="budget' + (s.over ? ' over' : s.nearLimit ? ' near' : '') + '">' +
        '<div class="budget-top"><h3>' + escapeHtml(cat) + '</h3>' +
        '<label class="sr-only" for="budget-' + cat + '">Anggaran ' + escapeHtml(cat) + '</label>' +
        '<input id="budget-' + cat + '" type="number" min="0" step="50000" value="' + s.budget +
        '" data-budget="' + escapeHtml(cat) + '" /></div>' +
        '<p class="budget-meta">Terpakai ' + F.formatRupiah(s.spent) + ' dari ' + F.formatRupiah(s.budget) +
        ' (' + pct + '%)</p>' +
        '<div class="progress"><div style="width:' + pct + '%"></div></div>' +
        '<p class="budget-alert">' + alert + '</p></div>';
    }).join('');

    document.querySelectorAll('[data-budget]').forEach(function (input) {
      input.addEventListener('change', function () {
        var value = Math.max(0, Math.round(Number(input.value) || 0));
        state.budgets[input.dataset.budget] = value;
        save(); renderBudgets();
        toast('Anggaran ' + input.dataset.budget + ' diatur ke ' + F.formatRupiah(value) + '.');
      });
    });
  }

  function renderTable() {
    var rows = visibleRows();
    $('tx-empty').hidden = rows.length > 0;
    $('tx-body').innerHTML = rows.map(function (tx) {
      var sign = tx.type === 'masuk' ? '+' : '−';
      return '<tr>' +
        '<td>' + formatDate(tx.date) + '</td>' +
        '<td class="desc">' + escapeHtml(tx.description) + '</td>' +
        '<td><span class="chip">' + escapeHtml(tx.category) + '</span></td>' +
        '<td class="num ' + (tx.type === 'masuk' ? 'amount-in' : 'amount-out') + '">' +
          sign + F.formatRupiah(tx.amount) + '</td>' +
        '<td><div class="row-actions">' +
          '<button type="button" class="icon-btn" data-edit="' + tx.id + '">Ubah</button>' +
          '<button type="button" class="icon-btn" data-delete="' + tx.id + '">Hapus</button>' +
        '</div></td></tr>';
    }).join('');

    document.querySelectorAll('[data-edit]').forEach(function (btn) {
      btn.addEventListener('click', function () { openDialog(btn.dataset.edit); });
    });
    document.querySelectorAll('[data-delete]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tx = state.transactions.find(function (t) { return t.id === btn.dataset.delete; });
        if (!tx || !window.confirm('Hapus transaksi "' + tx.description + '"?')) return;
        state.transactions = state.transactions.filter(function (t) { return t.id !== tx.id; });
        save(); renderAll();
        toast('Transaksi dihapus.');
      });
    });
  }

  var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
                     'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function monthLabel(month) {
    var p = month.split('-');
    return MONTH_NAMES[Number(p[1]) - 1] + ' ' + p[0].slice(2);
  }

  function renderMonthlyChart() {
    var series = F.monthlySeries(state.transactions, state.month, 6);
    $('monthly-list').innerHTML = series.map(function (m) {
      return '<li><span>' + monthLabel(m.month) + '</span><span>' +
        F.formatRupiah(m.income) + ' masuk · ' + F.formatRupiah(m.expense) +
        ' keluar · <b>' + (m.balance >= 0 ? '+' : '') + F.formatRupiah(m.balance) +
        '</b></span></li>';
    }).join('');
    var canvas = $('chart-monthly');
    var c = setupCanvas(canvas), ctx = c.ctx;
    var padT = 14, padB = 26, plotH = c.height - padT - padB;
    var maxBar = Math.max.apply(null, series.map(function (m) {
      return Math.max(m.income, m.expense);
    }).concat([1]));
    var step = c.width / series.length;
    var barW = Math.min(34, step * 0.3);
    ctx.strokeStyle = '#dce7e2'; ctx.lineWidth = 1;
    for (var g = 0; g <= 3; g++) {
      var gy = padT + (plotH / 3) * g;
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(c.width, gy); ctx.stroke();
    }
    series.forEach(function (m, i) {
      var x = step * i + step / 2;
      ctx.fillStyle = '#159a6c';
      var hi = (m.income / maxBar) * plotH * 0.92;
      ctx.fillRect(x - barW - 2, padT + plotH - hi, barW, hi);
      ctx.fillStyle = '#d9534f';
      var he = (m.expense / maxBar) * plotH * 0.92;
      ctx.fillRect(x + 2, padT + plotH - he, barW, he);
      ctx.fillStyle = '#5f7670'; ctx.font = '11px system-ui'; ctx.textAlign = 'center';
      ctx.fillText(monthLabel(m.month), x, c.height - 8);
    });
  }

  function renderGoal() {
    var savedInput = $('goal-saved'), targetInput = $('goal-target');
    if (document.activeElement !== savedInput) savedInput.value = state.goal.saved || '';
    if (document.activeElement !== targetInput) targetInput.value = state.goal.target || '';
    var surplus = F.averageMonthlySurplus(state.transactions, state.month, 6);
    var proj = F.savingsGoalProjection(state.goal.saved, state.goal.target, surplus, state.month);
    var pct = Math.min(100, Math.round((proj.progress || 0) * 100));
    $('goal-progress').style.width = pct + '%';
    var note;
    if (proj.status === 'tanpa-target') {
      note = 'Isi tabungan saat ini dan target untuk melihat proyeksi. ' +
        'Rata-rata surplusmu: ' + F.formatRupiah(surplus) + '/bulan.';
    } else if (proj.status === 'tercapai') {
      note = '🎉 Target ' + F.formatRupiah(state.goal.target) + ' sudah tercapai!';
    } else if (proj.status === 'macet') {
      note = 'Sisa ' + F.formatRupiah(proj.remaining) + ', tapi rata-rata surplusmu ' +
        F.formatRupiah(surplus) + '/bulan — target belum akan tercapai. ' +
        'Kurangi pengeluaran atau tambah pemasukan dulu ya.';
    } else {
      note = 'Sudah ' + pct + '% (' + F.formatRupiah(state.goal.saved) + ' dari ' +
        F.formatRupiah(state.goal.target) + '). Dengan surplus rata-rata ' +
        F.formatRupiah(surplus) + '/bulan, target tercapai sekitar ' +
        proj.monthsLeft + ' bulan lagi (' + monthLabel(proj.etaMonth) + ').';
    }
    $('goal-note').textContent = note;
  }

  function renderAll() {
    renderSummary();
    renderDailyChart();
    renderCategoryChart();
    renderInsights();
    renderBudgets();
    renderMonthlyChart();
    renderGoal();
    renderTable();
  }

  /* ------------------------------------------------------ util UI */

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function formatDate(iso) {
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    var p = iso.split('-');
    return Number(p[2]) + ' ' + months[Number(p[1]) - 1] + ' ' + p[0];
  }
  var toastTimer = null;
  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 4200);
  }

  /* -------------------------------------------------------- CRUD */

  function openDialog(id) {
    var tx = id ? state.transactions.find(function (t) { return t.id === id; }) : null;
    $('tx-form-title').textContent = tx ? 'Ubah transaksi' : 'Tambah transaksi';
    $('f-id').value = tx ? tx.id : '';
    $('f-date').value = tx ? tx.date : new Date().toISOString().slice(0, 10);
    $('f-description').value = tx ? tx.description : '';
    $('f-category').value = tx ? tx.category : 'Makanan';
    $('f-type').value = tx ? tx.type : 'keluar';
    $('f-amount').value = tx ? tx.amount : '';
    $('f-error').hidden = true;
    $('tx-dialog').showModal();
  }

  function onSubmit(event) {
    event.preventDefault();
    var tx = {
      id: $('f-id').value || uid(),
      date: $('f-date').value,
      description: $('f-description').value,
      category: $('f-category').value,
      type: $('f-type').value,
      amount: Number($('f-amount').value)
    };
    var errors = F.validateTransaction(tx);
    if (errors.length) {
      var el = $('f-error');
      el.textContent = errors.join('; ') + '.';
      el.hidden = false;
      return;
    }
    var index = state.transactions.findIndex(function (t) { return t.id === tx.id; });
    if (index >= 0) state.transactions[index] = tx; else state.transactions.push(tx);
    state.month = tx.date.slice(0, 7);
    $('filter-month').value = state.month;
    save(); renderAll();
    $('tx-dialog').close();
    toast('Transaksi tersimpan: ' + tx.description + ' ' + F.formatRupiah(tx.amount) + '.');
  }

  /* -------------------------------------------------- impor/ekspor */

  function onImportFile(file) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = F.parseCSV(String(reader.result || ''));
      result.transactions.forEach(function (tx) {
        tx.id = uid();
        state.transactions.push(tx);
        if (!CATEGORIES.includes(tx.category)) CATEGORIES.push(tx.category);
      });
      save(); buildCategoryOptions(); renderAll();
      var message = 'Impor selesai: ' + result.transactions.length + ' transaksi masuk';
      if (result.errors.length) {
        message += ', ' + result.errors.length + ' baris gagal (' +
          result.errors.slice(0, 3).map(function (e) { return 'baris ' + e.line + ': ' + e.message; }).join(' | ') +
          (result.errors.length > 3 ? ' | …' : '') + ')';
      }
      toast(message + '.');
    };
    reader.readAsText(file);
  }

  function onExport() {
    var rows = state.transactions.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var blob = new Blob([F.toCSV(rows)], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'aruskas-transaksi.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    toast(rows.length + ' transaksi diekspor ke CSV.');
  }

  /* --------------------------------------------------------- init */

  function buildCategoryOptions() {
    var known = new Set(CATEGORIES);
    state.transactions.forEach(function (tx) { known.add(tx.category); });
    var options = Array.from(known).sort();
    $('f-category').innerHTML = options.map(function (c) {
      return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
    }).join('');
    $('filter-category').innerHTML = '<option value="">Semua kategori</option>' +
      options.map(function (c) {
        return '<option value="' + escapeHtml(c) + '"' +
          (state.category === c ? ' selected' : '') + '>' + escapeHtml(c) + '</option>';
      }).join('');
  }

  function init() {
    load();
    $('filter-month').value = state.month;
    buildCategoryOptions();
    renderAll();

    $('filter-month').addEventListener('change', function (e) {
      if (e.target.value) { state.month = e.target.value; renderAll(); }
    });
    $('filter-search').addEventListener('input', function (e) { state.search = e.target.value; renderTable(); });
    $('filter-category').addEventListener('change', function (e) { state.category = e.target.value; renderTable(); });
    $('filter-type').addEventListener('change', function (e) { state.type = e.target.value; renderTable(); });

    $('btn-add').addEventListener('click', function () { openDialog(null); });
    $('btn-add-empty').addEventListener('click', function () { openDialog(null); });
    $('btn-cancel').addEventListener('click', function () { $('tx-dialog').close(); });
    $('tx-form').addEventListener('submit', onSubmit);

    ['goal-saved', 'goal-target'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        state.goal.saved = Math.max(0, Math.round(Number($('goal-saved').value) || 0));
        state.goal.target = Math.max(0, Math.round(Number($('goal-target').value) || 0));
        save(); renderGoal();
      });
    });

    $('btn-import').addEventListener('click', function () { $('input-import').click(); });
    $('input-import').addEventListener('change', function (e) {
      if (e.target.files[0]) onImportFile(e.target.files[0]);
      e.target.value = '';
    });
    $('btn-export').addEventListener('click', onExport);

    $('btn-reset').addEventListener('click', function () {
      if (!window.confirm('Ganti semua data dengan data contoh?')) return;
      state.transactions = seedData();
      state.month = currentMonth();
      $('filter-month').value = state.month;
      save(); buildCategoryOptions(); renderAll();
      toast('Data contoh dimuat ulang.');
    });
    $('btn-clear').addEventListener('click', function () {
      if (!window.confirm('Hapus SEMUA transaksi? Tindakan ini tidak bisa dibatalkan.')) return;
      state.transactions = [];
      save(); renderAll();
      toast('Semua data dihapus.');
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        renderDailyChart(); renderCategoryChart(); renderMonthlyChart();
      }, 160);
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
