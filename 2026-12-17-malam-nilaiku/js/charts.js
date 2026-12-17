/* NilaiKu — grafik SVG tanpa library: tren IP/IPK dan distribusi huruf. */
(function (root) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function trendChart(rows) {
    const pts = rows.filter((r) => r.ip !== null || r.ipk !== null);
    if (!pts.length) {
      return '<p class="hint">Belum ada semester dengan nilai lengkap untuk digambar.</p>';
    }
    const W = 520, H = 210, padL = 38, padR = 16, padT = 18, padB = 34;
    const minY = 2.0, maxY = 4.0;
    const x = (i) => padL + (pts.length === 1 ? (W - padL - padR) / 2
      : (i * (W - padL - padR)) / (pts.length - 1));
    const y = (v) => padT + (1 - (Math.min(maxY, Math.max(minY, v)) - minY) / (maxY - minY)) * (H - padT - padB);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik tren IP dan IPK">`;
    for (const gv of [2.0, 2.5, 3.0, 3.5, 4.0]) {
      svg += `<line x1="${padL}" y1="${y(gv)}" x2="${W - padR}" y2="${y(gv)}" stroke="#e2e7f3"/>` +
        `<text x="${padL - 6}" y="${y(gv) + 4}" font-size="11" fill="#66708c" text-anchor="end">${gv.toFixed(1)}</text>`;
    }
    // garis ambang cum laude 3.51
    svg += `<line x1="${padL}" y1="${y(3.51)}" x2="${W - padR}" y2="${y(3.51)}" stroke="#d97706" stroke-dasharray="5 4"/>` +
      `<text x="${W - padR}" y="${y(3.51) - 5}" font-size="11" fill="#d97706" text-anchor="end">3.51 cum laude</text>`;
    const line = (key, color) => {
      const p = pts.map((r, i) => (r[key] === null ? null : [x(i), y(r[key]), r[key]])).filter(Boolean);
      if (!p.length) return '';
      let s = `<polyline fill="none" stroke="${color}" stroke-width="2.5" points="${p.map((a) => a[0] + ',' + a[1]).join(' ')}"/>`;
      for (const [px, py, v] of p) {
        s += `<circle cx="${px}" cy="${py}" r="4" fill="${color}"/>` +
          `<text x="${px}" y="${py - 9}" font-size="11" font-weight="700" fill="${color}" text-anchor="middle">${v.toFixed(2)}</text>`;
      }
      return s;
    };
    svg += line('ip', '#94a3b8') + line('ipk', '#4f46e5');
    pts.forEach((r, i) => {
      svg += `<text x="${x(i)}" y="${H - 12}" font-size="12" fill="#66708c" text-anchor="middle">Sem ${r.semester}</text>`;
    });
    svg += `<circle cx="${padL + 4}" cy="${H - 26}" r="4" fill="#94a3b8"/><text x="${padL + 14}" y="${H - 22}" font-size="11" fill="#66708c">IP semester</text>` +
      `<circle cx="${padL + 110}" cy="${H - 26}" r="4" fill="#4f46e5"/><text x="${padL + 120}" y="${H - 22}" font-size="11" fill="#66708c">IPK kumulatif</text>`;
    return svg + '</svg>';
  }

  const DIST_COLORS = { A: '#0e9f6e', AB: '#22a06b', B: '#65a30d', BC: '#ca8a04', C: '#d97706', D: '#ea580c', E: '#dc2626' };

  function distributionChart(dist) {
    const max = Math.max(1, ...dist.map((d) => d.count));
    const total = dist.reduce((a, d) => a + d.count, 0);
    if (!total) return '<p class="hint">Belum ada mata kuliah selesai.</p>';
    const W = 520, rowH = 26, H = dist.length * rowH + 8;
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Distribusi huruf">`;
    dist.forEach((d, i) => {
      const y0 = i * rowH + 4;
      const w = (d.count / max) * (W - 150);
      svg += `<text x="34" y="${y0 + 15}" font-size="13" font-weight="800" fill="#17203a" text-anchor="end">${esc(d.letter)}</text>` +
        `<rect x="44" y="${y0 + 3}" width="${Math.max(w, d.count ? 6 : 0)}" height="16" rx="5" fill="${DIST_COLORS[d.letter]}"/>` +
        `<text x="${52 + w}" y="${y0 + 15}" font-size="12" fill="#66708c">${d.count} mk · ${d.sks} SKS</text>`;
    });
    return svg + '</svg>';
  }

  root.NilaiKuCharts = { trendChart, distributionChart };
})(typeof self !== 'undefined' ? self : this);
