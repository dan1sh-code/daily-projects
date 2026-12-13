/* PatunganKu — UI. Logika hitung ada di split.js (PatunganCore). */
(function () {
  'use strict';
  const C = window.PatunganCore;
  const KEY = 'patunganku-v1';
  const COLORS = ['#4f46e5', '#0e9f6e', '#e8590c', '#c2255c', '#1971c2', '#7048e8', '#0b7285', '#e67700', '#5f3dc4', '#2b8a3e'];
  const CAT_COLORS = ['#4f46e5', '#0e9f6e', '#e8590c', '#c2255c', '#1971c2', '#7048e8', '#868e96'];
  const $ = (id) => document.getElementById(id);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function sampleGroup() {
    const people = ['Fadhlan', 'Budi', 'Sari', 'Rina'].map((name, i) => ({ id: 'p' + i, name, color: COLORS[i] }));
    const all = Object.fromEntries(people.map((p) => [p.id, 1]));
    return {
      id: uid(), name: 'Liburan Jogja (contoh)', people, doneSettlements: [],
      expenses: [
        { id: uid(), title: 'Hotel 2 malam', amount: 1200000, payerId: 'p0', category: 'Penginapan', date: '2026-12-12', split: { mode: 'equal', shares: { ...all } } },
        { id: uid(), title: 'Sewa mobil + bensin', amount: 650000, payerId: 'p1', category: 'Transport', date: '2026-12-12', split: { mode: 'equal', shares: { ...all } } },
        { id: uid(), title: 'Makan gudeg (Sari pesan dobel)', amount: 240000, payerId: 'p2', category: 'Makan', date: '2026-12-13', split: { mode: 'weights', shares: { p0: 1, p1: 1, p2: 2, p3: 1 } } },
        { id: uid(), title: 'Tiket Prambanan', amount: 200000, payerId: 'p3', category: 'Tiket', date: '2026-12-13', split: { mode: 'exact', shares: { p0: 50000, p1: 50000, p2: 50000, p3: 50000 } } },
        { id: uid(), title: 'Oleh-oleh bakpia', amount: 180000, payerId: 'p0', category: 'Belanja', date: '2026-12-13', split: { mode: 'equal', shares: { p0: 1, p1: 1, p3: 1 } } },
      ],
    };
  }

  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { state = null; }
  if (!state || !Array.isArray(state.groups) || state.groups.length === 0) {
    const g = sampleGroup();
    state = { groups: [g], activeGroupId: g.id };
  }
  let editingId = null;

  const group = () => state.groups.find((g) => g.id === state.activeGroupId) || state.groups[0];
  const personName = (id) => (group().people.find((p) => p.id === id) || {}).name || '(terhapus)';
  function save() { localStorage.setItem(KEY, JSON.stringify(state)); }
  let toastTimer;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------- form peserta ---------- */
  function splitMode() { return document.querySelector('input[name=splitMode]:checked').value; }
  function renderParticipantRows(preset) {
    const mode = splitMode();
    $('participantRows').innerHTML = group().people.map((p) => {
      const val = preset && preset[p.id] != null ? preset[p.id] : (mode === 'exact' ? '' : 1);
      const checked = preset ? preset[p.id] > 0 : true;
      const input = mode === 'equal'
        ? '<span class="hint">rata</span>'
        : `<input type="number" min="0" step="${mode === 'weights' ? '0.5' : '1'}" data-share="${p.id}"
             value="${val}" placeholder="${mode === 'weights' ? 'bobot' : 'Rp'}" ${checked ? '' : 'disabled'}>`;
      return `<div class="participant">
        <label><input type="checkbox" data-participant="${p.id}" ${checked ? 'checked' : ''}>
        <span class="dot" style="background:${p.color}"></span>${esc(p.name)}</label>
        <span></span>${input}</div>`;
    }).join('') || '<p class="empty">Tambah anggota dulu ya.</p>';
    document.querySelectorAll('[data-participant]').forEach((cb) => cb.addEventListener('change', () => {
      const inp = document.querySelector(`[data-share="${cb.dataset.participant}"]`);
      if (inp) inp.disabled = !cb.checked;
      updatePreview();
    }));
    document.querySelectorAll('[data-share]').forEach((inp) => inp.addEventListener('input', updatePreview));
    updatePreview();
  }
  function readSplit() {
    const mode = splitMode(); const shares = {};
    document.querySelectorAll('[data-participant]').forEach((cb) => {
      if (!cb.checked) return;
      if (mode === 'equal') shares[cb.dataset.participant] = 1;
      else {
        const inp = document.querySelector(`[data-share="${cb.dataset.participant}"]`);
        shares[cb.dataset.participant] = parseFloat(inp && inp.value) || 0;
      }
    });
    return { mode, shares };
  }
  function updatePreview() {
    const amount = parseFloat($('exAmount').value) || 0;
    const box = $('splitPreview');
    if (amount <= 0) { box.textContent = 'Isi nominal untuk melihat pratinjau jatah tiap orang.'; return; }
    try {
      const shares = C.splitShares({ amount, split: readSplit() });
      box.innerHTML = 'Jatah: ' + Object.entries(shares)
        .map(([id, v]) => `${esc(personName(id))} <b>${C.formatRupiah(v)}</b>`).join(' · ');
    } catch (e) { box.textContent = '⚠️ ' + e.message; }
  }

  /* ---------- render utama ---------- */
  function render() {
    const g = group();
    $('groupSelect').innerHTML = state.groups.map((x) =>
      `<option value="${x.id}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    $('exPayer').innerHTML = g.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    $('exCategory').innerHTML = C.CATEGORIES.map((c) => `<option>${c}</option>`).join('');
    $('filterCategory').innerHTML = '<option value="">Semua kategori</option>' +
      C.CATEGORIES.map((c) => `<option>${c}</option>`).join('');
    $('filterPayer').innerHTML = '<option value="">Semua pembayar</option>' +
      g.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');

    const balances = C.computeBalances(g.people, g.expenses);
    const transfers = C.settleDebts(balances);
    const total = g.expenses.reduce((s, e) => s + e.amount, 0);
    const outstanding = transfers.reduce((s, t) => s + t.amount, 0);

    $('stats').innerHTML = [
      ['Total pengeluaran grup', C.formatRupiah(total), `${g.expenses.length} pengeluaran`],
      ['Anggota', g.people.length + ' orang', g.people.length ? 'rata-rata ' + C.formatRupiah(total / g.people.length) + '/orang' : ''],
      ['Masih harus berpindah', C.formatRupiah(outstanding), transfers.length + ' transfer untuk impas'],
      ['Status', transfers.length === 0 && g.expenses.length ? 'Impas 🎉' : 'Belum impas',
        transfers.length === 0 ? 'tidak ada utang tersisa' : 'lihat rencana penyelesaian'],
    ].map(([l, v, s]) => `<div class="stat"><div class="label">${l}</div><div class="value">${v}</div><div class="sub">${s}</div></div>`).join('');

    $('peopleList').innerHTML = g.people.map((p) =>
      `<li><span class="dot" style="background:${p.color}"></span>${esc(p.name)}
       <button type="button" data-del-person="${p.id}" title="Hapus ${esc(p.name)}">×</button></li>`).join('')
      || '<li class="hint">Belum ada anggota.</li>';
    document.querySelectorAll('[data-del-person]').forEach((b) =>
      b.addEventListener('click', () => deletePerson(b.dataset.delPerson)));

    const maxAbs = Math.max(1, ...Object.values(balances).map((b) => Math.abs(b.net)));
    $('balances').innerHTML = g.people.length ? g.people.map((p) => {
      const b = balances[p.id];
      const pct = Math.round((Math.abs(b.net) / maxAbs) * 100);
      const label = b.net > 0 ? `+${C.formatRupiah(b.net)} (diterima)` : b.net < 0 ? `${C.formatRupiah(b.net)} (bayar)` : 'impas';
      return `<div class="balance"><div class="balance-head"><span><span class="dot" style="background:${p.color}"></span> ${esc(p.name)}</span>
        <b class="${b.net > 0 ? 'pos' : b.net < 0 ? 'neg' : ''}">${label}</b></div>
        <div class="bar"><i style="width:${pct}%;background:${b.net >= 0 ? '#0e9f6e' : '#d64545'}"></i></div>
        <small>nalangin ${C.formatRupiah(b.paid)} · jatah ${C.formatRupiah(b.owed)}</small></div>`;
    }).join('') : '<p class="empty"><span class="big">👥</span>Tambah anggota untuk mulai patungan.</p>';

    $('settlements').innerHTML = transfers.length ? transfers.map((t) => {
      const key = `${t.fromId}>${t.toId}>${t.amount}`;
      const done = (g.doneSettlements || []).includes(key);
      return `<li class="${done ? 'done' : ''}"><span>${esc(personName(t.fromId))} → ${esc(personName(t.toId))}</span>
        <span class="amt">${C.formatRupiah(t.amount)}</span>
        <button class="btn small" type="button" data-settle="${key}">${done ? '↩ Belum' : '✓ Sudah transfer'}</button></li>`;
    }).join('') : '<li>🎉 Semua impas, tidak ada yang perlu transfer.</li>';
    document.querySelectorAll('[data-settle]').forEach((b) => b.addEventListener('click', () => {
      g.doneSettlements = g.doneSettlements || [];
      const k = b.dataset.settle;
      g.doneSettlements = g.doneSettlements.includes(k)
        ? g.doneSettlements.filter((x) => x !== k) : [...g.doneSettlements, k];
      save(); render();
    }));

    drawChart(g);
    $('insights').innerHTML = C.insights(g.people, g.expenses, balances, transfers)
      .map((s) => `<li>${esc(s)}</li>`).join('');
    renderExpenses();
    if (!editingId) renderParticipantRows();
  }

  function drawChart(g) {
    const cats = C.summarizeCategories(g.expenses);
    const cv = $('categoryChart'); const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, cv.width, cv.height);
    const total = cats.reduce((s, c) => s + c.total, 0);
    $('categoryLegend').innerHTML = cats.map((c, i) =>
      `<li><span class="dot" style="background:${CAT_COLORS[i % CAT_COLORS.length]}"></span>
       ${esc(c.category)} — <b>${C.formatRupiah(c.total)}</b> (${total ? Math.round(c.total / total * 100) : 0}%)</li>`).join('')
      || '<li class="hint">Belum ada data.</li>';
    if (!total) {
      ctx.fillStyle = '#c9d2e8'; ctx.beginPath();
      ctx.arc(130, 130, 105, 0, Math.PI * 2); ctx.arc(130, 130, 62, 0, Math.PI * 2, true); ctx.fill();
      return;
    }
    let start = -Math.PI / 2;
    cats.forEach((c, i) => {
      const sweep = (c.total / total) * Math.PI * 2;
      ctx.fillStyle = CAT_COLORS[i % CAT_COLORS.length];
      ctx.beginPath();
      ctx.arc(130, 130, 105, start, start + sweep);
      ctx.arc(130, 130, 62, start + sweep, start, true);
      ctx.closePath(); ctx.fill();
      start += sweep;
    });
    ctx.fillStyle = '#17203a'; ctx.font = 'bold 15px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(C.formatRupiah(total), 130, 126);
    ctx.font = '12px system-ui'; ctx.fillStyle = '#66708c'; ctx.fillText('total grup', 130, 146);
  }

  function renderExpenses() {
    const g = group();
    const list = C.filterExpenses([...g.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')), {
      query: $('searchInput').value, category: $('filterCategory').value, payerId: $('filterPayer').value,
    });
    $('expenseList').innerHTML = list.length ? list.map((ex) => {
      const shares = C.splitShares(ex);
      const peserta = Object.entries(shares).map(([id, v]) => `${esc(personName(id))} ${C.formatRupiah(v)}`).join(', ');
      return `<div class="expense"><div>
        <span class="title">${esc(ex.title)}</span> <span class="tag">${esc(ex.category || 'Lainnya')}</span>
        <div class="meta">${ex.date || '-'} · dibayar ${esc(personName(ex.payerId))} · bagi ${ex.split.mode === 'equal' ? 'rata' : ex.split.mode === 'weights' ? 'berbobot' : 'nominal persis'}<br>${peserta}</div></div>
        <div><div class="amount">${C.formatRupiah(ex.amount)}</div>
        <div class="actions"><button class="btn small" type="button" data-edit="${ex.id}">Edit</button>
        <button class="btn small danger" type="button" data-del="${ex.id}">Hapus</button></div></div></div>`;
    }).join('') : `<p class="empty"><span class="big">🧾</span>${g.expenses.length ? 'Tidak ada pengeluaran yang cocok dengan filter.' : 'Belum ada pengeluaran. Tambahkan yang pertama di form sebelah kiri.'}</p>`;
    document.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => startEdit(b.dataset.edit)));
    document.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Hapus pengeluaran ini?')) return;
      g.expenses = g.expenses.filter((e) => e.id !== b.dataset.del);
      save(); render(); toast('Pengeluaran dihapus.');
    }));
  }

  /* ---------- aksi ---------- */
  function deletePerson(id) {
    const g = group();
    const involved = g.expenses.some((e) => e.payerId === id || (e.split.shares[id] > 0));
    if (involved) { toast('Anggota ini terlibat pengeluaran — hapus pengeluarannya dulu.'); return; }
    g.people = g.people.filter((p) => p.id !== id);
    save(); render(); toast('Anggota dihapus.');
  }
  function startEdit(id) {
    const ex = group().expenses.find((e) => e.id === id);
    if (!ex) return;
    editingId = id;
    $('expenseFormTitle').textContent = '✏️ Edit pengeluaran';
    $('expenseSubmit').textContent = 'Simpan perubahan';
    $('cancelEdit').classList.remove('hidden');
    $('exTitle').value = ex.title; $('exAmount').value = ex.amount;
    $('exDate').value = ex.date || ''; $('exPayer').value = ex.payerId;
    $('exCategory').value = ex.category || 'Lainnya';
    document.querySelector(`input[name=splitMode][value="${ex.split.mode}"]`).checked = true;
    renderParticipantRows(ex.split.shares);
    $('expenseForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function stopEdit() {
    editingId = null;
    $('expenseForm').reset();
    $('exDate').value = new Date().toISOString().slice(0, 10);
    $('expenseFormTitle').textContent = '➕ Pengeluaran baru';
    $('expenseSubmit').textContent = 'Simpan pengeluaran';
    $('cancelEdit').classList.add('hidden');
    $('formError').textContent = '';
    renderParticipantRows();
  }
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click(); URL.revokeObjectURL(a.href);
  }

  $('personForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const name = $('personName').value.trim();
    if (!name) return;
    const g = group();
    if (g.people.some((p) => p.name.toLowerCase() === name.toLowerCase())) { toast('Nama itu sudah ada di grup.'); return; }
    g.people.push({ id: uid(), name, color: COLORS[g.people.length % COLORS.length] });
    $('personName').value = ''; save(); render();
  });

  $('expenseForm').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const g = group();
    const input = {
      id: editingId || uid(), title: $('exTitle').value.trim(),
      amount: Math.round(parseFloat($('exAmount').value) || 0),
      date: $('exDate').value, payerId: $('exPayer').value,
      category: $('exCategory').value, split: readSplit(),
    };
    const errors = C.validateExpense(input, g.people.map((p) => p.id));
    if (errors.length) { $('formError').textContent = errors.join(' · '); return; }
    if (editingId) g.expenses = g.expenses.map((e) => (e.id === editingId ? input : e));
    else g.expenses.push(input);
    g.doneSettlements = []; // rencana berubah, tanda "sudah transfer" lama tidak berlaku
    save(); stopEdit(); render();
    toast(editingId ? 'Perubahan disimpan.' : 'Pengeluaran ditambahkan.');
  });
  $('cancelEdit').addEventListener('click', stopEdit);
  document.querySelectorAll('input[name=splitMode]').forEach((r) =>
    r.addEventListener('change', () => renderParticipantRows()));
  $('exAmount').addEventListener('input', updatePreview);
  ['searchInput', 'filterCategory', 'filterPayer'].forEach((id) =>
    $(id).addEventListener('input', renderExpenses));

  $('groupSelect').addEventListener('change', () => {
    state.activeGroupId = $('groupSelect').value; stopEdit(); save(); render();
  });
  $('newGroupBtn').addEventListener('click', () => {
    const name = prompt('Nama grup baru (mis. Kost Blok C, Trip Bali):');
    if (!name || !name.trim()) return;
    const g = { id: uid(), name: name.trim(), people: [], expenses: [], doneSettlements: [] };
    state.groups.push(g); state.activeGroupId = g.id; stopEdit(); save(); render();
    toast('Grup "' + g.name + '" dibuat. Tambah anggotanya ya.');
  });
  $('deleteGroupBtn').addEventListener('click', () => {
    if (state.groups.length === 1) { toast('Minimal harus ada satu grup.'); return; }
    if (!confirm(`Hapus grup "${group().name}" beserta semua datanya?`)) return;
    state.groups = state.groups.filter((g) => g.id !== state.activeGroupId);
    state.activeGroupId = state.groups[0].id; stopEdit(); save(); render();
  });
  $('copySettlement').addEventListener('click', async () => {
    const g = group();
    const text = C.settlementText(g.name, C.settleDebts(C.computeBalances(g.people, g.expenses)), g.people);
    try { await navigator.clipboard.writeText(text); toast('Teks penyelesaian tersalin — tinggal tempel ke grup chat.'); }
    catch (e) { prompt('Salin teks ini:', text); }
  });
  $('copyShareLink').addEventListener('click', async () => {
    try {
      const url = location.href.split('#')[0] + '#share=' + C.encodeShareLink(group());
      await navigator.clipboard.writeText(url);
      toast('Tautan berbagi tersalin — teman yang membuka akan melihat grup ini sebagai grup baru.');
    } catch (e) { toast('Gagal membuat tautan berbagi: ' + e.message); }
  });
  // Buka tautan berbagi (#share=...): grup masuk sebagai grup BARU, data lama aman.
  function importFromShareLink() {
    const m = location.hash.match(/#share=([A-Za-z0-9_-]+)/);
    if (!m) return;
    try {
      const shared = C.decodeShareLink(m[1]);
      const g = { id: uid(), name: shared.name + ' (dari tautan)', people: shared.people,
        expenses: shared.expenses, doneSettlements: shared.doneSettlements };
      state.groups.push(g); state.activeGroupId = g.id; save();
      history.replaceState(null, '', location.href.split('#')[0]);
      setTimeout(() => toast('Grup "' + shared.name + '" dimuat dari tautan berbagi.'), 50);
    } catch (e) { setTimeout(() => toast(e.message), 50); }
  }
  $('exportCsv').addEventListener('click', () =>
    download('patunganku-' + group().name.replace(/\W+/g, '-').toLowerCase() + '.csv',
      C.expensesToCSV(group().expenses, group().people), 'text/csv'));
  $('exportJson').addEventListener('click', () =>
    download('patunganku-cadangan.json', JSON.stringify(state, null, 2), 'application/json'));
  $('importJson').addEventListener('change', (ev) => {
    const file = ev.target.files[0]; if (!file) return;
    file.text().then((text) => {
      const data = JSON.parse(text);
      if (!data || !Array.isArray(data.groups) || !data.groups.length) throw new Error('format');
      state = data; state.activeGroupId = data.activeGroupId || data.groups[0].id;
      stopEdit(); save(); render(); toast('Cadangan berhasil diimpor.');
    }).catch(() => toast('File tidak valid — pastikan JSON hasil ekspor PatunganKu.'));
    ev.target.value = '';
  });
  $('loadSample').addEventListener('click', () => {
    const g = sampleGroup(); state.groups.push(g); state.activeGroupId = g.id;
    stopEdit(); save(); render(); toast('Data contoh dimuat sebagai grup baru.');
  });
  $('resetGroup').addEventListener('click', () => {
    if (!confirm(`Kosongkan semua pengeluaran di grup "${group().name}"? Anggota tetap ada.`)) return;
    group().expenses = []; group().doneSettlements = []; stopEdit(); save(); render();
  });

  $('exDate').value = new Date().toISOString().slice(0, 10);
  importFromShareLink();
  render();
})();
