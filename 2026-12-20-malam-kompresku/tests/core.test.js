import { test } from "node:test";
import assert from "node:assert/strict";

import {
  PRESETS,
  analyzeText,
  averageCodeLength,
  buildHuffmanTree,
  codeTableOverheadBits,
  codeTableToCSV,
  compareAlgorithms,
  compressionStats,
  deserializeExperiment,
  entropy,
  frequencyTable,
  huffmanCodes,
  huffmanDecode,
  huffmanEncode,
  lz77Decode,
  lz77Encode,
  parseCodeTableCSV,
  pseudoRandomText,
  rleDecode,
  rleEncode,
  serializeExperiment,
  validateText,
} from "../js/core.js";
import { comparisonChartSVG, huffmanTreeSVG, layoutTree } from "../js/charts.js";

const codesFor = (text) => {
  const { root } = buildHuffmanTree(frequencyTable(text));
  return { root, codes: huffmanCodes(root) };
};

test("frequencyTable mengurutkan count menurun lalu simbol menaik", () => {
  const freqs = frequencyTable("banana");
  assert.deepEqual(freqs.map((f) => [f.char, f.count]), [["a", 3], ["n", 2], ["b", 1]]);
  assert.ok(Math.abs(freqs[0].prob - 0.5) < 1e-12);
});

test("frequencyTable teks kosong menghasilkan array kosong", () => {
  assert.deepEqual(frequencyTable(""), []);
});

test("frequencyTable tidak memecah emoji (per code point)", () => {
  const freqs = frequencyTable("🐉🐉🔥");
  assert.equal(freqs.length, 2);
  assert.equal(freqs[0].char, "🐉");
  assert.equal(freqs[0].count, 2);
});

test("pohon Huffman kosong dan simbol tunggal ditangani", () => {
  assert.equal(buildHuffmanTree([]).root, null);
  const { root, merges } = buildHuffmanTree([{ char: "x", count: 5 }]);
  assert.equal(root.isLeaf, true);
  assert.deepEqual(merges, []);
  assert.equal(huffmanCodes(root).get("x"), "0");
});

test("pembangunan pohon deterministik dan merges konsisten", () => {
  const freqs = frequencyTable("mississippi river");
  const a = buildHuffmanTree(freqs);
  const b = buildHuffmanTree(freqs);
  assert.deepEqual(
    a.merges.map((m) => [m.leftId, m.rightId, m.newCount]),
    b.merges.map((m) => [m.leftId, m.rightId, m.newCount]),
  );
  assert.equal(a.merges.length, freqs.length - 1);
  assert.equal(a.root.count, [..."mississippi river"].length);
  for (const merge of a.merges) {
    assert.equal(merge.newCount, merge.leftCount + merge.rightCount);
  }
});

test("kode Huffman bersifat prefix-free", () => {
  const { codes } = codesFor("the quick brown fox jumps over the lazy dog");
  const values = [...codes.values()];
  for (const a of values) {
    for (const b of values) {
      if (a !== b) assert.ok(!b.startsWith(a), `${a} adalah awalan ${b}`);
    }
  }
});

test("simbol tersering mendapat kode tidak lebih panjang dari yang terjarang", () => {
  const { codes } = codesFor("aaaaaaaaaabbbbcccd");
  assert.ok(codes.get("a").length <= codes.get("d").length);
});

test("roundtrip Huffman untuk teks Indonesia", () => {
  const text = PRESETS[0].text;
  const { root, codes } = codesFor(text);
  assert.equal(huffmanDecode(huffmanEncode(text, codes), root), text);
});

test("roundtrip Huffman untuk emoji dan newline", () => {
  const text = "🐉🐉🔥\n✨🐉\t🔥🔥🐉";
  const { root, codes } = codesFor(text);
  assert.equal(huffmanDecode(huffmanEncode(text, codes), root), text);
});

test("roundtrip Huffman simbol tunggal dan teks kosong", () => {
  const { root, codes } = codesFor("aaaaaaa");
  assert.equal(huffmanEncode("aaaaaaa", codes), "0000000");
  assert.equal(huffmanDecode("0000000", root), "aaaaaaa");
  assert.equal(huffmanDecode("", null), "");
});

