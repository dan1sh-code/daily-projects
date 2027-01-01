'use strict';
/*
 * TermoKu — inti termodinamika gas ideal (tanpa dependensi).
 * Konvensi tanda: W = kerja yang dilakukan GAS (positif saat mengembang),
 * Q = kalor yang MASUK ke gas, hukum pertama: ΔU = Q − W  ⇔  Q = ΔU + W.
 * Satuan SI: P pascal, V m³, T kelvin, n mol, energi joule, entropi J/K.
 * Model: gas ideal dengan cp/cv konstan (gamma konstan) — model udara
 * standar yang dipakai di kuliah termodinamika untuk siklus mesin kalor.
 */
(function (global) {
  const R = 8.31446261815324; // J/(mol·K)

  const GASES = {
    udara:    { label: 'Udara',    gamma: 1.400, molarMass: 28.97 },
    nitrogen: { label: 'Nitrogen (N₂)', gamma: 1.400, molarMass: 28.01 },
    oksigen:  { label: 'Oksigen (O₂)',  gamma: 1.395, molarMass: 32.00 },
    helium:   { label: 'Helium (He)',   gamma: 1.660, molarMass: 4.00 },
    argon:    { label: 'Argon (Ar)',    gamma: 1.667, molarMass: 39.95 },
    co2:      { label: 'Karbon dioksida (CO₂)', gamma: 1.289, molarMass: 44.01 },
    uap:      { label: 'Uap air (pendekatan)',  gamma: 1.330, molarMass: 18.02 },
  };

  function assertPositive(name, value) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new Error(name + ' harus bilangan positif (diterima: ' + value + ')');
    }
  }
  function assertGamma(gamma) {
    if (!Number.isFinite(gamma) || gamma <= 1 || gamma > 2) {
      throw new Error('gamma harus di antara 1 dan 2 (diterima: ' + gamma + ')');
    }
  }

  /** Kapasitas kalor molar dari gamma: cv = R/(γ−1), cp = γR/(γ−1). */
  function heatCapacities(gamma) {
    assertGamma(gamma);
    const cv = R / (gamma - 1);
    return { cv, cp: gamma * cv };
  }

  /**
   * Lengkapi keadaan gas ideal dari n dan dua di antara {P, V, T}.
   * Mengembalikan {n, P, V, T} yang konsisten dengan PV = nRT.
   */
  function makeState(input) {
    const { n } = input;
    assertPositive('n (mol)', n);
    let { P, V, T } = input;
    const given = [P, V, T].filter((x) => x !== undefined && x !== null).length;
    if (given < 2) throw new Error('Keadaan butuh dua di antara P, V, T');
    if (P != null) assertPositive('P (Pa)', P);
    if (V != null) assertPositive('V (m³)', V);
    if (T != null) assertPositive('T (K)', T);
    if (P == null) P = (n * R * T) / V;
    else if (V == null) V = (n * R * T) / P;
    else if (T == null) T = (P * V) / (n * R);
    // Jika ketiganya diberikan, periksa konsistensi (toleransi 0,1%).
    const residual = Math.abs(P * V - n * R * T) / (n * R * T);
    if (given === 3 && residual > 1e-3) {
      throw new Error('P, V, T tidak konsisten dengan PV = nRT (selisih ' +
        (residual * 100).toFixed(2) + '%)');
    }
    return { n, P, V, T };
  }

  /** Energi dalam & entalpi relatif terhadap 0 K (model cp/cv konstan). */
  function internalEnergy(state, gamma) {
    return state.n * heatCapacities(gamma).cv * state.T;
  }
  function enthalpy(state, gamma) {
    return state.n * heatCapacities(gamma).cp * state.T;
  }

  /**
   * Perubahan entropi gas ideal antara dua keadaan (fungsi keadaan):
   * ΔS = n·cv·ln(T2/T1) + n·R·ln(V2/V1). Berlaku untuk proses apa pun.
   */
  function entropyChange(s1, s2, gamma) {
    const { cv } = heatCapacities(gamma);
    return s1.n * cv * Math.log(s2.T / s1.T) + s1.n * R * Math.log(s2.V / s1.V);
  }

  const PROCESS_TYPES = ['isothermal', 'adiabatic', 'isobaric', 'isochoric', 'polytropic'];
  const PROCESS_LABELS = {
    isothermal: 'Isotermal (T tetap)',
    adiabatic: 'Adiabatik (Q = 0)',
    isobaric: 'Isobarik (P tetap)',
    isochoric: 'Isokhorik (V tetap)',
    polytropic: 'Politropik (PVᵏ tetap)',
  };

  /**
   * Hitung satu proses gas ideal.
   * type: salah satu PROCESS_TYPES.
   * target: tepat satu dari {P2}, {V2}, {T2} — keadaan akhir ditentukan
   *         oleh kendala proses + persamaan gas ideal.
   * options: {gamma, k} — k hanya untuk politropik (default 1,2).
   * Hasil: {type, s1, s2, W, Q, dU, dH, dS} dengan Q = dU + W persis.
   */
  function process(type, s1, target, options) {
    if (!PROCESS_TYPES.includes(type)) throw new Error('Jenis proses tidak dikenal: ' + type);
    const gamma = (options && options.gamma) || 1.4;
    assertGamma(gamma);
    const k = options && options.k !== undefined ? options.k : 1.2;
    if (type === 'polytropic') assertPositive('eksponen politropik k', k);
    const keys = ['P2', 'V2', 'T2'].filter((key) => target && target[key] != null);
    if (keys.length !== 1) throw new Error('Target proses harus tepat satu dari P2, V2, T2');
    const key = keys[0];
    assertPositive(key, target[key]);
    const n = s1.n;
    let P2; let V2; let T2;

    if (type === 'isothermal') {
      T2 = s1.T;
      if (key === 'T2' && Math.abs(target.T2 - s1.T) > 1e-9) {
        throw new Error('Proses isotermal tidak bisa mengubah T');
      }
      if (key === 'V2') V2 = target.V2;
      else if (key === 'P2') V2 = (n * R * T2) / target.P2;
      else throw new Error('Isotermal butuh target V2 atau P2');
      P2 = (n * R * T2) / V2;
    } else if (type === 'isobaric') {
      P2 = s1.P;
      if (key === 'P2' && Math.abs(target.P2 - s1.P) / s1.P > 1e-12) {
        throw new Error('Proses isobarik tidak bisa mengubah P');
      }
      if (key === 'V2') { V2 = target.V2; T2 = (P2 * V2) / (n * R); }
      else if (key === 'T2') { T2 = target.T2; V2 = (n * R * T2) / P2; }
      else throw new Error('Isobarik butuh target V2 atau T2');
    } else if (type === 'isochoric') {
      V2 = s1.V;
      if (key === 'V2' && Math.abs(target.V2 - s1.V) / s1.V > 1e-12) {
        throw new Error('Proses isokhorik tidak bisa mengubah V');
      }
      if (key === 'T2') T2 = target.T2;
      else if (key === 'P2') T2 = (target.P2 * V2) / (n * R);
      else throw new Error('Isokhorik butuh target T2 atau P2');
      P2 = (n * R * T2) / V2;
    } else {
      // Adiabatik (eksponen gamma) dan politropik (eksponen k) berbagi
      // relasi PV^m = tetap dan T·V^(m−1) = tetap.
      const m = type === 'adiabatic' ? gamma : k;
      if (Math.abs(m - 1) < 1e-12) {
        // Politropik k = 1 adalah isotermal.
        return process('isothermal', s1, target, { gamma });
      }
      if (key === 'V2') {
        V2 = target.V2;
        T2 = s1.T * Math.pow(s1.V / V2, m - 1);
      } else if (key === 'T2') {
        T2 = target.T2;
        V2 = s1.V * Math.pow(s1.T / T2, 1 / (m - 1));
      } else {
        P2 = target.P2;
        V2 = s1.V * Math.pow(s1.P / P2, 1 / m);
        T2 = (P2 * V2) / (n * R);
      }
      if (P2 == null) P2 = (n * R * T2) / V2;
    }

    const s2 = { n, P: P2, V: V2, T: T2 };
    const { cv, cp } = heatCapacities(gamma);
    const dU = n * cv * (T2 - s1.T);
    const dH = n * cp * (T2 - s1.T);
    let W;
    if (type === 'isothermal') W = n * R * s1.T * Math.log(V2 / s1.V);
    else if (type === 'isochoric') W = 0;
    else if (type === 'isobaric') W = s1.P * (V2 - s1.V);
    else {
      const m = type === 'adiabatic' ? gamma : k;
      W = (s1.P * s1.V - P2 * V2) / (m - 1);
    }
    const Q = type === 'adiabatic' ? 0 : dU + W;
    // Untuk adiabatik, dU + W harus nol secara analitik; pakai nilai
    // analitiknya agar hukum pertama tetap persis tanpa galat numerik.
    const dUFinal = type === 'adiabatic' ? -W : dU;
    return {
      type, label: PROCESS_LABELS[type], s1, s2,
      W, Q, dU: dUFinal, dH, dS: entropyChange(s1, s2, gamma),
    };
  }

  /**
   * Titik-titik kurva proses di bidang P–V (dan T) untuk digambar.
   * Interpolasi geometris pada V agar kurva adiabatik/isothermal halus;
   * isokhorik diinterpolasi pada T.
   */
  function processCurve(proc, gamma, steps) {
    const count = steps || 48;
    const { s1, s2 } = proc;
    const points = [];
    for (let i = 0; i <= count; i++) {
      const f = i / count;
      let V; let T;
      if (proc.type === 'isochoric') {
        V = s1.V;
        T = s1.T + (s2.T - s1.T) * f;
      } else {
        V = s1.V * Math.pow(s2.V / s1.V, f);
        // T mengikuti relasi proses; hitung ulang lewat sub-proses agar
        // konsisten untuk semua jenis (termasuk politropik).
        if (i === 0) T = s1.T;
        else if (i === count) T = s2.T;
        else {
          const sub = process(proc.type, s1, { V2: V },
            { gamma, k: proc.k });
          T = sub.s2.T;
        }
      }
      points.push({ V, T, P: (s1.n * R * T) / V, f });
    }
    return points;
  }

  /**
   * Rangkai siklus dari daftar spesifikasi proses berurutan.
   * specs: [{type, target, k?}, ...] — proses terakhir harus kembali
   * (hampir) ke keadaan awal; penyimpangan penutupan dilaporkan.
   */
  function buildCycle(specs, s1, gamma) {
    const states = [s1];
    const processes = [];
    let current = s1;
    for (const spec of specs) {
      const proc = process(spec.type, current, spec.target, { gamma, k: spec.k });
      proc.k = spec.k;
      proc.name = spec.name || proc.label;
      processes.push(proc);
      current = proc.s2;
      states.push(current);
    }
    const closureError = Math.max(
      Math.abs(current.P - s1.P) / s1.P,
      Math.abs(current.V - s1.V) / s1.V,
      Math.abs(current.T - s1.T) / s1.T,
    );
    return summarizeCycle(states.slice(0, -1), processes, gamma, closureError);
  }

  function summarizeCycle(states, processes, gamma, closureError) {
    const Wnet = processes.reduce((a, p) => a + p.W, 0);
    const Qin = processes.reduce((a, p) => a + Math.max(0, p.Q), 0);
    const Qout = processes.reduce((a, p) => a + Math.min(0, p.Q), 0); // negatif
    const volumes = states.map((s) => s.V);
    const temps = states.map((s) => s.T);
    const pressures = states.map((s) => s.P);
    const swept = Math.max(...volumes) - Math.min(...volumes);
    const Tmin = Math.min(...temps);
    const Tmax = Math.max(...temps);
    return {
      states, processes, gamma,
      Wnet, Qin, Qout,
      efficiency: Qin > 0 ? Wnet / Qin : 0,
      carnotEfficiency: 1 - Tmin / Tmax,
      mep: swept > 0 ? Wnet / swept : 0, // tekanan efektif rata-rata (Pa)
      sweptVolume: swept,
      Tmin, Tmax,
      Pmin: Math.min(...pressures), Pmax: Math.max(...pressures),
      Vmin: Math.min(...volumes), Vmax: Math.max(...volumes),
      compressionRatio: Math.max(...volumes) / Math.min(...volumes),
      closureError: closureError || 0,
      // Hukum pertama siklus: ΣΔU = 0 dan Wnet = Qin + Qout.
      firstLawResidual: Wnet - (Qin + Qout),
      entropyResidual: processes.reduce((a, p) => a + p.dS, 0),
    };
  }

  const CYCLE_DEFS = {
    otto: {
      label: 'Otto (bensin)',
      description: 'Kompresi adiabatik → pembakaran isokhorik → ekspansi adiabatik → buang isokhorik.',
      params: ['r', 'alpha'],
    },
    diesel: {
      label: 'Diesel',
      description: 'Kompresi adiabatik → pembakaran isobarik (cutoff) → ekspansi adiabatik → buang isokhorik.',
      params: ['r', 'rc'],
    },
    dual: {
      label: 'Dual / Sabathé',
      description: 'Gabungan Otto + Diesel: kalor masuk sebagian isokhorik, sebagian isobarik.',
      params: ['r', 'rp', 'rc'],
    },
    carnot: {
      label: 'Carnot',
      description: 'Dua isotermal + dua adiabatik — batas efisiensi maksimum antara dua reservoir.',
      params: ['Th', 're'],
    },
    stirling: {
      label: 'Stirling',
      description: 'Dua isotermal + dua isokhorik; dengan regenerator sempurna efisiensinya = Carnot.',
      params: ['Th', 'rv', 'regen'],
    },
    brayton: {
      label: 'Brayton (turbin gas)',
      description: 'Kompresi adiabatik → kalor isobarik → ekspansi adiabatik → buang isobarik.',
      params: ['rp', 'T3'],
    },
  };

  /**
   * Hitung siklus mesin kalor udara-standar.
   * params umum: {n=1, P1 (Pa), T1 (K), gamma=1.4}
   *  otto:    r (rasio kompresi), alpha = T3/T2 (kenaikan tekanan)
   *  diesel:  r, rc = V3/V2 (rasio cutoff)
   *  dual:    r, rp = P3/P2, rc = V4/V3
   *  carnot:  Th (suhu panas; T1 = Th), re = V2/V1 (ekspansi isotermal),
   *           Tc diambil dari params.Tc bila ada, selain itu T1 adalah Tc
   *           dan Th wajib > T1.
   *  stirling: Th, rv = Vmax/Vmin, regen = efektivitas regenerator 0..1
   *  brayton: rp = P2/P1 (rasio tekanan), T3 (suhu masuk turbin)
   */
  function computeCycle(name, params) {
    const def = CYCLE_DEFS[name];
    if (!def) throw new Error('Siklus tidak dikenal: ' + name);
    const p = Object.assign({ n: 1, P1: 101325, T1: 300, gamma: 1.4 }, params);
    assertPositive('n (mol)', p.n);
    assertPositive('P1 (Pa)', p.P1);
    assertPositive('T1 (K)', p.T1);
    assertGamma(p.gamma);
    const g = p.gamma;
    const s1 = makeState({ n: p.n, P: p.P1, T: p.T1 });
    let cycle;

    if (name === 'otto' || name === 'diesel' || name === 'dual') {
      const r = p.r;
      assertPositive('rasio kompresi r', r);
      if (r <= 1) throw new Error('Rasio kompresi r harus > 1');
      const V2 = s1.V / r;
      if (name === 'otto') {
        assertPositive('alpha (T3/T2)', p.alpha);
        if (p.alpha <= 1) throw new Error('alpha harus > 1 agar ada kalor masuk');
        // T3 ditentukan setelah kompresi; target isokhorik memakai P3
        // yang dihitung dari alpha × P2.
        const comp = process('adiabatic', s1, { V2 }, { gamma: g });
        cycle = buildCycle([
          { type: 'adiabatic', target: { V2 }, name: '1→2 Kompresi adiabatik' },
          { type: 'isochoric', target: { P2: comp.s2.P * p.alpha }, name: '2→3 Pembakaran isokhorik' },
          { type: 'adiabatic', target: { V2: s1.V }, name: '3→4 Ekspansi adiabatik' },
          { type: 'isochoric', target: { T2: s1.T }, name: '4→1 Buang isokhorik' },
        ], s1, g);
      } else if (name === 'diesel') {
        assertPositive('rasio cutoff rc', p.rc);
        if (p.rc <= 1) throw new Error('rc harus > 1 agar ada kalor masuk');
        if (p.rc >= r) throw new Error('rc harus < r (cutoff tidak boleh melewati volume awal)');
        cycle = buildCycle([
          { type: 'adiabatic', target: { V2 }, name: '1→2 Kompresi adiabatik' },
          { type: 'isobaric', target: { V2: V2 * p.rc }, name: '2→3 Pembakaran isobarik (cutoff)' },
          { type: 'adiabatic', target: { V2: s1.V }, name: '3→4 Ekspansi adiabatik' },
          { type: 'isochoric', target: { T2: s1.T }, name: '4→1 Buang isokhorik' },
        ], s1, g);
      } else {
        assertPositive('rasio tekanan rp', p.rp);
        assertPositive('rasio cutoff rc', p.rc);
        if (p.rp <= 1 || p.rc <= 1) throw new Error('rp dan rc harus > 1');
        if (p.rc >= r) throw new Error('rc harus < r');
        const comp = process('adiabatic', s1, { V2 }, { gamma: g });
        cycle = buildCycle([
          { type: 'adiabatic', target: { V2 }, name: '1→2 Kompresi adiabatik' },
          { type: 'isochoric', target: { P2: comp.s2.P * p.rp }, name: '2→3 Kalor isokhorik' },
          { type: 'isobaric', target: { V2: V2 * p.rc }, name: '3→4 Kalor isobarik (cutoff)' },
          { type: 'adiabatic', target: { V2: s1.V }, name: '4→5 Ekspansi adiabatik' },
          { type: 'isochoric', target: { T2: s1.T }, name: '5→1 Buang isokhorik' },
        ], s1, g);
      }
    } else if (name === 'carnot') {
      const Tc = p.T1;
      const Th = p.Th;
      assertPositive('Th (K)', Th);
      if (Th <= Tc) throw new Error('Th harus lebih besar dari T1 (Tc)');
      assertPositive('rasio ekspansi isotermal re', p.re);
      if (p.re <= 1) throw new Error('re harus > 1');
      // Mulai di titik terdingin-kompresi: 1 = (Tc, V1). Urutan:
      // adiabatik naik ke Th, isotermal mengembang, adiabatik turun
      // ke Tc, isotermal memampat kembali ke V1.
      const Vhot = s1.V * Math.pow(Tc / Th, 1 / (g - 1)); // volume saat tiba di Th
      cycle = buildCycle([
        { type: 'adiabatic', target: { T2: Th }, name: '1→2 Kompresi adiabatik ke Th' },
        { type: 'isothermal', target: { V2: Vhot * p.re }, name: '2→3 Ekspansi isotermal (kalor masuk)' },
        { type: 'adiabatic', target: { T2: Tc }, name: '3→4 Ekspansi adiabatik ke Tc' },
        { type: 'isothermal', target: { V2: s1.V }, name: '4→1 Kompresi isotermal (kalor buang)' },
      ], s1, g);
    } else if (name === 'stirling') {
      const Tc = p.T1;
      const Th = p.Th;
      assertPositive('Th (K)', Th);
      if (Th <= Tc) throw new Error('Th harus lebih besar dari T1 (Tc)');
      assertPositive('rasio volume rv', p.rv);
      if (p.rv <= 1) throw new Error('rv harus > 1');
      const regen = p.regen === undefined ? 1 : p.regen;
      if (!(regen >= 0 && regen <= 1)) throw new Error('Efektivitas regenerator harus 0..1');
      cycle = buildCycle([
        { type: 'isochoric', target: { T2: Th }, name: '1→2 Pemanasan isokhorik' },
        { type: 'isothermal', target: { V2: s1.V * p.rv }, name: '2→3 Ekspansi isotermal (kalor masuk)' },
        { type: 'isochoric', target: { T2: Tc }, name: '3→4 Pendinginan isokhorik' },
        { type: 'isothermal', target: { V2: s1.V }, name: '4→1 Kompresi isotermal (kalor buang)' },
      ], s1, g);
      // Regenerator menyimpan sebagian kalor isokhorik 3→4 untuk
      // dipakai lagi di 1→2. Kalor eksternal yang dibutuhkan turun
      // sebesar regen × Q(1→2); kerja bersih tidak berubah.
      const qIsochoricHeat = cycle.processes[0].Q;
      const qExternal = cycle.Qin - regen * qIsochoricHeat;
      cycle.regenEffectiveness = regen;
      cycle.qRegenerated = regen * qIsochoricHeat;
      cycle.QinExternal = qExternal;
      cycle.efficiency = cycle.Wnet / qExternal;
    } else if (name === 'brayton') {
      assertPositive('rasio tekanan rp', p.rp);
      if (p.rp <= 1) throw new Error('rp harus > 1');
      assertPositive('T3 (K)', p.T3);
      const comp = process('adiabatic', s1, { P2: s1.P * p.rp }, { gamma: g });
      if (p.T3 <= comp.s2.T) {
        throw new Error('T3 (' + Math.round(p.T3) + ' K) harus di atas suhu keluar kompresor (' +
          Math.round(comp.s2.T) + ' K) — naikkan T3 atau turunkan rp');
      }
      cycle = buildCycle([
        { type: 'adiabatic', target: { P2: s1.P * p.rp }, name: '1→2 Kompresi adiabatik (kompresor)' },
        { type: 'isobaric', target: { T2: p.T3 }, name: '2→3 Kalor isobarik (ruang bakar)' },
        { type: 'adiabatic', target: { P2: s1.P }, name: '3→4 Ekspansi adiabatik (turbin)' },
        { type: 'isobaric', target: { T2: s1.T }, name: '4→1 Buang isobarik' },
      ], s1, g);
      // Back-work ratio: kerja kompresor / kerja turbin.
      cycle.backWorkRatio = Math.abs(cycle.processes[0].W) / cycle.processes[2].W;
    }

    cycle.name = name;
    cycle.label = def.label;
    cycle.description = def.description;
    cycle.params = p;
    return cycle;
  }

  /** Efisiensi analitik Otto: η = 1 − r^(1−γ). */
  function ottoEfficiency(r, gamma) {
    assertPositive('r', r);
    assertGamma(gamma);
    return 1 - Math.pow(r, 1 - gamma);
  }
  /** Efisiensi analitik Diesel. */
  function dieselEfficiency(r, rc, gamma) {
    assertPositive('r', r);
    assertPositive('rc', rc);
    assertGamma(gamma);
    return 1 - (1 / Math.pow(r, gamma - 1)) *
      ((Math.pow(rc, gamma) - 1) / (gamma * (rc - 1)));
  }
  /** Efisiensi analitik Brayton: η = 1 − rp^((1−γ)/γ). */
  function braytonEfficiency(rp, gamma) {
    assertPositive('rp', rp);
    assertGamma(gamma);
    return 1 - Math.pow(rp, (1 - gamma) / gamma);
  }
  /** Efisiensi Carnot antara dua reservoir. */
  function carnotEfficiency(Th, Tc) {
    assertPositive('Th', Th);
    assertPositive('Tc', Tc);
    if (Th <= Tc) throw new Error('Th harus > Tc');
    return 1 - Tc / Th;
  }

  /**
   * Pindai satu parameter siklus dan kumpulkan efisiensi/kerja/Tmax.
   * Nilai yang tidak valid (mis. T3 di bawah suhu kompresor) ditandai
   * ok:false dengan alasannya, bukan menghentikan pindaian.
   */
  function sweepCycle(name, baseParams, param, values) {
    return values.map((value) => {
      try {
        const c = computeCycle(name, Object.assign({}, baseParams, { [param]: value }));
        return {
          value, ok: true,
          efficiency: c.efficiency, Wnet: c.Wnet, mep: c.mep,
          Tmax: c.Tmax, Pmax: c.Pmax, carnotEfficiency: c.carnotEfficiency,
        };
      } catch (err) {
        return { value, ok: false, error: err.message };
      }
    });
  }

  /** Bandingkan beberapa siklus; urutkan dari efisiensi tertinggi. */
  function compareCycles(entries) {
    const results = entries.map((entry) => {
      try {
        const c = computeCycle(entry.name, entry.params);
        return { name: entry.name, label: c.label, ok: true, cycle: c };
      } catch (err) {
        return { name: entry.name, label: (CYCLE_DEFS[entry.name] || {}).label || entry.name, ok: false, error: err.message };
      }
    });
    results.sort((a, b) => {
      if (a.ok && b.ok) return b.cycle.efficiency - a.cycle.efficiency;
      return a.ok ? -1 : b.ok ? 1 : 0;
    });
    return results;
  }

  /**
   * Periksa batas material/tekanan: suhu & tekanan puncak siklus
   * terhadap batas yang diberikan. Mengembalikan daftar pelanggaran.
   */
  function checkLimits(cycle, limits) {
    const violations = [];
    if (limits && limits.maxTempK && cycle.Tmax > limits.maxTempK) {
      violations.push({
        kind: 'temperature', value: cycle.Tmax, limit: limits.maxTempK,
        message: 'Suhu puncak ' + Math.round(cycle.Tmax) + ' K melewati batas material ' +
          Math.round(limits.maxTempK) + ' K',
      });
    }
    if (limits && limits.maxPressurePa && cycle.Pmax > limits.maxPressurePa) {
      violations.push({
        kind: 'pressure', value: cycle.Pmax, limit: limits.maxPressurePa,
        message: 'Tekanan puncak ' + (cycle.Pmax / 1e6).toFixed(2) + ' MPa melewati batas ' +
          (limits.maxPressurePa / 1e6).toFixed(2) + ' MPa',
      });
    }
    if (cycle.efficiency > cycle.carnotEfficiency + 1e-9 && cycle.name !== 'stirling') {
      violations.push({
        kind: 'second-law', value: cycle.efficiency, limit: cycle.carnotEfficiency,
        message: 'Efisiensi melewati batas Carnot — periksa parameter',
      });
    }
    return violations;
  }

  /**
   * Eksergi (kerja berguna maksimum) gas ideal relatif terhadap
   * lingkungan (T0, P0): B = n[cv(T−T0) − T0(cv·ln(T/T0) + R·ln(V/V0))]
   * dengan V0 = nRT0/P0. Bernilai 0 tepat di keadaan lingkungan.
   */
  function exergy(state, gamma, T0, P0) {
    const t0 = T0 || 298.15;
    const p0 = P0 || 101325;
    assertPositive('T0', t0);
    assertPositive('P0', p0);
    const { cv } = heatCapacities(gamma);
    const V0 = (state.n * R * t0) / p0;
    return state.n * (cv * (state.T - t0) -
      t0 * (cv * Math.log(state.T / t0) + R * Math.log(state.V / V0)));
  }

  /** Insight otomatis berbahasa Indonesia dari hasil siklus. */
  function insights(cycle, limits) {
    const out = [];
    const pct = (x) => (x * 100).toFixed(1).replace('.', ',') + '%';
    out.push('Efisiensi termal ' + pct(cycle.efficiency) + ' dari batas Carnot ' +
      pct(cycle.carnotEfficiency) + ' antara ' + Math.round(cycle.Tmin) + ' K dan ' +
      Math.round(cycle.Tmax) + ' K — tercapai ' +
      pct(cycle.carnotEfficiency > 0 ? cycle.efficiency / cycle.carnotEfficiency : 0) +
      ' dari batas teoritisnya.');
    const qInShown = cycle.QinExternal !== undefined ? cycle.QinExternal : cycle.Qin;
    out.push('Dari ' + Math.round(qInShown) + ' J kalor eksternal masuk per siklus, ' +
      Math.round(cycle.Wnet) + ' J menjadi kerja bersih dan ' +
      Math.round(qInShown - cycle.Wnet) + ' J terbuang.');
    if (cycle.name === 'otto') {
      out.push('Pada Otto, efisiensi hanya ditentukan rasio kompresi r = ' +
        cycle.params.r + ' (η = 1 − r^(1−γ)); menaikkan r menaikkan η tetapi juga ' +
        'tekanan/suhu puncak dan risiko knocking.');
    }
    if (cycle.name === 'diesel') {
      out.push('Cutoff rc = ' + cycle.params.rc + ' yang lebih kecil mendekatkan Diesel ke Otto; ' +
        'rc besar berarti pembakaran lama dan efisiensi turun.');
    }
    if (cycle.name === 'brayton' && cycle.backWorkRatio !== undefined) {
      out.push('Back-work ratio ' + pct(cycle.backWorkRatio) + ': kompresor menyedot porsi ' +
        'sebesar itu dari kerja turbin, jadi efisiensi komponen sangat menentukan di Brayton.');
    }
    if (cycle.name === 'stirling') {
      out.push('Regenerator efektivitas ' + pct(cycle.regenEffectiveness || 0) +
        ' mendaur ulang ' + Math.round(cycle.qRegenerated || 0) +
        ' J kalor isokhorik; pada 100% efisiensinya menyamai Carnot.');
    }
    if (cycle.name === 'carnot') {
      out.push('Carnot adalah batas atas semua mesin kalor di antara dua suhu ini — ' +
        'tetapi daya per volumenya kecil karena kalor hanya bertukar secara isotermal.');
    }
    for (const v of checkLimits(cycle, limits)) out.push('⚠ ' + v.message + '.');
    return out;
  }

  // ---- Konversi satuan ----
  const units = {
    kPaToPa: (x) => x * 1000,
    paToKPa: (x) => x / 1000,
    barToPa: (x) => x * 1e5,
    atmToPa: (x) => x * 101325,
    paToAtm: (x) => x / 101325,
    literToM3: (x) => x / 1000,
    m3ToLiter: (x) => x * 1000,
    celsiusToKelvin: (x) => x + 273.15,
    kelvinToCelsius: (x) => x - 273.15,
  };

  const api = {
    R, GASES, PROCESS_TYPES, PROCESS_LABELS, CYCLE_DEFS,
    heatCapacities, makeState, internalEnergy, enthalpy, entropyChange,
    process, processCurve, buildCycle, computeCycle,
    ottoEfficiency, dieselEfficiency, braytonEfficiency, carnotEfficiency,
    sweepCycle, compareCycles, checkLimits, exergy, insights, units,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TermoCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
