// Inti optika OptikKu — murni, tanpa DOM, diuji unit test.
// Konvensi tanda (paraksial, cahaya datang dari kiri):
//   s  > 0 : benda nyata di depan elemen (kiri lensa / depan cermin)
//   s' > 0 : bayangan nyata (kanan lensa / depan cermin), s' < 0 maya
//   f  > 0 : lensa cembung / cermin cekung (konvergen)
//   f  < 0 : lensa cekung / cermin cembung (divergen)
//   m  = -s'/s  (negatif = terbalik)
// Persamaan: 1/f = 1/s + 1/s'.

export class OptikError extends Error {}

const DEG = Math.PI / 180;
export const toRad = (d) => d * DEG;
export const toDeg = (r) => r / DEG;

function finite(name, v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new OptikError(`${name} harus angka berhingga.`);
  return v;
}
function positive(name, v) {
  finite(name, v);
  if (v <= 0) throw new OptikError(`${name} harus lebih besar dari nol.`);
  return v;
}

/* ---------- Bahan & indeks bias ---------- */

// Indeks bias pada garis-d natrium (589 nm), nilai baku tabel fisika.
export const MATERIALS = [
  { id: 'vakum', name: 'Vakum', n: 1.0 },
  { id: 'udara', name: 'Udara', n: 1.0003 },
  { id: 'es', name: 'Es', n: 1.31 },
  { id: 'air', name: 'Air', n: 1.333 },
  { id: 'etanol', name: 'Etanol', n: 1.361 },
  { id: 'minyak', name: 'Minyak zaitun', n: 1.47 },
  { id: 'akrilik', name: 'Akrilik (PMMA)', n: 1.49 },
  { id: 'kaca-crown', name: 'Kaca crown', n: 1.52 },
  { id: 'kuarsa', name: 'Kuarsa lebur', n: 1.46 },
  { id: 'kaca-flint', name: 'Kaca flint', n: 1.62 },
  { id: 'safir', name: 'Safir', n: 1.77 },
  { id: 'intan', name: 'Intan', n: 2.42 },
];
export const materialById = (id) => MATERIALS.find((m) => m.id === id) || null;

/* ---------- Pembentukan bayangan lensa tipis & cermin sferis ---------- */

export function imaging({ focalLength, objectDistance, objectHeight = 1 }) {
  finite('Jarak fokus', focalLength);
  if (focalLength === 0) throw new OptikError('Jarak fokus tidak boleh nol.');
  positive('Jarak benda', objectDistance);
  finite('Tinggi benda', objectHeight);
  if (objectHeight === 0) throw new OptikError('Tinggi benda tidak boleh nol.');
  const f = focalLength, s = objectDistance, h = objectHeight;
  const denom = 1 / f - 1 / s;
  // Benda tepat di titik fokus elemen konvergen: bayangan di tak hingga.
  const atFocalPoint = Math.abs(denom) < 1e-12;
  const imageDistance = atFocalPoint ? Infinity : 1 / denom;
  const magnification = atFocalPoint ? -Infinity : -imageDistance / s;
  const real = imageDistance > 0;
  const nature = {
    real: atFocalPoint ? null : real,
    orientation: atFocalPoint ? null : (magnification < 0 ? 'terbalik' : 'tegak'),
    size: atFocalPoint ? null
      : Math.abs(Math.abs(magnification) - 1) < 1e-9 ? 'sama besar'
      : Math.abs(magnification) > 1 ? 'diperbesar' : 'diperkecil',
    label: atFocalPoint
      ? 'Bayangan di tak hingga (sinar keluar sejajar)'
      : `${real ? 'Nyata' : 'Maya'}, ${magnification < 0 ? 'terbalik' : 'tegak'}, ${
          Math.abs(Math.abs(magnification) - 1) < 1e-9 ? 'sama besar'
          : Math.abs(magnification) > 1 ? 'diperbesar' : 'diperkecil'}`,
  };
  return {
    focalLength: f, objectDistance: s, objectHeight: h,
    imageDistance, magnification,
    imageHeight: atFocalPoint ? Infinity : magnification * h,
    powerDioptre: 100 / f, // f dalam cm -> dioptri = 1/f(meter)
    atFocalPoint, nature,
    region: regionOf(f, s),
  };
}

