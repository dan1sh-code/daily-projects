/**
 * KompresKu — visualisasi SVG murni (string), tanpa DOM & tanpa CDN.
 * Fungsi *SVG mengembalikan string sehingga mudah diuji dan dipakai
 * ulang; fungsi render* hanya menempelkan string itu ke elemen.
 */
import { displayChar } from "./core.js";

const COLORS = {
  asli: "#94a3b8",
  huffman: "#f59e0b",
  rle: "#38bdf8",
  lz77: "#a78bfa",
  edge: "#475569",
  nodeFill: "#1e293b",
  nodeStroke: "#64748b",
  leafFill: "#451a03",
  leafStroke: "#f59e0b",
  highlightFill: "#7c2d12",
  highlightStroke: "#fb923c",
  text: "#e2e8f0",
  muted: "#94a3b8",
};

export function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

const fmt = (n) => n.toLocaleString("id-ID");

/**
 * Tata letak pohon: daun tersebar merata menurut urutan inorder,
 * node dalam berada di tengah anak-anaknya, y menurut kedalaman.
 * @returns {{positions:Map<number,{x:number,y:number,node:object}>,
 *            width:number,height:number,leafCount:number,maxDepth:number}}
 */
export function layoutTree(root, { leafGap = 64, levelGap = 78, pad = 44 } = {}) {
  const positions = new Map();
  if (!root) return { positions, width: 320, height: 120, leafCount: 0, maxDepth: 0 };

  let leafIndex = 0;
  let maxDepth = 0;
  const place = (node, depth) => {
    maxDepth = Math.max(maxDepth, depth);
    if (node.isLeaf) {
      const x = pad + leafIndex * leafGap;
      leafIndex += 1;
      positions.set(node.id, { x, y: pad + depth * levelGap, node });
      return x;
    }
    const leftX = place(node.left, depth + 1);
    const rightX = place(node.right, depth + 1);
    const x = (leftX + rightX) / 2;
    positions.set(node.id, { x, y: pad + depth * levelGap, node });
    return x;
  };
  place(root, 0);
  const leafCount = Math.max(leafIndex, 1);
  return {
    positions,
    width: pad * 2 + (leafCount - 1) * leafGap,
    height: pad * 2 + maxDepth * levelGap,
    leafCount,
    maxDepth,
  };
}

/**
 * SVG pohon Huffman: edge berlabel 0 (kiri) / 1 (kanan), daun
 * menampilkan simbol + jumlah, node dalam menampilkan jumlah.
 * highlightIds: Set/array id node yang disorot (animasi merge).
 */
export function huffmanTreeSVG(root, { highlightIds = new Set(), maxWidth = 1100 } = {}) {
  if (!root) {
    return `<svg viewBox="0 0 320 120" role="img" aria-label="Pohon kosong" class="tree-svg">
      <text x="160" y="64" text-anchor="middle" fill="${COLORS.muted}" font-size="14">Belum ada pohon — masukkan teks dulu.</text>
    </svg>`;
  }
  const highlight = highlightIds instanceof Set ? highlightIds : new Set(highlightIds);
  const { positions, width, height } = layoutTree(root);
  const radius = positions.size > 60 ? 13 : positions.size > 30 ? 16 : 20;
  const parts = [
    `<svg viewBox="0 0 ${width} ${height}" width="${Math.min(width, maxWidth)}" role="img" aria-label="Pohon Huffman" class="tree-svg">`,
  ];

  // Edge lebih dulu supaya lingkaran node menutup ujung garisnya.
  const drawEdges = (node) => {
    if (node.isLeaf) return;
    const from = positions.get(node.id);
    for (const [child, label] of [[node.left, "0"], [node.right, "1"]]) {
      const to = positions.get(child.id);
      const active = highlight.has(child.id) && highlight.has(node.id);
      parts.push(
        `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" ` +
          `stroke="${active ? COLORS.highlightStroke : COLORS.edge}" stroke-width="${active ? 2.5 : 1.5}"/>`,
        `<text x="${(from.x + to.x) / 2}" y="${(from.y + to.y) / 2 - 4}" text-anchor="middle" ` +
          `fill="${label === "0" ? "#38bdf8" : "#fb923c"}" font-size="13" font-weight="700">${label}</text>`,
      );
      drawEdges(child);
    }
  };
  drawEdges(root);

  for (const { x, y, node } of positions.values()) {
    const isHi = highlight.has(node.id);
    const fill = isHi ? COLORS.highlightFill : node.isLeaf ? COLORS.leafFill : COLORS.nodeFill;
    const stroke = isHi ? COLORS.highlightStroke : node.isLeaf ? COLORS.leafStroke : COLORS.nodeStroke;
    parts.push(
      `<circle cx="${x}" cy="${y}" r="${radius}" fill="${fill}" stroke="${stroke}" stroke-width="${isHi ? 3 : 1.8}"/>`,
    );
    if (node.isLeaf) {
      parts.push(
        `<text x="${x}" y="${y + 1}" text-anchor="middle" dominant-baseline="middle" fill="${COLORS.text}" font-size="${radius > 15 ? 15 : 12}" font-weight="700">${escapeXml(displayChar(node.char))}</text>`,
        `<text x="${x}" y="${y + radius + 14}" text-anchor="middle" fill="${COLORS.muted}" font-size="11">×${fmt(node.count)}</text>`,
      );
    } else {
      parts.push(
        `<text x="${x}" y="${y + 1}" text-anchor="middle" dominant-baseline="middle" fill="${COLORS.text}" font-size="12" font-weight="600">${fmt(node.count)}</text>`,
      );
    }
  }
  parts.push("</svg>");
  return parts.join("\n");
}

