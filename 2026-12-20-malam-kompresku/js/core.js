/**
 * KompresKu — logika inti kompresi (murni, tanpa DOM).
 *
 * Semua fungsi di berkas ini bekerja per *code point* Unicode
 * (memakai [...text]), sehingga emoji dan karakter di luar BMP
 * tidak pernah terpecah menjadi surrogate setengah.
 *
 * Model biaya bit (disengaja sederhana dan didokumentasikan agar
 * perbandingan antaralgoritma adil dan bisa diaudit):
 * - Teks asli        : 8 bit per simbol.
 * - Huffman          : panjang kode per simbol; overhead tabel kode
 *                      dihitung terpisah (8 bit karakter + 4 bit
 *                      panjang kode + bit kode itu sendiri).
 * - RLE              : per run 8 bit karakter + 8 bit jumlah,
 *                      jumlah dipecah maksimal 255 per run.
 * - LZ77             : 1 bit flag; literal = flag + 8 bit karakter;
 *                      match = flag + bit offset + bit panjang +
 *                      8 bit karakter berikutnya (bila ada).
 */

export const MAX_TEXT_LENGTH = 20000;
export const BITS_PER_CHAR = 8;
export const RLE_MAX_RUN = 255;
export const LZ77_DEFAULT_WINDOW = 255;
export const LZ77_DEFAULT_LOOKAHEAD = 15;

/** Pecah teks menjadi array simbol per code point. */
export function toSymbols(text) {
  if (typeof text !== "string") {
    throw new TypeError("Teks harus berupa string.");
  }
  return [...text];
}

/** Bandingkan dua simbol berdasarkan code point pertamanya. */
function compareSymbols(a, b) {
  const ca = a.codePointAt(0) ?? 0;
  const cb = b.codePointAt(0) ?? 0;
  if (ca !== cb) return ca - cb;
  return a.length - b.length;
}

/**
 * Validasi masukan pengguna.
 * @returns {{ok:boolean, error:string|null, warnings:string[], symbolCount:number}}
 */
export function validateText(text, maxLength = MAX_TEXT_LENGTH) {
  const warnings = [];
  if (typeof text !== "string") {
    return { ok: false, error: "Teks harus berupa string.", warnings, symbolCount: 0 };
  }
  const symbolCount = [...text].length;
  if (symbolCount === 0) {
    return { ok: false, error: "Teks masih kosong. Ketik atau pilih contoh dulu.", warnings, symbolCount };
  }
  if (symbolCount > maxLength) {
    return {
      ok: false,
      error: `Teks terlalu panjang: ${symbolCount} simbol (maksimal ${maxLength}).`,
      warnings,
      symbolCount,
    };
  }
  if (symbolCount < 8) {
    warnings.push("Teks sangat pendek — overhead tabel kode biasanya membuat hasil kompresi lebih besar.");
  }
  return { ok: true, error: null, warnings, symbolCount };
}

/**
 * Tabel frekuensi simbol.
 * @returns {Array<{char:string,count:number,prob:number}>}
 *   urut jumlah menurun, lalu simbol menaik (deterministik).
 */
export function frequencyTable(text) {
  const symbols = toSymbols(text);
  const counts = new Map();
  for (const ch of symbols) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const total = symbols.length;
  return [...counts.entries()]
    .map(([char, count]) => ({ char, count, prob: total === 0 ? 0 : count / total }))
    .sort((a, b) => b.count - a.count || compareSymbols(a.char, b.char));
}

/** Normalisasi masukan frekuensi (array / Map) menjadi array {char,count}. */
function normalizeFreqs(freqs) {
  if (!freqs) return [];
  if (freqs instanceof Map) {
    return [...freqs.entries()].map(([char, count]) => ({ char, count }));
  }
  if (Array.isArray(freqs)) {
    return freqs
      .filter((f) => f && typeof f.char === "string" && f.count > 0)
      .map((f) => ({ char: f.char, count: f.count }));
  }
  throw new TypeError("Frekuensi harus berupa array {char,count} atau Map.");
}

