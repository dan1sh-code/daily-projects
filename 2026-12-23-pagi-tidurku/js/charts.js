/* TidurKu charts — grafik canvas tanpa library, sadar devicePixelRatio. */
(function () {
  'use strict';
  const C = window.TidurCore;
  const COLORS = { bar: '#8b9dff', barWeekend: '#ffd166', need: '#fb7185',
                   grid: '#2e3570', text: '#a6abd6', quality: '#5eead4', window: '#8b9dff' };

  function setup(canvas, cssHeight) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth || canvas.parentElement.clientWidth - 40;
    canvas.width = w * dpr; canvas.height = cssHeight * dpr;
    canvas.style.height = cssHeight + 'px';
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h: cssHeight };
  }

  /* Batang durasi 14 hari + garis kebutuhan + titik kualitas */
  function durationChart(canvas, series, need) {
    const { ctx, w, h } = setup(canvas, 220);
    const pad = { l: 38, r: 8, t: 14, b: 26 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const maxV = Math.max(need * 1.25, ...series.map(d => d.total || 0)) * 1.05;
    const y = v => pad.t + ih - (v / maxV) * ih;
    ctx.font = '11px system-ui'; ctx.fillStyle = COLORS.text;
    for (let hr = 0; hr * 60 <= maxV; hr += 2) {
      ctx.strokeStyle = COLORS.grid; ctx.beginPath();
      ctx.moveTo(pad.l, y(hr * 60)); ctx.lineTo(w - pad.r, y(hr * 60)); ctx.stroke();
      ctx.fillText(hr + 'j', 10, y(hr * 60) + 4);
    }
    const slot = iw / series.length, bw = Math.min(34, slot * 0.62);
    series.forEach((d, i) => {
      const cx = pad.l + slot * i + slot / 2;
      if (d.total != null) {
        ctx.fillStyle = d.weekend ? COLORS.barWeekend : COLORS.bar;
        const top = y(d.total);
        ctx.beginPath();
        ctx.roundRect(cx - bw / 2, top, bw, pad.t + ih - top, 4);
        ctx.fill();
        // titik kualitas: skala 1..5 dipetakan ke tinggi area grafik
        const qy = pad.t + ih - ((d.quality - 1) / 4) * ih * 0.92 - 4;
        ctx.fillStyle = COLORS.quality;
        ctx.beginPath(); ctx.arc(cx, qy, 3.2, 0, 2 * Math.PI); ctx.fill();
      } else {
        ctx.fillStyle = COLORS.grid;
        ctx.fillText('·', cx - 2, pad.t + ih - 4);
      }
      if (i % 2 === 0 || series.length <= 8) {
        ctx.fillStyle = COLORS.text;
        ctx.fillText(d.date.slice(8) + '/' + d.date.slice(5, 7), cx - 13, h - 8);
      }
    });
    ctx.strokeStyle = COLORS.need; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(pad.l, y(need)); ctx.lineTo(w - pad.r, y(need)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.need;
    ctx.fillText('kebutuhan ' + C.fmtDuration(need), pad.l + 4, y(need) - 5);
  }

  /* Jendela tidur: sumbu x = jam 18:00 -> 18:00 (tidur malam tidak terpotong),
     satu baris per malam, terbaru di bawah. */
  function windowChart(canvas, sessions) {
    const rows = [...sessions].sort(C.byDate).slice(-14);
    const { ctx, w, h } = setup(canvas, 220);
    const pad = { l: 52, r: 10, t: 18, b: 22 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const START = 18 * 60; // 18:00 sebagai titik nol sumbu
    const x = min => pad.l + (((min - START) % 1440 + 1440) % 1440) / 1440 * iw;
    ctx.font = '11px system-ui';
    for (let hr = 0; hr <= 24; hr += 3) {
      const min = (START + hr * 60) % 1440;
      ctx.strokeStyle = COLORS.grid; ctx.beginPath();
      ctx.moveTo(x(min), pad.t); ctx.lineTo(x(min), pad.t + ih); ctx.stroke();
      ctx.fillStyle = COLORS.text;
      ctx.fillText(C.fmtTime(min), x(min) - 13, h - 6);
    }
    if (!rows.length) return;
    const rh = ih / rows.length;
    rows.forEach((s, i) => {
      const bed = C.parseTime(s.bed), tib = C.timeInBed(s);
      const yTop = pad.t + i * rh + 1.5;
      ctx.fillStyle = COLORS.text;
      ctx.fillText(s.date.slice(8) + '/' + s.date.slice(5, 7), 6, yTop + rh / 2 + 4);
      // gambar dalam koordinat "menit sejak 18:00" agar lewat tengah malam mulus
      const startOff = ((bed - START) % 1440 + 1440) % 1440;
      const x0 = pad.l + startOff / 1440 * iw;
      const width = tib / 1440 * iw;
      ctx.fillStyle = C.isWeekend(s.date) ? COLORS.barWeekend : COLORS.window;
      ctx.globalAlpha = 0.55 + (s.quality / 5) * 0.45;
      ctx.beginPath();
      ctx.roundRect(x0, yTop, Math.min(width, pad.l + iw - x0), Math.max(4, rh - 3), 3);
      ctx.fill();
      ctx.globalAlpha = 1;
      // penanda titik tengah
      const midOff = ((C.midpoint(s) - START) % 1440 + 1440) % 1440;
      ctx.fillStyle = '#fff';
      ctx.fillRect(pad.l + midOff / 1440 * iw - 1, yTop, 2, Math.max(4, rh - 3));
    });
  }

  window.TidurCharts = { durationChart, windowChart };
})();