test("decode menolak bit tidak valid dan bitstream terpotong", () => {
  const { root } = codesFor("abacabad");
  assert.throws(() => huffmanDecode("012", root), /hanya boleh berisi/);
  assert.throws(() => huffmanDecode("1", buildHuffmanTree([{ char: "a", count: 3 }]).root), /tidak valid/);
  // Cari awalan bitstream yang berakhir di tengah kode.
  const { codes } = codesFor("abacabad");
  const bits = huffmanEncode("d", codes);
  if (bits.length > 1) {
    assert.throws(() => huffmanDecode(bits.slice(0, -1), root), /terpotong/);
  }
});

test("encode menolak simbol di luar tabel kode", () => {
  const { codes } = codesFor("abc");
  assert.throws(() => huffmanEncode("abcd", codes), /tidak ada di tabel kode/);
});

test("entropi: distribusi merata 4 simbol = 2, simbol tunggal = 0", () => {
  assert.equal(entropy(frequencyTable("ACGT")), 2);
  assert.equal(entropy(frequencyTable("aaaa")), 0);
  assert.equal(entropy([]), 0);
  const skewed = entropy(frequencyTable("aaaaaaaaab"));
  assert.ok(skewed > 0 && skewed < 1);
});

test("rata-rata panjang kode berada di antara entropi dan entropi+1", () => {
  const text = PRESETS[0].text;
  const freqs = frequencyTable(text);
  const { codes } = codesFor(text);
  const avg = averageCodeLength(freqs, codes);
  const h = entropy(freqs);
  assert.ok(avg >= h - 1e-9, `avg ${avg} < entropi ${h}`);
  assert.ok(avg < h + 1, `avg ${avg} >= entropi+1 ${h + 1}`);
});

test("compressionStats konsisten: bit, rasio, overhead, titik impas", () => {
  const text = PRESETS[0].text;
  const stats = compressionStats(text);
  assert.equal(stats.originalBits, stats.symbolCount * 8);
  assert.ok(stats.huffmanBits < stats.originalBits);
  assert.ok(Math.abs(stats.ratio - stats.huffmanBits / stats.originalBits) < 1e-12);
  assert.equal(stats.totalWithOverheadBits, stats.huffmanBits + stats.overheadBits);
  assert.ok(stats.efficiency > 0 && stats.efficiency <= 1);
  assert.ok(Number.isInteger(stats.breakEvenChars) && stats.breakEvenChars > 0);
  // Pada titik impas, total Huffman tidak lagi lebih besar dari asli.
  const n = stats.breakEvenChars;
  assert.ok(n * stats.avgLen + stats.overheadBits <= n * 8 + 1e-9);
});

test("overhead tabel kode mengikuti model 8+4+panjang per simbol", () => {
  const codes = new Map([["a", "0"], ["b", "10"], ["c", "110"]]);
  assert.equal(codeTableOverheadBits(codes), (8 + 4 + 1) + (8 + 4 + 2) + (8 + 4 + 3));
});

test("teks pendek: total Huffman dengan overhead bisa membengkak", () => {
  const stats = compressionStats("halo");
  assert.ok(stats.totalWithOverheadBits > stats.originalBits);
  assert.ok(stats.savingWithOverheadPct < 0);
});

test("RLE roundtrip dan memecah run di atas 255", () => {
  const text = `${"A".repeat(600)}BB${"🐉".repeat(3)}`;
  const runs = rleEncode(text);
  assert.equal(rleDecode(runs), text);
  assert.ok(runs.every((r) => r.count <= 255));
  assert.deepEqual(runs.slice(0, 3).map((r) => r.count), [255, 255, 90]);
  assert.equal(runs.bits, runs.length * 16);
});

test("RLE teks bergantian tidak menghemat, run panjang menghemat besar", () => {
  assert.ok(rleEncode("abababab").bits > "abababab".length * 8);
  assert.ok(rleEncode("A".repeat(100)).bits < 100 * 8);
  assert.throws(() => rleDecode([{ char: "a", count: 0 }]), /tidak valid/);
});

test("LZ77 roundtrip termasuk overlap copy aaaaaa", () => {
  for (const text of ["aaaaaa", "abababababab", PRESETS[2].text, "🐉🔥🐉🔥🐉🔥🐉", "x"]) {
    assert.equal(lz77Decode(lz77Encode(text)), text);
  }
  const tokens = lz77Encode("aaaaaa");
  assert.equal(tokens[0].offset, 0);
  assert.ok(tokens.some((t) => t.offset === 1 && t.length >= 4));
});

