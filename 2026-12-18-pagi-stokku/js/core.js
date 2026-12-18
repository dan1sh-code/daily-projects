/*
 * StokKu core — logika inventaris murni (tanpa DOM), dipakai browser & node --test.
 *
 * Model data:
 *   product = { id, sku, name, category, unit, sellPrice, reorderPoint,
 *               leadTimeDays, layers: [{ qty, cost, date }], createdAt }
 *   tx      = { id, productId, type: 'in'|'out'|'adjust', qty, cost, cogs, note, date }
 *
 * Stok TIDAK disimpan sebagai angka lepas: stok selalu diturunkan dari
 * lapisan FIFO (layers). Barang masuk menambah lapisan berbiaya, barang
 * keluar mengonsumsi lapisan tertua dulu sehingga HPP (cogs) dan nilai
 * persediaan selalu konsisten — tidak bisa "stok 10 tapi nilai 0".
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StokKuCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const num = (v, fallback = 0) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const clampNonNeg = (v) => Math.max(0, num(v));
  const round2 = (v) => Math.round(num(v) * 100) / 100;
  const uid = (prefix = 'id') =>
    `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  /* ---------- produk & lapisan FIFO ---------- */

  function normalizeProduct(rawInput = {}) {
    const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
    const layers = (Array.isArray(raw.layers) ? raw.layers : [])
      .map((l) => ({
        qty: clampNonNeg(l && l.qty),
        cost: clampNonNeg(l && l.cost),
        date: (l && l.date) || new Date().toISOString().slice(0, 10),
      }))
      .filter((l) => l.qty > 0);
    return {
      id: raw.id || uid('p'),
      sku: String(raw.sku || '').trim().toUpperCase(),
      name: String(raw.name || '').trim(),
      category: String(raw.category || 'Umum').trim() || 'Umum',
      unit: String(raw.unit || 'pcs').trim() || 'pcs',
      sellPrice: clampNonNeg(raw.sellPrice),
      reorderPoint: clampNonNeg(raw.reorderPoint),
      leadTimeDays: Math.max(0, Math.round(num(raw.leadTimeDays, 3))),
      layers,
      createdAt: raw.createdAt || new Date().toISOString().slice(0, 10),
    };
  }

  const stockOf = (p) => (p.layers || []).reduce((s, l) => s + num(l.qty), 0);
  const valuationOf = (p) =>
    round2((p.layers || []).reduce((s, l) => s + num(l.qty) * num(l.cost), 0));
  const avgCostOf = (p) => {
    const stock = stockOf(p);
    return stock > 0 ? round2(valuationOf(p) / stock) : 0;
  };
  const retailValueOf = (p) => round2(stockOf(p) * num(p.sellPrice));
  const marginPctOf = (p) => {
    const cost = avgCostOf(p);
    if (!p.sellPrice || cost <= 0) return null;
    return round2(((p.sellPrice - cost) / p.sellPrice) * 100);
  };

  function validateProduct(p, products = []) {
    const errors = [];
    if (!p.name) errors.push('Nama produk wajib diisi.');
    if (!p.sku) errors.push('SKU wajib diisi.');
    if (p.sellPrice < 0) errors.push('Harga jual tidak boleh negatif.');
    const dupe = products.find(
      (x) => x.id !== p.id && x.sku && x.sku.toUpperCase() === p.sku.toUpperCase(),
    );
    if (dupe) errors.push(`SKU ${p.sku} sudah dipakai produk "${dupe.name}".`);
    return errors;
  }

  /* Konsumsi FIFO: kembalikan { layers baru, cogs } atau lempar error bila kurang. */
  function consumeFifo(layers, qty) {
    let remaining = num(qty);
    if (remaining <= 0) throw new Error('Jumlah keluar harus lebih dari 0.');
    const total = layers.reduce((s, l) => s + num(l.qty), 0);
    if (remaining > total) {
      throw new Error(`Stok tidak cukup: diminta ${remaining}, tersedia ${total}.`);
    }
    let cogs = 0;
    const next = [];
    for (const layer of layers) {
      if (remaining <= 0) { next.push({ ...layer }); continue; }
      const take = Math.min(layer.qty, remaining);
      cogs += take * layer.cost;
      remaining -= take;
      if (layer.qty - take > 0) next.push({ ...layer, qty: layer.qty - take });
    }
    return { layers: next, cogs: round2(cogs) };
  }

  /*
   * Terapkan transaksi ke produk (immutable: produk asal tidak diubah).
   * type 'in'     : qty masuk dengan biaya satuan `cost` -> lapisan baru.
   * type 'out'    : qty keluar, HPP dihitung FIFO.
   * type 'adjust' : qty = stok target hasil opname; selisih ditambah
   *                 (lapisan baru berbiaya `cost`/rata-rata) atau dikurangi FIFO.
   */
  function applyTransaction(product, tx) {
    const p = normalizeProduct(product);
    const qty = num(tx.qty);
    const date = tx.date || new Date().toISOString().slice(0, 10);
    let layers = p.layers.map((l) => ({ ...l }));
    let cogs = 0;
    let delta = 0;

    if (tx.type === 'in') {
      if (qty <= 0) throw new Error('Jumlah masuk harus lebih dari 0.');
      layers.push({ qty, cost: clampNonNeg(tx.cost), date });
      delta = qty;
    } else if (tx.type === 'out') {
      const res = consumeFifo(layers, qty);
      layers = res.layers; cogs = res.cogs; delta = -qty;
    } else if (tx.type === 'adjust') {
      if (qty < 0) throw new Error('Stok target opname tidak boleh negatif.');
      const current = stockOf(p);
      delta = qty - current;
      if (delta > 0) {
        const cost = tx.cost != null ? clampNonNeg(tx.cost) : avgCostOf(p);
        layers.push({ qty: delta, cost, date });
      } else if (delta < 0) {
        const res = consumeFifo(layers, -delta);
        layers = res.layers; cogs = res.cogs;
      }
    } else {
      throw new Error(`Tipe transaksi tidak dikenal: ${tx.type}`);
    }

    return {
      product: { ...p, layers },
      tx: {
        id: tx.id || uid('tx'),
        productId: p.id,
        type: tx.type,
        qty,
        delta,
        cost: tx.type === 'in' ? clampNonNeg(tx.cost) : null,
        cogs: tx.type === 'in' ? 0 : cogs,
        note: String(tx.note || '').trim(),
        date,
      },
    };
  }

  /* ---------- analitik ---------- */

  const DAY = 86400000;
  const parseDate = (s) => {
    const t = Date.parse(s);
    return Number.isFinite(t) ? t : null;
  };

  /* Rata-rata keluar per hari dalam jendela `windowDays` terakhir. */
  function avgDailyOut(productId, transactions, { windowDays = 30, now = Date.now() } = {}) {
    const from = now - windowDays * DAY;
    const out = transactions
      .filter((t) => t.productId === productId && t.type === 'out')
      .filter((t) => { const d = parseDate(t.date); return d != null && d >= from && d <= now; })
      .reduce((s, t) => s + num(t.qty), 0);
    return round2(out / windowDays);
  }

  function daysOfCover(product, transactions, opts = {}) {
    const daily = avgDailyOut(product.id, transactions, opts);
    if (daily <= 0) return null; // tidak bergerak -> tak terhingga
    return round2(stockOf(product) / daily);
  }

  /*
   * Rekomendasi pesan ulang: kebutuhan selama lead time + buffer 7 hari,
   * ditambah titik pesan, dikurangi stok kini. EOQ klasik sebagai pembanding:
   *   EOQ = sqrt(2 * D * S / H), D = permintaan tahunan,
   *   S = biaya sekali pesan, H = biaya simpan per unit per tahun.
   */
  function reorderAdvice(product, transactions, opts = {}) {
    const stock = stockOf(product);
    const daily = avgDailyOut(product.id, transactions, opts);
    const lead = Math.max(0, num(product.leadTimeDays, 3));
    const need = daily * (lead + 7) + num(product.reorderPoint);
    const suggestedQty = Math.max(0, Math.ceil(need - stock));
    const annualDemand = daily * 365;
    const orderCost = num(opts.orderCost, 50000);
    const holdingRate = num(opts.holdingRate, 0.2);
    const unitCost = avgCostOf(product);
    const holding = unitCost * holdingRate;
    const eoq = annualDemand > 0 && holding > 0
      ? Math.ceil(Math.sqrt((2 * annualDemand * orderCost) / holding))
      : null;
    return {
      stock,
      dailyOut: daily,
      daysOfCover: daysOfCover(product, transactions, opts),
      needsReorder: stock <= num(product.reorderPoint),
      suggestedQty,
      eoq,
      estCost: round2(suggestedQty * unitCost),
    };
  }

  /*
   * Klasifikasi ABC (Pareto) berdasarkan nilai pemakaian = qty keluar
   * x harga jual. A = penyumbang kumulatif s.d. 70%, B s.d. 90%, sisanya C.
   * Produk teratas selalu A walau sendirian melewati 70%.
   */
  function classifyABC(products, transactions) {
    const usage = new Map(products.map((p) => [p.id, 0]));
    for (const t of transactions) {
      if (t.type !== 'out' || !usage.has(t.productId)) continue;
      const p = products.find((x) => x.id === t.productId);
      usage.set(t.productId, usage.get(t.productId) + num(t.qty) * num(p.sellPrice));
    }
    const ranked = [...products]
      .map((p) => ({ id: p.id, value: round2(usage.get(p.id) || 0) }))
      .sort((a, b) => b.value - a.value);
    const total = ranked.reduce((s, r) => s + r.value, 0);
    const result = new Map();
    let cumulative = 0;
    ranked.forEach((r, i) => {
      cumulative += r.value;
      const share = total > 0 ? cumulative / total : 1;
      const cls = total === 0 ? 'C' : i === 0 || share <= 0.7 ? 'A' : share <= 0.9 ? 'B' : 'C';
      result.set(r.id, { class: cls, usageValue: r.value, cumulativeShare: round2(share * 100) });
    });
    return result;
  }

  function stockStatus(p) {
    const stock = stockOf(p);
    if (stock <= 0) return 'habis';
    if (stock <= num(p.reorderPoint)) return 'menipis';
    return 'aman';
  }

  function summarize(products, transactions, opts = {}) {
    const now = opts.now || Date.now();
    const deadSince = now - num(opts.deadDays, 60) * DAY;
    const lastOut = new Map();
    let totalCogs = 0;
    let totalRevenueEst = 0;
    for (const t of transactions) {
      if (t.type !== 'out') continue;
      totalCogs += num(t.cogs);
      const p = products.find((x) => x.id === t.productId);
      if (p) totalRevenueEst += num(t.qty) * num(p.sellPrice);
      const d = parseDate(t.date);
      if (d != null && d > (lastOut.get(t.productId) || 0)) lastOut.set(t.productId, d);
    }
    const deadStock = products.filter(
      (p) => stockOf(p) > 0 && (lastOut.get(p.id) || 0) < deadSince,
    );
    return {
      productCount: products.length,
      totalUnits: products.reduce((s, p) => s + stockOf(p), 0),
      inventoryValue: round2(products.reduce((s, p) => s + valuationOf(p), 0)),
      retailValue: round2(products.reduce((s, p) => s + retailValueOf(p), 0)),
      lowStock: products.filter((p) => stockStatus(p) === 'menipis').length,
      outOfStock: products.filter((p) => stockStatus(p) === 'habis').length,
      deadStockCount: deadStock.length,
      deadStockValue: round2(deadStock.reduce((s, p) => s + valuationOf(p), 0)),
      totalCogs: round2(totalCogs),
      grossProfitEst: round2(totalRevenueEst - totalCogs),
      txCount: transactions.length,
    };
  }

  function valueByCategory(products) {
    const map = new Map();
    for (const p of products) {
      const cur = map.get(p.category) || { category: p.category, value: 0, units: 0, items: 0 };
      cur.value = round2(cur.value + valuationOf(p));
      cur.units += stockOf(p);
      cur.items += 1;
      map.set(p.category, cur);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  }

  function buildInsights(products, transactions, opts = {}) {
    const insights = [];
    const abc = classifyABC(products, transactions);
    for (const p of products) {
      const advice = reorderAdvice(p, transactions, opts);
      const status = stockStatus(p);
      if (status === 'habis') {
        insights.push({ level: 'danger', text: `${p.name} habis — pesan ulang sekitar ${advice.suggestedQty || p.reorderPoint} ${p.unit}.` });
      } else if (status === 'menipis') {
        insights.push({ level: 'warn', text: `${p.name} menipis (${advice.stock} ${p.unit}, titik pesan ${p.reorderPoint}) — saran pesan ${advice.suggestedQty} ${p.unit}.` });
      } else if (advice.daysOfCover != null && advice.daysOfCover <= p.leadTimeDays + 2) {
        insights.push({ level: 'warn', text: `${p.name} hanya cukup ±${Math.floor(advice.daysOfCover)} hari, lead time ${p.leadTimeDays} hari — pesan sekarang.` });
      }
      const margin = marginPctOf(p);
      if (margin != null && margin < 10 && stockOf(p) > 0) {
        insights.push({ level: 'warn', text: `Margin ${p.name} tipis (${margin}%) — tinjau harga jual/biaya beli.` });
      }
    }
    const summary = summarize(products, transactions, opts);
    if (summary.deadStockCount > 0) {
      insights.push({ level: 'info', text: `${summary.deadStockCount} produk tidak bergerak 60 hari (modal tertahan ${formatRupiah(summary.deadStockValue)}) — pertimbangkan promo/bundling.` });
    }
    const aItems = products.filter((p) => abc.get(p.id)?.class === 'A');
    if (aItems.length && transactions.some((t) => t.type === 'out')) {
      insights.push({ level: 'info', text: `Kelas A (penyumbang omzet terbesar): ${aItems.map((p) => p.name).join(', ')}. Jaga stoknya jangan sampai kosong.` });
    }
    if (!insights.length) insights.push({ level: 'ok', text: 'Semua stok aman. Tidak ada yang perlu dipesan ulang saat ini.' });
    const order = { danger: 0, warn: 1, info: 2, ok: 3 };
    return insights.sort((a, b) => order[a.level] - order[b.level]);
  }

  /* ---------- cari / filter / urut ---------- */

  function queryProducts(products, { search = '', category = '', status = '', sort = 'name' } = {}, transactions = []) {
    const q = search.trim().toLowerCase();
    const abc = classifyABC(products, transactions);
    let rows = products.filter((p) => {
      if (q && !`${p.name} ${p.sku} ${p.category}`.toLowerCase().includes(q)) return false;
      if (category && p.category !== category) return false;
      if (status && stockStatus(p) !== status) return false;
      return true;
    });
    const by = {
      name: (a, b) => a.name.localeCompare(b.name),
      stockAsc: (a, b) => stockOf(a) - stockOf(b),
      valueDesc: (a, b) => valuationOf(b) - valuationOf(a),
      marginAsc: (a, b) => (marginPctOf(a) ?? 999) - (marginPctOf(b) ?? 999),
    };
    rows = rows.sort(by[sort] || by.name);
    return rows.map((p) => ({
      product: p,
      stock: stockOf(p),
      status: stockStatus(p),
      value: valuationOf(p),
      avgCost: avgCostOf(p),
      marginPct: marginPctOf(p),
      abc: abc.get(p.id)?.class || 'C',
    }));
  }

  /* ---------- CSV ---------- */

  const CSV_HEADER = ['sku', 'name', 'category', 'unit', 'sellPrice', 'reorderPoint', 'leadTimeDays', 'stock', 'avgCost'];
  const csvEscape = (v) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  function productsToCsv(products) {
    const lines = [CSV_HEADER.join(',')];
    for (const p of products) {
      lines.push([p.sku, p.name, p.category, p.unit, p.sellPrice, p.reorderPoint,
        p.leadTimeDays, stockOf(p), avgCostOf(p)].map(csvEscape).join(','));
    }
    return lines.join('\n');
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    const src = String(text || '').replace(/\r\n/g, '\n');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  /*
   * Impor CSV produk. Baris rusak dilewati & dilaporkan, SKU duplikat
   * (di file maupun yang sudah ada) dilewati, angka negatif dijepit ke 0,
   * stok awal menjadi satu lapisan FIFO berbiaya avgCost.
   */
  function importProductsCsv(text, existing = []) {
    const rows = parseCsv(text);
    if (!rows.length) return { products: [], errors: ['File CSV kosong.'] };
    const header = rows[0].map((h) => h.trim());
    const idx = Object.fromEntries(header.map((h, i) => [h, i]));
    if (idx.sku == null || idx.name == null) {
      return { products: [], errors: ['Header CSV harus memuat minimal kolom sku dan name.'] };
    }
    const seen = new Set(existing.map((p) => p.sku.toUpperCase()));
    const products = [], errors = [];
    rows.slice(1).forEach((r, i) => {
      const get = (k) => (idx[k] != null ? String(r[idx[k]] ?? '').trim() : '');
      const sku = get('sku').toUpperCase();
      const name = get('name');
      if (!sku || !name) { errors.push(`Baris ${i + 2}: sku/nama kosong, dilewati.`); return; }
      if (seen.has(sku)) { errors.push(`Baris ${i + 2}: SKU ${sku} duplikat, dilewati.`); return; }
      seen.add(sku);
      const stock = clampNonNeg(get('stock'));
      products.push(normalizeProduct({
        sku, name,
        category: get('category') || 'Umum',
        unit: get('unit') || 'pcs',
        sellPrice: clampNonNeg(get('sellPrice')),
        reorderPoint: clampNonNeg(get('reorderPoint')),
        leadTimeDays: get('leadTimeDays') === '' ? 3 : clampNonNeg(get('leadTimeDays')),
        layers: stock > 0 ? [{ qty: stock, cost: clampNonNeg(get('avgCost')) }] : [],
      }));
    });
    return { products, errors };
  }

  /* Sanitasi data dari localStorage/impor JSON agar tidak merusak aplikasi. */
  function sanitizeState(raw) {
    const products = (Array.isArray(raw?.products) ? raw.products : [])
      .map(normalizeProduct)
      .filter((p) => p.name && p.sku);
    const ids = new Set(products.map((p) => p.id));
    const transactions = (Array.isArray(raw?.transactions) ? raw.transactions : [])
      .filter((t) => t && ids.has(t.productId) && ['in', 'out', 'adjust'].includes(t.type))
      .map((t) => ({
        id: t.id || uid('tx'), productId: t.productId, type: t.type,
        qty: clampNonNeg(t.qty), delta: num(t.delta),
        cost: t.cost == null ? null : clampNonNeg(t.cost),
        cogs: clampNonNeg(t.cogs), note: String(t.note || ''),
        date: parseDate(t.date) ? t.date : new Date().toISOString().slice(0, 10),
      }));
    return { products, transactions };
  }

  function formatRupiah(v) {
    const n = Math.round(num(v));
    return `${n < 0 ? '-' : ''}Rp${Math.abs(n).toLocaleString('id-ID')}`;
  }

  /* ---------- data contoh (warung/toko kelontong) ---------- */

  function sampleState(today = new Date()) {
    const iso = (daysAgo) => new Date(today.getTime() - daysAgo * DAY).toISOString().slice(0, 10);
    let products = [
      ['BRS-5KG', 'Beras Premium 5kg', 'Sembako', 'sak', 68000, 10, 2, [[28, 59000, 20], [20, 60500, 6]]],
      ['MIN-2L', 'Minyak Goreng 2L', 'Sembako', 'botol', 42000, 12, 2, [[40, 36500, 15], [35, 37800, 4]]],
      ['GLA-1KG', 'Gula Pasir 1kg', 'Sembako', 'kg', 17500, 15, 3, [[45, 14800, 12], [27, 15100, 5]]],
      ['KPI-200', 'Kopi Bubuk 200g', 'Minuman', 'pack', 24000, 8, 4, [[22, 18500, 10], [16, 18900, 4]]],
      ['TEH-25', 'Teh Celup isi 25', 'Minuman', 'box', 9500, 10, 3, [[22, 7200, 9]]],
      ['MIE-IND', 'Mie Instan Goreng', 'Makanan', 'pcs', 3500, 60, 2, [[180, 2850, 8], [150, 2900, 2]]],
      ['SAB-CUCI', 'Sabun Cuci Piring 800ml', 'Rumah Tangga', 'botol', 14500, 8, 5, [[24, 11200, 18]]],
      ['TIS-250', 'Tisu Wajah 250 sheet', 'Rumah Tangga', 'pack', 12000, 10, 5, [[14, 8900, 25]]],
      ['SUS-UHT', 'Susu UHT 1L', 'Minuman', 'kotak', 19000, 12, 3, [[34, 15800, 5], [24, 16100, 2]]],
      ['TEL-1KG', 'Telur Ayam 1kg', 'Sembako', 'kg', 29000, 10, 1, [[34, 25500, 9], [28, 25900, 3]]],
    ].map(([sku, name, category, unit, sellPrice, reorderPoint, leadTimeDays, layers]) =>
      normalizeProduct({
        sku, name, category, unit, sellPrice, reorderPoint, leadTimeDays,
        layers: layers.map(([qty, cost, ago]) => ({ qty, cost, date: iso(ago) })),
        createdAt: iso(30),
      }));

    // Riwayat penjualan 14 hari terakhir (deterministik) agar analitik hidup.
    const transactions = [];
    const dailySales = { 'BRS-5KG': 3, 'MIN-2L': 4, 'GLA-1KG': 5, 'KPI-200': 2, 'TEH-25': 1, 'MIE-IND': 18, 'SAB-CUCI': 1, 'TIS-250': 0, 'SUS-UHT': 3, 'TEL-1KG': 4 };
    for (let d = 13; d >= 0; d--) {
      for (const p of products) {
        const base = dailySales[p.sku] || 0;
        const qty = Math.max(0, Math.round(base * (0.7 + ((d * 7 + p.sku.length) % 5) / 8)));
        if (!qty) continue;
        try {
          const res = applyTransaction(p, { type: 'out', qty, date: iso(d), note: 'Penjualan harian' });
          products = products.map((x) => (x.id === p.id ? res.product : x));
          transactions.push(res.tx);
        } catch { /* stok contoh habis di tengah jalan: lewati */ }
      }
    }
    return { products, transactions };
  }

  return {
    normalizeProduct, validateProduct, stockOf, valuationOf, avgCostOf,
    retailValueOf, marginPctOf, consumeFifo, applyTransaction,
    avgDailyOut, daysOfCover, reorderAdvice, classifyABC, stockStatus,
    summarize, valueByCategory, buildInsights, queryProducts,
    productsToCsv, parseCsv, importProductsCsv, sanitizeState,
    formatRupiah, sampleState, uid,
  };
});
