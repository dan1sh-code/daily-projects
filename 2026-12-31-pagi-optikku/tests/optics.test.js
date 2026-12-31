import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATERIALS, imaging, lensMaker, contactPower, twoLensSystem, principalRays,
  sweepImageDistance, refract, criticalAngle, prismDeviation, prismMinDeviation,
  refractiveIndexFromMinDeviation, cauchyIndex, prismSpectrum, doubleSlit,
  doubleSlitIntensity, fringePattern, diffractionGrating, validateExperiment,
  searchExperiments, summarizeExperiments, experimentsToCSV,
  parseExperimentsJSON, PRESETS, OptikError,
} from '../js/optics.js';

const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
// Jarak titik ke garis lewat p-q (untuk membuktikan sinar melewati ujung bayangan).
function distToLine(pt, p, q) {
  const num = Math.abs((q.y - p.y) * pt.x - (q.x - p.x) * pt.y + q.x * p.y - q.y * p.x);
  return num / Math.hypot(q.y - p.y, q.x - p.x);
}

test('data bahan: indeks bias baku dan unik', () => {
  assert.ok(MATERIALS.length >= 10);
  assert.equal(new Set(MATERIALS.map((m) => m.id)).size, MATERIALS.length);
  assert.equal(MATERIALS.find((m) => m.id === 'air').n, 1.333);
  assert.equal(MATERIALS.find((m) => m.id === 'intan').n, 2.42);
});

test('lensa cembung ruang III: nyata terbalik diperkecil, nilai eksak', () => {
  const r = imaging({ focalLength: 10, objectDistance: 30, objectHeight: 6 });
  assert.ok(near(r.imageDistance, 15));
  assert.ok(near(r.magnification, -0.5));
  assert.ok(near(r.imageHeight, -3));
  assert.equal(r.nature.label, 'Nyata, terbalik, diperkecil');
  assert.ok(r.region.includes('ruang III'));
  assert.ok(near(r.powerDioptre, 10));
});

test('benda di 2F: bayangan sama besar di 2F (simetri)', () => {
  const r = imaging({ focalLength: 12, objectDistance: 24, objectHeight: 5 });
  assert.ok(near(r.imageDistance, 24));
  assert.ok(near(r.magnification, -1));
  assert.equal(r.nature.size, 'sama besar');
});

test('lup: benda di ruang I -> maya tegak diperbesar', () => {
  const r = imaging({ focalLength: 10, objectDistance: 6, objectHeight: 2 });
  assert.ok(near(r.imageDistance, -15));
  assert.ok(near(r.magnification, 2.5));
  assert.equal(r.nature.label, 'Maya, tegak, diperbesar');
});

test('benda tepat di F: bayangan di tak hingga, bukan NaN', () => {
  const r = imaging({ focalLength: 10, objectDistance: 10, objectHeight: 2 });
  assert.equal(r.atFocalPoint, true);
  assert.equal(r.imageDistance, Infinity);
});

test('elemen divergen selalu maya tegak diperkecil untuk semua s', () => {
  for (const s of [1, 5, 20, 100, 1000]) {
    const r = imaging({ focalLength: -20, objectDistance: s, objectHeight: 4 });
    assert.ok(r.imageDistance < 0 && r.magnification > 0 && r.magnification < 1, `s=${s}`);
    assert.ok(Math.abs(r.imageDistance) < 20, 'bayangan di dalam |f|');
  }
});

test('persamaan lensa konsisten: 1/f = 1/s + 1/s′ untuk sapuan acak ber-seed', () => {
  let seed = 42;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 200; i++) {
    const f = (rand() * 50 + 2) * (rand() > 0.5 ? 1 : -1);
    const s = rand() * 200 + 0.5;
    if (Math.abs(s - f) < 0.01) continue;
    const r = imaging({ focalLength: f, objectDistance: s, objectHeight: 3 });
    assert.ok(near(1 / f, 1 / s + 1 / r.imageDistance, 1e-9));
    assert.ok(near(r.magnification, -r.imageDistance / s, 1e-9));
  }
});