test("LZ77 menghormati ukuran jendela dan lookahead", () => {
  const text = pseudoRandomText(7, 400, "abcd");
  const tokens = lz77Encode(text, 16, 7);
  assert.ok(tokens.every((t) => t.offset <= 16 && t.length <= 7));
  assert.equal(lz77Decode(tokens), text);
  assert.throws(() => lz77Decode([{ offset: 5, length: 2, nextChar: "a" }]), /di luar jendela/);
});

test("compareAlgorithms memilih pemenang berdasarkan total bit", () => {
  const runText = "A".repeat(80) + "B".repeat(80);
  assert.equal(compareAlgorithms(runText).winner.name, "RLE");
  const logText = PRESETS.find((p) => p.id === "log").text;
  assert.equal(compareAlgorithms(logText).winner.name, "LZ77");
  const comparison = compareAlgorithms(PRESETS[0].text);
  assert.equal(comparison.results.length, 3);
  for (const result of comparison.results) {
    assert.ok(result.totalBits >= result.bits);
  }
});

test("analyzeText gabungan: roundtrip semua algoritma + insight", () => {
  const analysis = analyzeText(PRESETS[0].text);
  assert.equal(analysis.roundtripOk, true);
  assert.equal(analysis.rle.decoded, analysis.text);
  assert.equal(analysis.lz77.decoded, analysis.text);
  assert.equal(analysis.codesArray.length, analysis.uniqueCount);
  assert.ok(analysis.insights.length >= 2);
  assert.equal(
    analysis.codesArray.reduce((sum, r) => sum + r.contributionBits, 0),
    analysis.stats.huffmanBits,
  );
});

test("CSV tabel kode roundtrip dengan koma, kutip, dan newline", () => {
  const rows = [
    { char: ",", count: 3, prob: 0.3, code: "0" },
    { char: '"', count: 2, prob: 0.2, code: "10" },
    { char: "\n", count: 1, prob: 0.1, code: "110" },
    { char: "🐉", count: 4, prob: 0.4, code: "111" },
  ];
  assert.deepEqual(parseCodeTableCSV(codeTableToCSV(rows)), rows);
  assert.throws(() => parseCodeTableCSV("a,b\n1,2"), /Header CSV/);
});

test("serialisasi eksperimen JSON roundtrip dan menolak berkas asing", () => {
  const exp = { name: "Uji", text: "halo 🐉", winner: "Huffman" };
  assert.deepEqual(deserializeExperiment(serializeExperiment(exp)), exp);
  assert.throws(() => deserializeExperiment("bukan json"), /bukan JSON/);
  assert.throws(() => deserializeExperiment('{"app":"lain"}'), /field text hilang/);
});

test("validateText menangani kosong, kepanjangan, dan teks pendek", () => {
  assert.equal(validateText("").ok, false);
  assert.equal(validateText("a".repeat(20001)).ok, false);
  assert.equal(validateText("teks yang cukup panjang").ok, true);
  assert.ok(validateText("ab").warnings.length > 0);
});

test("preset pseudo-acak deterministik", () => {
  assert.equal(pseudoRandomText(42, 50), pseudoRandomText(42, 50));
  assert.notEqual(pseudoRandomText(42, 50), pseudoRandomText(43, 50));
  assert.equal(PRESETS.length, 7);
  for (const preset of PRESETS) {
    assert.equal(analyzeText(preset.text).roundtripOk, true, preset.id);
  }
});

test("SVG pohon dan grafik perbandingan ter-render sebagai string", () => {
  const { root } = codesFor("banana bandana");
  const svg = huffmanTreeSVG(root, { highlightIds: new Set([root.id]) });
  assert.ok(svg.startsWith("<svg"));
  assert.ok(svg.includes(">0</text>") && svg.includes(">1</text>"));
  assert.ok(huffmanTreeSVG(null).includes("Belum ada pohon"));
  const layout = layoutTree(root);
  assert.equal(layout.leafCount, frequencyTable("banana bandana").length);
  const chart = comparisonChartSVG(compareAlgorithms(PRESETS[0].text));
  assert.ok(chart.includes("Huffman") && chart.includes("LZ77") && chart.includes("★"));
});
