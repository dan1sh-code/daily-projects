/* StokKu UI — wiring DOM di atas logika murni js/core.js. */
(function () {
  'use strict';
  const C = window.StokKuCore;
  const STORAGE_KEY = 'stokku-state-v1';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
  const rp = C.formatRupiah;
  const todayIso = () => new Date().toISOString().slice(0, 10);

  let state = load();

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = C.sanitizeState(JSON.parse(raw));
        if (parsed.products.length) return parsed;
      }
    } catch { /* storage rusak -> jatuh ke data contoh */ }
    return C.sampleState();
  }
  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch { toast('Penyimpanan lokal penuh — ekspor JSON untuk cadangan.'); }
  }

  let toastTimer;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }

  /* ---------- render ---------- */

  function renderStats() {
    const s = C.summarize(state.products, state.transactions);
    const cards = [
      { label: 'Nilai persediaan (FIFO)', value: rp(s.inventoryValue), sub: `${s.totalUnits} unit · ${s.productCount} produk` },
      { label: 'Potensi omzet stok', value: rp(s.retailValue), sub: `margin kotor stok ${rp(s.retailValue - s.inventoryValue)}` },
      { label: 'Stok menipis', value: s.lowStock, sub: 'di bawah titik pesan ulang', cls: s.lowStock ? 'warn' : '' },
      { label: 'Stok habis', value: s.outOfStock, sub: 'perlu kulakan sekarang', cls: s.outOfStock ? 'alert' : '' },
      { label: 'Laba kotor tercatat', value: rp(s.grossProfitEst), sub: `HPP ${rp(s.totalCogs)} · ${s.txCount} transaksi` },
      { label: 'Modal stok mati', value: rp(s.deadStockValue), sub: `${s.deadStockCount} produk tak bergerak 60 hari`, cls: s.deadStockCount ? 'warn' : '' },
    ];
    $('stats').innerHTML = cards.map((c) => `
      <div class="stat ${c.cls || ''}">
        <div class="label">${esc(c.label)}</div>
        <div class="value">${esc(c.value)}</div>
        <div class="sub">${esc(c.sub)}</div>
      </div>`).join('');
  }

  function renderCategoryFilter() {
    const select = $('f-category');
    const current = select.value;
    const cats = [...new Set(state.products.map((p) => p.category))].sort();
    select.innerHTML = '<option value="">Semua kategori</option>' +
      cats.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    if (cats.includes(current)) select.value = current;
  }

  const STATUS_LABEL = { aman: 'Aman', menipis: 'Menipis', habis: 'Habis' };

  function renderProducts() {
    const rows = C.queryProducts(state.products, {
      search: $('f-search').value,
      category: $('f-category').value,
      status: $('f-status').value,
      sort: $('f-sort').value,
    }, state.transactions);
    $('product-rows').innerHTML = rows.map((r) => {
      const p = r.product;
      return `<tr>
        <td><div class="prod-name">${esc(p.name)}</div>
            <div class="prod-sku">${esc(p.sku)} · ${esc(p.category)}</div></td>
        <td><span class="badge abc-${r.abc.toLowerCase()}" title="Kelas ABC">${r.abc}</span></td>
        <td><strong>${r.stock}</strong> ${esc(p.unit)}</td>
        <td><span class="badge ${r.status}">${STATUS_LABEL[r.status]}</span></td>
        <td>${r.avgCost ? rp(r.avgCost) : '—'}</td>
        <td>${rp(p.sellPrice)}</td>
        <td>${r.marginPct == null ? '—' : `${r.marginPct}%`}</td>
        <td>${rp(r.value)}</td>
        <td><div class="actions">
          <button class="btn small" data-act="tx" data-id="${p.id}" type="button">± Stok</button>
          <button class="btn small" data-act="edit" data-id="${p.id}" type="button">Edit</button>
          <button class="btn small danger" data-act="del" data-id="${p.id}" type="button">Hapus</button>
        </div></td>
      </tr>`;
    }).join('');
    $('product-empty').hidden = rows.length > 0;
  }

  const TX_LABEL = { in: 'Masuk', out: 'Keluar', adjust: 'Opname' };

  function renderTransactions() {
    const byId = new Map(state.products.map((p) => [p.id, p]));
    const recent = [...state.transactions]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 30);
    $('tx-rows').innerHTML = recent.map((t) => {
      const p = byId.get(t.productId);
      const qtyText = t.type === 'adjust'
        ? `→ ${t.qty} (${t.delta >= 0 ? '+' : ''}${t.delta})`
        : `${t.type === 'in' ? '+' : '−'}${t.qty}`;
      return `<tr>
        <td>${esc(t.date)}</td>
        <td>${esc(p ? p.name : '(produk terhapus)')}</td>
        <td><span class="badge tx-${t.type}">${TX_LABEL[t.type]}</span></td>
        <td>${esc(qtyText)} ${esc(p ? p.unit : '')}</td>
        <td>${t.cogs ? rp(t.cogs) : '—'}</td>
        <td>${esc(t.note || '—')}</td>
      </tr>`;
    }).join('');
    $('tx-empty').hidden = recent.length > 0;
    $('tx-count').textContent = state.transactions.length
      ? `${state.transactions.length} transaksi tercatat (30 terbaru ditampilkan)` : '';
  }

  function renderInsights() {
    const insights = C.buildInsights(state.products, state.transactions);
    $('insights').innerHTML = insights
      .map((i) => `<li class="${i.level}">${esc(i.text)}</li>`).join('');
  }

  function renderReorder() {
    const rows = state.products
      .map((p) => ({ p, advice: C.reorderAdvice(p, state.transactions) }))
      .filter(({ advice }) => advice.needsReorder || advice.suggestedQty > 0)
      .sort((a, b) => (a.advice.daysOfCover ?? 999) - (b.advice.daysOfCover ?? 999));
    $('reorder-rows').innerHTML = rows.map(({ p, advice }) => `<tr>
      <td><div class="prod-name">${esc(p.name)}</div>
          <div class="prod-sku">stok ${advice.stock} ${esc(p.unit)} · keluar ±${advice.dailyOut}/hari</div></td>
      <td>${advice.daysOfCover == null ? '∞' : `±${Math.floor(advice.daysOfCover)} hari`}</td>
      <td><strong>${advice.suggestedQty}</strong> ${esc(p.unit)}</td>
      <td>${advice.eoq == null ? '—' : `${advice.eoq} ${esc(p.unit)}`}</td>
      <td>${rp(advice.estCost)}</td>
    </tr>`).join('');
    $('reorder-empty').hidden = rows.length > 0;
  }

  function renderChart() {
    const data = C.valueByCategory(state.products).filter((d) => d.value > 0);
    const canvas = $('chart-category');
    $('chart-empty').hidden = data.length > 0;
    canvas.hidden = data.length === 0;
    if (!data.length) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    ctx.clearRect(0, 0, W, H);
    const max = Math.max(...data.map((d) => d.value));
    const barH = Math.min(44, (H - 20) / data.length - 14);
    const labelW = 150, valueW = 130;
    const colors = ['#177245', '#2e9e63', '#57b47e', '#8fcaa6', '#b7dfc4', '#1d5fa8', '#b7791f'];
    ctx.font = '600 15px system-ui, sans-serif';
    data.forEach((d, i) => {
      const y = 14 + i * (barH + 14);
      const w = Math.max(4, ((W - labelW - valueW) * d.value) / max);
      ctx.fillStyle = dark ? '#cfe3d4' : '#33503a';
      ctx.textAlign = 'right';
      ctx.fillText(d.category, labelW - 10, y + barH / 2 + 5, labelW - 14);
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.roundRect(labelW, y, w, barH, 7);
      ctx.fill();
      ctx.fillStyle = dark ? '#e8efe9' : '#1c2a1e';
      ctx.textAlign = 'left';
      ctx.fillText(rp(d.value), labelW + w + 9, y + barH / 2 + 5);
    });
  }

  function render() {
    renderStats();
    renderCategoryFilter();
    renderProducts();
    renderTransactions();
    renderInsights();
    renderReorder();
    renderChart();
  }

  /* ---------- form produk ---------- */

  const productDialog = $('product-dialog');
  function openProductForm(product) {
    $('pf-error').hidden = true;
    $('product-form-title').textContent = product ? 'Edit produk' : 'Tambah produk';
    $('pf-id').value = product?.id || '';
    $('pf-sku').value = product?.sku || '';
    $('pf-name').value = product?.name || '';
    $('pf-category').value = product?.category || '';
    $('pf-unit').value = product?.unit || 'pcs';
    $('pf-sell').value = product?.sellPrice ?? 0;
    $('pf-reorder').value = product?.reorderPoint ?? 5;
    $('pf-lead').value = product?.leadTimeDays ?? 3;
    $('pf-stock').value = 0;
    $('pf-cost').value = 0;
    // Stok produk lama hanya berubah lewat transaksi/opname, bukan form edit.
    $('pf-stock-wrap').hidden = Boolean(product);
    $('pf-cost-wrap').hidden = Boolean(product);
    productDialog.showModal();
  }

  $('product-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const id = $('pf-id').value;
    const existing = state.products.find((p) => p.id === id);
    const candidate = C.normalizeProduct({
      id: id || undefined,
      sku: $('pf-sku').value,
      name: $('pf-name').value,
      category: $('pf-category').value,
      unit: $('pf-unit').value,
      sellPrice: $('pf-sell').value,
      reorderPoint: $('pf-reorder').value,
      leadTimeDays: $('pf-lead').value,
      layers: existing ? existing.layers : (
        Number($('pf-stock').value) > 0
          ? [{ qty: Number($('pf-stock').value), cost: Number($('pf-cost').value), date: todayIso() }]
          : []),
      createdAt: existing?.createdAt,
    });
    const errors = C.validateProduct(candidate, state.products);
    if (errors.length) {
      const box = $('pf-error');
      box.textContent = errors.join(' ');
      box.hidden = false;
      return;
    }
    state.products = existing
      ? state.products.map((p) => (p.id === id ? candidate : p))
      : [...state.products, candidate];
    save(); render(); productDialog.close();
    toast(existing ? `Produk ${candidate.name} diperbarui.` : `Produk ${candidate.name} ditambahkan.`);
  });

  /* ---------- form transaksi ---------- */

  const txDialog = $('tx-dialog');
  function syncTxForm() {
    const type = $('tf-type').value;
    $('tf-cost-wrap').hidden = type === 'out';
    $('tf-qty-label').firstChild.textContent =
      type === 'adjust' ? 'Stok hasil hitung fisik ' : 'Jumlah ';
  }
  $('tf-type').addEventListener('change', syncTxForm);

  function openTxForm(product) {
    $('tf-error').hidden = true;
    $('tf-product-id').value = product.id;
    $('tx-form-title').textContent = `Transaksi — ${product.name}`;
    $('tf-product-info').textContent =
      `Stok kini ${C.stockOf(product)} ${product.unit} · biaya rata-rata ${rp(C.avgCostOf(product))} · harga jual ${rp(product.sellPrice)}`;
    $('tf-type').value = 'in';
    $('tf-qty').value = '';
    $('tf-cost').value = C.avgCostOf(product) || 0;
    $('tf-date').value = todayIso();
    $('tf-note').value = '';
    syncTxForm();
    txDialog.showModal();
  }

  $('tx-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const product = state.products.find((p) => p.id === $('tf-product-id').value);
    if (!product) return;
    try {
      const { product: updated, tx } = C.applyTransaction(product, {
        type: $('tf-type').value,
        qty: Number($('tf-qty').value),
        cost: Number($('tf-cost').value),
        date: $('tf-date').value || todayIso(),
        note: $('tf-note').value,
      });
      state.products = state.products.map((p) => (p.id === product.id ? updated : p));
      state.transactions = [...state.transactions, tx];
      save(); render(); txDialog.close();
      toast(tx.type === 'out'
        ? `Keluar ${tx.qty} ${product.unit} ${product.name} — HPP FIFO ${rp(tx.cogs)}.`
        : `Transaksi ${product.name} tercatat. Stok kini ${C.stockOf(updated)} ${product.unit}.`);
    } catch (err) {
      const box = $('tf-error');
      box.textContent = err.message;
      box.hidden = false;
    }
  });

  /* ---------- aksi tabel & toolbar ---------- */

  $('product-rows').addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const product = state.products.find((p) => p.id === btn.dataset.id);
    if (!product) return;
    if (btn.dataset.act === 'tx') openTxForm(product);
    else if (btn.dataset.act === 'edit') openProductForm(product);
    else if (btn.dataset.act === 'del') {
      if (!confirm(`Hapus produk "${product.name}" beserta riwayat transaksinya?`)) return;
      state.products = state.products.filter((p) => p.id !== product.id);
      state.transactions = state.transactions.filter((t) => t.productId !== product.id);
      save(); render();
      toast(`Produk ${product.name} dihapus.`);
    }
  });

  $('btn-add-product').addEventListener('click', () => openProductForm(null));
  document.querySelectorAll('[data-close]').forEach((b) =>
    b.addEventListener('click', () => b.closest('dialog').close()));
  ['f-search', 'f-category', 'f-status', 'f-sort'].forEach((id) =>
    $(id).addEventListener('input', renderProducts));

  function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }
  $('btn-export-csv').addEventListener('click', () => {
    download('stokku-produk.csv', C.productsToCsv(state.products), 'text/csv');
    toast('CSV produk diekspor.');
  });
  $('btn-export-json').addEventListener('click', () => {
    download('stokku-backup.json', JSON.stringify(state, null, 2), 'application/json');
    toast('Backup JSON diekspor (produk + transaksi).');
  });

  $('file-import').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.json')) {
        const imported = C.sanitizeState(JSON.parse(text));
        if (!imported.products.length) throw new Error('JSON tidak memuat produk yang valid.');
        if (!confirm(`Impor JSON akan mengganti data kini (${imported.products.length} produk, ${imported.transactions.length} transaksi). Lanjut?`)) return;
        state = imported;
        toast('Data JSON diimpor.');
      } else {
        const { products, errors } = C.importProductsCsv(text, state.products);
        if (!products.length) throw new Error(errors.join(' ') || 'Tidak ada baris valid.');
        state.products = [...state.products, ...products];
        toast(`${products.length} produk diimpor.${errors.length ? ` ${errors.length} baris dilewati.` : ''}`);
      }
      save(); render();
    } catch (err) {
      toast(`Impor gagal: ${err.message}`);
    }
  });

  $('btn-reset').addEventListener('click', () => {
    if (!confirm('Ganti semua data dengan data contoh warung? Data kini akan hilang (ekspor dulu bila perlu).')) return;
    state = C.sampleState();
    save(); render();
    toast('Data contoh dimuat.');
  });

  render();
})();
