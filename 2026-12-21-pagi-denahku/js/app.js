/* DenahKu — UI: render SVG, drag & drop, inspector, simpan/muat, ekspor. */
(function () {
  'use strict';
  const M = window.DenahModel;
  const $ = (id) => document.getElementById(id);
  const LS_KEY = 'denahku.layouts.v1';
  const LS_CURRENT = 'denahku.current.v1';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });

  let layout = loadCurrent() || M.preset('kos');
  let selectedId = null;

  function loadCurrent() {
    try {
      const raw = localStorage.getItem(LS_CURRENT);
      return raw ? M.parseLayout(JSON.parse(raw)) : null;
    } catch { return null; }
  }
  function persistCurrent() {
    try { localStorage.setItem(LS_CURRENT, JSON.stringify(layout)); } catch { /* penyimpanan penuh: abaikan */ }
  }
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove('show'), 2600);
  }
  const selected = () => layout.items.find((i) => i.id === selectedId) || null;

  /* ---------- render denah (SVG) ---------- */
  const SCALE = 110; // px per meter pada viewBox
  function render() {
    const { room, door, items } = layout;
    const W = room.w * SCALE, H = room.d * SCALE, pad = 34;
    const collisions = M.findCollisions(items);
    const badIds = new Set(collisions.flatMap((c) => [c.a, c.b]));
    const walk = M.walkability(room, door, items);
    const st = M.stats(room, items);

    let s = `<svg id="plan" viewBox="${-pad} ${-pad} ${W + pad * 2} ${H + pad * 2}" role="img" aria-label="Denah ruangan">`;
    s += `<rect x="0" y="0" width="${W}" height="${H}" fill="#fffdf6" stroke="#37474f" stroke-width="5"/>`;
    if ($('showGrid').checked) {
      for (let x = 0.5; x < room.w; x += 0.5)
        s += `<line x1="${x * SCALE}" y1="0" x2="${x * SCALE}" y2="${H}" stroke="#e3ddc8" stroke-width="1"/>`;
      for (let y = 0.5; y < room.d; y += 0.5)
        s += `<line x1="0" y1="${y * SCALE}" x2="${W}" y2="${y * SCALE}" stroke="#e3ddc8" stroke-width="1"/>`;
    }
    if ($('showTrapped').checked)
      for (const [cx, cy] of walk.unreachableCells)
        s += `<rect x="${cx * walk.cell * SCALE}" y="${cy * walk.cell * SCALE}" width="${walk.cell * SCALE}" height="${walk.cell * SCALE}" fill="rgba(239,83,80,.45)"/>`;

    // pintu: bukaan putih + busur ayun
    const dw = door.width * SCALE, off = door.offset * SCALE;
    const doorSeg = {
      south: [off, H, off + dw, H], north: [off, 0, off + dw, 0],
      west: [0, off, 0, off + dw], east: [W, off, W, off + dw],
    }[door.wall];
    s += `<line x1="${doorSeg[0]}" y1="${doorSeg[1]}" x2="${doorSeg[2]}" y2="${doorSeg[3]}" stroke="#fffdf6" stroke-width="7"/>`;
    s += `<circle cx="${doorSeg[0]}" cy="${doorSeg[1]}" r="4" fill="#37474f"/>`;
    const swing = {
      south: `M ${off} ${H} L ${off} ${H - dw} A ${dw} ${dw} 0 0 1 ${off + dw} ${H}`,
      north: `M ${off} 0 L ${off} ${dw} A ${dw} ${dw} 0 0 0 ${off + dw} 0`,
      west: `M 0 ${off} L ${dw} ${off} A ${dw} ${dw} 0 0 1 0 ${off + dw}`,
      east: `M ${W} ${off} L ${W - dw} ${off} A ${dw} ${dw} 0 0 0 ${W} ${off + dw}`,
    }[door.wall];
    s += `<path d="${swing}" fill="rgba(78,201,167,.15)" stroke="#37a583" stroke-width="1.5" stroke-dasharray="4 3"/>`;

    // karpet dulu (di bawah), lalu furnitur solid
    const ordered = [...items.filter((i) => i.flat), ...items.filter((i) => !i.flat)];
    for (const it of ordered) {
      const r = M.rectOf(it);
      const isSel = it.id === selectedId;
      const stroke = badIds.has(it.id) ? '#d32f2f' : isSel ? '#f57c00' : '#455a64';
      const sw = badIds.has(it.id) || isSel ? 3.5 : 1.5;
      s += `<g class="furn" data-id="${it.id}">`;
      s += `<rect x="${r.x * SCALE}" y="${r.y * SCALE}" width="${r.w * SCALE}" height="${r.d * SCALE}" rx="4"
              fill="${it.color}" fill-opacity="${it.flat ? 0.45 : 0.85}" stroke="${stroke}" stroke-width="${sw}"
              ${it.flat ? 'stroke-dasharray="6 4"' : ''}/>`;
      if (r.w * SCALE > 52 && r.d * SCALE > 30) {
        s += `<text x="${r.cx * SCALE}" y="${r.cy * SCALE - 2}" text-anchor="middle" font-size="12" fill="#1c2733" font-weight="600">${esc(shortName(it.name))}</text>`;
        s += `<text x="${r.cx * SCALE}" y="${r.cy * SCALE + 13}" text-anchor="middle" font-size="10" fill="#37474f">${fmt(r.w)}×${fmt(r.d)} m</text>`;
      }
      s += '</g>';
    }
    // label dimensi ruangan
    s += `<text x="${W / 2}" y="${H + 24}" text-anchor="middle" font-size="13" fill="#37474f">${fmt(room.w)} m</text>`;
    s += `<text x="-12" y="${H / 2}" text-anchor="middle" font-size="13" fill="#37474f" transform="rotate(-90 -12 ${H / 2})">${fmt(room.d)} m</text>`;
    s += '</svg>';
    $('svgWrap').innerHTML = s;
    bindDrag();

    $('stageInfo').textContent = `${layout.name} — ${fmt(room.w)}×${fmt(room.d)} m, ${items.length} furnitur`;
    renderAnalysis(st, walk, collisions);
    renderInspector();
    renderItemList();
    persistCurrent();
  }
  const shortName = (n) => (n.length > 18 ? n.slice(0, 17) + '…' : n);

  function renderAnalysis(st, walk, collisions) {
    const cards = [
      [fmt(st.roomArea) + ' m²', 'luas ruangan'],
      [fmt(st.usedArea) + ' m² (' + fmt(st.coveragePct) + '%)', 'terisi furnitur'],
      [fmt(st.freeArea) + ' m²', 'area bebas'],
      [fmt(walk.reachedArea) + ' m²', 'bebas & terjangkau dari pintu'],
    ];
    $('statsCards').innerHTML = cards.map(([v, l]) => `<div class="card"><b>${v}</b><span>${l}</span></div>`).join('');

    const cats = Object.entries(st.byCategory).sort((a, b) => b[1] - a[1]);
    const max = cats.length ? cats[0][1] : 1;
    $('catBars').innerHTML = cats.length
      ? cats.map(([c, v]) => `<div class="bar-row"><span>${esc(c)}</span><div class="bar"><i style="width:${(v / max) * 100}%"></i></div><span>${fmt(v)} m²</span></div>`).join('')
      : '<p class="muted">Belum ada furnitur.</p>';

    const warns = [];
    const nameOf = (id) => (layout.items.find((i) => i.id === id) || {}).name || '?';
    for (const c of collisions)
      warns.push(['bad', `⚠️ ${nameOf(c.a)} bertabrakan dengan ${nameOf(c.b)} (tumpang tindih ${fmt(c.area)} m²).`]);
    for (const it of layout.items)
      if (M.outOfBounds(layout.room, it)) warns.push(['bad', `⚠️ ${it.name} keluar dari ruangan.`]);
    if (walk.doorBlocked) warns.push(['bad', '🚪 Pintu terhalang furnitur — tidak ada jalur masuk!']);
    if (walk.trappedArea > 0.05)
      warns.push(['', `🧱 ${fmt(walk.trappedArea)} m² area bebas terkurung, tidak terjangkau dari pintu (ditandai merah).`]);
    for (const n of walk.inaccessible)
      if (!walk.doorBlocked) warns.push(['', `🚧 ${n} tidak bisa dijangkau dari pintu.`]);
    for (const g of M.narrowGaps(layout.items).slice(0, 4))
      warns.push(['', `↔️ Celah ${nameOf2(g.a)}–${nameOf2(g.b)} hanya ${fmt(g.gap * 100)} cm — sempit untuk lewat (ideal ≥60 cm).`]);
    if (!warns.length) warns.push(['good', '✅ Tidak ada tabrakan, pintu bebas, semua area terjangkau.']);
    $('warnings').innerHTML = warns.map(([cls, t]) => `<li class="${cls}">${esc(t)}</li>`).join('');

    const v = M.verdict(st.coveragePct, walk.trappedArea, collisions.length);
    const box = $('verdict');
    box.className = 'verdict ' + v.level;
    box.textContent = v.text;
  }
  const nameOf2 = (n) => n;

  /* ---------- inspector & daftar ---------- */
  function renderInspector() {
    const it = selected();
    const box = $('inspector');
    if (!it) { box.innerHTML = '<p class="muted">Klik furnitur di denah untuk mengeditnya.</p>'; return; }
    const r = M.rectOf(it);
    box.innerHTML = `
      <label>Nama <input id="insName" type="text" value="${esc(it.name)}" maxlength="60"></label>
      <div class="row">
        <label>X (m) <input id="insX" type="number" step="0.05" value="${it.x}"></label>
        <label>Y (m) <input id="insY" type="number" step="0.05" value="${it.y}"></label>
      </div>
      <div class="row">
        <label>Lebar (m) <input id="insW" type="number" step="0.05" min="0.1" max="6" value="${it.w}"></label>
        <label>Dalam (m) <input id="insD" type="number" step="0.05" min="0.1" max="6" value="${it.d}"></label>
      </div>
      <p class="muted">Kategori: ${esc(it.category)} • tapak ${fmt(r.w)}×${fmt(r.d)} m • luas ${fmt(it.w * it.d)} m²</p>
      <div class="inspector-actions">
        <button id="insRotate">⟳ Putar 90°</button>
        <button id="insDup">⧉ Duplikat</button>
        <button id="insDel">🗑 Hapus</button>
      </div>`;
    const num = (id, fn) => $(id).addEventListener('change', (e) => { fn(Number(e.target.value)); render(); });
    $('insName').addEventListener('change', (e) => { it.name = e.target.value.trim() || it.name; render(); });
    num('insX', (v) => { if (Number.isFinite(v)) it.x = M.snap(v); });
    num('insY', (v) => { if (Number.isFinite(v)) it.y = M.snap(v); });
    num('insW', (v) => { if (v >= 0.1 && v <= 6) it.w = M.round2(v); });
    num('insD', (v) => { if (v >= 0.1 && v <= 6) it.d = M.round2(v); });
    $('insRotate').onclick = () => rotateSelected();
    $('insDup').onclick = () => duplicateSelected();
    $('insDel').onclick = () => deleteSelected();
  }

  function renderItemList() {
    const q = $('itemSearch').value.trim().toLowerCase();
    const list = layout.items.filter((i) => !q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q));
    $('itemList').innerHTML = list.length
      ? list.map((i) => `<li data-id="${i.id}" class="${i.id === selectedId ? 'selected' : ''}">
          <span>${esc(i.name)}<small>${esc(i.category)} • ${fmt(i.w)}×${fmt(i.d)} m di (${fmt(i.x)}, ${fmt(i.y)})</small></span>
          <button class="mini" data-del="${i.id}" title="Hapus">✕</button></li>`).join('')
      : '<li class="muted">Tidak ada furnitur yang cocok.</li>';
    $('itemList').querySelectorAll('li[data-id]').forEach((li) =>
      li.addEventListener('click', (e) => {
        if (e.target.dataset.del) return;
        selectedId = li.dataset.id; render();
      }));
    $('itemList').querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        layout.items = layout.items.filter((i) => i.id !== b.dataset.del);
        if (selectedId === b.dataset.del) selectedId = null;
        render();
      }));
  }

  /* ---------- drag ---------- */
  function bindDrag() {
    const svg = $('plan');
    if (!svg) return;
    svg.querySelectorAll('.furn').forEach((g) => {
      g.addEventListener('pointerdown', (e) => {
        const it = layout.items.find((i) => i.id === g.dataset.id);
        if (!it) return;
        selectedId = it.id;
        const pt = toMeters(svg, e);
        const dx = pt.x - it.x, dy = pt.y - it.y;
        // Listener di window: tetap hidup walau SVG di-render ulang tiap gerakan,
        // sehingga analisis (tabrakan/area terkurung) ikut bergerak live.
        const move = (ev) => {
          const cur = $('plan');
          if (!cur) return;
          const p = toMeters(cur, ev);
          it.x = M.snap(p.x - dx);
          it.y = M.snap(p.y - dy);
          M.clampInside(layout.room, it);
          render();
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          render();
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        render();
        e.preventDefault();
      });
    });
    svg.addEventListener('pointerdown', (e) => {
      if (e.target === svg || e.target.tagName === 'rect' && !e.target.closest('.furn')) {
        selectedId = null; render();
      }
    });
  }
  function toMeters(svg, e) {
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    return { x: p.x / SCALE, y: p.y / SCALE };
  }

  /* ---------- aksi furnitur ---------- */
  function addFromTemplate(tpl) {
    const spot = M.findFreeSpot(layout.room, layout.items, tpl);
    if (!spot) { toast('Tidak ada ruang bebas untuk ' + tpl.name + ' — ruangan penuh atau terlalu kecil.'); return; }
    const it = M.makeItem(tpl, spot.x, spot.y, spot.rot);
    layout.items.push(it);
    selectedId = it.id;
    render();
    toast(tpl.name + ' ditambahkan di posisi bebas pertama. Seret untuk memindah.');
  }
  function rotateSelected() {
    const it = selected(); if (!it) return;
    it.rot = it.rot === 90 ? 0 : 90;
    M.clampInside(layout.room, it);
    render();
  }
  function duplicateSelected() {
    const it = selected(); if (!it) return;
    const spot = M.findFreeSpot(layout.room, layout.items, it);
    if (!spot) { toast('Tidak ada ruang bebas untuk duplikat.'); return; }
    const copy = M.makeItem(it, spot.x, spot.y, spot.rot);
    copy.name = it.name + ' (salinan)';
    layout.items.push(copy);
    selectedId = copy.id;
    render();
  }
  function deleteSelected() {
    if (!selectedId) return;
    layout.items = layout.items.filter((i) => i.id !== selectedId);
    selectedId = null;
    render();
  }

  /* ---------- katalog ---------- */
  function renderCatalog() {
    const q = $('catalogSearch').value.trim().toLowerCase();
    const list = M.CATALOG.filter((c) => !q || c.name.toLowerCase().includes(q) || c.category.toLowerCase().includes(q));
    $('catalog').innerHTML = list.length
      ? list.map((c, i) => `<button data-i="${M.CATALOG.indexOf(c)}"><span class="swatch" style="background:${c.color}"></span>${esc(c.name)}<small>${fmt(c.w)}×${fmt(c.d)} m • ${esc(c.category)}</small></button>`).join('')
      : '<p class="muted">Tidak ditemukan.</p>';
    $('catalog').querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => addFromTemplate(M.CATALOG[Number(b.dataset.i)])));
  }

  /* ---------- denah tersimpan ---------- */
  const loadSaved = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || []; } catch { return []; } };
  function renderSaved() {
    const q = $('savedSearch').value.trim().toLowerCase();
    const all = loadSaved().filter((l) => !q || l.name.toLowerCase().includes(q));
    $('savedList').innerHTML = all.length
      ? all.map((l) => `<li><span>${esc(l.name)}<small>${fmt(l.room.w)}×${fmt(l.room.d)} m • ${l.items.length} furnitur</small></span>
          <span><button class="mini" data-load="${esc(l.name)}">Muat</button>
          <button class="mini" data-rm="${esc(l.name)}">✕</button></span></li>`).join('')
      : '<li class="muted">Belum ada denah tersimpan.</li>';
    $('savedList').querySelectorAll('[data-load]').forEach((b) => b.onclick = () => {
      const found = loadSaved().find((l) => l.name === b.dataset.load);
      if (found) { layout = M.parseLayout(found); selectedId = null; syncRoomInputs(); render(); toast('Denah "' + layout.name + '" dimuat.'); }
    });
    $('savedList').querySelectorAll('[data-rm]').forEach((b) => b.onclick = () => {
      localStorage.setItem(LS_KEY, JSON.stringify(loadSaved().filter((l) => l.name !== b.dataset.rm)));
      renderSaved();
    });
  }

  /* ---------- ekspor / impor ---------- */
  function download(name, content, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const slug = () => layout.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'denah';

  function exportPng() {
    const svg = $('plan');
    if (!svg) return;
    const xml = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width * 2; canvas.height = img.height * 2;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fdfaf2'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = slug() + '.png';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      });
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }

  /* ---------- kontrol ruangan ---------- */
  function syncRoomInputs() {
    $('layoutName').value = layout.name;
    $('roomW').value = layout.room.w;
    $('roomD').value = layout.room.d;
    $('doorWall').value = layout.door.wall;
    $('doorOffset').value = layout.door.offset;
  }
  function bindControls() {
    $('layoutName').addEventListener('change', (e) => { layout.name = e.target.value.trim() || 'Denah tanpa nama'; render(); });
    const roomNum = (id, key) => $(id).addEventListener('change', (e) => {
      const v = Number(e.target.value);
      if (v >= 1.5 && v <= 15) {
        layout.room[key] = M.round2(v);
        layout.items.forEach((it) => M.clampInside(layout.room, it));
        render();
      } else { toast('Ukuran ruangan harus 1,5–15 m.'); syncRoomInputs(); }
    });
    roomNum('roomW', 'w'); roomNum('roomD', 'd');
    $('doorWall').addEventListener('change', (e) => { layout.door.wall = e.target.value; render(); });
    $('doorOffset').addEventListener('change', (e) => {
      const wallLen = (layout.door.wall === 'south' || layout.door.wall === 'north') ? layout.room.w : layout.room.d;
      layout.door.offset = M.clamp(Number(e.target.value) || 0, 0, Math.max(0, wallLen - layout.door.width));
      e.target.value = layout.door.offset;
      render();
    });
    $('showTrapped').addEventListener('change', render);
    $('showGrid').addEventListener('change', render);
    $('catalogSearch').addEventListener('input', renderCatalog);
    $('savedSearch').addEventListener('input', renderSaved);
    $('itemSearch').addEventListener('input', renderItemList);
    $('presetSel').addEventListener('change', (e) => {
      if (!e.target.value) return;
      layout = M.preset(e.target.value);
      selectedId = null;
      syncRoomInputs(); render();
      toast('Preset "' + layout.name + '" dimuat.');
      e.target.value = '';
    });
    $('btnCustom').onclick = () => {
      const name = $('customName').value.trim();
      const w = Number($('customW').value), d = Number($('customD').value);
      if (!name) { toast('Isi nama furnitur custom dulu.'); return; }
      if (!(w >= 0.1 && w <= 6 && d >= 0.1 && d <= 6)) { toast('Ukuran custom harus 0,1–6 m.'); return; }
      addFromTemplate({ name, w, d, category: 'Custom', color: '#b39ddb' });
    };
    $('btnSave').onclick = () => {
      const all = loadSaved().filter((l) => l.name !== layout.name);
      all.unshift(JSON.parse(JSON.stringify(layout)));
      localStorage.setItem(LS_KEY, JSON.stringify(all.slice(0, 50)));
      renderSaved();
      toast('Denah "' + layout.name + '" tersimpan di browser ini.');
    };
    $('btnExportJson').onclick = () => download(slug() + '.json', JSON.stringify(layout, null, 2), 'application/json');
    $('btnExportCsv').onclick = () => download(slug() + '-furnitur.csv', M.toCSV(layout.items), 'text/csv');
    $('btnExportPng').onclick = exportPng;
    $('fileImport').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        layout = M.parseLayout(JSON.parse(await file.text()));
        selectedId = null;
        syncRoomInputs(); render();
        toast('Denah "' + layout.name + '" berhasil diimpor.');
      } catch (err) {
        toast('Impor gagal: ' + err.message);
      }
      e.target.value = '';
    });
    document.addEventListener('keydown', (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      const it = selected();
      if (!it) return;
      const step = e.shiftKey ? 0.25 : 0.05;
      if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
      else if (e.key === 'r' || e.key === 'R') rotateSelected();
      else if (e.key.startsWith('Arrow')) {
        if (e.key === 'ArrowLeft') it.x = M.snap(it.x - step);
        if (e.key === 'ArrowRight') it.x = M.snap(it.x + step);
        if (e.key === 'ArrowUp') it.y = M.snap(it.y - step);
        if (e.key === 'ArrowDown') it.y = M.snap(it.y + step);
        M.clampInside(layout.room, it);
        render();
        e.preventDefault();
      }
    });
  }

  syncRoomInputs();
  bindControls();
  renderCatalog();
  renderSaved();
  render();
})();
