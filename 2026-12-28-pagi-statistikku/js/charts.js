// Grafik canvas StatistikKu: histogram + kurva normal, boxplot, scatter + regresi.
import { histogram, normalPdf, mean, stdev, describe } from './stats.js';

const INK = '#e8e6df', MUTED = '#9a97a3', ACCENT = '#f59e0b', TEAL = '#2dd4bf', GRID = 'rgba(255,255,255,.08)';

function setup(canvas, h = 240) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 640;
  canvas.width = w * dpr; canvas.height = h * dpr;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  ctx.font = '11px system-ui, sans-serif';
  return { ctx, w, h };
}

const fmt = (x) => (Math.abs(x) >= 1000 || (Math.abs(x) < 0.01 && x !== 0)
  ? x.toExponential(1) : String(Math.round(x * 100) / 100));

function axes(ctx, pad, w, h, xMin, xMax, yMax, yLabel) {
  ctx.strokeStyle = GRID; ctx.fillStyle = MUTED; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + ((h - pad.t - pad.b) * i) / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(fmt(yMax * (1 - i / 4)), pad.l - 6, y + 3);
  }
  ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) {
    const x = pad.l + ((w - pad.l - pad.r) * i) / 4;
    ctx.fillText(fmt(xMin + ((xMax - xMin) * i) / 4), x, h - pad.b + 16);
  }
  if (yLabel) { ctx.textAlign = 'left'; ctx.fillText(yLabel, pad.l, 12); }
}

export function drawHistogram(canvas, data, { bins = 0, showNormal = true } = {}) {
  const { ctx, w, h } = setup(canvas);
  const hs = histogram(data, bins);
  if (!hs.length) return;
  const pad = { l: 44, r: 12, t: 20, b: 28 };
  const xMin = hs[0].lo, xMax = hs[hs.length - 1].hi;
  const yMax = Math.max(...hs.map((b) => b.count)) * 1.15;
  const X = (v) => pad.l + ((v - xMin) / (xMax - xMin || 1)) * (w - pad.l - pad.r);
  const Y = (v) => h - pad.b - (v / yMax) * (h - pad.t - pad.b);
  axes(ctx, pad, w, h, xMin, xMax, yMax, 'frekuensi');
  for (const b of hs) {
    ctx.fillStyle = 'rgba(245,158,11,.75)';
    ctx.fillRect(X(b.lo) + 1, Y(b.count), Math.max(1, X(b.hi) - X(b.lo) - 2), Y(0) - Y(b.count));
    ctx.fillStyle = INK; ctx.textAlign = 'center';
    if (b.count) ctx.fillText(String(b.count), (X(b.lo) + X(b.hi)) / 2, Y(b.count) - 4);
  }
  if (showNormal && data.length > 2) {
    const mu = mean(data), sd = stdev(data);
    const binW = hs[0].hi - hs[0].lo;
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.beginPath();
    for (let px = pad.l; px <= w - pad.r; px += 2) {
      const v = xMin + ((px - pad.l) / (w - pad.l - pad.r)) * (xMax - xMin);
      const y = Y(normalPdf(v, mu, sd) * data.length * binW);
      px === pad.l ? ctx.moveTo(px, y) : ctx.lineTo(px, y);
    }
    ctx.stroke();
    ctx.fillStyle = TEAL; ctx.textAlign = 'right';
    ctx.fillText('kurva normal (μ, σ sampel)', w - pad.r, 12);
  }
  const mu = mean(data);
  ctx.strokeStyle = INK; ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(X(mu), pad.t); ctx.lineTo(X(mu), h - pad.b); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = INK; ctx.textAlign = 'left';
  ctx.fillText(`rata-rata ${fmt(mu)}`, X(mu) + 4, pad.t + 10);
}