/** Tempelkan SVG pohon ke elemen (browser saja). */
export function renderHuffmanTree(element, root, options = {}) {
  element.innerHTML = huffmanTreeSVG(root, options);
}

/**
 * Grafik batang SVG perbandingan ukuran: asli (8 bit/simbol) vs
 * Huffman (payload + arsir overhead), RLE, dan LZ77.
 * comparison = hasil compareAlgorithms() dari core.js.
 */
export function comparisonChartSVG(comparison, { width = 720, barHeight = 34 } = {}) {
  const { originalBits, results, winner } = comparison;
  const byName = Object.fromEntries(results.map((r) => [r.name, r]));
  const rows = [
    { label: "Asli (8 bit/simbol)", bits: originalBits, total: originalBits, color: COLORS.asli },
    {
      label: "Huffman (+ overhead tabel)",
      bits: byName.Huffman?.bits ?? 0,
      total: byName.Huffman?.totalBits ?? 0,
      color: COLORS.huffman,
    },
    { label: "RLE", bits: byName.RLE?.bits ?? 0, total: byName.RLE?.totalBits ?? 0, color: COLORS.rle },
    { label: "LZ77", bits: byName.LZ77?.bits ?? 0, total: byName.LZ77?.totalBits ?? 0, color: COLORS.lz77 },
  ];
  const labelW = 190;
  const valueW = 150;
  const chartW = Math.max(120, width - labelW - valueW);
  const maxBits = Math.max(1, ...rows.map((r) => r.total));
  const rowGap = 16;
  const height = rows.length * (barHeight + rowGap) + 12;
  const parts = [
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik perbandingan ukuran kompresi" class="chart-svg">`,
    `<defs><pattern id="overhead-hatch" width="7" height="7" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">` +
      `<rect width="7" height="7" fill="rgba(245,158,11,.25)"/><line x1="0" y1="0" x2="0" y2="7" stroke="#f59e0b" stroke-width="2"/></pattern></defs>`,
  ];
  rows.forEach((row, i) => {
    const y = 6 + i * (barHeight + rowGap);
    const payloadW = (row.bits / maxBits) * chartW;
    const totalW = (row.total / maxBits) * chartW;
    const isWinner = winner && row.label.startsWith(winner.name);
    const saving = originalBits === 0 ? 0 : (1 - row.total / originalBits) * 100;
    parts.push(
      `<text x="0" y="${y + barHeight / 2 + 4}" fill="${COLORS.text}" font-size="13" font-weight="${isWinner ? 700 : 500}">${escapeXml(row.label)}${isWinner ? " ★" : ""}</text>`,
      `<rect x="${labelW}" y="${y}" width="${chartW}" height="${barHeight}" rx="7" fill="rgba(148,163,184,.12)"/>`,
      `<rect x="${labelW}" y="${y}" width="${Math.max(payloadW, row.bits > 0 ? 3 : 0)}" height="${barHeight}" rx="7" fill="${row.color}"/>`,
    );
    if (row.total > row.bits) {
      parts.push(
        `<rect x="${labelW + payloadW}" y="${y}" width="${Math.max(totalW - payloadW, 2)}" height="${barHeight}" fill="url(#overhead-hatch)"/>`,
      );
    }
    parts.push(
      `<text x="${labelW + chartW + 10}" y="${y + barHeight / 2 + 4}" fill="${COLORS.muted}" font-size="12.5">` +
        `${fmt(row.total)} bit${i > 0 ? ` (${saving >= 0 ? "−" : "+"}${Math.abs(saving).toFixed(1).replace(".", ",")}%)` : ""}</text>`,
    );
  });
  parts.push("</svg>");
  return parts.join("\n");
}

/** Tempelkan grafik perbandingan ke elemen (browser saja). */
export function renderComparisonChart(element, comparison, options = {}) {
  element.innerHTML = comparisonChartSVG(comparison, options);
}
