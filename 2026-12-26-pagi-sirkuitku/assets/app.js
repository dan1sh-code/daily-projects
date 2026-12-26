'use strict';
/* SirkuitKu — antarmuka pengguna. Logika rangkaian ada di circuit.js. */
(function () {
  const SK = window.SirkuitKu;
  const $ = (id) => document.getElementById(id);
  const STORAGE_KEY = 'sirkuitku.koleksi.v1';

  let circuit = SK.getPreset('pembagi-tegangan');
  let previousCircuit = null;
  let result = null;
  let nodeSort = { key: 'node', dir: 1 };
  let compSort = { key: 'name', dir: 1 };

  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));

  function valueLabel(c) {
    if (c.type === 'voltage') return SK.formatVoltage(c.value);
    if (c.type === 'current') return SK.formatCurrent(c.value);
    if (c.type === 'resistor') return SK.formatResistance(c.value);
    if (c.type === 'led') return 'Vf ' + SK.formatVoltage(c.vf);
    return c.closed ? 'tertutup' : 'terbuka';
  }

  function setCircuit(next, keepPrevious) {
    if (keepPrevious) {
      previousCircuit = SK.cloneCircuit(circuit);
      $('undoBtn').disabled = false;
    }
    circuit = SK.cloneCircuit(next);
    $('saveName').value = circuit.name || '';
    render();
  }

  /* ---------- Skematik SVG ---------- */
  function nodePositions(names) {
    const width = 760; const height = 430;
    const others = names.filter((n) => n !== 'GND');
    const pos = new Map();
    if (others.length === 1) {
      pos.set(others[0], { x: width / 2, y: 110 });
    } else {
      others.forEach((name, i) => {
        const angle = (i / others.length) * Math.PI * 2 - Math.PI / 2;
        pos.set(name, {
          x: width / 2 + Math.cos(angle) * 270,
          y: height / 2 - 30 + Math.sin(angle) * 140
        });
      });
    }
    if (names.includes('GND')) pos.set('GND', { x: width / 2, y: height - 48 });
    return { pos, width, height };
  }

  function voltageColor(v, maxAbs) {
    if (!Number.isFinite(v)) return '#64748b';
    const t = maxAbs > 0 ? Math.min(1, Math.abs(v) / maxAbs) : 0;
    if (v > 0.001) return 'hsl(' + (210 - t * 180) + ' 90% ' + (55 + t * 8) + '%)';
    if (v < -0.001) return 'hsl(265 85% ' + (60 + t * 8) + '%)';
    return '#94a3b8';
  }

  function symbolSvg(c, x, y, angle) {
    const rot = 'transform="translate(' + x + ' ' + y + ') rotate(' + angle + ')"';
    if (c.type === 'resistor') {
      return '<g ' + rot + '><rect class="symbol" x="-22" y="-9" width="44" height="18" rx="3"/></g>';
    }
    if (c.type === 'voltage') {
      return '<g ' + rot + '><circle class="symbol" r="16"/>' +
        '<path d="M-7 0h14M0 -7v14" stroke="#fbbf24" stroke-width="2"/></g>';
    }
    if (c.type === 'current') {
      return '<g ' + rot + '><circle class="symbol" r="16"/>' +
        '<path d="M-8 0h13M4 -5l7 5-7 5" fill="none" stroke="#fbbf24" stroke-width="2"/></g>';
    }
    if (c.type === 'led') {
      const glow = c.ledOn
        ? '<circle class="led-glow" r="' + (16 + Math.min(26, Math.abs(c.current) * 900)) + '"/>'
        : '';
      return '<g ' + rot + '>' + glow +
        '<path class="symbol" d="M-10 -12 L12 0 L-10 12 Z"/><path d="M13 -12v24" stroke="#7dd3fc" stroke-width="3"/></g>';
    }
    // saklar
    const blade = c.closed ? 'M-18 0L18 0' : 'M-18 0L14 -14';
    return '<g ' + rot + '><circle class="symbol" cx="-18" cy="0" r="3.5"/>' +
      '<circle class="symbol" cx="18" cy="0" r="3.5"/>' +
      '<path d="' + blade + '" stroke="#fbbf24" stroke-width="3" fill="none"/></g>';
  }

  function renderSchematic() {
    const names = new Set();
    circuit.components.forEach((c) => { names.add(c.from); names.add(c.to); });
    if (names.size === 0) {
      $('schematic').innerHTML = '<p class="empty" style="margin:18px">Belum ada komponen. ' +
        'Pilih preset atau tambah komponen untuk mulai.</p>';
      return;
    }
    const { pos, width, height } = nodePositions([...names]);
    const voltages = result && result.ok ? result.nodeVoltages : {};
    const maxAbs = Math.max(0, ...Object.values(voltages).map(Math.abs));
    const resultById = new Map((result && result.ok ? result.components : []).map((r) => [r.id, r]));
    const pairCount = new Map();

    let svg = '<svg viewBox="0 0 ' + width + ' ' + height + '" role="img">';
    circuit.components.forEach((c) => {
      const a = pos.get(c.from); const b = pos.get(c.to);
      if (!a || !b) return;
      const key = [c.from, c.to].sort().join('|');
      const nth = pairCount.get(key) || 0;
      pairCount.set(key, nth + 1);
      const mx = (a.x + b.x) / 2; const my = (a.y + b.y) / 2;
      const dx = b.x - a.x; const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const bend = nth === 0 ? 0 : (nth % 2 === 1 ? 1 : -1) * Math.ceil(nth / 2) * 42;
      const cx = mx + (-dy / len) * bend; const cy = my + (dx / len) * bend;
      const path = 'M' + a.x + ' ' + a.y + ' Q' + cx + ' ' + cy + ' ' + b.x + ' ' + b.y;
      const r = resultById.get(c.id);
      const current = r ? r.current : 0;
      const angle = Math.atan2(dy, dx) * 180 / Math.PI;
      svg += '<path class="wire' + (c.enabled ? '' : ' disabled') + '" d="' + path + '"/>';
      if (c.enabled && Math.abs(current) > 1e-9) {
        const duration = Math.max(0.35, Math.min(4, 0.02 / Math.abs(current)));
        const direction = current >= 0 ? 'normal' : 'reverse';
        svg += '<path class="flow" d="' + path + '" style="animation:dashmove ' +
          duration.toFixed(2) + 's linear infinite ' + direction + '"/>';
        // Panah arah arus di titik tengah kurva.
        const t = 0.5;
        const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * cx + t * t * b.x;
        const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * cy + t * t * b.y;
        const arrowAngle = angle + (current >= 0 ? 0 : 180);
        svg += '<g transform="translate(' + px + ' ' + (py - 26) + ') rotate(' + arrowAngle + ')">' +
          '<path d="M-7 -5 L8 0 L-7 5 Z" fill="#fbbf24"/></g>';
      }
      const labelX = (a.x + 2 * cx + b.x) / 4;
      const labelY = (a.y + 2 * cy + b.y) / 4;
      svg += symbolSvg(Object.assign({}, c, r || {}), labelX, labelY, angle);
      svg += '<text class="comp-label" x="' + labelX + '" y="' + (labelY - 24) + '">' +
        esc(c.name) + ' · ' + esc(valueLabel(c)) + '</text>';
      if (r && c.enabled) {
        svg += '<text class="comp-sub" x="' + labelX + '" y="' + (labelY + 34) + '">' +
          esc(SK.formatCurrent(r.current)) + '</text>';
      }
    });
    pos.forEach((p, name) => {
      const v = voltages[name];
      svg += '<circle class="node-dot" cx="' + p.x + '" cy="' + p.y + '" r="9" fill="' +
        voltageColor(v, maxAbs) + '"/>';
      svg += '<text class="node-label" x="' + p.x + '" y="' + (p.y - 16) + '">' + esc(name) + '</text>';
      if (Number.isFinite(v)) {
        svg += '<text class="node-voltage" x="' + p.x + '" y="' + (p.y + 26) + '">' +
          esc(SK.formatVoltage(v)) + '</text>';
      }
      if (name === 'GND') {
        svg += '<path d="M' + (p.x - 18) + ' ' + (p.y + 34) + 'h36M' + (p.x - 11) + ' ' +
          (p.y + 40) + 'h22M' + (p.x - 4) + ' ' + (p.y + 46) + 'h8" stroke="#94a3b8" stroke-width="2"/>';
      }
    });
    svg += '</svg>';
    $('schematic').innerHTML = svg;
  }

  /* ---------- Panel hasil ---------- */
  function renderSummary() {
    const box = $('statusBox');
    if (!result) { box.textContent = ''; return; }
    box.className = 'status ' + (result.ok ? 'ok' : 'error');
    box.textContent = result.ok
      ? 'Analisis berhasil (iterasi LED: ' + result.iterations + '). Keseimbangan energi tertutup dengan selisih ' +
        SK.formatPower(result.balanceError) + '.'
      : result.message;
    if (!result.ok) { $('summaryGrid').innerHTML = ''; return; }
    const cards = [
      ['Daya disuplai sumber', SK.formatPower(result.totalSupplied)],
      ['Daya diserap beban', SK.formatPower(result.totalLoad)],
      ['Resistansi ekivalen', SK.formatResistance(result.equivalentResistance)],
      ['Jumlah node', String(Object.keys(result.nodeVoltages).length)]
    ];
    $('summaryGrid').innerHTML = cards.map(([k, v]) =>
      '<div class="summary-card"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>'
    ).join('');
  }

  function renderWarningsInsights() {
    const warnings = result && result.ok ? result.warnings : [];
    $('warningList').innerHTML = warnings.length
      ? warnings.map((w) => '<li>' + esc(w) + '</li>').join('')
      : '<li class="none">Tidak ada peringatan. Rating komponen dan arus LED dalam batas aman.</li>';
    const insights = result && result.ok ? result.insights : [];
    $('insightList').innerHTML = insights.length
      ? insights.map((s) => '<li>' + esc(s) + '</li>').join('')
      : '<li>Insight muncul setelah rangkaian berhasil diselesaikan.</li>';
  }

  function renderPowerChart() {
    const chart = $('powerChart');
    if (!result || !result.ok) { chart.innerHTML = '<p class="muted small">Belum ada data daya.</p>'; return; }
    const rows = result.components.filter((r) => r.enabled)
      .slice().sort((a, b) => Math.abs(b.power) - Math.abs(a.power));
    const max = Math.max(...rows.map((r) => Math.abs(r.power)), 1e-12);
    chart.innerHTML = rows.map((r) => {
      const pct = Math.max(1, (Math.abs(r.power) / max) * 100);
      const cls = r.power < 0 ? 'bar-fill supply' : 'bar-fill';
      return '<div class="bar-row"><span>' + esc(r.name) + '</span>' +
        '<div class="bar-track"><div class="' + cls + '" style="width:' + pct + '%"></div></div>' +
        '<span>' + esc(SK.formatPower(r.power)) + '</span></div>';
    }).join('') || '<p class="muted small">Tidak ada komponen aktif.</p>';
  }

  function sortRows(rows, sort) {
    return rows.slice().sort((a, b) => {
      const va = a[sort.key]; const vb = b[sort.key];
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sort.dir;
      return String(va).localeCompare(String(vb), 'id') * sort.dir;
    });
  }

  function renderTables() {
    const nodeBody = document.querySelector('#nodeTable tbody');
    const compBody = document.querySelector('#componentTable tbody');
    if (!result || !result.ok) {
      nodeBody.innerHTML = '<tr><td colspan="2" class="muted">Tidak ada hasil — perbaiki rangkaian terlebih dahulu.</td></tr>';
      compBody.innerHTML = '<tr><td colspan="6" class="muted">Tidak ada hasil.</td></tr>';
      return;
    }
    const nodeRows = Object.entries(result.nodeVoltages)
      .map(([node, voltage]) => ({ node, voltage }));
    nodeBody.innerHTML = sortRows(nodeRows, nodeSort).map((r) =>
      '<tr><td><strong>' + esc(r.node) + '</strong></td><td class="num">' +
      esc(SK.formatVoltage(r.voltage)) + '</td></tr>').join('');
    compBody.innerHTML = sortRows(result.components, compSort).map((r) =>
      '<tr><td><strong>' + esc(r.name) + '</strong>' +
      (r.type === 'led' ? ' <span class="badge' + (r.ledOn ? ' on' : '') + '">' +
        (r.ledOn ? 'menyala' : 'mati') + '</span>' : '') + '</td>' +
      '<td>' + esc(SK.TYPE_LABELS[r.type]) + (r.enabled ? '' : ' (nonaktif)') + '</td>' +
      '<td>' + esc(r.from) + ' → ' + esc(r.to) + '</td>' +
      '<td class="num">' + esc(SK.formatVoltage(r.voltage)) + '</td>' +
      '<td class="num">' + esc(SK.formatCurrent(r.current)) + '</td>' +
      '<td class="num">' + esc(SK.formatPower(r.power)) + '</td></tr>').join('');
  }

  /* ---------- Daftar komponen (CRUD) ---------- */
  function renderComponentList() {
    const query = $('searchInput').value.trim().toLowerCase();
    const type = $('typeFilter').value;
    const rows = circuit.components.filter((c) => {
      if (type && c.type !== type) return false;
      if (!query) return true;
      return [c.name, c.from, c.to, SK.TYPE_LABELS[c.type]]
        .join(' ').toLowerCase().includes(query);
    });
    const list = $('componentList');
    if (!rows.length) {
      list.innerHTML = '<p class="empty">Tidak ada komponen yang cocok. Ubah pencarian/filter atau tambah komponen baru.</p>';
      return;
    }
    list.innerHTML = rows.map((c) =>
      '<article class="comp-card' + (c.enabled ? '' : ' off') + '">' +
      '<div class="title">' + esc(c.name) + ' · ' + esc(valueLabel(c)) + '</div>' +
      '<div class="meta">' + esc(SK.TYPE_LABELS[c.type]) + ' — ' + esc(c.from) + ' → ' + esc(c.to) +
      (c.type === 'resistor' ? ' · rating ' + esc(SK.formatPower(c.rating)) : '') +
      (c.enabled ? '' : ' · nonaktif') + '</div>' +
      '<div class="card-actions">' +
      '<button type="button" data-action="edit" data-id="' + c.id + '">Edit</button>' +
      '<button type="button" data-action="toggle-enabled" data-id="' + c.id + '">' +
      (c.enabled ? 'Nonaktifkan' : 'Aktifkan') + '</button>' +
      (c.type === 'switch'
        ? '<button type="button" data-action="toggle-switch" data-id="' + c.id + '">' +
          (c.closed ? 'Buka saklar' : 'Tutup saklar') + '</button>' : '') +
      '<button type="button" data-action="delete" data-id="' + c.id + '">Hapus</button>' +
      '</div></article>').join('');
  }

  function syncFormVisibility() {
    const type = $('fieldType').value;
    $('valueWrap').style.display = (type === 'led' || type === 'switch') ? 'none' : '';
    $('ratingWrap').style.display = type === 'resistor' ? '' : 'none';
    $('vfWrap').style.display = type === 'led' ? '' : 'none';
    $('rdWrap').style.display = type === 'led' ? '' : 'none';
    $('closedWrap').style.display = type === 'switch' ? '' : 'none';
    $('valueHint').textContent = type === 'voltage' ? 'Tegangan dalam volt (V).'
      : type === 'current' ? 'Arus dalam ampere (A), mengalir dari asal ke tujuan.'
      : 'Resistansi dalam Ω.';
  }

  function resetForm() {
    $('componentForm').reset();
    $('fieldId').value = '';
    $('fieldType').value = 'resistor';
    $('fieldValue').value = 1000;
    $('fieldRating').value = 0.25;
    $('fieldVf').value = 2;
    $('fieldRd').value = 10;
    $('fieldClosed').checked = true;
    $('fieldEnabled').checked = true;
    $('saveComponentBtn').textContent = 'Tambah komponen';
    $('cancelEditBtn').hidden = true;
    syncFormVisibility();
  }

  function editComponent(id) {
    const c = circuit.components.find((x) => x.id === id);
    if (!c) return;
    $('fieldId').value = c.id;
    $('fieldName').value = c.name;
    $('fieldType').value = c.type;
    $('fieldFrom').value = c.from;
    $('fieldTo').value = c.to;
    $('fieldValue').value = c.value;
    $('fieldRating').value = c.rating;
    $('fieldVf').value = c.vf;
    $('fieldRd').value = c.rd;
    $('fieldClosed').checked = c.closed;
    $('fieldEnabled').checked = c.enabled;
    $('saveComponentBtn').textContent = 'Simpan perubahan';
    $('cancelEditBtn').hidden = false;
    syncFormVisibility();
    $('fieldName').focus();
  }

  /* ---------- Koleksi localStorage ---------- */
  function loadCollection() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }
  function storeCollection(items) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
    catch (e) { alert('Gagal menyimpan ke localStorage: ' + e.message); }
  }
  function renderSaved() {
    const query = $('savedSearch').value.trim().toLowerCase();
    const items = loadCollection().filter((item) =>
      !query || String(item.name).toLowerCase().includes(query));
    const list = $('savedList');
    if (!items.length) {
      list.innerHTML = '<p class="empty">Belum ada rangkaian tersimpan yang cocok.</p>';
      return;
    }
    list.innerHTML = items.map((item, i) =>
      '<article class="saved-card"><div class="title"><strong>' + esc(item.name) + '</strong></div>' +
      '<div class="meta">' + (item.circuit.components || []).length + ' komponen · disimpan ' +
      esc(new Date(item.savedAt).toLocaleString('id-ID')) + '</div>' +
      '<div class="card-actions">' +
      '<button type="button" data-saved="load" data-index="' + i + '">Muat</button>' +
      '<button type="button" data-saved="delete" data-index="' + i + '">Hapus</button>' +
      '</div></article>').join('');
    list.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const all = loadCollection();
        const visible = all.filter((item) =>
          !query || String(item.name).toLowerCase().includes(query));
        const item = visible[Number(btn.dataset.index)];
        if (!item) return;
        if (btn.dataset.saved === 'load') {
          const check = SK.validateCircuit(item.circuit);
          if (!check.ok) { alert('Rangkaian tersimpan rusak: ' + check.errors.join(' ')); return; }
          setCircuit(check.circuit, true);
        } else {
          storeCollection(all.filter((x) => x !== item && x.savedAt !== item.savedAt));
          renderSaved();
        }
      });
    });
  }

  /* ---------- Unduh / impor ---------- */
  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const slug = (s) => String(s || 'rangkaian').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'rangkaian';

  /* ---------- Render utama ---------- */
  function render() {
    result = SK.solveCircuit(circuit);
    $('circuitNameLabel').textContent = circuit.name || '';
    renderSchematic();
    renderSummary();
    renderWarningsInsights();
    renderPowerChart();
    renderTables();
    renderComponentList();
  }

  function renderPresets() {
    $('presetList').innerHTML = SK.PRESETS.map((p) =>
      '<button type="button" class="preset-btn" data-preset="' + p.id + '">' +
      '<strong>' + esc(p.name) + '</strong><span>' + esc(p.description) + '</span></button>'
    ).join('');
    $('presetList').querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => setCircuit(SK.getPreset(btn.dataset.preset), true));
    });
  }

  /* ---------- Event ---------- */
  $('fieldType').addEventListener('change', syncFormVisibility);
  $('cancelEditBtn').addEventListener('click', resetForm);
  $('componentForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const data = {
      id: $('fieldId').value || undefined,
      name: $('fieldName').value.trim(),
      type: $('fieldType').value,
      from: $('fieldFrom').value.trim(),
      to: $('fieldTo').value.trim(),
      value: Number($('fieldValue').value),
      rating: Number($('fieldRating').value),
      vf: Number($('fieldVf').value),
      rd: Number($('fieldRd').value),
      closed: $('fieldClosed').checked,
      enabled: $('fieldEnabled').checked
    };
    if (data.from === data.to) { alert('Node asal dan tujuan tidak boleh sama.'); return; }
    if (data.type === 'resistor' && !(data.value > 0)) {
      alert('Resistansi harus lebih besar dari 0 Ω.'); return;
    }
    const idx = circuit.components.findIndex((c) => c.id === data.id);
    if (idx >= 0) circuit.components[idx] = SK.makeComponent(data);
    else circuit.components.push(SK.makeComponent(data));
    resetForm();
    render();
  });
  $('componentList').addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const c = circuit.components.find((x) => x.id === btn.dataset.id);
    if (!c) return;
    if (btn.dataset.action === 'edit') editComponent(c.id);
    if (btn.dataset.action === 'delete') {
      circuit.components = circuit.components.filter((x) => x.id !== c.id);
      render();
    }
    if (btn.dataset.action === 'toggle-enabled') { c.enabled = !c.enabled; render(); }
    if (btn.dataset.action === 'toggle-switch') { c.closed = !c.closed; render(); }
  });
  $('searchInput').addEventListener('input', renderComponentList);
  $('typeFilter').addEventListener('change', renderComponentList);
  $('savedSearch').addEventListener('input', renderSaved);
  $('saveCircuitBtn').addEventListener('click', () => {
    const name = $('saveName').value.trim() || circuit.name || 'Rangkaian tanpa nama';
    const items = loadCollection().filter((x) => x.name !== name);
    const saved = SK.cloneCircuit(circuit);
    saved.name = name;
    items.unshift({ name, savedAt: Date.now(), circuit: saved });
    storeCollection(items);
    circuit.name = name;
    renderSaved();
    render();
  });
  $('undoBtn').addEventListener('click', () => {
    if (!previousCircuit) return;
    const current = SK.cloneCircuit(circuit);
    circuit = previousCircuit;
    previousCircuit = current;
    $('saveName').value = circuit.name || '';
    render();
  });
  $('exportJsonBtn').addEventListener('click', () => {
    download(slug(circuit.name) + '.json', JSON.stringify(circuit, null, 2), 'application/json');
  });
  $('exportCsvBtn').addEventListener('click', () => {
    if (!result || !result.ok) { alert('Perbaiki rangkaian dulu sebelum mengekspor laporan CSV.'); return; }
    download(slug(circuit.name) + '-laporan.csv', SK.toCSV(result), 'text/csv');
  });
  $('importFile').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    file.text().then((text) => {
      let data;
      try { data = JSON.parse(text); }
      catch (e) { alert('Impor gagal: file bukan JSON yang valid.'); return; }
      const check = SK.validateCircuit(data);
      if (!check.ok) { alert('Impor ditolak:\n- ' + check.errors.join('\n- ')); return; }
      setCircuit(check.circuit, true);
    }).catch((e) => alert('Impor gagal: ' + e.message));
  });
  document.querySelectorAll('#nodeTable th').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      nodeSort = { key, dir: nodeSort.key === key ? -nodeSort.dir : 1 };
      renderTables();
    });
  });
  document.querySelectorAll('#componentTable th').forEach((th) => {
    th.addEventListener('click', () => {
      const key = th.dataset.sort;
      compSort = { key, dir: compSort.key === key ? -compSort.dir : 1 };
      renderTables();
    });
  });

  renderPresets();
  resetForm();
  $('saveName').value = circuit.name;
  renderSaved();
  render();
})();
