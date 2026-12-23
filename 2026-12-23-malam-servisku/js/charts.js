'use strict';
/* ServisKu charts — tiny canvas helpers, no dependencies. HiDPI aware. */
(function () {
  function setup(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.parentElement.clientWidth || 600;
    const h = +canvas.getAttribute('height') || 220;
    canvas.width = w * dpr; canvas.height = h * dpr;
    canvas.style.height = h + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }
  const COLORS = { grid: '#2a3a52', text: '#93a4ba', accent: '#f59e0b', blue: '#38bdf8', danger: '#f87171', ok: '#34d399' };

  function emptyMsg(ctx, w, h, msg) {
    ctx.fillStyle = COLORS.text; ctx.font = '14px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(msg, w / 2, h / 2);
  }

  /* Line chart of km/L per interval with median band + anomaly dots. */
  function fuelChart(canvas, intervals, median) {
    const { ctx, w, h } = setup(canvas);
    if (!intervals || intervals.length < 2) return emptyMsg(ctx, w, h, 'Butuh minimal 2 interval full-to-full untuk grafik.');
    const pad = { l: 44, r: 14, t: 16, b: 30 };
    const vals = intervals.map(i => i.kmPerLiter);
    let min = Math.min(...vals, median || Infinity), max = Math.max(...vals, median || -Infinity);
    const span = Math.max(2, max - min); min -= span * 0.15; max += span * 0.15;
    const X = i => pad.l + i * (w - pad.l - pad.r) / (intervals.length - 1);
    const Y = v => pad.t + (max - v) / (max - min) * (h - pad.t - pad.b);
    ctx.font = '11px system-ui';
    for (let g = 0; g <= 4; g++) {
      const v = min + (max - min) * g / 4, y = Y(v);
      ctx.strokeStyle = COLORS.grid; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'right'; ctx.fillText(v.toFixed(0), pad.l - 6, y + 4);
    }
    if (median) {
      ctx.strokeStyle = COLORS.blue; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(pad.l, Y(median)); ctx.lineTo(w - pad.r, Y(median)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.blue; ctx.textAlign = 'left';
      ctx.fillText('median ' + median + ' km/L', pad.l + 4, Y(median) - 5);
    }
    ctx.strokeStyle = COLORS.accent; ctx.lineWidth = 2.5; ctx.beginPath();
    intervals.forEach((it, i) => i ? ctx.lineTo(X(i), Y(it.kmPerLiter)) : ctx.moveTo(X(i), Y(it.kmPerLiter)));
    ctx.stroke(); ctx.lineWidth = 1;
    intervals.forEach((it, i) => {
      const anomaly = median && Math.abs(it.kmPerLiter - median) / median > 0.15;
      ctx.fillStyle = anomaly ? COLORS.danger : COLORS.accent;
      ctx.beginPath(); ctx.arc(X(i), Y(it.kmPerLiter), anomaly ? 5 : 3.5, 0, Math.PI * 2); ctx.fill();
      if (i % Math.ceil(intervals.length / 6) === 0 || i === intervals.length - 1) {
        ctx.fillStyle = COLORS.text; ctx.textAlign = 'center';
        ctx.fillText(it.toDate.slice(5), X(i), h - 10);
      }
    });
  }

  /* Stacked bars: fuel vs service cost per month. */
  function costChart(canvas, byMonth, fmt) {
    const { ctx, w, h } = setup(canvas);
    if (!byMonth || !byMonth.length) return emptyMsg(ctx, w, h, 'Belum ada data biaya.');
    const pad = { l: 58, r: 14, t: 26, b: 30 };
    const max = Math.max(...byMonth.map(m => m.total)) * 1.15 || 1;
    const bw = (w - pad.l - pad.r) / byMonth.length;
    const Y = v => pad.t + (max - v) / max * (h - pad.t - pad.b);
    ctx.font = '11px system-ui';
    for (let g = 0; g <= 4; g++) {
      const v = max * g / 4, y = Y(v);
      ctx.strokeStyle = COLORS.grid; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'right';
      ctx.fillText(v >= 1e6 ? (v / 1e6).toFixed(1) + 'jt' : Math.round(v / 1000) + 'rb', pad.l - 6, y + 4);
    }
    byMonth.forEach((m, i) => {
      const x = pad.l + i * bw + bw * 0.18, width = bw * 0.64;
      ctx.fillStyle = COLORS.accent;
      ctx.fillRect(x, Y(m.fuel), width, Y(0) - Y(m.fuel));
      ctx.fillStyle = COLORS.blue;
      ctx.fillRect(x, Y(m.total), width, Y(m.fuel) - Y(m.total));
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'center';
      ctx.fillText(m.month.slice(2), x + width / 2, h - 10);
      if (bw > 52) { ctx.fillStyle = '#e8eef6'; ctx.fillText(fmt(m.total).replace('Rp', ''), x + width / 2, Y(m.total) - 5); }
    });
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.accent; ctx.fillRect(pad.l, 6, 12, 12);
    ctx.fillStyle = COLORS.text; ctx.fillText('BBM', pad.l + 17, 16);
    ctx.fillStyle = COLORS.blue; ctx.fillRect(pad.l + 66, 6, 12, 12);
    ctx.fillStyle = COLORS.text; ctx.fillText('Servis', pad.l + 83, 16);
  }

  /* Forecast bars per month. */
  function forecastChart(canvas, byMonth, fmt) {
    const { ctx, w, h } = setup(canvas);
    if (!byMonth || !byMonth.length) return emptyMsg(ctx, w, h, 'Tidak ada biaya teramal pada horizon ini.');
    const pad = { l: 58, r: 14, t: 18, b: 30 };
    const max = Math.max(...byMonth.map(m => m.total)) * 1.15 || 1;
    const bw = (w - pad.l - pad.r) / byMonth.length;
    const Y = v => pad.t + (max - v) / max * (h - pad.t - pad.b);
    ctx.font = '11px system-ui';
    for (let g = 0; g <= 4; g++) {
      const v = max * g / 4, y = Y(v);
      ctx.strokeStyle = COLORS.grid; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'right';
      ctx.fillText(v >= 1e6 ? (v / 1e6).toFixed(1) + 'jt' : Math.round(v / 1000) + 'rb', pad.l - 6, y + 4);
    }
    byMonth.forEach((m, i) => {
      const x = pad.l + i * bw + bw * 0.18, width = bw * 0.64;
      ctx.fillStyle = COLORS.ok;
      ctx.fillRect(x, Y(m.total), width, Y(0) - Y(m.total));
      ctx.fillStyle = COLORS.text; ctx.textAlign = 'center';
      ctx.fillText(m.month.slice(2), x + width / 2, h - 10);
      if (bw > 56) { ctx.fillStyle = '#e8eef6'; ctx.fillText(fmt(m.total).replace('Rp', ''), x + width / 2, Y(m.total) - 5); }
    });
  }

  window.ServisCharts = { fuelChart, costChart, forecastChart };
})();