/** Label ringkas sebuah node untuk langkah penggabungan / UI. */
export function nodeLabel(node) {
  if (!node) return "∅";
  if (node.isLeaf) return displayChar(node.char);
  return `(${node.count})`;
}

/** Tampilan aman untuk karakter tak terlihat. */
export function displayChar(char) {
  if (char === " ") return "␣";
  if (char === "\n") return "⏎";
  if (char === "\t") return "⇥";
  if (char === "\r") return "␍";
  return char;
}

/**
 * Bangun pohon Huffman secara deterministik.
 *
 * Tie-break: jumlah terkecil dulu; bila seri, id node terkecil dulu.
 * Id daun diberikan menurut urutan simbol menaik, id node gabungan
 * melanjutkan sesudahnya, sehingga hasil selalu sama untuk masukan
 * yang sama (penting untuk animasi dan pengujian).
 *
 * @param {Array<{char:string,count:number}>|Map} freqs
 * @returns {{root:object|null, merges:Array<object>}}
 *   merges[i] = {step,leftId,rightId,leftCount,rightCount,
 *                leftLabel,rightLabel,newId,newCount}
 */
export function buildHuffmanTree(freqs) {
  const entries = normalizeFreqs(freqs).sort((a, b) => compareSymbols(a.char, b.char));
  if (entries.length === 0) return { root: null, merges: [] };

  let nextId = 0;
  const queue = entries.map(({ char, count }) => ({
    id: nextId++,
    char,
    count,
    left: null,
    right: null,
    isLeaf: true,
  }));

  if (queue.length === 1) return { root: queue[0], merges: [] };

  const merges = [];
  const byPriority = (a, b) => a.count - b.count || a.id - b.id;

  while (queue.length > 1) {
    queue.sort(byPriority);
    const left = queue.shift();
    const right = queue.shift();
    const parent = {
      id: nextId++,
      char: null,
      count: left.count + right.count,
      left,
      right,
      isLeaf: false,
    };
    merges.push({
      step: merges.length + 1,
      leftId: left.id,
      rightId: right.id,
      leftCount: left.count,
      rightCount: right.count,
      leftLabel: nodeLabel(left),
      rightLabel: nodeLabel(right),
      newId: parent.id,
      newCount: parent.count,
    });
    queue.push(parent);
  }
  return { root: queue[0], merges };
}

/**
 * Kode Huffman per simbol (kiri = 0, kanan = 1).
 * Satu simbol unik diberi kode "0" agar tetap bisa di-decode.
 * @returns {Map<string,string>}
 */
export function huffmanCodes(root) {
  const codes = new Map();
  if (!root) return codes;
  if (root.isLeaf) {
    codes.set(root.char, "0");
    return codes;
  }
  const walk = (node, prefix) => {
    if (node.isLeaf) {
      codes.set(node.char, prefix);
      return;
    }
    walk(node.left, `${prefix}0`);
    walk(node.right, `${prefix}1`);
  };
  walk(root, "");
  return codes;
}

/** Encode teks menjadi bitstring Huffman. */
export function huffmanEncode(text, codes) {
  const symbols = toSymbols(text);
  let bits = "";
  for (const ch of symbols) {
    const code = codes.get(ch);
    if (code === undefined) {
      throw new Error(`Simbol ${JSON.stringify(ch)} tidak ada di tabel kode.`);
    }
    bits += code;
  }
  return bits;
}

/**
 * Decode bitstring Huffman kembali menjadi teks.
 * Melempar Error yang jelas untuk bit tidak valid / terpotong.
 */
export function huffmanDecode(bits, root) {
  if (typeof bits !== "string") throw new TypeError("Bitstream harus berupa string.");
  if (!/^[01]*$/.test(bits)) {
    throw new Error("Bitstream hanya boleh berisi karakter 0 dan 1.");
  }
  if (!root) {
    if (bits.length === 0) return "";
    throw new Error("Tidak ada pohon Huffman untuk mendecode bitstream ini.");
  }
  if (root.isLeaf) {
    let out = "";
    for (const bit of bits) {
      if (bit !== "0") {
        throw new Error("Bit 1 tidak valid untuk teks bersimbol tunggal (kodenya hanya \"0\").");
      }
      out += root.char;
    }
    return out;
  }
  let out = "";
  let node = root;
  for (const bit of bits) {
    node = bit === "0" ? node.left : node.right;
    if (!node) throw new Error("Bitstream tidak valid: jalur pohon terputus.");
    if (node.isLeaf) {
      out += node.char;
      node = root;
    }
  }
  if (node !== root) {
    throw new Error("Bitstream terpotong: berakhir di tengah sebuah kode simbol.");
  }
  return out;
}

