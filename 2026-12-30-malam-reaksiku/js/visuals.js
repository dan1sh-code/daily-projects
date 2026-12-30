// Visualisasi ReaksiKu: kurva titrasi SVG, donat komposisi, grid tabel periodik.
import { CATEGORIES } from './elements.js';

export const CATEGORY_COLORS = {
  'alkali': '#fca5a5', 'alkali-tanah': '#fdba74', 'transisi': '#fcd34d',
  'pasca-transisi': '#a3e635', 'metaloid': '#5eead4', 'nonlogam': '#7dd3fc',
  'halogen': '#c4b5fd', 'gas-mulia': '#f0abfc', 'lantanida': '#fda4af', 'aktinida': '#fb923c',
};
const PALETTE = ['#2dd4bf','#f59e0b','#fb7185','#818cf8','#a3e635','#38bdf8','#e879f9','#facc15'];

export function titrationChart(curve, vEq, pHEq, currentV, currentPH) {
  const W = 640, H = 380, L = 52, R = 16, T = 18, B = 44;
  const vMax = curve[curve.length - 1].v;
  const x = v => L + (W - L - R) * v / vMax;
  const y = pH => T + (H - T - B) * (1 - pH / 14);
  let grid = '';
  for (let pH = 0; pH <= 14; pH += 2) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(pH)}" y2="${y(pH)}" stroke="#24365a" stroke-width="1"/>
      <text x="${L - 8}" y="${y(pH) + 4}" fill="#93a7c9" font-size="12" text-anchor="end">${pH}</text>`;
  }
  // zona asam/basa lembut
  const zones = `<rect x="${L}" y="${y(14)}" width="${W - L - R}" height="${y(7) - y(14)}" fill="#3b82f6" opacity="0.06"/>
    <rect x="${L}" y="${y(7)}" width="${W - L - R}" height="${y(0) - y(7)}" fill="#f43f5e" opacity="0.06"/>
    <text x="${W - R - 6}" y="${y(13.4)}" fill="#93c5fd" font-size="12" text-anchor="end">basa</text>
    <text x="${W - R - 6}" y="${y(0.6)}" fill="#fda4af" font-size="12" text-anchor="end">asam</text>`;
  const path = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.v).toFixed(1)},${y(p.pH).toFixed(1)}`).join(' ');
  const ticks = [0, .25, .5, .75, 1].map(f => {
    const v = vMax * f;
    return `<text x="${x(v)}" y="${H - B + 20}" fill="#93a7c9" font-size="12" text-anchor="middle">${v.toFixed(0)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Kurva titrasi pH terhadap volume titran">
    ${zones}${grid}
    <line x1="${x(vEq)}" x2="${x(vEq)}" y1="${T}" y2="${H - B}" stroke="#f59e0b" stroke-dasharray="5 4"/>
    <circle cx="${x(vEq)}" cy="${y(pHEq)}" r="5" fill="#f59e0b"/>
    <text x="${x(vEq) + 8}" y="${y(pHEq) - 8}" fill="#fcd34d" font-size="12.5" font-weight="700">
      ekuivalen ${vEq.toFixed(1)} mL · pH ${pHEq.toFixed(2)}</text>
    <path d="${path}" fill="none" stroke="#2dd4bf" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="${x(currentV)}" cy="${y(currentPH)}" r="7" fill="#fff" stroke="#14b8a6" stroke-width="3"/>
    ${ticks}
    <text x="${(L + W - R) / 2}" y="${H - 4}" fill="#93a7c9" font-size="12.5" text-anchor="middle">volume titran (mL)</text>
    <text x="14" y="${H / 2}" fill="#93a7c9" font-size="12.5" text-anchor="middle"
      transform="rotate(-90 14 ${H / 2})">pH</text>
  </svg>`;
}

export function compositionDonut(comp) {
  const R = 74, r = 46, cx = 95, cy = 95;
  let angle = -Math.PI / 2, paths = '';
  comp.forEach((c, i) => {
    const frac = c.percent / 100;
    const a2 = angle + frac * Math.PI * 2;
    const large = frac > 0.5 ? 1 : 0;
    if (frac >= 0.999) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${(R + r) / 2}" fill="none"
        stroke="${PALETTE[i % PALETTE.length]}" stroke-width="${R - r}"/>`;
    } else if (frac > 0.001) {
      const p = (rad, a) => `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`;
      paths += `<path d="M${p(R, angle)} A${R},${R} 0 ${large} 1 ${p(R, a2)}
        L${p(r, a2)} A${r},${r} 0 ${large} 0 ${p(r, angle)} Z"
        fill="${PALETTE[i % PALETTE.length]}"><title>${c.symbol} ${c.percent.toFixed(1)}%</title></path>`;
    }
    angle = a2;
  });
  const legend = comp.map((c, i) =>
    `<div class="bar-row"><span><i style="display:inline-block;width:11px;height:11px;border-radius:3px;background:${PALETTE[i % PALETTE.length]}"></i>
     ${c.symbol} · ${c.name}</span><span></span><strong>${c.percent.toFixed(2)}%</strong></div>`).join('');
  return `<div style="display:flex;gap:1.2rem;flex-wrap:wrap;align-items:center">
    <svg viewBox="0 0 190 190" width="190" role="img" aria-label="Donat komposisi massa">${paths}</svg>
    <div style="flex:1;min-width:220px">${legend}</div></div>`;
}

export function periodicGrid(elements, matches) {
  const cells = [];
  // baris 1..7 tabel utama, baris 8 pemisah, 9-10 blok f
  const byPos = new Map(elements.map(e => [`${e.x},${e.y}`, e]));
  for (let y = 1; y <= 10; y++) {
    if (y === 8) { cells.push('<div class="pt-gap" style="grid-column:1/-1;height:10px"></div>'); continue; }
    for (let x = 1; x <= 18; x++) {
      const e = byPos.get(`${x},${y}`);
      if (!e) {
        // penanda blok-f di golongan 3 periode 6/7
        if (x === 3 && (y === 6 || y === 7)) {
          cells.push(`<div class="pt-cell" style="background:${y === 6 ? CATEGORY_COLORS.lantanida : CATEGORY_COLORS.aktinida};opacity:.55">
            <span class="z">${y === 6 ? '57–71' : '89–103'}</span><span class="sym" style="font-size:.72rem">${y === 6 ? 'La–Lu' : 'Ac–Lr'}</span></div>`);
        } else cells.push('<div class="pt-gap"></div>');
        continue;
      }
      cells.push(`<div class="pt-cell${matches(e) ? '' : ' dim'}" data-symbol="${e.symbol}"
        title="${e.name}" style="background:${CATEGORY_COLORS[e.category]}">
        <span class="z">${e.number}</span><span class="sym">${e.symbol}</span>
        <span class="mass">${e.mass}</span></div>`);
    }
  }
  return cells.join('');
}

export function legendHTML() {
  return Object.entries(CATEGORIES).map(([key, label]) =>
    `<span><i style="background:${CATEGORY_COLORS[key]}"></i>${label}</span>`).join('');
}