// Wilayah benda klasik (ruang I/II/III) untuk elemen konvergen.
export function regionOf(f, s) {
  if (f < 0) return 'divergen';
  if (Math.abs(s - f) < 1e-9) return 'di titik fokus F';
  if (Math.abs(s - 2 * f) < 1e-9) return 'di titik pusat kelengkungan 2F';
  if (s < f) return 'ruang I (antara F dan elemen)';
  if (s < 2 * f) return 'ruang II (antara F dan 2F)';
  return 'ruang III (di luar 2F)';
}

export const thinLens = (p) => imaging(p);
export const sphericalMirror = (p) => imaging(p);

// Persamaan pembuat lensa: 1/f = (n-1)(1/R1 - 1/R2).
// R > 0 bila pusat kelengkungan permukaan ada di sisi keluar cahaya.
export function lensMaker({ refractiveIndex, radius1, radius2 }) {
  positive('Indeks bias', refractiveIndex);
  // Infinity sah di sini: permukaan datar (1/R = 0).
  if (typeof radius1 !== 'number' || Number.isNaN(radius1)) throw new OptikError('Jari-jari permukaan 1 harus angka (Infinity untuk datar).');
  if (typeof radius2 !== 'number' || Number.isNaN(radius2)) throw new OptikError('Jari-jari permukaan 2 harus angka (Infinity untuk datar).');
  if (radius1 === 0 || radius2 === 0) throw new OptikError('Jari-jari tidak boleh nol (pakai Infinity untuk permukaan datar).');
  const inv = (refractiveIndex - 1) * (1 / radius1 - 1 / radius2);
  if (Math.abs(inv) < 1e-12) return { focalLength: Infinity, powerDioptre: 0, kind: 'datar (tanpa daya)' };
  const f = 1 / inv;
  return {
    focalLength: f, powerDioptre: 100 / f,
    kind: f > 0 ? 'konvergen (cembung)' : 'divergen (cekung)',
  };
}

// Daya gabungan lensa tipis yang bersentuhan: P = P1 + P2 + ...
export function contactPower(focalLengthsCm) {
  if (!Array.isArray(focalLengthsCm) || !focalLengthsCm.length) {
    throw new OptikError('Berikan minimal satu jarak fokus.');
  }
  let power = 0;
  for (const f of focalLengthsCm) {
    finite('Jarak fokus', f);
    if (f === 0) throw new OptikError('Jarak fokus tidak boleh nol.');
    power += 100 / f;
  }
  return { powerDioptre: power, focalLength: Math.abs(power) < 1e-12 ? Infinity : 100 / power };
}

/* ---------- Dua lensa terpisah ---------- */

// Bayangan lensa 1 menjadi benda bagi lensa 2. Bila bayangan 1 jatuh
// di belakang lensa 2, benda bagi lensa 2 bersifat maya (s2 < 0) —
// rumus tetap berlaku, jadi kasus itu ditangani eksplisit, bukan ditolak.
export function twoLensSystem({ f1, f2, separation, objectDistance, objectHeight = 1 }) {
  finite('Jarak fokus lensa 1', f1);
  finite('Jarak fokus lensa 2', f2);
  if (f1 === 0 || f2 === 0) throw new OptikError('Jarak fokus tidak boleh nol.');
  positive('Jarak antar lensa', separation);
  positive('Jarak benda', objectDistance);
  const first = imaging({ focalLength: f1, objectDistance, objectHeight });
  if (first.atFocalPoint) {
    throw new OptikError('Bayangan lensa 1 di tak hingga; geser benda dari titik fokusnya.');
  }
  const s2 = separation - first.imageDistance;
  if (Math.abs(s2) < 1e-12) throw new OptikError('Bayangan lensa 1 tepat di bidang lensa 2.');
  // imaging() menuntut s > 0; untuk benda maya hitung langsung dari rumus.
  const denom2 = 1 / f2 - 1 / s2;
  if (Math.abs(denom2) < 1e-12) throw new OptikError('Bayangan akhir di tak hingga.');
  const imageDistance2 = 1 / denom2;
  const m2 = -imageDistance2 / s2;
  const totalMagnification = first.magnification * m2;
  return {
    first,
    objectDistance2: s2,
    virtualObject: s2 < 0,
    imageDistance: imageDistance2, // diukur dari lensa 2
    magnification2: m2,
    totalMagnification,
    imageHeight: totalMagnification * objectHeight,
    nature: {
      real: imageDistance2 > 0,
      orientation: totalMagnification < 0 ? 'terbalik' : 'tegak',
      size: Math.abs(totalMagnification) > 1 ? 'diperbesar' : 'diperkecil',
    },
  };
}

