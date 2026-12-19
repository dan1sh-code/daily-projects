'use strict';
/* QueryLab — grafik batang otomatis dari hasil query.
   Muncul bila hasil punya tepat satu kolom label (teks) dan minimal satu kolom
   angka: kolom angka pertama yang digambar. Maksimal 20 batang teratas. */
(function () {
  const Util = window.QueryLabUtil;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  function pickColumns(result) {
    if (!result || result.kind !== 'select' || result.rows.length < 2) return null;
    const numeric = result.columns.filter((c) =>
      result.rows.some((r) => typeof r[c] === 'number'));
    const labels = result.columns.filter((c) => !numeric.includes(c));
    if (!numeric.length || !labels.length) return null;
    // kolom angka yang semua nilainya >= 0 lebih masuk akal jadi batang
    const valueCol = numeric.find((c) => result.rows.every((r) => r[c] === null || r[c] >= 0)) || numeric[0];
    return { labelCol: labels[0], valueCol };
  }

  function render(result) {
    const box = document.getElementById('chart');
    const pick = pickColumns(result);
    if (!pick) { box.hidden = true; box.innerHTML = ''; return; }
    const rows = result.rows
      .filter((r) => typeof r[pick.valueCol] === 'number')
      .slice(0, 20);
    if (rows.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
    const max = Math.max.apply(null, rows.map((r) => Math.abs(r[pick.valueCol]))) || 1;
    box.innerHTML = '<h3>📊 ' + esc(pick.valueCol) + ' per ' + esc(pick.labelCol) +
      (result.rows.length > rows.length ? ' (20 baris pertama)' : '') + '</h3>' +
      rows.map((r) => {
        const v = r[pick.valueCol];
        const pct = Math.max(1, Math.round(Math.abs(v) / max * 100));
        return '<div class="bar-row">' +
          '<span class="bar-label" title="' + esc(Util.formatValue(r[pick.labelCol])) + '">' +
            esc(Util.formatValue(r[pick.labelCol])) + '</span>' +
          '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
          '<span class="bar-value">' + esc(Util.formatValue(v)) + '</span></div>';
      }).join('');
    box.hidden = false;
  }

  window.QueryLabExtras = window.QueryLabExtras || {};
  window.QueryLabExtras.onResult = render;
  window.QueryLabChart = { pickColumns };
})();
