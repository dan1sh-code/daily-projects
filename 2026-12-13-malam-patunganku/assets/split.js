/**
 * PatunganKu — logika inti pembagian biaya & penyelesaian utang.
 * Murni (tanpa DOM) supaya bisa diuji dengan `node --test` dan dipakai di browser.
 * Semua uang dalam rupiah bulat (integer) agar tidak ada selisih pecahan.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatunganCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CATEGORIES = ['Makan', 'Transport', 'Penginapan', 'Tiket', 'Belanja', 'Hiburan', 'Lainnya'];

  function formatRupiah(n) {
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(Math.round(n));
    return sign + 'Rp' + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  /**
   * Bagi `total` (integer >= 0) menurut bobot {id: weight} dengan metode
   * largest-remainder: jumlah hasil SELALU tepat sama dengan total, dan
   * sisa pembulatan diberikan ke sisa pecahan terbesar (deterministik:
   * seri dipecahkan urutan id yang diberikan).
   */
  function allocate(total, weights) {
    if (!Number.isFinite(total) || total < 0) throw new Error('Total harus >= 0');
    total = Math.round(total);
    const ids = Object.keys(weights).filter((id) => weights[id] > 0);
    if (ids.length === 0) throw new Error('Minimal satu peserta dengan bobot > 0');
    const sumW = ids.reduce((s, id) => s + weights[id], 0);
    const rows = ids.map((id, i) => {
      const exact = (total * weights[id]) / sumW;
      return { id, i, base: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let remainder = total - rows.reduce((s, r) => s + r.base, 0);
    const order = [...rows].sort((a, b) => b.frac - a.frac || a.i - b.i);
    for (let k = 0; remainder > 0; k = (k + 1) % order.length) {
      order[k].base += 1;
      remainder -= 1;
    }
    const out = {};
    for (const r of rows) out[r.id] = r.base;
    return out;
  }

  /**
   * Hitung jatah tiap peserta untuk satu pengeluaran.
   * expense.split = { mode: 'equal'|'weights'|'exact', shares: {personId: number} }
   * - equal:   shares = {id: 1} untuk peserta terpilih
   * - weights: shares = bobot (mis. 2 = jatah dobel)
   * - exact:   shares = nominal rupiah persis; totalnya harus = amount
   */
  function splitShares(expense) {
    const { amount, split } = expense;
    if (!split || !split.shares) throw new Error('Data pembagian kosong');
    if (split.mode === 'exact') {
      const out = {};
      let sum = 0;
      for (const [id, v] of Object.entries(split.shares)) {
        if (v > 0) { out[id] = Math.round(v); sum += out[id]; }
      }
      if (Object.keys(out).length === 0) throw new Error('Minimal satu peserta');
      if (sum !== Math.round(amount)) {
        throw new Error(`Jumlah jatah (${formatRupiah(sum)}) harus sama dengan total (${formatRupiah(amount)})`);
      }
      return out;
    }
    return allocate(amount, split.shares);
  }

  function validateExpense(input, peopleIds) {
    const errors = [];
    if (!input.title || !String(input.title).trim()) errors.push('Judul pengeluaran wajib diisi');
    if (!Number.isFinite(input.amount) || input.amount <= 0) errors.push('Nominal harus lebih dari 0');
    if (!peopleIds.includes(input.payerId)) errors.push('Pembayar tidak ditemukan di grup');
    const participants = Object.entries((input.split && input.split.shares) || {})
      .filter(([, v]) => v > 0).map(([id]) => id);
    if (participants.length === 0) errors.push('Pilih minimal satu peserta patungan');
    for (const id of participants) {
      if (!peopleIds.includes(id)) errors.push('Ada peserta yang tidak ada di grup');
    }
    if (errors.length === 0) {
      try { splitShares(input); } catch (e) { errors.push(e.message); }
    }
    return errors;
  }

  /** Saldo per orang: paid (dibayar), owed (jatah), net = paid - owed. */
  function computeBalances(people, expenses) {
    const bal = {};
    for (const p of people) bal[p.id] = { id: p.id, name: p.name, paid: 0, owed: 0, net: 0 };
    for (const ex of expenses) {
      if (bal[ex.payerId]) bal[ex.payerId].paid += Math.round(ex.amount);
      const shares = splitShares(ex);
      for (const [id, v] of Object.entries(shares)) {
        if (bal[id]) bal[id].owed += v;
      }
    }
    for (const b of Object.values(bal)) b.net = b.paid - b.owed;
    return bal;
  }

  /**
   * Rencana penyelesaian utang dengan transfer sesedikit mungkin (greedy:
   * selalu pasangkan kreditur terbesar dengan debitur terbesar).
   * Hasil: [{fromId, toId, amount}] — total yang berpindah = total utang,
   * dan setelah semua transfer saldo semua orang nol.
   */
  function settleDebts(balances) {
    const creditors = Object.values(balances)
      .filter((b) => b.net > 0).map((b) => ({ id: b.id, amt: b.net }))
      .sort((a, b) => b.amt - a.amt);
    const debtors = Object.values(balances)
      .filter((b) => b.net < 0).map((b) => ({ id: b.id, amt: -b.net }))
      .sort((a, b) => b.amt - a.amt);
    const transfers = [];
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const pay = Math.min(debtors[i].amt, creditors[j].amt);
      if (pay > 0) transfers.push({ fromId: debtors[i].id, toId: creditors[j].id, amount: pay });
      debtors[i].amt -= pay;
      creditors[j].amt -= pay;
      if (debtors[i].amt === 0) i += 1;
      if (creditors[j].amt === 0) j += 1;
    }
    return transfers;
  }

  function summarizeCategories(expenses) {
    const map = {};
    for (const ex of expenses) {
      const c = ex.category || 'Lainnya';
      if (!map[c]) map[c] = { category: c, total: 0, count: 0 };
      map[c].total += Math.round(ex.amount);
      map[c].count += 1;
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }

  function filterExpenses(expenses, { query = '', category = '', payerId = '' } = {}) {
    const q = query.trim().toLowerCase();
    return expenses.filter((ex) => {
      if (category && ex.category !== category) return false;
      if (payerId && ex.payerId !== payerId) return false;
      if (q && !ex.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function insights(people, expenses, balances, transfers) {
    const out = [];
    const total = expenses.reduce((s, e) => s + Math.round(e.amount), 0);
    if (expenses.length === 0 || people.length === 0) return out;
    const cats = summarizeCategories(expenses);
    if (cats.length) {
      const pct = Math.round((cats[0].total / total) * 100);
      out.push(`Kategori terbesar: ${cats[0].category} (${formatRupiah(cats[0].total)}, ${pct}% dari total).`);
    }
    const biggest = [...expenses].sort((a, b) => b.amount - a.amount)[0];
    out.push(`Pengeluaran terbesar: "${biggest.title}" sebesar ${formatRupiah(biggest.amount)}.`);
    const topPayer = Object.values(balances).sort((a, b) => b.paid - a.paid)[0];
    if (topPayer && topPayer.paid > 0) {
      out.push(`${topPayer.name} paling sering nalangin dulu: total ${formatRupiah(topPayer.paid)}.`);
    }
    out.push(`Rata-rata jatah per orang: ${formatRupiah(total / people.length)}.`);
    const naive = people.length * (people.length - 1) / 2;
    if (transfers.length > 0 && naive > transfers.length) {
      out.push(`Penyederhanaan utang memangkas transfer dari maks. ${naive} pasangan jadi ${transfers.length} transfer saja.`);
    }
    if (transfers.length === 0) out.push('Semua sudah impas — tidak ada yang perlu transfer. 🎉');
    return out;
  }

  function csvEscape(v) {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function expensesToCSV(expenses, people) {
    const name = (id) => (people.find((p) => p.id === id) || {}).name || id;
    const head = ['tanggal', 'judul', 'kategori', 'nominal', 'dibayar_oleh', 'peserta', 'mode_bagi'];
    const lines = [head.join(',')];
    for (const ex of [...expenses].sort((a, b) => (a.date || '').localeCompare(b.date || ''))) {
      const shares = splitShares(ex);
      const peserta = Object.entries(shares).map(([id, v]) => `${name(id)}:${v}`).join('; ');
      lines.push([ex.date || '', ex.title, ex.category || 'Lainnya', Math.round(ex.amount),
        name(ex.payerId), peserta, ex.split.mode].map(csvEscape).join(','));
    }
    return lines.join('\n') + '\n';
  }

  function settlementText(groupName, transfers, people) {
    const name = (id) => (people.find((p) => p.id === id) || {}).name || id;
    if (transfers.length === 0) return `Patungan "${groupName}": semua sudah impas 🎉`;
    const lines = [`💸 Penyelesaian patungan "${groupName}":`];
    for (const t of transfers) lines.push(`• ${name(t.fromId)} → ${name(t.toId)}: ${formatRupiah(t.amount)}`);
    lines.push('Dihitung pakai PatunganKu (transfer sudah disederhanakan seminimal mungkin).');
    return lines.join('\n');
  }

  /**
   * Tautan berbagi: satu grup di-encode ke string base64url yang aman
   * ditempel di URL hash (#share=...), jadi teman bisa membuka saldo grup
   * tanpa akun/server. UTF-8 aman (nama beraksen/emoji tidak rusak).
   * decodeShareLink mengembalikan grup yang sudah divalidasi bentuknya,
   * atau melempar Error bila string rusak/bukan grup PatunganKu.
   */
  function encodeShareLink(group) {
    if (!group || !Array.isArray(group.people) || !Array.isArray(group.expenses)) {
      throw new Error('Grup tidak valid untuk dibagikan');
    }
    const payload = JSON.stringify({
      v: 1, name: String(group.name || 'Grup patungan'),
      people: group.people, expenses: group.expenses,
      doneSettlements: group.doneSettlements || [],
    });
    const bytes = new TextEncoder().encode(payload);
    let bin = '';
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decodeShareLink(encoded) {
    if (!encoded || typeof encoded !== 'string') throw new Error('Tautan berbagi kosong');
    const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
    let payload;
    try {
      const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { throw new Error('Tautan berbagi rusak atau tidak dikenali'); }
    if (!payload || payload.v !== 1 || !Array.isArray(payload.people) ||
        !Array.isArray(payload.expenses)) {
      throw new Error('Tautan berbagi bukan grup PatunganKu');
    }
    for (const p of payload.people) {
      if (!p || !p.id || !p.name) throw new Error('Data anggota di tautan tidak valid');
    }
    const ids = payload.people.map((p) => p.id);
    for (const ex of payload.expenses) {
      const errors = validateExpense(ex, ids);
      if (errors.length) throw new Error('Data pengeluaran di tautan tidak valid: ' + errors[0]);
    }
    return {
      name: String(payload.name || 'Grup patungan'),
      people: payload.people, expenses: payload.expenses,
      doneSettlements: Array.isArray(payload.doneSettlements) ? payload.doneSettlements : [],
    };
  }

  return {
    CATEGORIES, formatRupiah, allocate, splitShares, validateExpense,
    computeBalances, settleDebts, summarizeCategories, filterExpenses,
    insights, expensesToCSV, settlementText, encodeShareLink, decodeShareLink,
  };
});