/* ---------- Geometri diagram sinar ---------- */

function lineAtX(p, q, x) {
  const t = (x - p.x) / (q.x - p.x);
  return { x, y: p.y + t * (q.y - p.y) };
}

// Tiga sinar utama sebagai poliline dalam koordinat data (cm).
// Elemen di x=0, benda di x=-s. Untuk lensa bayangan di x=+s';
// untuk cermin bayangan di x=-s' (di depan cermin). Sinar nyata
// digambar penuh; perpanjangan maya ditandai dashed dan benar-benar
// melewati ujung bayangan (diuji di unit test).
export function principalRays({ element = 'lens', focalLength, objectDistance, objectHeight }) {
  const r = imaging({ focalLength, objectDistance, objectHeight });
  const f = focalLength, s = objectDistance, h = objectHeight;
  const tip = { x: -s, y: h };
  const imageX = element === 'mirror' ? -r.imageDistance : r.imageDistance;
  const imageTip = r.atFocalPoint ? null : { x: imageX, y: r.imageHeight };
  // Titik fokus sisi datang & sisi keluar dalam koordinat gambar.
  const nearFocal = { x: -f, y: 0 };
  const farFocal = element === 'mirror' ? { x: -f, y: 0 } : { x: f, y: 0 };
  const xMin = Math.min(-s, imageTip ? imageTip.x : 0, -Math.abs(f)) - Math.abs(f) * 0.6 - 2;
  const xMax = Math.max(0, imageTip ? imageTip.x : 0, Math.abs(f)) + Math.abs(f) * 0.6 + 2;
  const rays = [];

  // 1) Sinar sejajar sumbu -> dibiaskan/dipantulkan lewat titik fokus.
  {
    const hit = { x: 0, y: h };
    const dirTarget = element === 'mirror' ? nearFocal : farFocal;
    const endX = element === 'mirror' ? xMin : xMax;
    rays.push({
      name: 'sejajar',
      solid: [tip, hit, lineAtX(hit, dirTarget, endX)],
      dashed: imageTip && !r.nature.real ? [hit, imageTip] : [],
    });
  }
  // 2) Sinar pusat (lensa) / ke titik pusat kelengkungan (cermin):
  //    untuk lensa lewat pusat optik tanpa dibelokkan; untuk cermin
  //    sinar menuju 2F memantul balik sepanjang dirinya — di sini
  //    dipakai sinar ke vertex yang memantul simetris, setara paraksial.
  {
    if (element === 'mirror') {
      const hit = { x: 0, y: h * 0.55 };
      // Pantulan pada bidang vertikal: komponen x kecepatan berbalik,
      // komponen y tetap, jadi kemiringan dy/dx berbalik tanda.
      const slopeIn = (hit.y - tip.y) / (hit.x - tip.x);
      const reflected = { x: xMin, y: hit.y - slopeIn * (xMin - hit.x) };
      rays.push({ name: 'vertex', solid: [tip, hit, reflected], dashed: [] });
    } else {
      const through = lineAtX(tip, { x: 0, y: 0 }, xMax);
      rays.push({
        name: 'pusat',
        solid: [tip, { x: 0, y: 0 }, through],
        dashed: imageTip && !r.nature.real ? [{ x: 0, y: 0 }, imageTip] : [],
      });
    }
  }
  // 3) Sinar lewat titik fokus dekat -> keluar sejajar sumbu.
  //    Untuk elemen divergen sinar diarahkan seolah menuju fokus jauh.
  {
    // Titik fokus di x=-f: dilewati sinar (konvergen) atau dituju sinar
    // seolah-olah (divergen) sebelum keluar sejajar sumbu.
    const focalForRay = nearFocal;
    if (Math.abs(focalForRay.x - tip.x) > 1e-9) {
      const hit = lineAtX(tip, focalForRay, 0);
      if (element === 'mirror') {
        // Sinar lewat F memantul sejajar sumbu (ke kiri).
        rays.push({
          name: 'fokus',
          solid: [tip, hit, { x: xMin, y: hit.y }],
          dashed: imageTip && !r.nature.real ? [hit, imageTip] : [],
        });
      } else {
        rays.push({
          name: 'fokus',
          solid: [tip, hit, { x: xMax, y: hit.y }],
          dashed: imageTip && !r.nature.real ? [hit, imageTip] : [],
        });
      }
    }
  }
  return { result: r, tip, imageTip, nearFocal, farFocal, rays, xMin, xMax };
}

