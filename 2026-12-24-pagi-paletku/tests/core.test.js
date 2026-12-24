'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../js/core.js');

function approx(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message || 'nilai'}: ${actual} tidak dalam ±${tolerance} dari ${expected}`
  );
}

test('hexToRgb membaca #rgb, #rrggbb, dan tanpa pagar', () => {
  assert.deepEqual(core.hexToRgb('#F00'), { r: 255, g: 0, b: 0 });
  assert.deepEqual(core.hexToRgb('#1d3557'), { r: 29, g: 53, b: 87 });
  assert.deepEqual(core.hexToRgb('00B4D8'), { r: 0, g: 180, b: 216 });
  assert.equal(core.hexToRgb('#GGGGGG'), null);
  assert.equal(core.hexToRgb('#12345'), null);
  assert.equal(core.hexToRgb(42), null);
});

test('rgbToHex men-clamp kanal dan selalu #RRGGBB kapital', () => {
  assert.equal(core.rgbToHex(255, 0, 0), '#FF0000');
  assert.equal(core.rgbToHex({ r: 300, g: -5, b: 128 }), '#FF0080');
  assert.equal(core.normalizeHex('#abc'), '#AABBCC');
  assert.equal(core.normalizeHex('bukan warna'), null);
});

test('RGB <-> HSL round-trip warna jenuh dan abu-abu', () => {
  const hsl = core.rgbToHsl({ r: 230, g: 57, b: 70 });
  approx(hsl.h, 355, 1, 'hue merah');
  approx(hsl.s, 78, 2, 'saturation');
  approx(hsl.l, 56, 2, 'lightness');
  assert.equal(core.hslToHex(hsl), '#E63946');
  assert.deepEqual(core.rgbToHsl(128, 128, 128), { h: 0, s: 0, l: 50.2 });
  assert.equal(core.hslToHex(120, 100, 25), '#008000');
  assert.equal(core.hslToHex(-120, 100, 50), '#0000FF');
});

test('parseColor menerima hex, rgb(), rgba(), hsl() dan objek', () => {
  assert.equal(core.parseColor('#0f0').hex, '#00FF00');
  assert.equal(core.parseColor('rgb(0, 119, 182)').hex, '#0077B6');
  assert.equal(core.parseColor('rgba(0, 119, 182, 0.5)').hex, '#0077B6');
  assert.equal(core.parseColor('hsl(240, 100%, 50%)').hex, '#0000FF');
  assert.equal(core.parseColor({ h: 0, s: 100, l: 50 }).hex, '#FF0000');
  assert.equal(core.parseColor('rgb(999, 0, 0)'), null);
  assert.equal(core.parseColor('merah'), null);
  assert.equal(core.parseColor(null), null);
});

test('format string hex/rgb/hsl konsisten', () => {
  assert.equal(core.formatHex('rgb(29,53,87)'), '#1D3557');
  assert.equal(core.formatRgb('#1D3557'), 'rgb(29, 53, 87)');
  assert.equal(core.formatHsl('#FF0000'), 'hsl(0, 100%, 50%)');
  assert.equal(core.formatHex('xyz'), null);
});

test('XYZ & CIELAB D65: putih ~ (100,0,0), hitam (0,0,0)', () => {
  const white = core.rgbToLab(255, 255, 255);
  approx(white.l, 100, 0.1, 'L putih');
  approx(white.a, 0, 0.1, 'a putih');
  approx(white.b, 0, 0.1, 'b putih');
  assert.deepEqual(core.rgbToLab(0, 0, 0), { l: 0, a: 0, b: 0 });
  const red = core.hexToLab('#FF0000');
  approx(red.l, 53.24, 0.2, 'L merah');
  approx(red.a, 80.09, 0.3, 'a merah');
  approx(red.b, 67.2, 0.3, 'b merah');
  assert.equal(core.hexToLab('nope'), null);
});

test('luminansi relatif WCAG: hitam 0, putih 1, monoton terhadap abu', () => {
  assert.equal(core.relativeLuminance('#000000'), 0);
  approx(core.relativeLuminance('#FFFFFF'), 1, 1e-9, 'luminansi putih');
  assert.ok(core.relativeLuminance('#777777') < core.relativeLuminance('#AAAAAA'));
  assert.equal(core.relativeLuminance('invalid'), null);
});

test('rasio kontras: hitam-putih 21, identik 1, simetris', () => {
  approx(core.contrastRatio('#000000', '#FFFFFF'), 21, 0.01, 'kontras maks');
  assert.equal(core.contrastRatio('#123456', '#123456'), 1);
  assert.equal(
    core.contrastRatio('#1D3557', '#F1FAEE'),
    core.contrastRatio('#F1FAEE', '#1D3557')
  );
  // #767676 di atas putih adalah contoh klasik lolos AA normal (4.54).
  approx(core.contrastRatio('#767676', '#FFFFFF'), 4.54, 0.02, 'abu AA');
});

test('contrastGrade memetakan ambang AA/AAA normal & besar', () => {
  assert.equal(core.contrastGrade(21).label, 'AAA');
  assert.deepEqual(
    (({ aaNormal, aaLarge, aaaNormal, aaaLarge }) =>
      ({ aaNormal, aaLarge, aaaNormal, aaaLarge }))(core.contrastGrade(4.5)),
    { aaNormal: true, aaLarge: true, aaaNormal: false, aaaLarge: true }
  );
  assert.equal(core.contrastGrade(3.2).label, 'AA Besar');
  assert.equal(core.contrastGrade(2.9).label, 'Gagal');
  assert.equal(core.contrastGrade('x'), null);
});

test('bestTextColor memilih hitam/putih berkontras tertinggi', () => {
  assert.equal(core.bestTextColor('#FFFFFF'), '#000000');
  assert.equal(core.bestTextColor('#000000'), '#FFFFFF');
  assert.equal(core.bestTextColor('#E9C46A'), '#000000');
});

test('Delta E CIE76: identik 0, hitam-putih 100', () => {
  assert.equal(core.deltaE76('#336699', '#336699'), 0);
  approx(core.deltaE76('#000000', '#FFFFFF'), 100, 0.1, 'ΔE76 B-W');
  assert.ok(core.deltaE76('#FF0000', '#00FF00') > 100);
});

test('Delta E CIEDE2000 cocok dengan pasangan uji Sharma et al.', () => {
  // Pasangan referensi #1 dari Sharma, Wu & Dalal (2005): ΔE00 = 2.0425.
  const lab1 = { l: 50, a: 2.6772, b: -79.7751 };
  const lab2 = { l: 50, a: 0, b: -82.7485 };
  approx(core.deltaE2000(lab1, lab2), 2.0425, 0.001, 'Sharma #1');
  assert.equal(core.deltaE2000('#123456', '#123456'), 0);
  approx(core.deltaE2000('#000000', '#FFFFFF'), 100, 0.1, 'ΔE00 B-W');
});

test('semua harmony menghasilkan 5 hex valid yang berbeda', () => {
  assert.equal(core.HARMONY_TYPES.length, 6);
  for (const type of core.HARMONY_TYPES) {
    const palette = core.generateHarmony('#E63946', type);
    assert.equal(palette.length, 5, type);
    palette.forEach((hex) => assert.ok(core.isValidHex(hex), `${type} ${hex}`));
    assert.equal(new Set(palette).size, 5, `${type} harus 5 warna berbeda`);
  }
  assert.equal(core.generateHarmony('#E63946', 'tidak-ada'), null);
  assert.equal(core.generateHarmony('bukan', 'triadic'), null);
});

test('harmony menjaga hubungan hue (komplementer & monokromatik)', () => {
  const comp = core.generateHarmony('#FF0000', 'complementary');
  approx(core.hexToHsl(comp[1]).h, 180, 2, 'lawan merah = cyan');
  const mono = core.generateHarmony('#0077B6', 'monochromatic');
  const baseHue = core.hexToHsl('#0077B6').h;
  mono.forEach((hex) => approx(core.hexToHsl(hex).h, baseHue, 2, 'hue mono'));
  const lightness = mono.map((hex) => core.hexToHsl(hex).l);
  assert.ok(lightness[0] > lightness[4], 'mono dari terang ke gelap');
  const triadic = core.generateHarmony('#FF0000', 'triadic');
  approx(core.hexToHsl(triadic[1]).h, 120, 2, 'triadik +120');
  approx(core.hexToHsl(triadic[2]).h, 240, 2, 'triadik +240');
});

test('simulasi buta warna: achromatopsia jadi abu, merah berubah di protanopia', () => {
  const gray = core.simulateColorBlindness('#E63946', 'achromatopsia');
  const rgb = core.hexToRgb(gray);
  assert.equal(rgb.r, rgb.g);
  assert.equal(rgb.g, rgb.b);
  assert.notEqual(core.simulateColorBlindness('#FF0000', 'protanopia'), '#FF0000');
  assert.equal(core.simulateColorBlindness('#FFFFFF', 'deuteranopia'), '#FFFFFF');
  assert.equal(core.simulateColorBlindness('#000000', 'tritanopia'), '#000000');
  assert.equal(core.simulateColorBlindness('#FF0000', 'tidak-ada'), null);
  assert.equal(core.simulatePalette(['#FF0000', '#00FF00'], 'deuteranopia').length, 2);
  assert.equal(core.COLOR_BLIND_TYPES.length, 4);
});

test('fixContrast menggelapkan teks sampai target, hue dipertahankan', () => {
  const fixed = core.fixContrast('#E9C46A', '#FFFFFF', 4.5);
  assert.ok(fixed, 'harus ketemu');
  assert.ok(fixed.ratio >= 4.5, `rasio ${fixed.ratio}`);
  assert.ok(core.contrastRatio(fixed.hex, '#FFFFFF') >= 4.5);
  approx(core.hexToHsl(fixed.hex).h, core.hexToHsl('#E9C46A').h, 3, 'hue tetap');
  assert.equal(fixed.changed, true);
});

test('fixContrast: sudah lolos tidak diubah, mustahil mengembalikan null', () => {
  const ok = core.fixContrast('#000000', '#FFFFFF', 7);
  assert.equal(ok.hex, '#000000');
  assert.equal(ok.changed, false);
  // Di atas abu menengah, hitam (~4.7) & putih (~4.5) tidak mencapai 7.
  assert.equal(core.fixContrast('#FF0000', '#777777', 7), null);
  assert.equal(core.fixContrast('x', '#FFFFFF', 4.5), null);
});

test('scorePalette memberi skor tinggi untuk palet kontras & beragam', () => {
  const good = core.scorePalette(['#000000', '#FFFFFF', '#E63946', '#1D3557', '#E9C46A']);
  assert.ok(good.score >= 60, `skor ${good.score}`);
  assert.equal(good.totalPairs, 10);
  assert.ok(good.aaPassPairs >= 4);
  assert.ok(good.insights.length >= 2);
  const bad = core.scorePalette(['#888888', '#8A8A8A', '#858585']);
  assert.ok(bad.score < good.score);
  assert.ok(bad.minDeltaE < 8);
  assert.equal(core.scorePalette(['#FF0000']).score, 0);
  assert.equal(core.scorePalette([]).totalPairs, 0);
});

test('validatePalette menormalisasi nama, warna, dan tag', () => {
  const result = core.validatePalette({
    name: '  Palet   Uji ',
    colors: ['#abc', '#112233'],
    tags: 'Brand, hangat, brand, Landing Page'
  });
  assert.equal(result.valid, true);
  assert.equal(result.palette.name, 'Palet Uji');
  assert.deepEqual(result.palette.colors, ['#AABBCC', '#112233']);
  assert.deepEqual(result.palette.tags, ['brand', 'hangat', 'landing-page']);
  assert.ok(result.palette.id);
  assert.ok(result.palette.createdAt);
});

test('validatePalette menolak nama pendek, warna kurang/lebih/duplikat/rusak', () => {
  assert.equal(core.validatePalette({ name: 'A', colors: ['#000', '#FFF'] }).valid, false);
  assert.equal(core.validatePalette({ name: 'Satu', colors: ['#000'] }).valid, false);
  const nine = Array.from({ length: 9 }, (_, i) => `#00000${i}`);
  assert.equal(core.validatePalette({ name: 'Sembilan', colors: nine }).valid, false);
  const dup = core.validatePalette({ name: 'Duplikat', colors: ['#FF0000', '#f00'] });
  assert.equal(dup.valid, false);
  assert.match(dup.errors.join(' '), /duplikat/i);
  const broken = core.validatePalette({ name: 'Rusak', colors: ['#FF0000', 'hijau'] });
  assert.equal(broken.valid, false);
  assert.equal(core.validatePalette(null).valid, false);
});

