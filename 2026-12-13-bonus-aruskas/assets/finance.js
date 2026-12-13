/**
 * finance.js — logika inti ArusKas.
 *
 * Semua fungsi di file ini murni (pure): tidak menyentuh DOM, localStorage,
 * atau jaringan, sehingga bisa diuji langsung dengan `node --test`
 * (lihat tests/finance.test.js) dan dipakai ulang di browser lewat
 * `window.ArusKasFinance`.
 *
 * Bentuk transaksi:
 *   { id, date: 'YYYY-MM-DD', description, category,
 *     type: 'masuk' | 'keluar', amount: number (rupiah, > 0) }
 */
(function (global) {
  'use strict';

  var TYPES = ['masuk', 'keluar'];

  /* ---------------------------------------------------------- format */

  /** 1250000 -> "Rp1.250.000"; -50000 -> "-Rp50.000"; 0 -> "Rp0". */
  function formatRupiah(value) {
    var n = Math.round(Number(value) || 0);
    var sign = n < 0 ? '-' : '';
    var digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return sign + 'Rp' + digits;
  }

  /* ------------------------------------------------------ validasi */

  function isValidDateString(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    var parts = s.split('-').map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return d.getUTCFullYear() === parts[0] &&
           d.getUTCMonth() === parts[1] - 1 &&
           d.getUTCDate() === parts[2];
  }

  /** Mengembalikan array pesan error; kosong berarti transaksi valid. */
  function validateTransaction(tx) {
    var errors = [];
    if (!tx || typeof tx !== 'object') return ['transaksi kosong'];
    if (!isValidDateString(tx.date)) errors.push('tanggal harus format YYYY-MM-DD yang valid');
    if (!String(tx.description || '').trim()) errors.push('keterangan tidak boleh kosong');
    if (!String(tx.category || '').trim()) errors.push('kategori tidak boleh kosong');
    if (TYPES.indexOf(tx.type) === -1) errors.push('tipe harus "masuk" atau "keluar"');
    if (!(Number(tx.amount) > 0)) errors.push('nominal harus angka lebih dari 0');
    return errors;
  }

  function normalizeTransaction(tx) {
    return {
      id: tx.id || null,
      date: String(tx.date),
      description: String(tx.description).trim(),
      category: String(tx.category).trim(),
      type: tx.type,
      amount: Math.round(Number(tx.amount))
    };
  }

  /* ----------------------------------------------------------- CSV */

  var CSV_HEADER = ['tanggal', 'keterangan', 'kategori', 'tipe', 'nominal'];
  var HEADER_ALIASES = {
    tanggal: 'date', date: 'date',
    keterangan: 'description', description: 'description', deskripsi: 'description',
    kategori: 'category', category: 'category',
    tipe: 'type', type: 'type', jenis: 'type',
    nominal: 'amount', amount: 'amount', jumlah: 'amount'
  };
  var TYPE_ALIASES = {
    masuk: 'masuk', income: 'masuk', pemasukan: 'masuk', in: 'masuk',
    keluar: 'keluar', expense: 'keluar', pengeluaran: 'keluar', out: 'keluar'
  };

  /** Pecah satu baris CSV, mendukung field ber-quote dan koma di dalam quote. */
  function splitCSVLine(line) {
    var fields = [], cur = '', inQuotes = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') { cur += '"'; i++; }
          else inQuotes = false;
        } else cur += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { fields.push(cur); cur = ''; }
      else cur += ch;
    }
    fields.push(cur);
    return fields.map(function (f) { return f.trim(); });
  }

  /** "Rp1.250.000" / "1.250.000" / "1250000" / "75.000,50" -> 1250000 / 75001. */
  function parseAmount(raw) {
    var s = String(raw == null ? '' : raw).trim()
      .replace(/^rp\.?\s*/i, '')
      .replace(/\s/g, '');
    if (!s) return NaN;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, '').replace(',', '.');        // format Indonesia
    } else if (/^-?\d+,\d+$/.test(s)) {
      s = s.replace(',', '.');
    }
    var n = Number(s);
    return isFinite(n) ? Math.round(n) : NaN;
  }

  /**
   * Parse teks CSV menjadi transaksi.
   * Baris yang gagal tidak membatalkan impor: dikumpulkan di `errors`
   * dengan nomor baris (1-based, termasuk header) dan alasannya.
   * @returns {{transactions: object[], errors: {line:number, message:string}[]}}
   */
  function parseCSV(text) {
    var transactions = [], errors = [];
    var lines = String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);
    var headerIndex = -1, columns = null;

    for (var i = 0; i < lines.length; i++) {
      if (!lines[i].trim()) continue;
      var fields = splitCSVLine(lines[i]).map(function (f) { return f.toLowerCase(); });
      var mapped = fields.map(function (f) { return HEADER_ALIASES[f] || null; });
      if (mapped.indexOf('date') !== -1 && mapped.indexOf('amount') !== -1) {
        headerIndex = i; columns = mapped; break;
      }
      errors.push({ line: i + 1, message: 'header tidak dikenali, baris dilewati' });
      return { transactions: transactions, errors: errors };
    }
    if (headerIndex === -1) {
      return { transactions: [], errors: [{ line: 1, message: 'file kosong atau header tidak ditemukan' }] };
    }

    for (var r = headerIndex + 1; r < lines.length; r++) {
      if (!lines[r].trim()) continue;
      var row = splitCSVLine(lines[r]);
      var tx = {};
      columns.forEach(function (col, idx) { if (col) tx[col] = row[idx]; });
      tx.type = TYPE_ALIASES[String(tx.type || '').toLowerCase()] || tx.type;
      tx.amount = parseAmount(tx.amount);
      var problems = validateTransaction(tx);
      if (problems.length) {
        errors.push({ line: r + 1, message: problems.join('; ') });
      } else {
        transactions.push(normalizeTransaction(tx));
      }
    }
    return { transactions: transactions, errors: errors };
  }

  function csvEscape(value) {
    var s = String(value == null ? '' : value);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** Serialisasi transaksi ke CSV dengan header Bahasa Indonesia. */
  function toCSV(transactions) {
    var rows = [CSV_HEADER.join(',')];
    (transactions || []).forEach(function (tx) {
      rows.push([tx.date, tx.description, tx.category, tx.type, tx.amount]
        .map(csvEscape).join(','));
    });
    return rows.join('\n') + '\n';
  }

  /* ------------------------------------------------------- agregasi */

  function monthOf(dateStr) { return String(dateStr || '').slice(0, 7); }

  function daysInMonth(month) {           // month: 'YYYY-MM'
    var p = month.split('-').map(Number);
    return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate();
  }

  function filterMonth(transactions, month) {
    if (!month) return (transactions || []).slice();
    return (transactions || []).filter(function (tx) { return monthOf(tx.date) === month; });
  }

  /**
   * Ringkasan pemasukan/pengeluaran. Bila `month` diberikan, hanya bulan
   * itu yang dihitung dan rata-rata harian memakai jumlah hari di bulan tsb.
   */
  function summarize(transactions, month) {
    var rows = filterMonth(transactions, month);
    var income = 0, expense = 0;
    rows.forEach(function (tx) {
      if (tx.type === 'masuk') income += tx.amount; else expense += tx.amount;
    });
    var days = month ? daysInMonth(month)
      : Math.max(1, new Set(rows.map(function (tx) { return tx.date; })).size);
    return {
      income: income,
      expense: expense,
      balance: income - expense,
      count: rows.length,
      avgDailyExpense: Math.round(expense / days),
      savingsRate: income > 0 ? (income - expense) / income : 0
    };
  }

  /** Total per kategori untuk satu tipe, urut terbesar. share = porsi 0..1. */
  function groupByCategory(transactions, type) {
    var wanted = type || 'keluar';
    var map = new Map(), total = 0;
    (transactions || []).forEach(function (tx) {
      if (tx.type !== wanted) return;
      total += tx.amount;
      var entry = map.get(tx.category) || { category: tx.category, total: 0, count: 0 };
      entry.total += tx.amount; entry.count += 1;
      map.set(tx.category, entry);
    });
    return Array.from(map.values())
      .map(function (e) {
        e.share = total > 0 ? e.total / total : 0;
        return e;
      })
      .sort(function (a, b) { return b.total - a.total; });
  }

  /**
   * Deret harian satu bulan penuh (hari tanpa transaksi tetap muncul
   * dengan nilai 0) plus saldo kumulatif — siap digambar sebagai grafik.
   */
  function dailySeries(transactions, month) {
    var days = daysInMonth(month);
    var byDate = new Map();
    filterMonth(transactions, month).forEach(function (tx) {
      var entry = byDate.get(tx.date) || { income: 0, expense: 0 };
      if (tx.type === 'masuk') entry.income += tx.amount; else entry.expense += tx.amount;
      byDate.set(tx.date, entry);
    });
    var series = [], cumulative = 0;
    for (var d = 1; d <= days; d++) {
      var date = month + '-' + String(d).padStart(2, '0');
      var entry = byDate.get(date) || { income: 0, expense: 0 };
      var net = entry.income - entry.expense;
      cumulative += net;
      series.push({
        date: date, day: d,
        income: entry.income, expense: entry.expense,
        net: net, cumulative: cumulative
      });
    }
    return series;
  }

  /**
   * Status anggaran per kategori untuk satu bulan.
   * budgets: { [kategori]: nominalBulanan }
   */
  function budgetStatus(transactions, budgets, month) {
    var spent = new Map();
    groupByCategory(filterMonth(transactions, month), 'keluar')
      .forEach(function (e) { spent.set(e.category, e.total); });
    return Object.keys(budgets || {})
      .filter(function (cat) { return Number(budgets[cat]) > 0; })
      .map(function (cat) {
        var budget = Math.round(Number(budgets[cat]));
        var used = spent.get(cat) || 0;
        return {
          category: cat,
          budget: budget,
          spent: used,
          remaining: budget - used,
          ratio: budget > 0 ? used / budget : 0,
          over: used > budget,
          nearLimit: used <= budget && used / budget >= 0.8
        };
      })
      .sort(function (a, b) { return b.ratio - a.ratio; });
  }

  function previousMonth(month) {
    var p = month.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 2, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }

  /**
   * Insight otomatis untuk satu bulan: kategori pengeluaran terbesar,
   * tren pengeluaran vs bulan sebelumnya, hari terboros, savings rate.
   */
  function insights(transactions, month) {
    var rows = filterMonth(transactions, month);
    var summary = summarize(rows);
    var prevSummary = summarize(transactions, previousMonth(month));
    var categories = groupByCategory(rows, 'keluar');

    var perDay = new Map();
    rows.forEach(function (tx) {
      if (tx.type !== 'keluar') return;
      perDay.set(tx.date, (perDay.get(tx.date) || 0) + tx.amount);
    });
    var biggestDay = null;
    perDay.forEach(function (amount, date) {
      if (!biggestDay || amount > biggestDay.amount) biggestDay = { date: date, amount: amount };
    });

    var trendPct = null;
    if (prevSummary.expense > 0) {
      trendPct = (summary.expense - prevSummary.expense) / prevSummary.expense;
    }

    return {
      month: month,
      topCategory: categories.length ? categories[0].category : null,
      topCategoryAmount: categories.length ? categories[0].total : 0,
      topCategoryShare: categories.length ? categories[0].share : 0,
      expense: summary.expense,
      previousExpense: prevSummary.expense,
      trendPct: trendPct,
      trendDirection: trendPct === null ? 'baru'
        : trendPct > 0.02 ? 'naik' : trendPct < -0.02 ? 'turun' : 'stabil',
      biggestDay: biggestDay,
      savingsRate: summary.savingsRate,
      balance: summary.balance
    };
  }

  /**
   * Deret N bulan terakhir yang berakhir di `endMonth` (inklusif),
   * urut lama -> baru. Bulan tanpa transaksi tetap muncul bernilai 0,
   * jadi grafik perbandingan antar-bulan tidak bolong.
   */
  function monthlySeries(transactions, endMonth, count) {
    var n = Math.max(1, Math.min(24, Math.round(Number(count) || 6)));
    var months = [endMonth];
    while (months.length < n) months.unshift(previousMonth(months[0]));
    return months.map(function (month) {
      var s = summarize(transactions, month);
      return {
        month: month, income: s.income, expense: s.expense,
        balance: s.balance, count: s.count, savingsRate: s.savingsRate
      };
    });
  }

  /**
   * Proyeksi target tabungan dari rata-rata surplus bulanan.
   * currentSaved: tabungan saat ini; target: nominal tujuan;
   * monthlySurplus: rata-rata sisa per bulan (boleh dari monthlySeries).
   * Mengembalikan status 'tercapai' | 'berjalan' | 'macet' dan, bila
   * berjalan, berapa bulan lagi + bulan perkiraan tercapai (YYYY-MM).
   */
  function savingsGoalProjection(currentSaved, target, monthlySurplus, fromMonth) {
    var saved = Math.max(0, Math.round(Number(currentSaved) || 0));
    var goal = Math.round(Number(target) || 0);
    var surplus = Math.round(Number(monthlySurplus) || 0);
    if (goal <= 0) return { status: 'tanpa-target', remaining: 0, monthsLeft: null, etaMonth: null };
    var remaining = Math.max(0, goal - saved);
    if (remaining === 0) {
      return { status: 'tercapai', remaining: 0, monthsLeft: 0, etaMonth: fromMonth || null,
               progress: 1 };
    }
    if (surplus <= 0) {
      return { status: 'macet', remaining: remaining, monthsLeft: null, etaMonth: null,
               progress: saved / goal };
    }
    var monthsLeft = Math.ceil(remaining / surplus);
    var etaMonth = null;
    if (fromMonth && /^\d{4}-\d{2}$/.test(fromMonth)) {
      var p = fromMonth.split('-').map(Number);
      var d = new Date(Date.UTC(p[0], p[1] - 1 + monthsLeft, 1));
      etaMonth = d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
    }
    return { status: 'berjalan', remaining: remaining, monthsLeft: monthsLeft,
             etaMonth: etaMonth, progress: saved / goal };
  }

  /** Rata-rata surplus (masuk-keluar) dari bulan-bulan yang ada datanya. */
  function averageMonthlySurplus(transactions, endMonth, count) {
    var series = monthlySeries(transactions, endMonth, count)
      .filter(function (m) { return m.count > 0; });
    if (!series.length) return 0;
    var total = series.reduce(function (s, m) { return s + m.balance; }, 0);
    return Math.round(total / series.length);
  }

  var api = {
    TYPES: TYPES,
    formatRupiah: formatRupiah,
    isValidDateString: isValidDateString,
    validateTransaction: validateTransaction,
    parseAmount: parseAmount,
    parseCSV: parseCSV,
    toCSV: toCSV,
    summarize: summarize,
    groupByCategory: groupByCategory,
    dailySeries: dailySeries,
    budgetStatus: budgetStatus,
    insights: insights,
    previousMonth: previousMonth,
    daysInMonth: daysInMonth,
    monthlySeries: monthlySeries,
    savingsGoalProjection: savingsGoalProjection,
    averageMonthlySurplus: averageMonthlySurplus
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.ArusKasFinance = api;
})(typeof window !== 'undefined' ? window : globalThis);