test('input tidak valid ditolak', () => {
  assert.throws(() => imaging({ focalLength: 0, objectDistance: 10 }), OptikError);
  assert.throws(() => imaging({ focalLength: 10, objectDistance: -5 }), OptikError);
  assert.throws(() => imaging({ focalLength: 10, objectDistance: NaN }), OptikError);
});

test('pembuat lensa: bikonveks simetris R=±20 n=1,5 -> f=20 cm', () => {
  const r = lensMaker({ refractiveIndex: 1.5, radius1: 20, radius2: -20 });
  assert.ok(near(r.focalLength, 20));
  assert.ok(near(r.powerDioptre, 5));
  const plano = lensMaker({ refractiveIndex: 1.5, radius1: Infinity, radius2: -10 });
  assert.ok(near(plano.focalLength, 20));
  const flat = lensMaker({ refractiveIndex: 1.5, radius1: Infinity, radius2: Infinity });
  assert.equal(flat.focalLength, Infinity);
});

test('daya lensa bersentuhan menjumlah dalam dioptri', () => {
  const r = contactPower([20, -50]); // +5 D dan -2 D
  assert.ok(near(r.powerDioptre, 3));
  assert.ok(near(r.focalLength, 100 / 3));
});

test('dua lensa: mikroskop majemuk perbesaran total = m1·m2', () => {
  const r = twoLensSystem({ f1: 1, f2: 2.5, separation: 16, objectDistance: 1.1, objectHeight: 0.1 });
  assert.ok(near(r.first.imageDistance, 11)); // 1/(1 - 1/1.1) = 11
  assert.ok(near(r.objectDistance2, 5));
  assert.ok(near(r.imageDistance, 5)); // 1/(0.4 - 0.2) = 5
  assert.ok(near(r.totalMagnification, -10 * -1));
  assert.equal(r.virtualObject, false);
});

test('dua lensa: benda maya bagi lensa 2 ditangani, bukan ditolak', () => {
  // Bayangan lensa 1 di s1'=15 cm, lensa 2 hanya 12 cm jauhnya.
  const r = twoLensSystem({ f1: 10, f2: 5, separation: 12, objectDistance: 30, objectHeight: 2 });
  assert.ok(near(r.objectDistance2, -3));
  assert.equal(r.virtualObject, true);
  assert.ok(near(1 / 5, 1 / r.objectDistance2 + 1 / r.imageDistance, 1e-9));
});

test('diagram sinar lensa: ketiga sinar utama bertemu di ujung bayangan', () => {
  for (const [f, s] of [[10, 30], [10, 15], [-20, 50], [10, 6]]) {
    const d = principalRays({ element: 'lens', focalLength: f, objectDistance: s, objectHeight: 6 });
    for (const ray of d.rays) {
      // Sinar nyata atau perpanjangan mayanya harus melewati ujung bayangan.
      const seg = d.result.nature.real ? ray.solid : (ray.dashed.length ? ray.dashed : ray.solid);
      const dist = Math.min(...seg.slice(0, -1).map((p, i) => distToLine(d.imageTip, p, seg[i + 1])));
      assert.ok(dist < 1e-6, `f=${f} s=${s} sinar ${ray.name} meleset ${dist}`);
    }
  }
});

test('diagram sinar cermin cekung: sinar sejajar & fokus bertemu di bayangan', () => {
  const d = principalRays({ element: 'mirror', focalLength: 15, objectDistance: 45, objectHeight: 6 });
  assert.ok(near(d.result.imageDistance, 22.5));
  assert.ok(near(d.imageTip.x, -22.5)); // bayangan nyata di depan cermin
  for (const ray of d.rays.filter((r) => r.name !== 'vertex')) {
    const dist = Math.min(...ray.solid.slice(0, -1).map((p, i) => distToLine(d.imageTip, p, ray.solid[i + 1])));
    assert.ok(dist < 1e-6, `sinar ${ray.name} meleset ${dist}`);
  }
});