// Sapuan s' terhadap s untuk grafik hiperbola (hindari titik singular).
export function sweepImageDistance(f, sMin, sMax, steps = 120) {
  finite('Jarak fokus', f);
  if (f === 0) throw new OptikError('Jarak fokus tidak boleh nol.');
  positive('s minimum', sMin); positive('s maksimum', sMax);
  if (sMax <= sMin) throw new OptikError('s maksimum harus lebih besar dari s minimum.');
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const s = sMin + (sMax - sMin) * (i / steps);
    if (f > 0 && Math.abs(s - f) < (sMax - sMin) / steps * 0.6) { pts.push({ s, imageDistance: null }); continue; }
    pts.push({ s, imageDistance: 1 / (1 / f - 1 / s) });
  }
  return pts;
}

/* ---------- Pembiasan, pantulan total, Fresnel ---------- */

export function refract({ n1, n2, incidenceDeg }) {
  positive('Indeks bias medium 1', n1);
  positive('Indeks bias medium 2', n2);
  finite('Sudut datang', incidenceDeg);
  if (incidenceDeg < 0 || incidenceDeg > 90) throw new OptikError('Sudut datang harus 0–90°.');
  const theta1 = toRad(incidenceDeg);
  const sinTheta2 = (n1 / n2) * Math.sin(theta1);
  const critical = n1 > n2 ? toDeg(Math.asin(n2 / n1)) : null;
  if (sinTheta2 > 1) {
    return { totalInternalReflection: true, refractionDeg: null, criticalAngleDeg: critical, reflectance: 1 };
  }
  const theta2 = Math.asin(sinTheta2);
  // Koefisien Fresnel (tak terpolarisasi) untuk daya pantul.
  const rs = (n1 * Math.cos(theta1) - n2 * Math.cos(theta2)) /
             (n1 * Math.cos(theta1) + n2 * Math.cos(theta2));
  const rp = (n1 * Math.cos(theta2) - n2 * Math.cos(theta1)) /
             (n1 * Math.cos(theta2) + n2 * Math.cos(theta1));
  const reflectance = (rs * rs + rp * rp) / 2;
  return {
    totalInternalReflection: false,
    refractionDeg: toDeg(theta2),
    criticalAngleDeg: critical,
    brewsterDeg: toDeg(Math.atan(n2 / n1)),
    reflectance,
    transmittance: 1 - reflectance,
    speedRatio: 1 / n2, // v/c di medium 2
  };
}

export function criticalAngle(n1, n2) {
  positive('Indeks bias medium 1', n1);
  positive('Indeks bias medium 2', n2);
  if (n1 <= n2) return null; // pantulan total hanya dari medium rapat ke renggang
  return toDeg(Math.asin(n2 / n1));
}

/* ---------- Prisma & dispersi ---------- */

