'use strict';

/*
 * AntriKu — charts.js
 * Chart canvas tanpa library eksternal: bar, line, dan histogram.
 * Semua chart sadar devicePixelRatio (DPR) supaya tajam di layar
 * retina, menggambar sumbu + garis grid + label nilai, dan menangani
 * keadaan kosong dengan pesan teks, bukan canvas kosong membingungkan.
 */

(function (global) {
  const COLORS = {
    bar: '#0f766e',
    barHighlight: '#d97706',
    barMuted: '#99c9c3',
    line: '#0f766e',
    lineSecond: '#b45309',
    grid: '#e2e8f0',
    axis: '#94a3b8',
    text: '#334155',
    mutedText: '#64748b',
    target: '#dc2626',
    area: 'rgba(15, 118, 110, 0.12)',
  };

  const PADDING = { top: 22, right: 14, bottom: 34, left: 46 };

  /**
   * Siapkan canvas sesuai ukuran tampilannya dikali DPR, lalu
   * kembalikan konteks 2D yang sudah diskalakan ke koordinat CSS.
   */
  function setupCanvas(canvas) {
    if (!canvas || !canvas.getContext) return null;
    const dpr = global.devicePixelRatio || 1;
    const cssWidth = canvas.clientWidth || canvas.width || 600;
    const cssHeight = canvas.clientHeight || canvas.height || 280;
    canvas.width = Math.round(cssWidth * dpr);
    canvas.height = Math.round(cssHeight * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    ctx.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
    ctx.textBaseline = 'middle';
    return { ctx, width: cssWidth, height: cssHeight };
  }

  function plotArea(width, height) {
    return {
      x: PADDING.left,
      y: PADDING.top,
      width: Math.max(10, width - PADDING.left - PADDING.right),
      height: Math.max(10, height - PADDING.top - PADDING.bottom),
    };
  }

  /** Bulatkan nilai maksimum sumbu Y ke angka "cantik" (1/2/5 x 10^n). */
  function niceMax(value) {
    if (!Number.isFinite(value) || value <= 0) return 1;
    const exponent = Math.floor(Math.log10(value));
    const fraction = value / Math.pow(10, exponent);
    let nice;
    if (fraction <= 1) nice = 1;
    else if (fraction <= 2) nice = 2;
    else if (fraction <= 2.5) nice = 2.5;
    else if (fraction <= 5) nice = 5;
    else nice = 10;
    return nice * Math.pow(10, exponent);
  }

  function formatAxis(value) {
    if (!Number.isFinite(value)) return '-';
    if (Math.abs(value) >= 100) return String(Math.round(value));
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(1).replace('.', ',');
  }

  function drawEmpty(canvas, message) {
    const prepared = setupCanvas(canvas);
    if (!prepared) return;
    const { ctx, width, height } = prepared;
    ctx.fillStyle = COLORS.mutedText;
    ctx.textAlign = 'center';
    ctx.fillText(message || 'Belum ada data. Jalankan simulasi terlebih dahulu.', width / 2, height / 2);
  }

  /** Gambar grid horizontal, label sumbu Y, dan judul sumbu. */
  function drawAxes(ctx, area, yMax, yLabel) {
    const ticks = 4;
    ctx.textAlign = 'right';
    for (let i = 0; i <= ticks; i += 1) {
      const value = (yMax / ticks) * i;
      const y = area.y + area.height - (area.height / ticks) * i;
      ctx.strokeStyle = i === 0 ? COLORS.axis : COLORS.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(area.x, y);
      ctx.lineTo(area.x + area.width, y);
      ctx.stroke();
      ctx.fillStyle = COLORS.mutedText;
      ctx.fillText(formatAxis(value), area.x - 6, y);
    }
    if (yLabel) {
      ctx.fillStyle = COLORS.text;
      ctx.textAlign = 'left';
      ctx.fillText(yLabel, area.x, 10);
    }
  }

  function drawTargetLine(ctx, area, yMax, targetValue, targetLabel) {
    if (!Number.isFinite(targetValue) || targetValue < 0 || targetValue > yMax) return;
    const y = area.y + area.height - (targetValue / yMax) * area.height;
    ctx.save();
    ctx.strokeStyle = COLORS.target;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(area.x, y);
    ctx.lineTo(area.x + area.width, y);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = COLORS.target;
    ctx.textAlign = 'right';
    ctx.fillText(targetLabel || ('target ' + formatAxis(targetValue)), area.x + area.width, y - 8);
  }

  /**
   * Bar chart.
   * options: {
   *   labels: string[], values: (number|null)[],
   *   highlightIndex?: number, targetValue?: number, targetLabel?: string,
   *   yLabel?: string, formatValue?: (v) => string,
   *   valueLabels?: (string|null)[]  label khusus di atas bar (mis. "∞")
   * }
   * Nilai null digambar sebagai bar penuh berwarna pudar dengan label
   * khusus, cocok untuk kondisi tidak stabil (p95 tak hingga).
   */
  function drawBarChart(canvas, options) {
    const opts = options || {};
    const labels = opts.labels || [];
    const values = opts.values || [];
    if (labels.length === 0 || values.length === 0) {
      drawEmpty(canvas, opts.emptyMessage);
      return;
    }
    const prepared = setupCanvas(canvas);
    if (!prepared) return;
    const { ctx, width, height } = prepared;
    const area = plotArea(width, height);

    const finiteValues = values.filter((v) => Number.isFinite(v));
    let yMax = niceMax(Math.max.apply(null, finiteValues.concat([0])));
    if (Number.isFinite(opts.targetValue)) {
      yMax = Math.max(yMax, niceMax(opts.targetValue * 1.15));
    }
    drawAxes(ctx, area, yMax, opts.yLabel);

    const slot = area.width / values.length;
    const barWidth = Math.min(46, slot * 0.62);
    values.forEach((value, i) => {
      const centerX = area.x + slot * i + slot / 2;
      const isHighlight = i === opts.highlightIndex;
      let barHeight;
      if (Number.isFinite(value)) {
        barHeight = (Math.max(0, value) / yMax) * area.height;
        ctx.fillStyle = isHighlight ? COLORS.barHighlight : COLORS.bar;
      } else {
        barHeight = area.height;
        ctx.fillStyle = COLORS.barMuted;
      }
      const x = centerX - barWidth / 2;
      const y = area.y + area.height - barHeight;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, barWidth, barHeight, [4, 4, 0, 0]);
      } else {
        ctx.rect(x, y, barWidth, barHeight);
      }
      ctx.fill();

      // Label nilai di atas bar.
      const custom = opts.valueLabels && opts.valueLabels[i];
      const label = custom || (Number.isFinite(value)
        ? (opts.formatValue ? opts.formatValue(value) : formatAxis(value))
        : '∞');
      ctx.fillStyle = isHighlight ? COLORS.barHighlight : COLORS.text;
      ctx.textAlign = 'center';
      ctx.fillText(label, centerX, Math.max(10, y - 8));

      // Label kategori di bawah sumbu.
      ctx.fillStyle = COLORS.mutedText;
      ctx.fillText(String(labels[i]), centerX, area.y + area.height + 14);
    });

    drawTargetLine(ctx, area, yMax, opts.targetValue, opts.targetLabel);
  }

  /**
   * Line chart satu atau dua seri.
   * options: {
   *   series: [{ label, color?, points: [{x, y}] }],
   *   yLabel?, xLabel?, formatX?: (x) => string
   * }
   * Seri pertama digambar dengan area arsiran di bawah garisnya.
   */
  function drawLineChart(canvas, options) {
    const opts = options || {};
    const allSeries = (opts.series || []).filter((s) => s.points && s.points.length > 0);
    if (allSeries.length === 0) {
      drawEmpty(canvas, opts.emptyMessage);
      return;
    }
    const prepared = setupCanvas(canvas);
    if (!prepared) return;
    const { ctx, width, height } = prepared;
    const area = plotArea(width, height);

    let xMin = Infinity;
    let xMax = -Infinity;
    let yPeak = 0;
    allSeries.forEach((s) => {
      s.points.forEach((p) => {
        if (p.x < xMin) xMin = p.x;
        if (p.x > xMax) xMax = p.x;
        if (Number.isFinite(p.y) && p.y > yPeak) yPeak = p.y;
      });
    });
    if (xMax === xMin) xMax = xMin + 1;
    const yMax = niceMax(yPeak);
    drawAxes(ctx, area, yMax, opts.yLabel);

    const xToPx = (x) => area.x + ((x - xMin) / (xMax - xMin)) * area.width;
    const yToPx = (y) => area.y + area.height - (Math.max(0, y) / yMax) * area.height;

    allSeries.forEach((s, seriesIndex) => {
      const color = s.color || (seriesIndex === 0 ? COLORS.line : COLORS.lineSecond);
      if (seriesIndex === 0 && s.points.length > 1) {
        ctx.beginPath();
        s.points.forEach((p, i) => {
          const px = xToPx(p.x);
          const py = yToPx(p.y);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        });
        ctx.lineTo(xToPx(s.points[s.points.length - 1].x), area.y + area.height);
        ctx.lineTo(xToPx(s.points[0].x), area.y + area.height);
        ctx.closePath();
        ctx.fillStyle = COLORS.area;
        ctx.fill();
      }
      ctx.beginPath();
      s.points.forEach((p, i) => {
        const px = xToPx(p.x);
        const py = yToPx(p.y);
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      // Titik penanda supaya nilai per bucket terbaca.
      ctx.fillStyle = color;
      s.points.forEach((p) => {
        ctx.beginPath();
        ctx.arc(xToPx(p.x), yToPx(p.y), 2.2, 0, Math.PI * 2);
        ctx.fill();
      });
    });

    // Label sumbu X: awal, tengah, akhir.
    ctx.fillStyle = COLORS.mutedText;
    ctx.textAlign = 'left';
    const fmtX = opts.formatX || formatAxis;
    ctx.fillText(fmtX(xMin), area.x, area.y + area.height + 14);
    ctx.textAlign = 'center';
    ctx.fillText(fmtX((xMin + xMax) / 2), area.x + area.width / 2, area.y + area.height + 14);
    ctx.textAlign = 'right';
    ctx.fillText(fmtX(xMax), area.x + area.width, area.y + area.height + 14);
    if (opts.xLabel) {
      ctx.textAlign = 'center';
      ctx.fillText(opts.xLabel, area.x + area.width / 2, height - 6);
    }

    // Legenda sederhana di kanan atas.
    let legendX = area.x + area.width;
    ctx.textAlign = 'right';
    allSeries.slice().reverse().forEach((s, reverseIndex) => {
      const seriesIndex = allSeries.length - 1 - reverseIndex;
      const color = s.color || (seriesIndex === 0 ? COLORS.line : COLORS.lineSecond);
      const text = s.label || '';
      const textWidth = ctx.measureText(text).width;
      ctx.fillStyle = COLORS.text;
      ctx.fillText(text, legendX, 10);
      ctx.fillStyle = color;
      ctx.fillRect(legendX - textWidth - 16, 7, 10, 3);
      legendX -= textWidth + 30;
    });
  }

  /**
   * Histogram waktu tunggu.
   * bins: [{ fromMin, toMin, count }] dari AntriCore.buildHistogram.
   */
  function drawHistogram(canvas, bins, options) {
    const opts = options || {};
    if (!bins || bins.length === 0) {
      drawEmpty(canvas, opts.emptyMessage || 'Belum ada data waktu tunggu.');
      return;
    }
    const labels = bins.map((bin) => {
      if (bin.toMin === bin.fromMin) return '0';
      return formatAxis(bin.fromMin) + '–' + formatAxis(bin.toMin);
    });
    drawBarChart(canvas, {
      labels,
      values: bins.map((bin) => bin.count),
      yLabel: opts.yLabel || 'jumlah pelanggan',
      formatValue: (v) => String(Math.round(v)),
      emptyMessage: opts.emptyMessage,
    });
  }

  global.AntriCharts = {
    drawBarChart,
    drawLineChart,
    drawHistogram,
    drawEmpty,
    COLORS,
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