export function drawBoxplots(canvas, series) {
  // series: [{ label, data }]
  const rows = series.map((s) => ({ label: s.label, d: describe(s.data) })).filter((r) => r.d);
  const { ctx, w, h } = setup(canvas, Math.max(120, 56 * rows.length + 50));
  if (!rows.length) return;
  const pad = { l: 110, r: 16, t: 16, b: 30 };
  const xMin = Math.min(...rows.map((r) => r.d.min));
  const xMax = Math.max(...rows.map((r) => r.d.max));
  const span = xMax - xMin || 1;
  const X = (v) => pad.l + ((v - xMin) / span) * (w - pad.l - pad.r);
  ctx.fillStyle = MUTED; ctx.textAlign = 'center';
  for (let i = 0; i <= 4; i++) {
    const v = xMin + (span * i) / 4;
    ctx.fillText(fmt(v), X(v), h - 8);
    ctx.strokeStyle = GRID;
    ctx.beginPath(); ctx.moveTo(X(v), pad.t); ctx.lineTo(X(v), h - pad.b); ctx.stroke();
  }
  rows.forEach((r, i) => {
    const cy = pad.t + 28 + i * 56, bh = 26, d = r.d;
    ctx.fillStyle = INK; ctx.textAlign = 'right';
    ctx.fillText(r.label.slice(0, 16), pad.l - 8, cy + 4);
    ctx.strokeStyle = ACCENT; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(X(d.whiskerLo), cy); ctx.lineTo(X(d.whiskerHi), cy); ctx.stroke();
    for (const v of [d.whiskerLo, d.whiskerHi]) {
      ctx.beginPath(); ctx.moveTo(X(v), cy - 8); ctx.lineTo(X(v), cy + 8); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(245,158,11,.35)';
    ctx.fillRect(X(d.q1), cy - bh / 2, Math.max(2, X(d.q3) - X(d.q1)), bh);
    ctx.strokeRect(X(d.q1), cy - bh / 2, Math.max(2, X(d.q3) - X(d.q1)), bh);
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(X(d.median), cy - bh / 2); ctx.lineTo(X(d.median), cy + bh / 2); ctx.stroke();
    ctx.fillStyle = '#f87171';
    for (const o of d.outliers) {
      ctx.beginPath(); ctx.arc(X(o), cy, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = MUTED; ctx.textAlign = 'left';
    ctx.fillText(`median ${fmt(d.median)} · IQR ${fmt(d.iqr)}${d.outliers.length ? ` · ${d.outliers.length} outlier` : ''}`,
      pad.l, cy + bh / 2 + 14);
  });
}

export function drawScatter(canvas, xs, ys, reg = null) {
  const n = Math.min(xs.length, ys.length);
  const { ctx, w, h } = setup(canvas);
  if (n < 2) return;
  const pad = { l: 48, r: 14, t: 18, b: 30 };
  const xMin = Math.min(...xs.slice(0, n)), xMax = Math.max(...xs.slice(0, n));
  const yMin = Math.min(...ys.slice(0, n)), yMax = Math.max(...ys.slice(0, n));
  const xPad = (xMax - xMin || 1) * 0.08, yPad = (yMax - yMin || 1) * 0.1;
  const X = (v) => pad.l + ((v - (xMin - xPad)) / ((xMax - xMin) + 2 * xPad || 1)) * (w - pad.l - pad.r);
  const Y = (v) => h - pad.b - ((v - (yMin - yPad)) / ((yMax - yMin) + 2 * yPad || 1)) * (h - pad.t - pad.b);
  axes(ctx, pad, w, h, xMin - xPad, xMax + xPad, yMax + yPad, 'Y');
  if (reg) {
    ctx.strokeStyle = TEAL; ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(X(xMin - xPad), Y(reg.predict(xMin - xPad)));
    ctx.lineTo(X(xMax + xPad), Y(reg.predict(xMax + xPad)));
    ctx.stroke();
    // residual sebagai garis tipis ke garis regresi
    ctx.strokeStyle = 'rgba(248,113,113,.45)'; ctx.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      ctx.beginPath(); ctx.moveTo(X(xs[i]), Y(ys[i])); ctx.lineTo(X(xs[i]), Y(reg.predict(xs[i]))); ctx.stroke();
    }
  }
  ctx.fillStyle = ACCENT;
  for (let i = 0; i < n; i++) {
    ctx.beginPath(); ctx.arc(X(xs[i]), Y(ys[i]), 4, 0, Math.PI * 2); ctx.fill();
  }
}
