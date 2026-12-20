'use strict';

/*
 * Unit test AntriKu core (node:test + node:assert).
 * Jalankan: npm test   atau   node --test tests/core.test.js
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('../js/core.js');

function approx(actual, expected, tolerance, message) {
  assert.ok(
    typeof actual === 'number' && Math.abs(actual - expected) <= tolerance,
    (message || 'nilai tidak cukup dekat')
      + ': aktual=' + actual + ', diharapkan=' + expected + ' ± ' + tolerance,
  );
}

const VALID = {
  id: 'uji',
  name: 'Skenario Uji',
  lambdaPerHour: 30,
  meanServiceMin: 4,
  servers: 3,
  durationHours: 4,
  seed: 42,
  serviceDist: 'exponential',
  serviceCv: 1,
  patienceMin: 15,
  targetP95Min: 10,
  costPerServerHour: 30000,
  note: '',
};

/* ------------------------------------------------------------------ */
/* RNG & sampler                                                       */
/* ------------------------------------------------------------------ */

test('mulberry32: seed sama menghasilkan urutan yang sama persis', () => {
  const a = Core.mulberry32(12345);
  const b = Core.mulberry32(12345);
  const seqA = Array.from({ length: 100 }, () => a());
  const seqB = Array.from({ length: 100 }, () => b());
  assert.deepEqual(seqA, seqB);
});

test('mulberry32: seed berbeda menghasilkan urutan berbeda, semua di [0,1)', () => {
  const a = Core.mulberry32(1);
  const b = Core.mulberry32(2);
  const seqA = Array.from({ length: 1000 }, () => a());
  const seqB = Array.from({ length: 1000 }, () => b());
  assert.notDeepEqual(seqA, seqB);
  seqA.concat(seqB).forEach((v) => {
    assert.ok(v >= 0 && v < 1, 'nilai RNG di luar [0,1): ' + v);
  });
});

test('exponential & lognormal: rata-rata sampel dekat mean teoritis', () => {
  const n = 20000;
  const rngExp = Core.mulberry32(99);
  let sumExp = 0;
  for (let i = 0; i < n; i += 1) sumExp += Core.exponential(rngExp, 4);
  approx(sumExp / n, 4, 0.2, 'rata-rata eksponensial');

  const rngLog = Core.mulberry32(99);
  let sumLog = 0;
  for (let i = 0; i < n; i += 1) sumLog += Core.lognormal(rngLog, 5, 1);
  approx(sumLog / n, 5, 0.3, 'rata-rata lognormal');

  // CV = 0 pada lognormal berarti tidak ada variasi sama sekali.
  assert.equal(Core.lognormal(Core.mulberry32(1), 7, 0), 7);
});

test('sampleServiceTime: distribusi konstan selalu sama dengan mean', () => {
  const rng = Core.mulberry32(5);
  for (let i = 0; i < 50; i += 1) {
    assert.equal(
      Core.sampleServiceTime(rng, { meanServiceMin: 3.5, serviceDist: 'constant' }),
      3.5,
    );
  }
});

/* ------------------------------------------------------------------ */
/* Statistik                                                           */
/* ------------------------------------------------------------------ */

test('percentile: nilai persis untuk data yang diketahui', () => {
  const data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(Core.percentile(data, 0), 1);
  assert.equal(Core.percentile(data, 50), 5.5);
  approx(Core.percentile(data, 90), 9.1, 1e-9);
  assert.equal(Core.percentile(data, 100), 10);
  assert.equal(Core.percentile([], 50), null);
  assert.equal(Core.percentile([8], 95), 8);
});

