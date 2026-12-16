/* AlurKu — grafik batang canvas sederhana, tanpa pustaka eksternal. */
(function (root) {
  'use strict';

  function setupCanvas(canvas) {
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || canvas.width;
    const height = Math.round(width * 0.34);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.height = height + 'px';
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    return { ctx, width, height };
  }

  /**
   * Gambar grafik batang.
   * series: [{label, value, color?}], options: {unit, emptyText}
   */
  function barChart(canvas, series, options) {
    const opts = options || {};
    const { ctx, width, height } = setupCanvas(canvas);
    const pad = { top: 22, right: 10, bottom: 30, left: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const max = Math.max(1, ...series.map((s) => s.value));
    ctx.clearRect(0, 0, width, height);
    ctx.font = '11px system-ui, sans-serif';

    // Garis bantu horizontal + label sumbu Y
    ctx.strokeStyle = 'rgba(147,161,187,.25)';
    ctx.fillStyle = '#93a1bb';
    ctx.textAlign = 'right';
    for (let i = 0; i <= 3; i++) {
      const value = Math.round((max / 3) * i);
      const y = pad.top + plotH - (value / max) * plotH;
      ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(width - pad.right, y); ctx.stroke();
      ctx.fillText(String(value), pad.left - 6, y + 4);
    }

    if (!series.length || series.every((s) => s.value === 0)) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#93a1bb';
      ctx.fillText(opts.emptyText || 'Belum ada data.', width / 2, pad.top + plotH / 2);
    }

    const slot = plotW / Math.max(1, series.length);
    const barW = Math.min(42, slot * 0.62);
    series.forEach((item, i) => {
      const x = pad.left + slot * i + (slot - barW) / 2;
      const barH = (item.value / max) * plotH;
      const y = pad.top + plotH - barH;
      const gradient = ctx.createLinearGradient(0, y, 0, y + barH);
      gradient.addColorStop(0, item.color || '#4f8cff');
      gradient.addColorStop(1, item.color2 || '#22c58b');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, Math.max(barH, item.value ? 3 : 0), 4);
      ctx.fill();
      if (item.value > 0) {
        ctx.fillStyle = '#e8edf7';
        ctx.textAlign = 'center';
        ctx.fillText(String(item.value) + (opts.unit || ''), x + barW / 2, y - 6);
      }
      ctx.fillStyle = '#93a1bb';
      ctx.textAlign = 'center';
      const label = item.label.length > 9 && slot < 52 ? item.label.slice(5) : item.label;
      ctx.fillText(label, x + barW / 2, height - 10);
    });
  }

  root.AlurKuCharts = { barChart };
})(typeof self !== 'undefined' ? self : this);