// Deviasi prisma: r1 = asin(sin i1 / n), r2 = A - r1, i2 = asin(n sin r2),
// deviasi D = i1 + i2 - A. Mengembalikan null bila sinar mengalami
// pantulan total di permukaan kedua (tidak keluar prisma).
export function prismDeviation({ apexDeg, refractiveIndex, incidenceDeg }) {
  positive('Sudut puncak prisma', apexDeg);
  if (apexDeg >= 180) throw new OptikError('Sudut puncak prisma harus < 180°.');
  positive('Indeks bias prisma', refractiveIndex);
  finite('Sudut datang', incidenceDeg);
  if (incidenceDeg < 0 || incidenceDeg > 90) throw new OptikError('Sudut datang harus 0–90°.');
  const n = refractiveIndex, A = apexDeg;
  const r1 = toDeg(Math.asin(Math.sin(toRad(incidenceDeg)) / n));
  const r2 = A - r1;
  if (r2 < 0) return { exits: false, reason: 'Sinar mengenai alas prisma, bukan permukaan kedua.', r1, r2 };
  const sinI2 = n * Math.sin(toRad(r2));
  if (sinI2 > 1) {
    return { exits: false, reason: 'Pantulan total di permukaan kedua prisma.', r1, r2,
             criticalAngleDeg: criticalAngle(n, 1) };
  }
  const i2 = toDeg(Math.asin(sinI2));
  return { exits: true, r1, r2, emergenceDeg: i2, deviationDeg: incidenceDeg + i2 - A };
}

export function prismMinDeviation({ apexDeg, refractiveIndex }) {
  positive('Sudut puncak prisma', apexDeg);
  positive('Indeks bias prisma', refractiveIndex);
  const s = refractiveIndex * Math.sin(toRad(apexDeg / 2));
  if (s > 1) throw new OptikError('Prisma ini tidak meneruskan cahaya pada deviasi minimum (n·sin(A/2) > 1).');
  const deviationDeg = 2 * toDeg(Math.asin(s)) - apexDeg;
  return { deviationDeg, incidenceDeg: (deviationDeg + apexDeg) / 2 };
}

export function refractiveIndexFromMinDeviation({ apexDeg, minDeviationDeg }) {
  positive('Sudut puncak prisma', apexDeg);
  finite('Deviasi minimum', minDeviationDeg);
  return Math.sin(toRad((apexDeg + minDeviationDeg) / 2)) / Math.sin(toRad(apexDeg / 2));
}

// Persamaan Cauchy untuk kaca crown khas: n(λ) = A + B/λ² (λ dalam µm).
export const CAUCHY_CROWN = { A: 1.5046, B: 0.00420 };
export function cauchyIndex(wavelengthNm, { A, B } = CAUCHY_CROWN) {
  positive('Panjang gelombang', wavelengthNm);
  const um = wavelengthNm / 1000;
  return A + B / (um * um);
}

export const SPECTRUM = [
  { name: 'Merah', wavelengthNm: 650, color: '#e5484d' },
  { name: 'Jingga', wavelengthNm: 610, color: '#f76b15' },
  { name: 'Kuning', wavelengthNm: 580, color: '#ffd60a' },
  { name: 'Hijau', wavelengthNm: 530, color: '#30a46c' },
  { name: 'Biru', wavelengthNm: 470, color: '#3e63dd' },
  { name: 'Nila', wavelengthNm: 445, color: '#6e56cf' },
  { name: 'Ungu', wavelengthNm: 405, color: '#8e4ec6' },
];

// Deviasi tiap warna pada sudut datang yang sama -> lebar spektrum.
export function prismSpectrum({ apexDeg = 60, incidenceDeg = 50 } = {}) {
  const rows = SPECTRUM.map((c) => {
    const n = cauchyIndex(c.wavelengthNm);
    const d = prismDeviation({ apexDeg, refractiveIndex: n, incidenceDeg });
    return { ...c, n, deviationDeg: d.exits ? d.deviationDeg : null };
  });
  const devs = rows.map((r) => r.deviationDeg).filter((v) => v != null);
  return { rows, spreadDeg: devs.length ? Math.max(...devs) - Math.min(...devs) : null };
}

