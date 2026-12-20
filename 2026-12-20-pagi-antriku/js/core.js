'use strict';

/*
 * AntriKu — core.js
 * Logika murni simulator antrian & perencana kapasitas layanan.
 *
 * File ini sengaja tidak menyentuh DOM sama sekali supaya bisa dipakai
 * di dua tempat:
 *   1. Browser  -> window.AntriCore (lewat globalThis)
 *   2. Node.js  -> module.exports (untuk unit test dengan node:test)
 *
 * Dua model yang disediakan:
 *   - Analitik M/M/c (Erlang C): kedatangan Poisson, waktu layanan
 *     eksponensial, c petugas identik, antrian FIFO tak terbatas.
 *   - Simulasi discrete-event (DES): mendukung distribusi layanan
 *     eksponensial / lognormal / konstan, pelanggan yang menyerah
 *     (abandon) setelah menunggu melebihi kesabarannya, dan warmup.
 */

(function (global) {
  /* ------------------------------------------------------------------ */
  /* Utilitas angka dasar                                                */
  /* ------------------------------------------------------------------ */

  function isFiniteNumber(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function toNumber(value, fallback) {
    const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundTo(value, digits) {
    if (!isFiniteNumber(value)) return value;
    const factor = Math.pow(10, digits || 0);
    return Math.round(value * factor) / factor;
  }

  /* ------------------------------------------------------------------ */
  /* RNG seeded + sampler distribusi                                     */
  /* ------------------------------------------------------------------ */

  /**
   * mulberry32: PRNG 32-bit yang cepat dan deterministik.
   * Seed yang sama selalu menghasilkan urutan yang sama persis,
   * sehingga hasil simulasi bisa direproduksi dan diuji.
   * Mengembalikan fungsi rng() -> angka di [0, 1).
   */
  function mulberry32(seed) {
    let state = (Math.floor(Math.abs(toNumber(seed, 1))) >>> 0) || 1;
    return function rng() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Sampel distribusi eksponensial dengan rata-rata `mean`. */
  function exponential(rng, mean) {
    // 1 - rng() berada di (0, 1] sehingga log tidak pernah -Infinity.
    return -mean * Math.log(1 - rng());
  }

  /** Sampel normal standar N(0,1) dengan transformasi Box-Muller. */
  function normal(rng) {
    let u = 0;
    let v = 0;
    // Hindari log(0).
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
  }

  /**
   * Sampel lognormal yang dikalibrasi dari mean dan coefficient of
   * variation (CV = stddev / mean). Untuk variabel lognormal:
   *   sigma^2 = ln(1 + CV^2)
   *   mu      = ln(mean) - sigma^2 / 2
   * CV = 1 setara variabilitas eksponensial, CV kecil = layanan stabil,
   * CV besar = sesekali ada layanan yang sangat lama (ekor panjang).
   */
  function lognormal(rng, mean, cv) {
    const safeCv = clamp(toNumber(cv, 1), 0, 10);
    if (safeCv === 0) return mean;
    const sigma2 = Math.log(1 + safeCv * safeCv);
    const sigma = Math.sqrt(sigma2);
    const mu = Math.log(mean) - sigma2 / 2;
    return Math.exp(mu + sigma * normal(rng));
  }

  /**
   * Ambil satu waktu layanan (menit) sesuai distribusi skenario.
   * serviceDist: 'exponential' | 'lognormal' | 'constant'
   */
  function sampleServiceTime(rng, scenario) {
    const mean = toNumber(scenario.meanServiceMin, 1);
    switch (scenario.serviceDist) {
      case 'constant':
        return mean;
      case 'lognormal':
        return lognormal(rng, mean, toNumber(scenario.serviceCv, 1));
      case 'exponential':
      default:
        return exponential(rng, mean);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Statistik deskriptif                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Persentil dengan interpolasi linear (metode yang sama dengan
   * numpy default 'linear'). `sortedAsc` harus sudah terurut naik.
   * p dalam 0..100. Array kosong -> null.
   */
  function percentile(sortedAsc, p) {
    if (!Array.isArray(sortedAsc) || sortedAsc.length === 0) return null;
    if (sortedAsc.length === 1) return sortedAsc[0];
    const rank = (clamp(p, 0, 100) / 100) * (sortedAsc.length - 1);
    const lower = Math.floor(rank);
    const upper = Math.ceil(rank);
    if (lower === upper) return sortedAsc[lower];
    const weight = rank - lower;
    return sortedAsc[lower] * (1 - weight) + sortedAsc[upper] * weight;
  }

  /**
   * Ringkasan statistik sekumpulan nilai.
   * Array kosong menghasilkan count 0 dan metrik null (bukan NaN),
   * supaya UI bisa menampilkan tanda "-" dengan aman.
   */
  function summarize(values) {
    const clean = (values || []).filter(isFiniteNumber).slice().sort((a, b) => a - b);
    if (clean.length === 0) {
      return {
        count: 0, mean: null, min: null, max: null,
        p50: null, p90: null, p95: null, p99: null, stddev: null,
      };
    }
    const sum = clean.reduce((acc, v) => acc + v, 0);
    const mean = sum / clean.length;
    const variance = clean.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) / clean.length;
    return {
      count: clean.length,
      mean,
      min: clean[0],
      max: clean[clean.length - 1],
      p50: percentile(clean, 50),
      p90: percentile(clean, 90),
      p95: percentile(clean, 95),
      p99: percentile(clean, 99),
      stddev: Math.sqrt(variance),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Model analitik M/M/c (Erlang C)                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Erlang B lewat rekursi yang stabil secara numerik:
   *   B(0) = 1
   *   B(n) = a*B(n-1) / (n + a*B(n-1))
   * Cara ini menghindari perhitungan a^c / c! yang meluap (overflow)
   * untuk c besar, jadi aman sampai c = 50 sekalipun.
   */
  function erlangB(offeredLoad, servers) {
    let b = 1;
    for (let n = 1; n <= servers; n += 1) {
      b = (offeredLoad * b) / (n + offeredLoad * b);
    }
    return b;
  }

  /**
   * Metrik analitik antrian M/M/c.
   *
   * Input:
   *   lambdaPerHour   laju kedatangan pelanggan per jam
   *   meanServiceMin  rata-rata waktu layanan per pelanggan (menit)
   *   servers         jumlah petugas (c)
   *
   * Rumus:
   *   mu  = 60 / meanServiceMin        (laju layanan per petugas per jam)
   *   a   = lambda / mu                (offered load, Erlang)
   *   rho = a / c                      (utilisasi tiap petugas)
   *   Pw  = Erlang C                   (probabilitas harus menunggu)
   *   Wq  = Pw / (c*mu - lambda)       (rata-rata tunggu di antrian)
   *   W   = Wq + 1/mu                  (rata-rata waktu di sistem)
   *   Lq  = lambda * Wq,  L = lambda * W   (hukum Little)
   *   P(Wq > t) = Pw * exp(-(c*mu - lambda) * t)
   *
   * Bila rho >= 1 sistem tidak stabil: antrian tumbuh tanpa batas,
   * jadi metrik waktu/jumlah dikembalikan null (bukan Infinity/NaN).
   */
  function mmcMetrics(input) {
    const opts = input || {};
    const lambda = toNumber(opts.lambdaPerHour, NaN);
    const meanServiceMin = toNumber(opts.meanServiceMin, NaN);
    const servers = Math.floor(toNumber(opts.servers, NaN));

    const base = {
      lambdaPerHour: isFiniteNumber(lambda) ? lambda : null,
      meanServiceMin: isFiniteNumber(meanServiceMin) ? meanServiceMin : null,
      servers: isFiniteNumber(servers) ? servers : null,
      muPerHour: null,
      offeredLoad: null,
      utilization: null,
      rho: null,
      probWait: null,
      wqMin: null, WqMin: null,
      wMin: null, WMin: null,
      lq: null, Lq: null,
      l: null, L: null,
      waitP90Min: null,
      waitP95Min: null,
      stable: false,
    };

    if (!(lambda > 0) || !(meanServiceMin > 0) || !(servers >= 1)) {
      return Object.assign(base, { error: 'Parameter M/M/c tidak valid.' });
    }

    const mu = 60 / meanServiceMin;
    const a = lambda / mu;
    const rho = a / servers;
    base.muPerHour = mu;
    base.offeredLoad = a;
    base.utilization = rho;
    base.rho = rho;

    if (rho >= 1) {
      // Antrian tidak pernah menyusut: pelanggan yang datang praktis
      // pasti menunggu, dan rata-rata tunggunya tak hingga.
      base.probWait = 1;
      base.stable = false;
      return base;
    }

    const b = erlangB(a, servers);
    // Konversi Erlang B -> Erlang C.
    const probWait = b / (1 - rho * (1 - b));
    const drainRate = servers * mu - lambda; // per jam, selalu > 0 bila stabil
    const wqHours = probWait / drainRate;
    const wHours = wqHours + 1 / mu;

    function waitPercentileMin(p) {
      // Selesaikan Pw * exp(-drainRate * t) = 1 - p/100 untuk t.
      const tail = 1 - p / 100;
      if (probWait <= tail) return 0;
      return (Math.log(probWait / tail) / drainRate) * 60;
    }

    base.stable = true;
    base.probWait = probWait;
    base.wqMin = wqHours * 60;
    base.WqMin = base.wqMin;
    base.wMin = wHours * 60;
    base.WMin = base.wMin;
    base.lq = lambda * wqHours;
    base.Lq = base.lq;
    base.l = lambda * wHours;
    base.L = base.l;
    base.waitP90Min = waitPercentileMin(90);
    base.waitP95Min = waitPercentileMin(95);
    return base;
  }

  /* ------------------------------------------------------------------ */
  /* Validasi skenario                                                   */
  /* ------------------------------------------------------------------ */

  const SERVICE_DISTS = ['exponential', 'lognormal', 'constant'];

  /**
   * Validasi satu skenario. Mengembalikan array string error Bahasa
   * Indonesia; array kosong berarti skenario valid.
   */
  function validateScenario(scenario) {
    const s = scenario || {};
    const errors = [];

    if (!s.name || String(s.name).trim() === '') {
      errors.push('Nama skenario tidak boleh kosong.');
    }

    const lambda = toNumber(s.lambdaPerHour, NaN);
    if (!isFiniteNumber(lambda) || lambda <= 0) {
      errors.push('Laju kedatangan (pelanggan per jam) harus lebih dari 0.');
    } else if (lambda > 10000) {
      errors.push('Laju kedatangan terlalu besar (maksimal 10.000 per jam).');
    }

    const meanService = toNumber(s.meanServiceMin, NaN);
    if (!isFiniteNumber(meanService) || meanService <= 0) {
      errors.push('Rata-rata waktu layanan harus lebih dari 0 menit.');
    }

    const servers = toNumber(s.servers, NaN);
    if (!isFiniteNumber(servers) || !Number.isInteger(servers) || servers < 1 || servers > 50) {
      errors.push('Jumlah petugas harus bilangan bulat antara 1 sampai 50.');
    }

    const duration = toNumber(s.durationHours, NaN);
    if (!isFiniteNumber(duration) || duration < 0.25 || duration > 24) {
      errors.push('Durasi simulasi harus antara 0,25 sampai 24 jam.');
    }

    if (s.serviceDist !== undefined && s.serviceDist !== null && s.serviceDist !== ''
        && SERVICE_DISTS.indexOf(s.serviceDist) === -1) {
      errors.push('Distribusi waktu layanan harus eksponensial, lognormal, atau konstan.');
    }

    if (s.serviceCv !== undefined && s.serviceCv !== null && s.serviceCv !== '') {
      const cv = toNumber(s.serviceCv, NaN);
      if (!isFiniteNumber(cv) || cv < 0 || cv > 3) {
        errors.push('Variasi waktu layanan (CV) harus antara 0 sampai 3.');
      }
    }

    if (s.patienceMin !== undefined && s.patienceMin !== null && s.patienceMin !== '') {
      const patience = toNumber(s.patienceMin, NaN);
      if (!isFiniteNumber(patience) || patience < 0) {
        errors.push('Kesabaran pelanggan tidak boleh negatif (0 berarti sabar tak terbatas).');
      }
    }

    if (s.targetP95Min !== undefined && s.targetP95Min !== null && s.targetP95Min !== '') {
      const target = toNumber(s.targetP95Min, NaN);
      if (!isFiniteNumber(target) || target <= 0) {
        errors.push('Target tunggu p95 harus lebih dari 0 menit.');
      }
    }

    if (s.costPerServerHour !== undefined && s.costPerServerHour !== null && s.costPerServerHour !== '') {
      const cost = toNumber(s.costPerServerHour, NaN);
      if (!isFiniteNumber(cost) || cost < 0) {
        errors.push('Biaya per petugas per jam tidak boleh negatif.');
      }
    }

    if (s.seed !== undefined && s.seed !== null && s.seed !== '') {
      const seed = toNumber(s.seed, NaN);
      if (!isFiniteNumber(seed) || seed < 0) {
        errors.push('Seed simulasi harus angka 0 atau lebih.');
      }
    }

    return errors;
  }

  /* ------------------------------------------------------------------ */
  /* Simulasi discrete-event                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Bangun histogram dari sekumpulan nilai dengan jumlah bin tetap.
   * Mengembalikan { bins: [{fromMin, toMin, count}], binWidthMin, maxMin }.
   */
  function buildHistogram(values, binCount) {
    const clean = (values || []).filter(isFiniteNumber);
    const count = Math.max(1, Math.floor(binCount || 10));
    if (clean.length === 0) {
      return { bins: [], binWidthMin: 0, maxMin: 0 };
    }
    const max = Math.max.apply(null, clean);
    if (max <= 0) {
      return { bins: [{ fromMin: 0, toMin: 0, count: clean.length }], binWidthMin: 0, maxMin: 0 };
    }
    const width = max / count;
    const bins = [];
    for (let i = 0; i < count; i += 1) {
      bins.push({ fromMin: i * width, toMin: (i + 1) * width, count: 0 });
    }
    clean.forEach((v) => {
      let idx = Math.floor(v / width);
      if (idx >= count) idx = count - 1; // nilai maksimum masuk bin terakhir
      bins[idx].count += 1;
    });
    return { bins, binWidthMin: width, maxMin: max };
  }

  /**
   * Panjang antrian maksimum dari interval-interval "berada di antrian".
   * Sapuan garis (sweep line): pada waktu yang sama, pelanggan yang
   * keluar antrian diproses sebelum yang masuk, supaya tidak terhitung
   * tumpang tindih sesaat yang sebenarnya tidak terjadi.
   */
  function maxQueueFromIntervals(intervals, horizonMin) {
    const events = [];
    intervals.forEach((iv) => {
      const from = Math.max(0, iv.from);
      const to = Math.min(horizonMin, iv.to);
      if (to > from) {
        events.push({ t: from, delta: 1 });
        events.push({ t: to, delta: -1 });
      }
    });
    events.sort((x, y) => (x.t - y.t) || (x.delta - y.delta));
    let current = 0;
    let max = 0;
    events.forEach((ev) => {
      current += ev.delta;
      if (current > max) max = current;
    });
    return max;
  }

  /**
   * Simulasi antrian FIFO dengan petugas identik.
   *
   * Parameter skenario:
   *   lambdaPerHour, meanServiceMin, servers, durationHours, seed,
   *   serviceDist ('exponential'|'lognormal'|'constant'), serviceCv,
   *   patienceMin (0/null = sabar tak terbatas; > 0 = pelanggan yang
   *   harus menunggu lebih lama dari ini meninggalkan antrian),
   *   warmupMin (pelanggan yang tiba sebelum warmup tetap membebani
   *   sistem, tetapi tidak dihitung dalam statistik waktu tunggu).
   *
   * Override deterministik untuk pengujian:
   *   arrivalsMin: number[]      waktu tiba tiap pelanggan (menit)
   *   serviceTimesMin: number[]  waktu layanan tiap pelanggan (menit)
   *
   * Horizon simulasi adalah durationHours. Kedatangan hanya terjadi di
   * dalam horizon; pelanggan yang masih dilayani/antri saat horizon
   * berakhir dilaporkan sebagai inSystemAtEnd. Utilisasi dan rata-rata
   * panjang antrian dihitung time-weighted di dalam horizon.
   *
   * Cara kerja: pelanggan diproses berurutan sesuai waktu tiba (FIFO).
   * Untuk tiap pelanggan, petugas yang paling cepat bebas menentukan
   * waktu mulai layanan. Ini setara dengan simulasi event-driven penuh
   * untuk antrian FIFO petugas identik, karena urutan mulai layanan
   * selalu sama dengan urutan kedatangan (yang abandon dilewati).
   * Integral panjang antrian = jumlah durasi tiap pelanggan berada di
   * antrian, jadi avgQueue benar-benar time-weighted.
   */
  function simulate(scenario) {
    const s = scenario || {};
    const servers = Math.max(1, Math.floor(toNumber(s.servers, 1)));
    const durationHours = Math.max(0.01, toNumber(s.durationHours, 1));
    const durationMin = durationHours * 60;
    const seed = Math.floor(Math.abs(toNumber(s.seed, 1)));
    const patience = (s.patienceMin === null || s.patienceMin === undefined)
      ? 0 : toNumber(s.patienceMin, 0);
    const warmupMin = Math.max(0, toNumber(s.warmupMin, 0));
    const rng = mulberry32(seed);

    /* --- Bangkitkan kedatangan ------------------------------------ */
    let arrivals;
    if (Array.isArray(s.arrivalsMin)) {
      arrivals = s.arrivalsMin.filter(isFiniteNumber).slice().sort((a, b) => a - b);
    } else {
      arrivals = [];
      const lambda = Math.max(0.0001, toNumber(s.lambdaPerHour, 1));
      const meanInterarrivalMin = 60 / lambda;
      let t = exponential(rng, meanInterarrivalMin);
      while (t < durationMin) {
        arrivals.push(t);
        t += exponential(rng, meanInterarrivalMin);
      }
    }
    // Hanya kedatangan di dalam horizon yang masuk sistem.
    arrivals = arrivals.filter((t) => t >= 0 && t < durationMin);

    /* --- Waktu layanan tiap pelanggan ------------------------------ */
    const serviceTimes = arrivals.map((_, i) => {
      if (Array.isArray(s.serviceTimesMin) && isFiniteNumber(s.serviceTimesMin[i])) {
        return Math.max(0, s.serviceTimesMin[i]);
      }
      return sampleServiceTime(rng, s);
    });

    /* --- Jalankan antrian ------------------------------------------ */
    // serverFreeAt[k] = waktu petugas k bebas berikutnya.
    const serverFreeAt = new Array(servers).fill(0);
    const waits = [];          // tunggu pelanggan yang mulai dilayani (>= warmup)
    const systemTimes = [];    // waktu di sistem pelanggan yang selesai (>= warmup)
    const queueIntervals = []; // interval berada di antrian (untuk avg/max queue)
    let served = 0;            // selesai dilayani di dalam horizon
    let started = 0;           // mulai dilayani di dalam horizon
    let abandoned = 0;
    let busyMin = 0;           // total menit-petugas sibuk di dalam horizon
    let queueMinTotal = 0;     // integral panjang antrian di dalam horizon

    arrivals.forEach((arrival, i) => {
      // Petugas yang paling cepat bebas.
      let serverIdx = 0;
      for (let k = 1; k < servers; k += 1) {
        if (serverFreeAt[k] < serverFreeAt[serverIdx]) serverIdx = k;
      }
      const start = Math.max(arrival, serverFreeAt[serverIdx]);
      const wait = start - arrival;

      if (patience > 0 && wait > patience) {
        // Pelanggan menyerah pada arrival + patience dan tidak dilayani.
        // Petugas tidak jadi terpakai oleh pelanggan ini.
        abandoned += 1;
        const leaveAt = arrival + patience;
        queueIntervals.push({ from: arrival, to: leaveAt });
        queueMinTotal += Math.max(0, Math.min(leaveAt, durationMin) - arrival);
        return;
      }

      const end = start + serviceTimes[i];
      serverFreeAt[serverIdx] = end;
      if (start > arrival) {
        queueIntervals.push({ from: arrival, to: start });
        queueMinTotal += Math.max(0, Math.min(start, durationMin) - arrival);
      }
      if (start < durationMin) {
        started += 1;
        busyMin += Math.max(0, Math.min(end, durationMin) - start);
        if (arrival >= warmupMin) waits.push(wait);
      }
      if (end <= durationMin) {
        served += 1;
        if (arrival >= warmupMin) systemTimes.push(end - arrival);
      }
    });

    const arrived = arrivals.length;
    const inSystemAtEnd = arrived - served - abandoned;
    const utilization = durationMin > 0
      ? clamp(busyMin / (servers * durationMin), 0, 1) : 0;
    const avgQueue = durationMin > 0 ? queueMinTotal / durationMin : 0;
    const maxQueue = maxQueueFromIntervals(queueIntervals, durationMin);

    /* --- Deret waktu per bucket untuk chart ------------------------ */
    const bucketCount = clamp(Math.round(durationMin / 5), 6, 48);
    const bucketMin = durationMin / bucketCount;
    const series = [];
    for (let b = 0; b < bucketCount; b += 1) {
      const from = b * bucketMin;
      const to = (b + 1) * bucketMin;
      let bucketArrivals = 0;
      arrivals.forEach((t) => { if (t >= from && t < to) bucketArrivals += 1; });
      let bucketQueueMin = 0;
      const bucketIntervals = [];
      queueIntervals.forEach((iv) => {
        const overlapFrom = Math.max(iv.from, from);
        const overlapTo = Math.min(iv.to, to);
        if (overlapTo > overlapFrom) {
          bucketQueueMin += overlapTo - overlapFrom;
          bucketIntervals.push({ from: overlapFrom, to: overlapTo });
        }
      });
      series.push({
        tMin: from,
        arrivals: bucketArrivals,
        avgQueue: bucketMin > 0 ? bucketQueueMin / bucketMin : 0,
        maxQueue: maxQueueFromIntervals(bucketIntervals, to),
      });
    }

    const waitSummary = summarize(waits);
    return {
      seed,
      servers,
      durationHours,
      durationMin,
      arrived,
      served,
      started,
      abandoned,
      abandonRate: arrived > 0 ? abandoned / arrived : 0,
      inSystemAtEnd,
      wait: waitSummary,
      systemTime: summarize(systemTimes),
      utilization,
      throughputPerHour: durationHours > 0 ? served / durationHours : 0,
      maxQueue,
      avgQueue,
      series,
      histogram: buildHistogram(waits, 10),
      warmupMin,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Sweep jumlah petugas & rekomendasi                                  */
  /* ------------------------------------------------------------------ */

  /**
   * Coba jumlah petugas c = 1..maxServers secara analitik (Erlang C).
   * meetsTarget = stabil DAN p95 tunggu <= target DAN utilisasi <= batas.
   */
  function sweepServers(scenario, options) {
    const s = scenario || {};
    const opts = options || {};
    const maxServers = clamp(
      Math.floor(toNumber(opts.maxServers, Math.max(10, toNumber(s.servers, 1) + 3))), 1, 50);
    const targetP95Min = toNumber(opts.targetP95Min, toNumber(s.targetP95Min, 10));
    const maxUtilization = toNumber(opts.maxUtilization, 0.85);
    const costPerServerHour = Math.max(0, toNumber(s.costPerServerHour, 0));

    const rows = [];
    for (let c = 1; c <= maxServers; c += 1) {
      const m = mmcMetrics({
        lambdaPerHour: s.lambdaPerHour,
        meanServiceMin: s.meanServiceMin,
        servers: c,
      });
      const meetsTarget = Boolean(m.stable
        && m.waitP95Min !== null && m.waitP95Min <= targetP95Min
        && m.utilization !== null && m.utilization <= maxUtilization);
      rows.push({
        servers: c,
        utilization: m.utilization,
        probWait: m.probWait,
        wqMin: m.wqMin,
        waitP95Min: m.waitP95Min,
        stable: m.stable,
        meetsTarget,
        costPerHour: c * costPerServerHour,
      });
    }
    return rows;
  }

  /**
   * Rekomendasi: jumlah petugas terkecil yang stabil, memenuhi target
   * p95, dan utilisasinya tidak melewati batas (default 85%).
   * Mengembalikan { servers, recommendedServers, meetsTarget, reason,
   * targetP95Min, maxUtilization, metrics, sweep }.
   * Bila tidak ada yang memenuhi sampai maxServers, servers = null
   * beserta alasan dalam Bahasa Indonesia.
   */
  function recommendServers(scenario, options) {
    const s = scenario || {};
    const opts = options || {};
    const targetP95Min = toNumber(opts.targetP95Min, toNumber(s.targetP95Min, 10));
    const maxUtilization = toNumber(opts.maxUtilization, 0.85);
    const maxServers = clamp(Math.floor(toNumber(opts.maxServers, 50)), 1, 50);
    const sweep = sweepServers(s, { maxServers, targetP95Min, maxUtilization });
    const chosen = sweep.find((row) => row.meetsTarget) || null;

    if (!chosen) {
      return {
        servers: null,
        recommendedServers: null,
        meetsTarget: false,
        reason: 'Tidak ada jumlah petugas sampai ' + maxServers
          + ' yang memenuhi target p95 ' + formatMinutes(targetP95Min)
          + ' dengan utilisasi maksimal ' + Math.round(maxUtilization * 100)
          + '%. Perlonggar target atau kurangi beban kedatangan.',
        targetP95Min,
        maxUtilization,
        metrics: null,
        sweep,
      };
    }

    return {
      servers: chosen.servers,
      recommendedServers: chosen.servers,
      meetsTarget: true,
      reason: chosen.servers + ' petugas adalah jumlah terkecil yang stabil, '
        + 'p95 tunggu ' + formatMinutes(chosen.waitP95Min)
        + ' (target ' + formatMinutes(targetP95Min) + '), utilisasi '
        + Math.round(chosen.utilization * 100) + '%.',
      targetP95Min,
      maxUtilization,
      metrics: chosen,
      sweep,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Perbandingan skenario                                               */
  /* ------------------------------------------------------------------ */

  // Nilai waktu pelanggan yang menunggu (Rp per pelanggan-jam) dan
  // penalti tiap pelanggan yang abandon. Dipakai untuk skor biaya total
  // pada compareScenarios; bisa dioverride per skenario lewat field
  // waitValuePerCustomerHour / abandonPenalty.
  const DEFAULT_WAIT_VALUE_PER_CUSTOMER_HOUR = 50000;
  const DEFAULT_ABANDON_PENALTY = 100000;

  /**
   * Bandingkan beberapa skenario: jalankan simulasi + analitik untuk
   * masing-masing, lalu urutkan berdasarkan biaya total per jam:
   *
   *   biayaTotal/jam = biaya petugas/jam
   *                  + lambda * (rata-rata tunggu jam) * nilaiWaktu
   *                  + (abandon/jam) * penaltiAbandon
   *
   * Jadi skenario murah tapi membuat pelanggan menunggu lama (atau
   * pergi) akan kalah dari skenario yang seimbang. Skenario tidak
   * valid diletakkan paling akhir dengan field errors.
   */
  function compareScenarios(scenarios) {
    const list = Array.isArray(scenarios) ? scenarios : [];
    const results = list.map((scenario) => {
      const errors = validateScenario(scenario);
      if (errors.length > 0) {
        return {
          scenarioId: scenario && scenario.id ? scenario.id : null,
          name: scenario && scenario.name ? scenario.name : '(tanpa nama)',
          scenario,
          errors,
          sim: null,
          analytic: null,
          costPerHour: null,
          waitCostPerHour: null,
          abandonCostPerHour: null,
          totalCostPerHour: null,
          score: null,
          waitP95Min: null,
          utilization: null,
          rank: null,
        };
      }
      const sim = simulate(scenario);
      const analytic = mmcMetrics(scenario);
      const costPerHour = scenario.servers * Math.max(0, toNumber(scenario.costPerServerHour, 0));
      const waitValue = Math.max(0,
        toNumber(scenario.waitValuePerCustomerHour, DEFAULT_WAIT_VALUE_PER_CUSTOMER_HOUR));
      const abandonPenalty = Math.max(0,
        toNumber(scenario.abandonPenalty, DEFAULT_ABANDON_PENALTY));
      const meanWaitMin = sim.wait.mean === null ? 0 : sim.wait.mean;
      const waitCostPerHour = scenario.lambdaPerHour * (meanWaitMin / 60) * waitValue;
      const abandonPerHour = scenario.durationHours > 0
        ? sim.abandoned / scenario.durationHours : 0;
      const abandonCostPerHour = abandonPerHour * abandonPenalty;
      const totalCostPerHour = costPerHour + waitCostPerHour + abandonCostPerHour;
      return {
        scenarioId: scenario.id || null,
        name: scenario.name,
        scenario,
        errors: [],
        sim,
        analytic,
        costPerHour,
        waitCostPerHour,
        abandonCostPerHour,
        totalCostPerHour,
        score: totalCostPerHour,
        waitP95Min: sim.wait.p95,
        utilization: sim.utilization,
        rank: null,
      };
    });

    results.sort((x, y) => {
      if (x.totalCostPerHour === null && y.totalCostPerHour === null) return 0;
      if (x.totalCostPerHour === null) return 1;
      if (y.totalCostPerHour === null) return -1;
      return x.totalCostPerHour - y.totalCostPerHour;
    });
    results.forEach((row, idx) => { row.rank = idx + 1; });
    return results;
  }

  /* ------------------------------------------------------------------ */
  /* CSV ekspor / impor                                                  */
  /* ------------------------------------------------------------------ */

  const CSV_COLUMNS = [
    'id', 'name', 'lambdaPerHour', 'meanServiceMin', 'servers',
    'durationHours', 'seed', 'serviceDist', 'serviceCv', 'patienceMin',
    'targetP95Min', 'costPerServerHour', 'note',
  ];
  const CSV_NUMERIC = {
    lambdaPerHour: true, meanServiceMin: true, servers: true,
    durationHours: true, seed: true, serviceCv: true, patienceMin: true,
    targetP95Min: true, costPerServerHour: true,
  };

  function csvEscape(value) {
    const text = value === null || value === undefined ? '' : String(value);
    if (/[",\n\r]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  /** Serialisasi daftar skenario menjadi teks CSV (dengan header). */
  function scenariosToCsv(scenarios) {
    const lines = [CSV_COLUMNS.join(',')];
    (scenarios || []).forEach((s) => {
      lines.push(CSV_COLUMNS.map((col) => csvEscape(s ? s[col] : '')).join(','));
    });
    return lines.join('\n') + '\n';
  }

  /**
   * Parser CSV kecil yang menangani field ber-quote, koma dan newline
   * di dalam quote, serta quote ganda ("") sebagai escape.
   */
  function parseCsvRows(text) {
    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;
    const input = String(text || '');
    for (let i = 0; i < input.length; i += 1) {
      const ch = input[i];
      if (inQuotes) {
        if (ch === '"') {
          if (input[i + 1] === '"') { field += '"'; i += 1; } else { inQuotes = false; }
        } else {
          field += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field); field = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && input[i + 1] === '\n') i += 1;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else {
        field += ch;
      }
    }
    if (field !== '' || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  }

  /**
   * Parse teks CSV menjadi daftar skenario. Input rusak/kosong tidak
   * membuat crash: hasilnya array kosong atau baris yang bisa dibaca.
   * Kolom angka dikonversi ke number; kolom yang hilang diberi default.
   */
  function parseScenariosCsv(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return [];
    const header = rows[0].map((h) => String(h).trim());
    const scenarios = [];
    for (let r = 1; r < rows.length; r += 1) {
      const cells = rows[r];
      const scenario = {};
      header.forEach((col, idx) => {
        if (CSV_COLUMNS.indexOf(col) === -1) return;
        const raw = cells[idx] === undefined ? '' : String(cells[idx]).trim();
        if (CSV_NUMERIC[col]) {
          scenario[col] = raw === '' ? null : toNumber(raw, null);
        } else {
          scenario[col] = raw;
        }
      });
      if (!scenario.name) continue; // baris tanpa nama dilewati
      scenarios.push(normalizeScenario(scenario, r));
    }
    return scenarios;
  }

  /**
   * Lengkapi field skenario yang hilang dengan default yang masuk akal.
   * Dipakai hasil impor CSV/JSON supaya UI tidak menerima field bolong.
   */
  function normalizeScenario(raw, indexHint) {
    const s = raw || {};
    return {
      id: s.id ? String(s.id) : 'skenario-' + Date.now() + '-' + (indexHint || 0),
      name: s.name ? String(s.name) : 'Skenario tanpa nama',
      lambdaPerHour: toNumber(s.lambdaPerHour, 20),
      meanServiceMin: toNumber(s.meanServiceMin, 5),
      servers: Math.max(1, Math.floor(toNumber(s.servers, 2))),
      durationHours: toNumber(s.durationHours, 4),
      seed: Math.floor(Math.abs(toNumber(s.seed, 42))),
      serviceDist: SERVICE_DISTS.indexOf(s.serviceDist) !== -1 ? s.serviceDist : 'exponential',
      serviceCv: toNumber(s.serviceCv, 1),
      patienceMin: s.patienceMin === null || s.patienceMin === undefined
        ? 0 : toNumber(s.patienceMin, 0),
      targetP95Min: toNumber(s.targetP95Min, 10),
      costPerServerHour: Math.max(0, toNumber(s.costPerServerHour, 0)),
      note: s.note ? String(s.note) : '',
    };
  }

  /* ------------------------------------------------------------------ */
  /* Skenario contoh                                                     */
  /* ------------------------------------------------------------------ */

  /** Empat preset realistis konteks Indonesia. */
  function sampleScenarios() {
    return [
      {
        id: 'kasir-minimarket',
        name: 'Kasir Minimarket Jam Sibuk',
        lambdaPerHour: 60,
        meanServiceMin: 2.5,
        servers: 3,
        durationHours: 4,
        seed: 20261220,
        serviceDist: 'lognormal',
        serviceCv: 0.8,
        patienceMin: 10,
        targetP95Min: 5,
        costPerServerHour: 25000,
        note: 'Jam pulang kerja: 60 pembeli/jam, transaksi rata-rata 2,5 menit. Pembeli cepat menyerah bila antri lebih dari 10 menit.',
      },
      {
        id: 'loket-akademik',
        name: 'Loket Akademik Kampus',
        lambdaPerHour: 18,
        meanServiceMin: 6,
        servers: 2,
        durationHours: 6,
        seed: 1123,
        serviceDist: 'lognormal',
        serviceCv: 1.2,
        patienceMin: 30,
        targetP95Min: 15,
        costPerServerHour: 40000,
        note: 'Masa KRS: urusan mahasiswa bervariasi, sesekali ada berkas bermasalah yang lama. Kesabaran relatif tinggi.',
      },
      {
        id: 'klinik-puskesmas',
        name: 'Klinik / Puskesmas',
        lambdaPerHour: 24,
        meanServiceMin: 8,
        servers: 4,
        durationHours: 8,
        seed: 777,
        serviceDist: 'lognormal',
        serviceCv: 0.9,
        patienceMin: 45,
        targetP95Min: 20,
        costPerServerHour: 75000,
        note: 'Empat ruang periksa, pasien datang 24 per jam. Biaya tenaga medis per jam paling tinggi di antara preset.',
      },
      {
        id: 'bengkel-motor',
        name: 'Bengkel Motor',
        lambdaPerHour: 6,
        meanServiceMin: 35,
        servers: 4,
        durationHours: 8,
        seed: 4242,
        serviceDist: 'lognormal',
        serviceCv: 1.1,
        patienceMin: 90,
        targetP95Min: 30,
        costPerServerHour: 50000,
        note: 'Servis motor lama dan sangat bervariasi: ganti oli cepat, turun mesin bisa berjam-jam. Pelanggan biasanya menunggu di tempat.',
      },
    ];
  }

  /* ------------------------------------------------------------------ */
  /* Insight otomatis                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Hasilkan daftar insight Bahasa Indonesia dari hasil simulasi dan
   * analitik: [{ level: 'warn'|'ok'|'info', text }].
   */
  function insights(scenario, simResult, analytic) {
    const s = scenario || {};
    const sim = simResult || {};
    const m = analytic || mmcMetrics(s);
    const list = [];
    const util = isFiniteNumber(sim.utilization) ? sim.utilization : m.utilization;
    const target = toNumber(s.targetP95Min, 10);

    if (m.stable === false) {
      list.push({
        level: 'warn',
        text: 'Sistem tidak stabil: beban kedatangan melebihi kapasitas '
          + (s.servers || '?') + ' petugas (utilisasi analitik '
          + (m.utilization === null ? '-' : Math.round(m.utilization * 100) + '%')
          + '). Antrian akan terus memanjang selama jam sibuk berlangsung; tambah petugas atau kurangi beban.',
      });
    } else if (util !== null && util !== undefined && util > 0.9) {
      list.push({
        level: 'warn',
        text: 'Utilisasi petugas sangat tinggi (' + Math.round(util * 100)
          + '%). Sedikit lonjakan kedatangan saja bisa membuat antrian meledak; pertimbangkan menambah satu petugas pada jam sibuk.',
      });
    } else if (util !== null && util !== undefined && util < 0.4) {
      list.push({
        level: 'info',
        text: 'Utilisasi petugas rendah (' + Math.round(util * 100)
          + '%). Kemungkinan ada kelebihan petugas; coba kurangi satu dan lihat apakah p95 tunggu masih memenuhi target.',
      });
    } else if (util !== null && util !== undefined) {
      list.push({
        level: 'ok',
        text: 'Utilisasi petugas berada di zona sehat (' + Math.round(util * 100)
          + '%): sibuk tetapi masih punya ruang untuk lonjakan.',
      });
    }

    if (isFiniteNumber(sim.abandonRate) && sim.abandonRate > 0.05) {
      list.push({
        level: 'warn',
        text: 'Sebanyak ' + (sim.abandonRate * 100).toFixed(1).replace('.', ',')
          + '% pelanggan meninggalkan antrian sebelum dilayani. Ini pelanggan (dan pendapatan) yang hilang; memperpendek tunggu akan langsung terasa dampaknya.',
      });
    }

    const p95 = sim.wait ? sim.wait.p95 : null;
    if (isFiniteNumber(p95) && p95 > target) {
      list.push({
        level: 'warn',
        text: 'p95 waktu tunggu hasil simulasi ' + formatMinutes(p95)
          + ' melewati target ' + formatMinutes(target)
          + '. Artinya 1 dari 20 pelanggan menunggu lebih lama dari itu.',
      });
    } else if (isFiniteNumber(p95)) {
      list.push({
        level: 'ok',
        text: 'p95 waktu tunggu ' + formatMinutes(p95)
          + ' masih di dalam target ' + formatMinutes(target) + '.',
      });
    }

    if (s.serviceDist && s.serviceDist !== 'exponential'
        && isFiniteNumber(p95) && isFiniteNumber(m.waitP95Min) && m.waitP95Min > 0) {
      const diff = Math.abs(p95 - m.waitP95Min) / m.waitP95Min;
      if (diff > 0.35) {
        list.push({
          level: 'info',
          text: 'Hasil simulasi berbeda cukup jauh dari model analitik M/M/c karena distribusi layanan '
            + (s.serviceDist === 'constant' ? 'konstan' : 'lognormal')
            + ' tidak sama dengan asumsi eksponensial Erlang C. Untuk keputusan, lebih percayai angka simulasi.',
        });
      }
    }

    if (isFiniteNumber(sim.maxQueue) && sim.maxQueue >= 10) {
      list.push({
        level: 'info',
        text: 'Antrian terpanjang selama simulasi mencapai ' + sim.maxQueue
          + ' pelanggan. Pastikan ruang tunggu dan penomoran antrian sanggup menampung lonjakan seperti ini.',
      });
    }

    return list;
  }

  /* ------------------------------------------------------------------ */
  /* Format tampilan                                                     */
  /* ------------------------------------------------------------------ */

  function formatNumber(value, digits) {
    if (!isFiniteNumber(value)) return '-';
    const d = digits === undefined ? 1 : digits;
    return value.toLocaleString('id-ID', {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  function formatMinutes(value) {
    if (!isFiniteNumber(value)) return '-';
    if (value < 1) return Math.round(value * 60) + ' detik';
    if (value < 60) return formatNumber(value, 1) + ' menit';
    const hours = Math.floor(value / 60);
    const mins = Math.round(value - hours * 60);
    return hours + ' jam' + (mins > 0 ? ' ' + mins + ' menit' : '');
  }

  function formatPercent(ratio, digits) {
    if (!isFiniteNumber(ratio)) return '-';
    return formatNumber(ratio * 100, digits === undefined ? 0 : digits) + '%';
  }

  function formatRupiah(value) {
    if (!isFiniteNumber(value)) return '-';
    return 'Rp' + Math.round(value).toLocaleString('id-ID');
  }

  /* ------------------------------------------------------------------ */
  /* Ekspor                                                              */
  /* ------------------------------------------------------------------ */

  const api = {
    mulberry32,
    exponential,
    normal,
    lognormal,
    sampleServiceTime,
    percentile,
    summarize,
    erlangB,
    mmcMetrics,
    validateScenario,
    simulate,
    buildHistogram,
    sweepServers,
    recommendServers,
    compareScenarios,
    scenariosToCsv,
    parseScenariosCsv,
    normalizeScenario,
    sampleScenarios,
    insights,
    formatNumber,
    formatMinutes,
    formatPercent,
    formatRupiah,
    SERVICE_DISTS,
    CSV_COLUMNS,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  global.AntriCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