/** Entropi Shannon (bit per simbol) dari distribusi frekuensi. */
export function entropy(freqs) {
  const entries = normalizeFreqs(freqs);
  const total = entries.reduce((sum, f) => sum + f.count, 0);
  if (total === 0 || entries.length <= 1) return 0;
  let h = 0;
  for (const { count } of entries) {
    const p = count / total;
    h -= p * Math.log2(p);
  }
  return h;
}

/** Panjang kode rata-rata tertimbang frekuensi (bit per simbol). */
export function averageCodeLength(freqs, codes) {
  const entries = normalizeFreqs(freqs);
  const total = entries.reduce((sum, f) => sum + f.count, 0);
  if (total === 0) return 0;
  let weighted = 0;
  for (const { char, count } of entries) {
    const code = codes.get(char);
    if (code === undefined) throw new Error(`Simbol ${JSON.stringify(char)} tidak ada di tabel kode.`);
    weighted += count * code.length;
  }
  return weighted / total;
}

/**
 * Estimasi overhead menyimpan tabel kode Huffman:
 * per simbol 8 bit karakter + 4 bit panjang kode + bit kode itu sendiri.
 */
export function codeTableOverheadBits(codes) {
  let bits = 0;
  for (const code of codes.values()) bits += BITS_PER_CHAR + 4 + code.length;
  return bits;
}

/**
 * Statistik kompresi Huffman lengkap, termasuk overhead tabel kode
 * dan titik impas (break-even): berapa simbol (dengan distribusi
 * yang sama) dibutuhkan agar total Huffman mulai lebih kecil dari
 * teks asli. null bila rata-rata kode >= 8 bit (tidak pernah impas).
 */
export function compressionStats(text) {
  const symbols = toSymbols(text);
  const freqs = frequencyTable(text);
  const { root } = buildHuffmanTree(freqs);
  const codes = huffmanCodes(root);
  const symbolCount = symbols.length;
  const originalBits = symbolCount * BITS_PER_CHAR;
  const huffmanBits = symbolCount === 0 ? 0 : huffmanEncode(text, codes).length;
  const h = entropy(freqs);
  const avgLen = averageCodeLength(freqs, codes);
  const overheadBits = codeTableOverheadBits(codes);
  const totalWithOverheadBits = huffmanBits + overheadBits;
  const ratio = originalBits === 0 ? 0 : huffmanBits / originalBits;
  const ratioWithOverhead = originalBits === 0 ? 0 : totalWithOverheadBits / originalBits;
  const breakEvenChars =
    avgLen > 0 && avgLen < BITS_PER_CHAR
      ? Math.ceil(overheadBits / (BITS_PER_CHAR - avgLen))
      : null;
  return {
    symbolCount,
    uniqueCount: freqs.length,
    originalBits,
    huffmanBits,
    ratio,
    savingPct: originalBits === 0 ? 0 : (1 - ratio) * 100,
    entropy: h,
    avgLen,
    efficiency: avgLen === 0 ? 0 : h / avgLen,
    overheadBits,
    totalWithOverheadBits,
    ratioWithOverhead,
    savingWithOverheadPct: originalBits === 0 ? 0 : (1 - ratioWithOverhead) * 100,
    breakEvenChars,
  };
}

/* ------------------------------------------------------------------ */
/* RLE (Run-Length Encoding)                                           */
/* ------------------------------------------------------------------ */

/**
 * Encode RLE. Mengembalikan array run {char,count} (count maks 255,
 * run lebih panjang dipecah) dengan properti tambahan .bits dan
 * .runCount agar pemanggil bisa membaca biaya bitnya langsung.
 */