/* ---------- Interferensi celah ganda & difraksi ---------- */

// Pola Young dengan selubung celah tunggal:
// I(θ) = I0 · cos²(π d sinθ/λ) · sinc²(π a sinθ/λ)
export function doubleSlit({ wavelengthNm, slitSeparationMm, slitWidthMm = 0, screenDistanceM }) {
  positive('Panjang gelombang', wavelengthNm);
  positive('Jarak antar celah', slitSeparationMm);
  finite('Lebar celah', slitWidthMm);
  if (slitWidthMm < 0) throw new OptikError('Lebar celah tidak boleh negatif.');
  positive('Jarak layar', screenDistanceM);
  const lambda = wavelengthNm * 1e-9;
  const d = slitSeparationMm * 1e-3;
  const fringeSpacingM = lambda * screenDistanceM / d;
  const fringes = [];
  for (let m = -5; m <= 5; m++) {
    fringes.push({ order: m, positionCm: m * fringeSpacingM * 100 });
  }
  return {
    fringeSpacingMm: fringeSpacingM * 1000,
    fringes,
    // Orde terang tertinggi yang masih memenuhi |sinθ| ≤ 1.
    maxOrder: Math.floor(d / lambda),
    firstMinimumCm: slitWidthMm > 0
      ? (lambda * screenDistanceM / (slitWidthMm * 1e-3)) * 100 : null,
  };
}

export function doubleSlitIntensity({ wavelengthNm, slitSeparationMm, slitWidthMm = 0, angleDeg }) {
  const lambda = wavelengthNm * 1e-9;
  const d = slitSeparationMm * 1e-3;
  const a = slitWidthMm * 1e-3;
  const sinT = Math.sin(toRad(angleDeg));
  const interference = Math.cos(Math.PI * d * sinT / lambda) ** 2;
  let envelope = 1;
  if (a > 0) {
    const beta = Math.PI * a * sinT / lambda;
    envelope = Math.abs(beta) < 1e-12 ? 1 : (Math.sin(beta) / beta) ** 2;
  }
  return interference * envelope;
}

// Sampel pola pada layar dari -halfWidthCm..+halfWidthCm untuk grafik.
export function fringePattern({ wavelengthNm, slitSeparationMm, slitWidthMm = 0, screenDistanceM, halfWidthCm = 3, samples = 361 }) {
  positive('Jarak layar', screenDistanceM);
  const pts = [];
  for (let i = 0; i < samples; i++) {
    const yCm = -halfWidthCm + (2 * halfWidthCm * i) / (samples - 1);
    const angleDeg = toDeg(Math.atan((yCm / 100) / screenDistanceM));
    pts.push({ yCm, intensity: doubleSlitIntensity({ wavelengthNm, slitSeparationMm, slitWidthMm, angleDeg }) });
  }
  return pts;
}

// Kisi difraksi: d sinθ = m λ. linesPerMm -> d dalam meter.
export function diffractionGrating({ wavelengthNm, linesPerMm }) {
  positive('Panjang gelombang', wavelengthNm);
  positive('Garis per mm', linesPerMm);
  const d = 1 / (linesPerMm * 1000);
  const lambda = wavelengthNm * 1e-9;
  const maxOrder = Math.floor(d / lambda);
  const orders = [];
  for (let m = 0; m <= maxOrder; m++) {
    orders.push({ order: m, angleDeg: toDeg(Math.asin(m * lambda / d)) });
  }
  return { spacingUm: d * 1e6, maxOrder, orders };
}

/* ---------- Koleksi eksperimen: validasi, cari, ringkasan, ekspor ---------- */

export const EXPERIMENT_TYPES = ['lensa', 'cermin', 'pembiasan', 'prisma', 'interferensi', 'kombinasi'];