test('sapuan s′(s): asimtot di s=f ditandai null, cabang benar tanda', () => {
  const pts = sweepImageDistance(10, 2, 40, 76);
  assert.ok(pts.some((p) => p.imageDistance === null));
  assert.ok(pts.filter((p) => p.s < 9).every((p) => p.imageDistance == null || p.imageDistance < 0));
  assert.ok(pts.filter((p) => p.s > 11).every((p) => p.imageDistance > 0));
});

test('Snell air->udara 45° dan sudut kritis 48,6°', () => {
  const r = refract({ n1: 1.333, n2: 1.0, incidenceDeg: 45 });
  assert.equal(r.totalInternalReflection, false);
  assert.ok(near(r.refractionDeg, 70.5, 0.2));
  assert.ok(near(r.criticalAngleDeg, 48.6, 0.1));
  assert.ok(near(criticalAngle(1.333, 1.0), 48.6, 0.1));
  assert.equal(criticalAngle(1.0, 1.333), null);
});

test('pantulan total di atas sudut kritis; Fresnel di sudut normal', () => {
  const tir = refract({ n1: 1.333, n2: 1.0, incidenceDeg: 60 });
  assert.equal(tir.totalInternalReflection, true);
  assert.equal(tir.reflectance, 1);
  // Udara -> kaca n=1,5 tegak lurus: R = ((1-1,5)/(1+1,5))² = 4%.
  const normal = refract({ n1: 1.0, n2: 1.5, incidenceDeg: 0 });
  assert.ok(near(normal.reflectance, 0.04, 1e-9));
  assert.ok(near(normal.brewsterDeg, 56.31, 0.01));
});

test('prisma 60° n=1,5: deviasi minimum 37,18° dan inversnya konsisten', () => {
  const min = prismMinDeviation({ apexDeg: 60, refractiveIndex: 1.5 });
  assert.ok(near(min.deviationDeg, 37.18, 0.01));
  const atMin = prismDeviation({ apexDeg: 60, refractiveIndex: 1.5, incidenceDeg: min.incidenceDeg });
  assert.ok(atMin.exits && near(atMin.deviationDeg, min.deviationDeg, 1e-6));
  assert.ok(near(refractiveIndexFromMinDeviation({ apexDeg: 60, minDeviationDeg: min.deviationDeg }), 1.5, 1e-9));
  // Deviasi membesar menjauhi sudut deviasi minimum.
  const off = prismDeviation({ apexDeg: 60, refractiveIndex: 1.5, incidenceDeg: 70 });
  assert.ok(off.deviationDeg > min.deviationDeg);
});

test('prisma: pantulan total di permukaan kedua terdeteksi', () => {
  const d = prismDeviation({ apexDeg: 60, refractiveIndex: 1.62, incidenceDeg: 25 });
  assert.equal(d.exits, false);
});

test('dispersi Cauchy: n ungu > n merah, spektrum terurut', () => {
  assert.ok(cauchyIndex(405) > cauchyIndex(650));
  assert.ok(near(cauchyIndex(589), 1.5168, 0.001));
  const { rows, spreadDeg } = prismSpectrum({ apexDeg: 60, incidenceDeg: 50 });
  const devs = rows.map((r) => r.deviationDeg);
  assert.ok(devs.every((v) => v != null));
  assert.ok(devs[devs.length - 1] > devs[0], 'ungu paling dibelokkan');
  assert.ok(spreadDeg > 0.5 && spreadDeg < 3);
});