test('summarize: mean, stddev, min, max, persentil yang diketahui', () => {
  // Data klasik: mean 5, simpangan baku populasi 2.
  const s = Core.summarize([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(s.count, 8);
  approx(s.mean, 5, 1e-9);
  approx(s.stddev, 2, 1e-9);
  assert.equal(s.min, 2);
  assert.equal(s.max, 9);
  approx(s.p50, 4.5, 1e-9);
});

test('summarize: array kosong menghasilkan null, bukan NaN', () => {
  const s = Core.summarize([]);
  assert.equal(s.count, 0);
  ['mean', 'min', 'max', 'p50', 'p90', 'p95', 'p99', 'stddev'].forEach((key) => {
    assert.equal(s[key], null, key + ' harus null');
  });
});

/* ------------------------------------------------------------------ */
/* Analitik M/M/c                                                      */
/* ------------------------------------------------------------------ */

test('M/M/1 cocok dengan rumus tertutup', () => {
  // lambda=30/jam, mean layanan 1 menit -> mu=60/jam, rho=0,5.
  const m = Core.mmcMetrics({ lambdaPerHour: 30, meanServiceMin: 1, servers: 1 });
  assert.equal(m.stable, true);
  approx(m.offeredLoad, 0.5, 1e-9);
  approx(m.utilization, 0.5, 1e-9);
  approx(m.probWait, 0.5, 1e-9); // M/M/1: Pw = rho
  // Wq = lambda / (mu (mu - lambda)) jam = 30/(60*30) jam = 1 menit.
  approx(m.wqMin, 1, 1e-9);
  approx(m.wMin, 2, 1e-9);
  approx(m.lq, 0.5, 1e-9); // Lq = lambda * Wq
  approx(m.l, 1, 1e-9);
});

test('Erlang C: petugas banyak dan beban ringan -> probWait sangat kecil', () => {
  // a = 10 pelanggan/jam * 6 menit / 60 = 1 Erlang, c = 10 -> rho 0,1.
  const m = Core.mmcMetrics({ lambdaPerHour: 10, meanServiceMin: 6, servers: 10 });
  assert.equal(m.stable, true);
  approx(m.utilization, 0.1, 1e-9);
  assert.ok(m.probWait > 0 && m.probWait < 0.001,
    'probWait seharusnya sangat kecil, aktual ' + m.probWait);
  assert.ok(m.wqMin < 0.01, 'Wq seharusnya mendekati nol');
});

test('Erlang C stabil numerik sampai c=30', () => {
  // a = 100 * 6/60 = 10 Erlang, c = 30 -> rho = 1/3.
  const m = Core.mmcMetrics({ lambdaPerHour: 100, meanServiceMin: 6, servers: 30 });
  assert.equal(m.stable, true);
  assert.ok(Number.isFinite(m.probWait));
  assert.ok(m.probWait >= 0 && m.probWait < 0.01);
  assert.ok(Number.isFinite(m.wqMin) && m.wqMin >= 0);
});

test('rho >= 1: tidak stabil dan metrik tak hingga menjadi null', () => {
  const m = Core.mmcMetrics({ lambdaPerHour: 60, meanServiceMin: 2.5, servers: 2 });
  assert.equal(m.stable, false);
  approx(m.utilization, 1.25, 1e-9);
  [m.wqMin, m.wMin, m.lq, m.l, m.waitP95Min].forEach((v) => {
    assert.equal(v, null);
  });
  // Tidak boleh ada NaN/Infinity yang bocor ke UI.
  Object.values(m).forEach((v) => {
    if (typeof v === 'number') assert.ok(Number.isFinite(v));
  });
});

test('waitP95 konsisten dengan rumus ekor P(Wq>t) = Pw*exp(-(c*mu-lambda)t)', () => {
  const lambda = 60;
  const meanServiceMin = 2.5;
  const servers = 3;
  const m = Core.mmcMetrics({ lambdaPerHour: lambda, meanServiceMin, servers });
  const mu = 60 / meanServiceMin;
  const tHours = m.waitP95Min / 60;
  const tail = m.probWait * Math.exp(-(servers * mu - lambda) * tHours);
  approx(tail, 0.05, 1e-9, 'ekor distribusi tunggu pada p95 harus 5%');
  assert.ok(m.waitP90Min < m.waitP95Min);
});

/* ------------------------------------------------------------------ */
/* Simulasi deterministik                                              */
/* ------------------------------------------------------------------ */

test('simulate deterministik: 1 petugas, tunggu [0,4,8]', () => {
  const sim = Core.simulate({
    ...VALID,
    servers: 1,
    durationHours: 0.25, // horizon 15 menit
    arrivalsMin: [0, 1, 2],
    serviceTimesMin: [5, 5, 5],
    patienceMin: 0,
  });
  assert.equal(sim.arrived, 3);
  assert.equal(sim.served, 3);
  assert.equal(sim.abandoned, 0);
  approx(sim.wait.mean, 4, 1e-9); // (0+4+8)/3
  assert.equal(sim.wait.min, 0);
  assert.equal(sim.wait.max, 8);
  assert.equal(sim.maxQueue, 2); // pelanggan ke-2 dan ke-3 sama-sama mengantri
  // Integral antrian = 0 + 4 + 8 = 12 menit-pelanggan / 15 menit.
  approx(sim.avgQueue, 0.8, 1e-9);
  approx(sim.utilization, 1, 1e-9); // sibuk 15 dari 15 menit
  approx(sim.throughputPerHour, 12, 1e-9);
  approx(sim.systemTime.mean, 9, 1e-9); // (5+9+13)/3
});

test('simulate deterministik: 2 petugas paralel, tidak ada yang menunggu', () => {
  const sim = Core.simulate({
    ...VALID,
    servers: 2,
    durationHours: 0.25,
    arrivalsMin: [0, 1],
    serviceTimesMin: [5, 5],
    patienceMin: 0,
  });
  assert.equal(sim.served, 2);
  approx(sim.wait.mean, 0, 1e-9);
  assert.equal(sim.maxQueue, 0);
  approx(sim.avgQueue, 0, 1e-9);
  approx(sim.utilization, 10 / 30, 1e-9); // 10 menit sibuk dari 2*15
});

test('simulate: pelanggan yang tidak sabar abandon dan tidak dilayani', () => {
  // Pelanggan 2 harus menunggu 9 menit padahal sabarnya 5 -> pergi.
  // Pelanggan 3 datang menit 9, menunggu 1 menit, tetap dilayani.
  const sim = Core.simulate({
    ...VALID,
    servers: 1,
    durationHours: 0.5,
    arrivalsMin: [0, 1, 9],
    serviceTimesMin: [10, 10, 1],
    patienceMin: 5,
  });
  assert.equal(sim.arrived, 3);
  assert.equal(sim.abandoned, 1);
  assert.equal(sim.served, 2);
  approx(sim.abandonRate, 1 / 3, 1e-9);
  approx(sim.wait.mean, 0.5, 1e-9); // hanya pelanggan 1 (0) dan 3 (1)
});

test('simulate: warmup mengecualikan statistik tunggu awal', () => {
  const sim = Core.simulate({
    ...VALID,
    servers: 1,
    durationHours: 1,
    arrivalsMin: [0, 1, 20],
    serviceTimesMin: [5, 5, 5],
    patienceMin: 0,
    warmupMin: 10,
  });
  assert.equal(sim.served, 3); // semua tetap membebani sistem & terlayani
  assert.equal(sim.wait.count, 1); // hanya pelanggan menit 20 yang dihitung
  approx(sim.wait.mean, 0, 1e-9);
});

test('simulate: seed sama hasil identik, seed beda hasil berbeda', () => {
  const scenario = { ...VALID, durationHours: 8, seed: 777 };
  const a = Core.simulate(scenario);
  const b = Core.simulate(scenario);
  assert.deepEqual(a.wait, b.wait);
  assert.equal(a.arrived, b.arrived);
  assert.equal(a.maxQueue, b.maxQueue);

  const c = Core.simulate({ ...scenario, seed: 778 });
  assert.ok(c.arrived !== a.arrived || c.wait.mean !== a.wait.mean);
});

test('simulate M/M/1 beban sedang: rata-rata tunggu dekat analitik', () => {
  // lambda=30/jam, layanan eksponensial mean 1 menit, 1 petugas.
  // Analitik: Wq = 1 menit, utilisasi 50%.
  // Simulasi 200 jam (~6.000 pelanggan) dengan warmup 2 jam.
  // Toleransi 20%: waktu tunggu antar pelanggan berkorelasi kuat
  // (antrian yang terbentuk bertahan lama), jadi rata-rata sampel
  // menyimpang lebih besar daripada sampel iid biasa; pada seed ini
  // hasil aktual sekitar 1,04 menit.
  const sim = Core.simulate({
    ...VALID,
    lambdaPerHour: 30,
    meanServiceMin: 1,
    servers: 1,
    durationHours: 200,
    seed: 2026,
    serviceDist: 'exponential',
    patienceMin: 0,
    warmupMin: 120,
  });
  const analytic = Core.mmcMetrics({ lambdaPerHour: 30, meanServiceMin: 1, servers: 1 });
  approx(sim.wait.mean, analytic.wqMin, analytic.wqMin * 0.2,
    'rata-rata tunggu simulasi vs analitik');
  approx(sim.utilization, 0.5, 0.05, 'utilisasi simulasi');
  assert.ok(sim.arrived > 5000, 'jumlah kedatangan masuk akal');
});

test('simulate: histogram dan series konsisten dengan data', () => {
  const sim = Core.simulate({ ...VALID, durationHours: 4, seed: 314 });
  const histogramTotal = sim.histogram.bins.reduce((acc, bin) => acc + bin.count, 0);
  assert.equal(histogramTotal, sim.wait.count);
  const seriesArrivals = sim.series.reduce((acc, bucket) => acc + bucket.arrivals, 0);
  assert.equal(seriesArrivals, sim.arrived);
  sim.series.forEach((bucket) => {
    assert.ok(bucket.avgQueue >= 0);
    assert.ok(bucket.maxQueue >= 0);
  });
  assert.ok(sim.utilization >= 0 && sim.utilization <= 1);
});

/* ------------------------------------------------------------------ */
/* Validasi                                                            */
/* ------------------------------------------------------------------ */

test('validateScenario: skenario valid lolos tanpa error', () => {
  assert.deepEqual(Core.validateScenario(VALID), []);
  Core.sampleScenarios().forEach((s) => {
    assert.deepEqual(Core.validateScenario(s), [], s.name + ' harus valid');
  });
});

test('validateScenario: menangkap tiap kelas error', () => {
  const cases = [
    [{ name: '   ' }, 'Nama'],
    [{ lambdaPerHour: 0 }, 'kedatangan'],
    [{ lambdaPerHour: -5 }, 'kedatangan'],
    [{ meanServiceMin: 0 }, 'layanan'],
    [{ servers: 0 }, 'petugas'],
    [{ servers: 51 }, 'petugas'],
    [{ servers: 2.5 }, 'petugas'],
    [{ durationHours: 0.1 }, 'Durasi'],
    [{ durationHours: 25 }, 'Durasi'],
    [{ patienceMin: -1 }, 'Kesabaran'],
    [{ serviceCv: 3.5 }, 'CV'],
    [{ serviceCv: -0.1 }, 'CV'],
    [{ targetP95Min: 0 }, 'p95'],
    [{ costPerServerHour: -1000 }, 'Biaya'],
    [{ serviceDist: 'normal' }, 'Distribusi'],
  ];
  cases.forEach(([patch, keyword]) => {
    const errors = Core.validateScenario({ ...VALID, ...patch });
    assert.ok(errors.length >= 1, 'seharusnya error untuk ' + JSON.stringify(patch));
    assert.ok(
      errors.some((e) => e.indexOf(keyword) !== -1),
      'pesan error harus menyebut "' + keyword + '": ' + errors.join('; '),
    );
  });
});

/* ------------------------------------------------------------------ */
/* Sweep & rekomendasi                                                 */
/* ------------------------------------------------------------------ */

test('sweepServers: p95 turun monoton saat petugas bertambah (yang stabil)', () => {
  const rows = Core.sweepServers(
    { lambdaPerHour: 60, meanServiceMin: 2.5, servers: 3, costPerServerHour: 25000 },
    { maxServers: 8, targetP95Min: 5 },
  );
  assert.equal(rows.length, 8);
  const stable = rows.filter((r) => r.stable);
  for (let i = 1; i < stable.length; i += 1) {
    // p95 monoton tidak naik; turun tegas selama masih di atas 0.
    // (Begitu probabilitas menunggu <= 5%, p95 menyentuh lantai 0
    // dan tidak bisa turun lebih jauh.)
    assert.ok(stable[i].waitP95Min <= stable[i - 1].waitP95Min,
      'p95 tidak boleh naik: c=' + stable[i].servers);
    if (stable[i - 1].waitP95Min > 0) {
      assert.ok(stable[i].waitP95Min < stable[i - 1].waitP95Min,
        'p95 harus turun tegas selama > 0: c=' + stable[i].servers);
    }
    assert.ok(stable[i].utilization < stable[i - 1].utilization);
  }
  rows.forEach((row) => {
    assert.equal(row.costPerHour, row.servers * 25000);
  });
});

test('recommendServers: memilih petugas terkecil yang memenuhi target', () => {
  const scenario = Core.sampleScenarios()[0]; // Kasir minimarket
  const rec = Core.recommendServers(scenario);
  assert.equal(rec.servers, 4);
  assert.equal(rec.meetsTarget, true);
  assert.ok(rec.reason.length > 0);
  // Baris sebelum rekomendasi tidak boleh memenuhi target.
  const before = rec.sweep[rec.servers - 2];
  assert.equal(before.meetsTarget, false);
  const chosen = rec.sweep[rec.servers - 1];
  assert.equal(chosen.meetsTarget, true);
  assert.ok(chosen.waitP95Min <= scenario.targetP95Min);
  assert.ok(chosen.utilization <= 0.85);
});

test('recommendServers: target mustahil menghasilkan null + alasan', () => {
  const rec = Core.recommendServers(
    { lambdaPerHour: 60, meanServiceMin: 2.5, servers: 3, targetP95Min: 0.001, costPerServerHour: 25000 },
    { maxServers: 3 },
  );
  assert.equal(rec.servers, null);
  assert.equal(rec.recommendedServers, null);
  assert.equal(rec.meetsTarget, false);
  assert.ok(typeof rec.reason === 'string' && rec.reason.length > 0);
});

/* ------------------------------------------------------------------ */
/* CSV                                                                 */
/* ------------------------------------------------------------------ */

test('CSV round-trip: nama berkomma dan ber-quote tetap utuh', () => {
  const original = [
    {
      ...VALID,
      id: 'a1',
      name: 'Kasir, Cabang "Melati"',
      note: 'Baris satu\nBaris dua, dengan koma',
    },
    { ...VALID, id: 'b2', name: 'Loket Biasa', lambdaPerHour: 12.5, servers: 2 },
  ];
  const csv = Core.scenariosToCsv(original);
  const parsed = Core.parseScenariosCsv(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, 'Kasir, Cabang "Melati"');
  assert.equal(parsed[0].note, 'Baris satu\nBaris dua, dengan koma');
  assert.equal(parsed[0].lambdaPerHour, VALID.lambdaPerHour);
  assert.equal(parsed[0].servers, VALID.servers);
  assert.equal(parsed[1].lambdaPerHour, 12.5);
  assert.deepEqual(Core.validateScenario(parsed[0]), []);
});

test('parseScenariosCsv: input rusak tidak crash', () => {
  assert.deepEqual(Core.parseScenariosCsv(''), []);
  assert.deepEqual(Core.parseScenariosCsv('bukan csv sama sekali'), []);
  assert.deepEqual(Core.parseScenariosCsv('id,name\n"tidak ditutup'), []);
  assert.ok(Array.isArray(Core.parseScenariosCsv(',,,\n,,,')));
});

/* ------------------------------------------------------------------ */
/* Perbandingan, preset, insight                                       */
/* ------------------------------------------------------------------ */

test('compareScenarios: terurut biaya total dan biaya petugas benar', () => {
  const few = { ...VALID, id: 'sedikit', name: 'Petugas Sedikit', servers: 2 };
  const many = { ...VALID, id: 'banyak', name: 'Petugas Banyak', servers: 5 };
  const results = Core.compareScenarios([many, few]);
  assert.equal(results.length, 2);
  assert.ok(results[0].totalCostPerHour <= results[1].totalCostPerHour);
  assert.equal(results[0].rank, 1);
  assert.equal(results[1].rank, 2);
  const fewResult = results.find((r) => r.scenarioId === 'sedikit');
  assert.equal(fewResult.costPerHour, 2 * VALID.costPerServerHour);
  approx(
    fewResult.totalCostPerHour,
    fewResult.costPerHour + fewResult.waitCostPerHour + fewResult.abandonCostPerHour,
    1e-6,
  );
});

test('sampleScenarios: empat preset lengkap dan valid', () => {
  const samples = Core.sampleScenarios();
  assert.equal(samples.length, 4);
  const fields = ['id', 'name', 'lambdaPerHour', 'meanServiceMin', 'servers',
    'durationHours', 'seed', 'serviceDist', 'serviceCv', 'patienceMin',
    'targetP95Min', 'costPerServerHour', 'note'];
  samples.forEach((s) => {
    fields.forEach((field) => {
      assert.ok(s[field] !== undefined && s[field] !== '', s.name + ' kekurangan ' + field);
    });
    assert.deepEqual(Core.validateScenario(s), []);
  });
});

test('insights: utilisasi tinggi, abandon, dan p95 lewat target memicu warning', () => {
  const scenario = { ...VALID, targetP95Min: 10 };
  const sim = {
    utilization: 0.97,
    abandonRate: 0.2,
    wait: { p95: 30 },
    maxQueue: 12,
  };
  const list = Core.insights(scenario, sim, Core.mmcMetrics(scenario));
  const warnings = list.filter((i) => i.level === 'warn');
  assert.ok(warnings.length >= 3, 'harus ada minimal 3 warning: ' + JSON.stringify(list));
  assert.ok(list.some((i) => i.text.indexOf('Utilisasi') !== -1));
  assert.ok(list.some((i) => i.text.indexOf('meninggalkan antrian') !== -1));
});

test('insights: sistem tidak stabil dilaporkan sebagai warning', () => {
  const scenario = { ...VALID, lambdaPerHour: 120, meanServiceMin: 4, servers: 2 };
  const analytic = Core.mmcMetrics(scenario);
  assert.equal(analytic.stable, false);
  const list = Core.insights(scenario, { utilization: 1, abandonRate: 0, wait: { p95: 60 }, maxQueue: 30 }, analytic);
  assert.ok(list.some((i) => i.level === 'warn' && i.text.indexOf('tidak stabil') !== -1));
});