test('searchPalettes mencari teks multi-kata dan filter tag', () => {
  const samples = core.samplePalettes();
  assert.equal(core.searchPalettes(samples, { query: 'senja' }).length, 1);
  assert.equal(core.searchPalettes(samples, { query: '#0077B6' }).length, 1);
  assert.ok(core.searchPalettes(samples, { tag: 'gelap' }).length >= 2);
  assert.equal(core.searchPalettes(samples, { query: 'tidak-ada-sama-sekali' }).length, 0);
  assert.equal(core.searchPalettes(samples, {}).length, samples.length);
  assert.ok(core.collectTags(samples).includes('hangat'));
});

test('sortPalettes mengurutkan nama, terbaru, dan skor tanpa mengubah asli', () => {
  const samples = core.samplePalettes();
  const byName = core.sortPalettes(samples, 'nama');
  assert.equal(byName[0].name, 'Hutan Hujan');
  const byNewest = core.sortPalettes(samples, 'terbaru');
  assert.equal(byNewest[0].name, 'Kertas & Kopi');
  const byScore = core.sortPalettes(samples, 'skor');
  const scores = byScore.map((p) => core.scorePalette(p.colors).score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.equal(samples[0].name, 'Senja Nusantara', 'array asli tidak berubah');
});

test('ekspor CSS variables dan Tailwind memuat semua warna', () => {
  const palette = core.samplePalettes()[0];
  const css = core.exportCssVariables(palette);
  assert.match(css, /:root \{/);
  assert.match(css, /--senja-nusantara-1: #1D3557;/);
  assert.match(css, /--senja-nusantara-5: #F1FAEE;/);
  const tailwind = core.exportTailwind(palette);
  assert.match(tailwind, /"senja-nusantara"/);
  assert.match(tailwind, /'100': '#1D3557'/);
  assert.match(tailwind, /'500': '#F1FAEE'/);
  assert.equal(core.exportCssVariables({ name: 'X', colors: [] }), null);
});

test('ekspor-impor JSON round-trip; data rusak ditolak dengan pesan', () => {
  const samples = core.samplePalettes();
  const json = core.exportJson(samples);
  const imported = core.importJson(json);
  assert.equal(imported.valid, true);
  assert.equal(imported.palettes.length, 6);
  assert.deepEqual(imported.palettes[0].colors, samples[0].colors);

  const single = core.importJson(JSON.stringify(samples[1]));
  assert.equal(single.valid, true);
  assert.equal(single.palettes.length, 1);

  assert.equal(core.importJson('{bukan json').valid, false);
  const damaged = core.importJson(JSON.stringify({
    palettes: [{ name: 'Bagus', colors: ['#000000', '#FFFFFF'] },
               { name: 'Rusak', colors: ['#000000', 'ungu'] }]
  }));
  assert.equal(damaged.valid, false);
  assert.equal(damaged.palettes.length, 0, 'seluruh berkas ditolak');
  assert.match(damaged.errors.join(' '), /Palet ke-2/);
  assert.equal(core.importJson('{"foo":1}').valid, false);
});

test('ekspor CSV: header + satu baris per warna dengan kanal RGB', () => {
  const csv = core.exportCsv(core.samplePalettes()[2]);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 6);
  assert.match(lines[0], /^palette,tags,color_index,hex,r,g,b,h,s,l,luminance$/);
  assert.match(lines[1], /Laut Banda/);
  assert.match(lines[1], /#03045E,3,4,94/);
  const all = core.exportCsv(core.samplePalettes());
  assert.equal(all.trim().split('\n').length, 1 + 30);
});

test('samplePalettes: 6 palet valid bernama Indonesia dengan tag', () => {
  const samples = core.samplePalettes();
  assert.equal(samples.length, 6);
  samples.forEach((palette) => {
    assert.equal(core.validatePalette(palette).valid, true, palette.name);
    assert.ok(palette.tags.length >= 2);
    assert.ok(palette.colors.length >= 5);
  });
  assert.equal(new Set(samples.map((p) => p.id)).size, 6);
});

test('pairStats menghitung semua pasangan unik', () => {
  const pairs = core.pairStats(['#000000', '#FFFFFF', '#FF0000']);
  assert.equal(pairs.length, 3);
  const bw = pairs.find((p) => p.a === '#000000' && p.b === '#FFFFFF');
  approx(bw.ratio, 21, 0.01, 'rasio pasangan');
  assert.ok(bw.deltaE > 99);
});
