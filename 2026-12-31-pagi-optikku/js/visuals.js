// Visualisasi OptikKu: diagram sinar SVG, grafik hiperbola s'(s),
// pola interferensi, dan batang spektrum prisma. Tanpa dependensi.
import { principalRays, sweepImageDistance, fringePattern, prismSpectrum, fmt } from './optics.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RAY_COLORS = ['#e5484d', '#3e63dd', '#30a46c'];

// Diagram sinar utama. Skala y dinormalisasi terpisah dari x supaya
// benda tinggi (170 cm) dan bayangan kecil tetap terbaca; perpotongan
// sinar di ujung bayangan tidak berubah oleh penskalaan sumbu.
export function rayDiagramSVG({ element = 'lens', focalLength, objectDistance, objectHeight, width = 860, height = 380 }) {
  const d = principalRays({ element, focalLength, objectDistance, objectHeight });
  const padL = 46, padR = 30, midY = height / 2;
  const xScale = (width - padL - padR) / (d.xMax - d.xMin);
  const X = (x) => padL + (x - d.xMin) * xScale;
  const yMaxData = Math.max(Math.abs(objectHeight), d.imageTip ? Math.abs(d.imageTip.y) : 0, 1);
  const yScale = (height / 2 - 44) / yMaxData;
  const Y = (y) => midY - y * yScale;
  const f = focalLength;
  const parts = [];
  parts.push(`<svg class="ray-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Diagram sinar ${element === 'mirror' ? 'cermin' : 'lensa'}">`);
  // Sumbu utama
  parts.push(`<line x1="${padL - 14}" y1="${midY}" x2="${width - padR + 14}" y2="${midY}" class="axis"/>`);
  parts.push(`<text x="${width - padR + 16}" y="${midY + 4}" class="svg-label">sumbu utama</text>`);
  // Penanda F dan 2F kedua sisi
  for (const [x, label] of [[-f, 'F'], [f, "F'"], [-2 * f, '2F'], [2 * f, "2F'"]]) {
    if (x < d.xMin || x > d.xMax) continue;
    parts.push(`<line x1="${X(x)}" y1="${midY - 7}" x2="${X(x)}" y2="${midY + 7}" class="tick"/>`);
    parts.push(`<text x="${X(x)}" y="${midY + 24}" text-anchor="middle" class="svg-label">${label}</text>`);
  }
  // Elemen optik
  const elH = height / 2 - 30;
  if (element === 'mirror') {
    const bulge = f > 0 ? 26 : -26; // cekung membuka ke kiri, cembung ke kanan
    parts.push(`<path d="M ${X(0)} ${midY - elH} Q ${X(0) + bulge} ${midY} ${X(0)} ${midY + elH}" class="mirror"/>`);
    for (let i = -4; i <= 4; i++) {
      const y = midY + i * (elH / 4.6);
      const xOnCurve = X(0) + bulge * (1 - (i / 4.6) ** 2) * 0.92;
      parts.push(`<line x1="${xOnCurve}" y1="${y}" x2="${xOnCurve + 11}" y2="${y - 8}" class="hatch"/>`);
    }
  } else if (f > 0) {
    parts.push(`<path d="M ${X(0)} ${midY - elH} Q ${X(0) + 20} ${midY} ${X(0)} ${midY + elH} Q ${X(0) - 20} ${midY} ${X(0)} ${midY - elH} Z" class="lens"/>`);
  } else {
    parts.push(`<path d="M ${X(0) - 13} ${midY - elH} Q ${X(0) + 7} ${midY} ${X(0) - 13} ${midY + elH} L ${X(0) + 13} ${midY + elH} Q ${X(0) - 7} ${midY} ${X(0) + 13} ${midY - elH} Z" class="lens"/>`);
  }
  parts.push(`<text x="${X(0)}" y="${midY - elH - 10}" text-anchor="middle" class="svg-label strong">${element === 'mirror' ? (f > 0 ? 'cermin cekung' : 'cermin cembung') : (f > 0 ? 'lensa cembung' : 'lensa cekung')} f=${fmt(f)} cm</text>`);
  // Sinar
  d.rays.forEach((ray, i) => {
    const color = RAY_COLORS[i % RAY_COLORS.length];
    const solid = ray.solid.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
    parts.push(`<polyline points="${solid}" fill="none" stroke="${color}" stroke-width="2" opacity="0.85"/>`);
    if (ray.dashed?.length > 1) {
      const dashed = ray.dashed.map((p) => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ');
      parts.push(`<polyline points="${dashed}" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.75"/>`);
    }
  });
  // Panah benda (bisa diseret di UI) & bayangan
  const arrow = (x, y, cls, label) => {
    const dir = y >= 0 ? -1 : 1;
    return `<g class="${cls}">
      <line x1="${X(x)}" y1="${midY}" x2="${X(x)}" y2="${Y(y)}" />
      <path d="M ${X(x) - 6} ${Y(y) - dir * 11} L ${X(x)} ${Y(y)} L ${X(x) + 6} ${Y(y) - dir * 11}" fill="none"/>
      <text x="${X(x)}" y="${Y(y) + (y >= 0 ? -16 : 26)}" text-anchor="middle" class="svg-label strong">${esc(label)}</text>
    </g>`;
  };
  parts.push(arrow(d.tip.x, d.tip.y, 'object-arrow', `benda s=${fmt(objectDistance)} cm`));
  parts.push(`<circle class="drag-handle" data-drag-object="1" cx="${X(d.tip.x)}" cy="${Y(d.tip.y)}" r="13"><title>Seret untuk mengubah jarak benda</title></circle>`);
  if (d.imageTip) {
    const inside = d.imageTip.x >= d.xMin && d.imageTip.x <= d.xMax;
    if (inside) {
      parts.push(arrow(d.imageTip.x, d.imageTip.y, d.result.nature.real ? 'image-arrow' : 'image-arrow virtual',
        `bayangan s'=${fmt(d.result.imageDistance)} cm`));
    }
  } else {
    parts.push(`<text x="${width / 2}" y="30" text-anchor="middle" class="svg-label strong warn">Bayangan di tak hingga — sinar keluar sejajar</text>`);
  }
  parts.push('</svg>');
  return { svg: parts.join('\n'), xMin: d.xMin, xMax: d.xMax, padL, padR, width };
}

// Grafik s' terhadap s (hiperbola dengan asimtot di s=f), canvas 2D.
export function drawSweepChart(canvas, { focalLength, objectDistance }) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const f = focalLength;
  const sMax = Math.max(Math.abs(f) * 4, objectDistance * 1.3);
  const pts = sweepImageDistance(f, Math.max(0.5, Math.abs(f) * 0.15), sMax, 220);
  const yCap = Math.abs(f) * 6;
  const pad = { l: 52, r: 14, t: 16, b: 34 };
  const X = (s) => pad.l + (s / sMax) * (W - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - (Math.max(-yCap, Math.min(yCap, v)) + yCap) / (2 * yCap)) * (H - pad.t - pad.b);
  ctx.strokeStyle = '#c9ced6'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(W - pad.r, Y(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, H - pad.b); ctx.stroke();
  if (f > 0) { // asimtot vertikal s = f
    ctx.setLineDash([4, 4]); ctx.strokeStyle = '#e5484d';
    ctx.beginPath(); ctx.moveTo(X(f), pad.t); ctx.lineTo(X(f), H - pad.b); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e5484d'; ctx.font = '12px system-ui';
    ctx.fillText('s = f', X(f) + 4, pad.t + 12);
  }
  ctx.strokeStyle = '#3e63dd'; ctx.lineWidth = 2.2; ctx.beginPath();
  let pen = false;
  for (const p of pts) {
    if (p.imageDistance == null || Math.abs(p.imageDistance) > yCap) { pen = false; continue; }
    if (!pen) { ctx.moveTo(X(p.s), Y(p.imageDistance)); pen = true; }
    else ctx.lineTo(X(p.s), Y(p.imageDistance));
  }
  ctx.stroke();
  // Titik kerja saat ini
  const cur = pts.reduce((best, p) => (Math.abs(p.s - objectDistance) < Math.abs(best.s - objectDistance) ? p : best), pts[0]);
  if (cur.imageDistance != null && Math.abs(cur.imageDistance) <= yCap) {
    ctx.fillStyle = '#e5484d';
    ctx.beginPath(); ctx.arc(X(objectDistance), Y(cur.imageDistance), 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#5b6472'; ctx.font = '12px system-ui';
  ctx.fillText("s' (cm)", 6, pad.t + 4);
  ctx.fillText('s (cm)', W - 52, H - 10);
  ctx.fillText(fmt(sMax, 0), W - 40, Y(0) + 16);
  ctx.fillText(fmt(yCap, 0), 18, pad.t + 12);
  ctx.fillText(fmt(-yCap, 0), 12, H - pad.b);
}

// Pola intensitas celah ganda pada layar + strip frinji di bawahnya.
export function drawFringePattern(canvas, params) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const pts = fringePattern({ ...params, samples: Math.max(361, W) });
  const pad = { l: 44, r: 14, t: 14, b: 52 };
  const X = (y) => pad.l + ((y + params.halfWidthCm) / (2 * params.halfWidthCm)) * (W - pad.l - pad.r);
  const Y = (i) => pad.t + (1 - i) * (H - pad.t - pad.b);
  ctx.strokeStyle = '#c9ced6';
  ctx.beginPath(); ctx.moveTo(pad.l, Y(0)); ctx.lineTo(W - pad.r, Y(0)); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(X(0), pad.t); ctx.lineTo(X(0), Y(0)); ctx.stroke();
  // Kurva intensitas terisi
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(X(p.yCm), Y(p.intensity)); else ctx.lineTo(X(p.yCm), Y(p.intensity)); });
  ctx.strokeStyle = '#6e56cf'; ctx.lineWidth = 2; ctx.stroke();
  ctx.lineTo(X(pts[pts.length - 1].yCm), Y(0)); ctx.lineTo(X(pts[0].yCm), Y(0)); ctx.closePath();
  ctx.fillStyle = 'rgba(110,86,207,0.16)'; ctx.fill();
  // Strip frinji seperti terlihat di layar (kecerahan ∝ intensitas)
  const stripY = H - 38, stripH = 20;
  for (let px = pad.l; px < W - pad.r; px++) {
    const yCm = -params.halfWidthCm + ((px - pad.l) / (W - pad.l - pad.r)) * 2 * params.halfWidthCm;
    const idx = Math.min(pts.length - 1, Math.max(0, Math.round(((yCm + params.halfWidthCm) / (2 * params.halfWidthCm)) * (pts.length - 1))));
    const v = Math.round(pts[idx].intensity * 255);
    ctx.fillStyle = `rgb(${Math.round(v * 0.45)},${Math.round(v * 0.35)},${v})`;
    ctx.fillRect(px, stripY, 1, stripH);
  }
  ctx.strokeStyle = '#c9ced6'; ctx.strokeRect(pad.l, stripY, W - pad.l - pad.r, stripH);
  ctx.fillStyle = '#5b6472'; ctx.font = '12px system-ui';
  ctx.fillText('I / I₀', 4, pad.t + 4);
  ctx.fillText(`−${fmt(params.halfWidthCm, 1)} cm`, pad.l - 6, H - 4);
  ctx.fillText('0', X(0) - 3, H - 4);
  ctx.fillText(`+${fmt(params.halfWidthCm, 1)} cm`, W - pad.r - 42, H - 4);
}