export function rleEncode(text) {
  const symbols = toSymbols(text);
  const runs = [];
  for (const ch of symbols) {
    const last = runs[runs.length - 1];
    if (last && last.char === ch && last.count < RLE_MAX_RUN) {
      last.count += 1;
    } else {
      runs.push({ char: ch, count: 1 });
    }
  }
  runs.bits = rleBits(runs);
  runs.runCount = runs.length;
  return runs;
}

/** Biaya bit RLE: 8 bit karakter + 8 bit jumlah per run. */
export function rleBits(runs) {
  return runs.length * (BITS_PER_CHAR + 8);
}

/** Decode run RLE kembali menjadi teks persis. */
export function rleDecode(runs) {
  if (!Array.isArray(runs)) throw new TypeError("Runs RLE harus berupa array.");
  let out = "";
  for (const run of runs) {
    if (!run || typeof run.char !== "string" || !Number.isInteger(run.count) || run.count < 1) {
      throw new Error(`Run RLE tidak valid: ${JSON.stringify(run)}`);
    }
    out += run.char.repeat(run.count);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* LZ77 klasik                                                         */
/* ------------------------------------------------------------------ */

/** Bit yang dibutuhkan untuk offset pada ukuran jendela tertentu. */
export function lz77OffsetBits(windowSize = LZ77_DEFAULT_WINDOW) {
  return Math.max(1, Math.ceil(Math.log2(windowSize + 1)));
}

/** Bit yang dibutuhkan untuk panjang match pada lookahead tertentu. */
export function lz77LengthBits(lookahead = LZ77_DEFAULT_LOOKAHEAD) {
  return Math.max(1, Math.ceil(Math.log2(lookahead + 1)));
}

/**
 * Encode LZ77 gaya klasik: token {offset,length,nextChar}.
 * offset 0 & length 0 berarti literal (nextChar adalah simbolnya).
 * Match boleh tumpang tindih (overlap copy), mis. "aaaaaa" menjadi
 * literal 'a' lalu match offset 1. nextChar null bila match mencapai
 * akhir teks. Mengembalikan array token dengan properti .bits.
 */
export function lz77Encode(
  text,
  windowSize = LZ77_DEFAULT_WINDOW,
  lookahead = LZ77_DEFAULT_LOOKAHEAD,
) {
  const symbols = toSymbols(text);
  const tokens = [];
  let pos = 0;
  while (pos < symbols.length) {
    const maxOffset = Math.min(windowSize, pos);
    const maxLength = Math.min(lookahead, symbols.length - pos);
    let bestOffset = 0;
    let bestLength = 0;
    for (let offset = 1; offset <= maxOffset; offset += 1) {
      let length = 0;
      // Membandingkan terhadap teks asli sekaligus menangani overlap:
      // simbol yang baru disalin sama dengan simbol asli berikutnya
      // tepat ketika pola berulang, persis seperti saat decode.
      while (
        length < maxLength &&
        symbols[pos - offset + length] === symbols[pos + length]
      ) {
        length += 1;
      }
      if (length > bestLength) {
        bestLength = length;
        bestOffset = offset;
        if (bestLength >= maxLength) break;
      }
    }
    // Match sepanjang 1 tidak menghemat apa pun dibanding literal.
    if (bestLength >= 2) {
      const nextIndex = pos + bestLength;
      const nextChar = nextIndex < symbols.length ? symbols[nextIndex] : null;
      tokens.push({ offset: bestOffset, length: bestLength, nextChar });
      pos = nextIndex + (nextChar === null ? 0 : 1);
    } else {
      tokens.push({ offset: 0, length: 0, nextChar: symbols[pos] });
      pos += 1;
    }
  }
  tokens.bits = lz77Bits(tokens, windowSize, lookahead);
  tokens.tokenCount = tokens.length;
  return tokens;
}

/** Biaya bit LZ77 menurut model flag di kepala berkas ini. */
export function lz77Bits(
  tokens,
  windowSize = LZ77_DEFAULT_WINDOW,
  lookahead = LZ77_DEFAULT_LOOKAHEAD,
) {
  const offsetBits = lz77OffsetBits(windowSize);
  const lengthBits = lz77LengthBits(lookahead);
  let bits = 0;
  for (const token of tokens) {
    if (token.offset === 0 && token.length === 0) {
      bits += 1 + BITS_PER_CHAR;
    } else {
      bits += 1 + offsetBits + lengthBits + (token.nextChar === null ? 0 : BITS_PER_CHAR);
    }
  }
  return bits;
}

/** Decode token LZ77, termasuk overlap copy, menjadi teks persis. */
export function lz77Decode(tokens) {
  if (!Array.isArray(tokens)) throw new TypeError("Token LZ77 harus berupa array.");
  const out = [];
  for (const token of tokens) {
    if (!token || !Number.isInteger(token.offset) || !Number.isInteger(token.length)) {
      throw new Error(`Token LZ77 tidak valid: ${JSON.stringify(token)}`);
    }
    const { offset, length, nextChar } = token;
    if (offset === 0 && length === 0) {
      if (typeof nextChar !== "string") throw new Error("Token literal LZ77 tanpa nextChar.");
      out.push(nextChar);
      continue;
    }
    if (offset < 1 || offset > out.length) {
      throw new Error(`Offset LZ77 ${offset} di luar jendela hasil decode (${out.length} simbol).`);
    }
    if (length < 1) throw new Error("Panjang match LZ77 harus minimal 1.");
    for (let i = 0; i < length; i += 1) {
      // Membaca dari hasil yang sedang tumbuh = overlap copy.
      out.push(out[out.length - offset]);
    }
    if (nextChar !== null && nextChar !== undefined) out.push(nextChar);
  }
  return out.join("");
}

/* ------------------------------------------------------------------ */
/* Perbandingan & analisis gabungan                                    */
/* ------------------------------------------------------------------ */

/**
 * Bandingkan Huffman vs RLE vs LZ77 untuk teks yang sama.
 * `bits` = payload; `totalBits` menyertakan overhead tabel Huffman
 * (RLE/LZ77 tidak punya tabel). Pemenang ditentukan dari totalBits
 * agar perbandingannya jujur untuk teks pendek.
 */
export function compareAlgorithms(text) {
  const stats = compressionStats(text);
  const runs = rleEncode(text);
  const tokens = lz77Encode(text);
  const originalBits = stats.originalBits;
  const make = (name, bits, totalBits, detail) => ({
    name,
    bits,
    totalBits,
    ratio: originalBits === 0 ? 0 : totalBits / originalBits,
    savingPct: originalBits === 0 ? 0 : (1 - totalBits / originalBits) * 100,
    detail,
  });
  const results = [
    make("Huffman", stats.huffmanBits, stats.totalWithOverheadBits,
      `${stats.uniqueCount} simbol unik, rata-rata ${stats.avgLen.toFixed(2)} bit/simbol`),
    make("RLE", runs.bits, runs.bits, `${runs.length} run`),
    make("LZ77", tokens.bits, tokens.bits, `${tokens.length} token`),
  ];
  const winner = results.reduce((best, r) => (r.totalBits < best.totalBits ? r : best), results[0]);
  return { originalBits, results, algorithms: results, winner };
}

/** Insight otomatis berbahasa Indonesia dari hasil analisis. */
export function generateInsights({ stats, comparison, runs, tokens }) {
  const insights = [];
  if (stats.symbolCount === 0) return ["Teks kosong — belum ada yang bisa dianalisis."];
  if (stats.uniqueCount === 1) {
    insights.push("Hanya satu simbol unik: entropi 0 dan Huffman cukup memakai kode \"0\" untuk semua simbol.");
  } else if (stats.entropy < 2.5) {
    insights.push(`Entropi rendah (${stats.entropy.toFixed(2)} bit/simbol) — distribusi simbol sangat miring, jadi Huffman sangat efektif.`);
  } else if (stats.entropy > 6) {
    insights.push(`Entropi tinggi (${stats.entropy.toFixed(2)} bit/simbol) — teks hampir acak, ruang kompresinya kecil.`);
  } else {
    insights.push(`Entropi ${stats.entropy.toFixed(2)} bit/simbol adalah batas bawah teoritis; Huffman mencapai rata-rata ${stats.avgLen.toFixed(2)} bit/simbol (efisiensi ${(stats.efficiency * 100).toFixed(1)}%).`);
  }
  if (stats.totalWithOverheadBits > stats.originalBits) {
    insights.push("Overhead tabel kode membuat total Huffman lebih besar dari teks asli — teks ini terlalu pendek untuk Huffman.");
  } else if (stats.breakEvenChars !== null) {
    insights.push(`Titik impas Huffman sekitar ${stats.breakEvenChars} simbol dengan distribusi yang sama (overhead tabel ${stats.overheadBits} bit).`);
  }
  const longestRun = runs.reduce((m, r) => Math.max(m, r.count), 0);
  if (comparison.winner.name === "RLE") {
    insights.push(`RLE menang karena ada run panjang (terpanjang ${longestRun} simbol berurutan) yang cukup disimpan sekali plus jumlahnya.`);
  }
  if (comparison.winner.name === "LZ77") {
    const matches = tokens.filter((t) => t.length > 0).length;
    insights.push(`LZ77 menang karena teks punya pola berulang yang bisa dirujuk balik (${matches} match dari ${tokens.length} token).`);
  }
  if (comparison.winner.name === "Huffman" && stats.uniqueCount > 1) {
    insights.push("Huffman menang: simbol yang sering muncul mendapat kode pendek, yang jarang mendapat kode panjang.");
  }
  if (comparison.winner.savingPct <= 0) {
    insights.push("Tidak ada algoritma yang benar-benar menghemat untuk teks ini — hasil terbaik pun masih membengkak. Coba teks yang lebih panjang atau lebih berulang.");
  }
  return insights;
}

/**
 * Analisis lengkap satu teks untuk UI: frekuensi, pohon, kode,
 * bitstream + verifikasi roundtrip, statistik, RLE, LZ77,
 * perbandingan, dan insight.
 */
export function analyzeText(text) {
  const frequencies = frequencyTable(text);
  const { root, merges } = buildHuffmanTree(frequencies);
  const codes = huffmanCodes(root);
  const bitstream = huffmanEncode(text, codes);
  const decoded = huffmanDecode(bitstream, root);
  const stats = compressionStats(text);
  const runs = rleEncode(text);
  const tokens = lz77Encode(text);
  const comparison = compareAlgorithms(text);
  const codesArray = frequencies.map((f) => {
    const code = codes.get(f.char) ?? "";
    return {
      char: f.char,
      count: f.count,
      prob: f.prob,
      code,
      codeLength: code.length,
      contributionBits: f.count * code.length,
    };
  });
  const analysis = {
    text,
    symbolCount: stats.symbolCount,
    uniqueCount: stats.uniqueCount,
    frequencies,
    root,
    merges,
    codes,
    codesArray,
    bitstream,
    decoded,
    roundtripOk: decoded === text,
    stats,
    rle: { runs, bits: runs.bits, decoded: rleDecode(runs) },
    lz77: { tokens, bits: tokens.bits, decoded: lz77Decode(tokens) },
    comparison,
    insights: [],
  };
  analysis.insights = generateInsights({ stats, comparison, runs, tokens });
  return analysis;
}

/* ------------------------------------------------------------------ */
/* Serialisasi: CSV tabel kode & eksperimen JSON                       */
/* ------------------------------------------------------------------ */

function csvEscape(value) {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** Tabel kode -> CSV (char,count,prob,code) dengan escaping RFC 4180. */
export function codeTableToCSV(rows) {
  const lines = ["char,count,prob,code"];
  for (const row of rows) {
    lines.push([csvEscape(row.char), row.count, row.prob, csvEscape(row.code)].join(","));
  }
  return lines.join("\n");
}

/** Parser CSV kecil yang menghormati field berpetik (termasuk newline di dalamnya). */
export function parseCSV(csv) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  const text = String(csv);
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/** Kebalikan codeTableToCSV. */
export function parseCodeTableCSV(csv) {
  const rows = parseCSV(csv).filter((r) => r.length > 1 || r[0] !== "");
  if (rows.length === 0) return [];
  const [header, ...data] = rows;
  if (header.join(",") !== "char,count,prob,code") {
    throw new Error("Header CSV harus char,count,prob,code.");
  }
  return data.map(([char, count, prob, code]) => ({
    char,
    count: Number(count),
    prob: Number(prob),
    code,
  }));
}

/** Serialisasi satu eksperimen menjadi JSON (untuk ekspor/impor). */
export function serializeExperiment(experiment) {
  if (!experiment || typeof experiment !== "object") {
    throw new TypeError("Eksperimen harus berupa objek.");
  }
  return JSON.stringify({ app: "kompresku", version: 1, experiment }, null, 2);
}

/** Baca kembali JSON eksperimen; menolak berkas yang bukan milik KompresKu. */
export function deserializeExperiment(json) {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("Berkas bukan JSON yang valid.");
  }
  const experiment = parsed?.app === "kompresku" ? parsed.experiment : parsed;
  if (!experiment || typeof experiment.text !== "string") {
    throw new Error("JSON tidak berisi eksperimen KompresKu (field text hilang).");
  }
  return experiment;
}

/* ------------------------------------------------------------------ */
/* Preset contoh                                                       */
/* ------------------------------------------------------------------ */

/** Generator pseudo-acak deterministik (mulberry32) untuk preset. */
export function pseudoRandomText(seed = 42, length = 240, alphabet = "abcdefghijklmnopqrstuvwxyz") {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const chars = [...alphabet];
  let out = "";
  for (let i = 0; i < length; i += 1) out += chars[Math.floor(next() * chars.length)];
  return out;
}

export const PRESETS = [
  {
    id: "indonesia",
    name: "Teks Indonesia Berulang",
    description: "Paragraf Bahasa Indonesia — distribusi huruf miring, Huffman bersinar.",
    text: "kompresi data membuat berkas menjadi lebih kecil. kompresi data yang baik memanfaatkan pola yang berulang. semakin sering sebuah huruf muncul, semakin pendek kode yang layak ia terima. itulah gagasan dasar pengkodean huffman yang dipelajari di kelas struktur data.",
  },
  {
    id: "dna",
    name: "Untaian DNA (ACGT)",
    description: "Hanya 4 simbol — entropi maksimal 2 bit/simbol.",
    text: "ACGTACGTACGTAAACGTGGGGACGTACGTACGTACGTAAACGTACGTGGGGACGTACGTACGTACGTACGTACGTAAACGTACGTACGTGGGGACGTACGT",
  },
  {
    id: "log",
    name: "Log Server Repetitif",
    description: "Baris log mirip berulang — wilayah kekuasaan LZ77.",
    text: Array.from({ length: 8 }, (_, i) =>
      `2026-12-20 19:0${i}:01 INFO  server menerima permintaan GET /index.html 200 OK\n` +
      `2026-12-20 19:0${i}:02 INFO  server menerima permintaan GET /style.css 200 OK\n`,
    ).join(""),
  },
  {
    id: "run",
    name: "Run Panjang (RLE)",
    description: "Karakter sama berderet panjang — RLE menang telak.",
    text: `${"A".repeat(60)}${"B".repeat(35)}${"C".repeat(80)}${"A".repeat(25)}${"D".repeat(50)}`,
  },
  {
    id: "pola-ab",
    name: "Pola abababab",
    description: "Pola dua simbol bergantian — entropi 1 bit/simbol.",
    text: "ab".repeat(60),
  },
  {
    id: "acak",
    name: "Teks Acak (Susah Dikompres)",
    description: "Huruf acak merata — entropi tinggi, kompresi kecil.",
    text: pseudoRandomText(20261220, 260),
  },
  {
    id: "emoji",
    name: "Emoji & Unicode",
    description: "Bukti encode/decode aman untuk emoji per code point.",
    text: "🐉🐉🐉🔥🔥🐉✨✨✨🐉🔥🐉🐉✨🔥🔥🐉🐉🐉✨✨🐉🔥🐉✨✨✨🐉🐉🔥🔥",
  },
];