test('celah ganda: Δy = λL/d eksak dan posisi orde simetris', () => {
  const r = doubleSlit({ wavelengthNm: 550, slitSeparationMm: 0.25, slitWidthMm: 0.04, screenDistanceM: 1 });
  assert.ok(near(r.fringeSpacingMm, 2.2, 1e-9));
  assert.ok(near(r.fringes.find((f) => f.order === 3).positionCm, 0.66, 1e-9));
  assert.ok(near(r.firstMinimumCm, 1.375, 1e-9)); // λL/a
});

test('intensitas celah ganda: maksimum pusat 1, nol di setengah orde', () => {
  const base = { wavelengthNm: 550, slitSeparationMm: 0.25, slitWidthMm: 0 };
  assert.ok(near(doubleSlitIntensity({ ...base, angleDeg: 0 }), 1));
  // sinθ = λ/(2d) -> beda lintasan λ/2 -> gelap total.
  const darkDeg = Math.asin(550e-9 / (2 * 0.25e-3)) * 180 / Math.PI;
  assert.ok(doubleSlitIntensity({ ...base, angleDeg: darkDeg }) < 1e-12);
  const pattern = fringePattern({ ...base, slitWidthMm: 0.04, screenDistanceM: 1, halfWidthCm: 2, samples: 401 });
  const center = pattern[200];
  assert.ok(near(center.yCm, 0) && near(center.intensity, 1));
  assert.ok(pattern.every((p) => p.intensity >= 0 && p.intensity <= 1 + 1e-12));
});

test('kisi 600 garis/mm λ=550nm: orde maks 3, sudut orde 1 benar', () => {
  const g = diffractionGrating({ wavelengthNm: 550, linesPerMm: 600 });
  assert.equal(g.maxOrder, 3);
  assert.ok(near(g.orders[1].angleDeg, 19.27, 0.01));
  assert.ok(near(g.spacingUm, 1.6667, 0.001));
});

test('koleksi: validasi, cari multi-token, filter, ringkasan', () => {
  const list = [
    validateExperiment({ name: 'Lup meja', type: 'lensa', params: { focalLength: 10 }, summary: 'maya diperbesar' }),
    validateExperiment({ name: 'Spion motor', type: 'cermin', params: { focalLength: -20 }, summary: 'maya diperkecil' }),
    validateExperiment({ name: 'Prisma lab', type: 'prisma', params: { apexDeg: 60 }, summary: 'spektrum' }),
  ];
  assert.equal(searchExperiments(list, { query: 'maya diperbesar' }).length, 1);
  assert.equal(searchExperiments(list, { type: 'cermin' })[0].name, 'Spion motor');
  const s = summarizeExperiments(list);
  assert.equal(s.total, 3);
  assert.equal(s.byType.lensa, 1);
  assert.throws(() => validateExperiment({ name: 'x', type: 'sihir', params: {} }), OptikError);
  assert.throws(() => validateExperiment({ name: 'x', type: 'lensa', params: { f: 'abc' } }), OptikError);
});

test('ekspor CSV mengutip koma; impor JSON round-trip & menolak rusak', () => {
  const list = [validateExperiment({
    name: 'Uji, koma', type: 'lensa', params: { focalLength: 10, objectDistance: 30 }, summary: 'nyata',
  })];
  const csv = experimentsToCSV(list);
  assert.ok(csv.startsWith('nama,tipe,parameter,ringkasan,dibuat'));
  assert.ok(csv.includes('"Uji, koma"'));
  const back = parseExperimentsJSON(JSON.stringify(list));
  assert.equal(back[0].name, 'Uji, koma');
  assert.throws(() => parseExperimentsJSON('{bukan json'), OptikError);
  assert.throws(() => parseExperimentsJSON('[{"name":"x"}]'), /Entri ke-1/);
});

test('semua preset valid dan bisa dihitung', () => {
  assert.ok(PRESETS.length >= 8);
  for (const p of PRESETS) {
    if (p.type === 'kombinasi') assert.ok(Number.isFinite(twoLensSystem(p.params).totalMagnification), p.id);
    else assert.ok(!imaging(p.params).atFocalPoint, p.id);
  }
});