// Batang spektrum prisma: posisi horizontal ∝ deviasi tiap warna.
export function spectrumSVG({ apexDeg = 60, incidenceDeg = 50, width = 860, height = 190 } = {}) {
  const { rows, spreadDeg } = prismSpectrum({ apexDeg, incidenceDeg });
  const devs = rows.map((r) => r.deviationDeg).filter((v) => v != null);
  if (!devs.length) return { svg: '<p class="empty">Tidak ada warna yang keluar prisma pada sudut ini (pantulan total).</p>', rows, spreadDeg };
  const min = Math.min(...devs) - 0.4, max = Math.max(...devs) + 0.4;
  const padL = 70, padR = 90;
  const X = (d) => padL + ((d - min) / (max - min)) * (width - padL - padR);
  const parts = [`<svg class="ray-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Spektrum prisma">`];
  rows.forEach((r, i) => {
    const y = 26 + i * 22;
    parts.push(`<text x="${padL - 10}" y="${y + 4}" text-anchor="end" class="svg-label">${esc(r.name)}</text>`);
    if (r.deviationDeg == null) {
      parts.push(`<text x="${padL + 6}" y="${y + 4}" class="svg-label warn">pantulan total</text>`);
      return;
    }
    parts.push(`<line x1="${padL}" y1="${y}" x2="${X(r.deviationDeg)}" y2="${y}" stroke="${r.color}" stroke-width="7" stroke-linecap="round" opacity="0.9"/>`);
    parts.push(`<text x="${X(r.deviationDeg) + 10}" y="${y + 4}" class="svg-label">${fmt(r.deviationDeg)}° · n=${fmt(r.n, 4)}</text>`);
  });
  parts.push(`<text x="${padL}" y="${height - 6}" class="svg-label">deviasi → · lebar spektrum ${fmt(spreadDeg)}° (ungu paling dibelokkan)</text>`);
  parts.push('</svg>');
  return { svg: parts.join('\n'), rows, spreadDeg };
}