export function validateExperiment(raw) {
  if (!raw || typeof raw !== 'object') throw new OptikError('Eksperimen bukan objek.');
  const name = String(raw.name ?? '').trim();
  if (!name) throw new OptikError('Nama eksperimen kosong.');
  if (!EXPERIMENT_TYPES.includes(raw.type)) throw new OptikError(`Tipe eksperimen tidak dikenal: ${raw.type}`);
  if (!raw.params || typeof raw.params !== 'object') throw new OptikError('Parameter eksperimen hilang.');
  const params = {};
  for (const [k, v] of Object.entries(raw.params)) {
    const num = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
    if (typeof num !== 'number' || !Number.isFinite(num)) {
      throw new OptikError(`Parameter "${k}" bukan angka.`);
    }
    params[k] = num;
  }
  return {
    id: String(raw.id || `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`),
    name, type: raw.type, params,
    summary: String(raw.summary ?? ''),
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

export function searchExperiments(list, { query = '', type = 'semua', sort = 'terbaru' } = {}) {
  const q = query.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/) : [];
  let out = list.filter((e) => {
    if (type !== 'semua' && e.type !== type) return false;
    const hay = `${e.name} ${e.type} ${e.summary}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
  out = [...out].sort((a, b) => {
    if (sort === 'nama') return a.name.localeCompare(b.name, 'id');
    if (sort === 'terlama') return a.createdAt.localeCompare(b.createdAt);
    return b.createdAt.localeCompare(a.createdAt);
  });
  return out;
}

export function summarizeExperiments(list) {
  const byType = Object.fromEntries(EXPERIMENT_TYPES.map((t) => [t, 0]));
  for (const e of list) if (e.type in byType) byType[e.type]++;
  return { total: list.length, byType };
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function experimentsToCSV(list) {
  const head = ['nama', 'tipe', 'parameter', 'ringkasan', 'dibuat'];
  const rows = list.map((e) => [
    e.name, e.type,
    Object.entries(e.params).map(([k, v]) => `${k}=${v}`).join('; '),
    e.summary, e.createdAt,
  ].map(csvCell).join(','));
  return [head.join(','), ...rows].join('\n');
}

export function parseExperimentsJSON(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new OptikError('File bukan JSON yang valid.'); }
  const arr = Array.isArray(data) ? data : data?.experiments;
  if (!Array.isArray(arr)) throw new OptikError('JSON harus berupa array eksperimen.');
  return arr.map((raw, i) => {
    try { return validateExperiment(raw); }
    catch (err) { throw new OptikError(`Entri ke-${i + 1}: ${err.message}`); }
  });
}

/* ---------- Preset ---------- */

export const PRESETS = [
  { id: 'kamera', name: 'Lensa kamera (benda jauh)', type: 'lensa',
    params: { focalLength: 5, objectDistance: 200, objectHeight: 170 } },
  { id: 'lup', name: 'Lup / kaca pembesar', type: 'lensa',
    params: { focalLength: 10, objectDistance: 6, objectHeight: 2 } },
  { id: 'proyektor', name: 'Proyektor (benda di ruang II)', type: 'lensa',
    params: { focalLength: 10, objectDistance: 12, objectHeight: 3 } },
  { id: 'kacamata-minus', name: 'Kacamata minus (divergen)', type: 'lensa',
    params: { focalLength: -50, objectDistance: 300, objectHeight: 170 } },
  { id: 'cermin-rias', name: 'Cermin rias cekung', type: 'cermin',
    params: { focalLength: 15, objectDistance: 10, objectHeight: 8 } },
  { id: 'spion', name: 'Spion kendaraan cembung', type: 'cermin',
    params: { focalLength: -20, objectDistance: 300, objectHeight: 170 } },
  { id: 'teleskop', name: 'Teleskop dua lensa', type: 'kombinasi',
    params: { f1: 40, f2: 5, separation: 44, objectDistance: 500, objectHeight: 100 } },
  { id: 'mikroskop', name: 'Mikroskop majemuk', type: 'kombinasi',
    params: { f1: 1, f2: 2.5, separation: 16, objectDistance: 1.1, objectHeight: 0.1 } },
];

export const fmt = (v, digits = 2) => {
  if (v === Infinity) return '∞';
  if (v === -Infinity) return '−∞';
  if (!Number.isFinite(v)) return '—';
  return Number(v.toFixed(digits)).toLocaleString('id-ID', { maximumFractionDigits: digits });
};
