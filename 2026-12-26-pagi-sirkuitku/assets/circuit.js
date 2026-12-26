'use strict';
/* SirkuitKu — logika inti: Modified Nodal Analysis (MNA) untuk rangkaian DC.
   File ini murni (tanpa DOM) sehingga bisa di-require dari Node untuk pengujian,
   dan dipakai di browser lewat window.SirkuitKu. */

const TYPES = ['voltage', 'current', 'resistor', 'led', 'switch'];
const TYPE_LABELS = {
  voltage: 'Sumber tegangan', current: 'Sumber arus', resistor: 'Resistor',
  led: 'LED', switch: 'Saklar'
};
const EPS = 1e-12;

let uidCounter = 0;
function uid(prefix) {
  uidCounter += 1;
  return (prefix || 'c') + Date.now().toString(36) + uidCounter.toString(36) +
    Math.floor(Math.random() * 1e6).toString(36);
}

function makeComponent(partial) {
  const p = partial || {};
  return {
    id: p.id || uid('c'),
    name: String(p.name || 'Komponen'),
    type: TYPES.includes(p.type) ? p.type : 'resistor',
    from: String(p.from || 'A').trim() || 'A',
    to: String(p.to || 'GND').trim() || 'GND',
    value: Number.isFinite(Number(p.value)) ? Number(p.value) : 0,
    rating: Number.isFinite(Number(p.rating)) && Number(p.rating) > 0 ? Number(p.rating) : 0.25,
    vf: Number.isFinite(Number(p.vf)) && Number(p.vf) >= 0 ? Number(p.vf) : 2.0,
    rd: Number.isFinite(Number(p.rd)) && Number(p.rd) > 0 ? Number(p.rd) : 10,
    closed: p.closed !== false,
    enabled: p.enabled !== false
  };
}

function cloneCircuit(circuit) {
  return {
    name: String((circuit && circuit.name) || 'Rangkaian'),
    components: ((circuit && circuit.components) || []).map(makeComponent)
  };
}

/* ---------- Format satuan (engineering) ---------- */
function trimNumber(x) {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const abs = Math.abs(x);
  const digits = abs >= 100 ? 1 : abs >= 10 ? 2 : 3;
  let s = x.toFixed(digits);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s.replace('.', ',');
}
function formatUnit(value, unit) {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs !== 0 && abs < 1e-9) return trimNumber(value * 1e12) + ' p' + unit;
  if (abs !== 0 && abs < 1e-6) return trimNumber(value * 1e9) + ' n' + unit;
  if (abs !== 0 && abs < 1e-3) return trimNumber(value * 1e6) + ' µ' + unit;
  if (abs !== 0 && abs < 1) return trimNumber(value * 1e3) + ' m' + unit;
  if (abs >= 1e6) return trimNumber(value / 1e6) + ' M' + unit;
  if (abs >= 1e3) return trimNumber(value / 1e3) + ' k' + unit;
  return trimNumber(value) + ' ' + unit;
}
const formatVoltage = (v) => formatUnit(v, 'V');
const formatCurrent = (a) => formatUnit(a, 'A');
const formatPower = (w) => formatUnit(w, 'W');
const formatResistance = (r) => (r === null || r === undefined || !Number.isFinite(r) ? '—' : formatUnit(r, 'Ω'));

/* ---------- Validasi impor ---------- */
function validateCircuit(data) {
  const errors = [];
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, errors: ['Data harus berupa objek JSON rangkaian.'], circuit: null };
  }
  if (!Array.isArray(data.components)) {
    return { ok: false, errors: ['Field "components" harus berupa array.'], circuit: null };
  }
  if (data.components.length === 0) errors.push('Rangkaian kosong: minimal satu komponen.');
  if (data.components.length > 200) errors.push('Terlalu banyak komponen (maksimum 200).');
  const seen = new Set();
  data.components.forEach((raw, i) => {
    const at = 'Komponen ke-' + (i + 1) + ': ';
    if (!raw || typeof raw !== 'object') { errors.push(at + 'harus berupa objek.'); return; }
    if (!TYPES.includes(raw.type)) errors.push(at + 'tipe "' + raw.type + '" tidak dikenal.');
    if (typeof raw.name !== 'string' || !raw.name.trim()) errors.push(at + 'nama wajib diisi.');
    if (typeof raw.from !== 'string' || !raw.from.trim()) errors.push(at + 'node asal wajib diisi.');
    if (typeof raw.to !== 'string' || !raw.to.trim()) errors.push(at + 'node tujuan wajib diisi.');
    if (raw.from && raw.to && String(raw.from).trim() === String(raw.to).trim()) {
      errors.push(at + 'node asal dan tujuan tidak boleh sama.');
    }
    if (raw.type !== 'switch' && raw.type !== 'led' && !Number.isFinite(Number(raw.value))) {
      errors.push(at + 'nilai harus berupa angka.');
    }
    if (raw.type === 'resistor' && !(Number(raw.value) > 0)) {
      errors.push(at + 'resistansi harus lebih besar dari 0 Ω.');
    }
    if (raw.type === 'led') {
      if (raw.vf !== undefined && !(Number(raw.vf) >= 0)) errors.push(at + 'Vf LED harus >= 0 V.');
      if (raw.rd !== undefined && !(Number(raw.rd) > 0)) errors.push(at + 'resistansi dinamis LED harus > 0 Ω.');
    }
    if (raw.id) {
      if (seen.has(raw.id)) errors.push(at + 'id duplikat "' + raw.id + '".');
      seen.add(raw.id);
    }
  });
  if (errors.length) return { ok: false, errors, circuit: null };
  return { ok: true, errors: [], circuit: cloneCircuit(data) };
}

/* ---------- Gaussian elimination dengan partial pivoting ---------- */
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => row.concat(b[i]));
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null; // singular
    if (pivot !== col) { const t = M[col]; M[col] = M[pivot]; M[pivot] = t; }
    const piv = M[col][col];
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = M[r][col] / piv;
      if (factor === 0) continue;
      for (let c = col; c <= n; c += 1) M[r][c] -= factor * M[col][c];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/* Deteksi loop tegangan tak konsisten (hubung singkat sumber tegangan).
   Bangun graf kendala tegangan: sumber tegangan + saklar tertutup.
   Beri potensial relatif via BFS; konflik potensial = loop tak konsisten. */
function findVoltageLoopConflict(active) {
  const edges = [];
  active.forEach((c) => {
    if (c.type === 'voltage') edges.push({ c, diff: c.value });
    if (c.type === 'switch' && c.closed) edges.push({ c, diff: 0 });
  });
  const adj = new Map();
  const link = (a, b2, d, c) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ node: b2, delta: d, c });
  };
  // V(from) - V(to) = diff  =>  V(to) = V(from) - diff ; V(from) = V(to) + diff
  edges.forEach(({ c, diff }) => { link(c.from, c.to, -diff, c); link(c.to, c.from, diff, c); });
  const potential = new Map();
  for (const start of adj.keys()) {
    if (potential.has(start)) continue;
    potential.set(start, 0);
    const queue = [start];
    while (queue.length) {
      const node = queue.shift();
      for (const e of adj.get(node) || []) {
        const expected = potential.get(node) + e.delta;
        if (!potential.has(e.node)) { potential.set(e.node, expected); queue.push(e.node); }
        else if (Math.abs(potential.get(e.node) - expected) > 1e-9) {
          return { component: e.c, expected, actual: potential.get(e.node) };
        }
      }
    }
  }
  return null;
}

function circuitError(code, message) {
  return { ok: false, code, message, nodeVoltages: {}, components: [], warnings: [message] };
}

/* ---------- Solver MNA utama ---------- */
function solveCircuit(input) {
  const circuit = cloneCircuit(input || {});
  const active = circuit.components.filter((c) => c.enabled);
  if (active.length === 0) return circuitError('EMPTY', 'Belum ada komponen aktif. Tambahkan komponen atau pilih preset.');

  for (const c of active) {
    if (c.type === 'resistor' && !(c.value > 0)) {
      return circuitError('ZERO_RESISTANCE', 'Resistor "' + c.name + '" bernilai 0 Ω atau negatif. Gunakan nilai > 0 Ω (saklar tertutup untuk hubungan ideal).');
    }
    if (c.from === c.to) {
      return circuitError('SAME_NODE', 'Komponen "' + c.name + '" menghubungkan node yang sama (' + c.from + ').');
    }
  }

  const connected = active.filter((c) => !(c.type === 'switch' && !c.closed));
  const nodeSet = new Set();
  connected.forEach((c) => { nodeSet.add(c.from); nodeSet.add(c.to); });
  if (!nodeSet.has('GND')) {
    return circuitError('NO_GND', 'Node GND (referensi 0 V) tidak ada. Hubungkan minimal satu komponen ke node bernama GND.');
  }

  const conflict = findVoltageLoopConflict(active);
  if (conflict) {
    return circuitError('SHORT_CIRCUIT',
      'Hubung singkat / loop tegangan tak konsisten terdeteksi di sekitar "' + conflict.component.name +
      '": kendala tegangan saling bertentangan (selisih ' + formatVoltage(Math.abs(conflict.expected - conflict.actual)) +
      '). Periksa sumber tegangan yang terhubung paralel atau terhubung singkat oleh saklar.');
  }

  const nodes = [...nodeSet].filter((n) => n !== 'GND').sort();
  const nodeIndex = new Map(nodes.map((n, i) => [n, i]));
  const voltageBranches = active.filter((c) => c.type === 'voltage' || (c.type === 'switch' && c.closed));
  const branchIndex = new Map(voltageBranches.map((c, i) => [c.id, nodes.length + i]));
  const size = nodes.length + voltageBranches.length;

  // Keadaan LED untuk iterasi: mulai menyala, lalu sesuaikan.
  const ledState = new Map(active.filter((c) => c.type === 'led').map((c) => [c.id, true]));
  let solution = null;
  let iterations = 0;

  for (iterations = 0; iterations < 50; iterations += 1) {
    const A = Array.from({ length: size }, () => new Array(size).fill(0));
    const b = new Array(size).fill(0);
    const stampConductance = (from, to, g) => {
      const i = nodeIndex.get(from); const j = nodeIndex.get(to);
      if (i !== undefined) A[i][i] += g;
      if (j !== undefined) A[j][j] += g;
      if (i !== undefined && j !== undefined) { A[i][j] -= g; A[j][i] -= g; }
    };
    const stampCurrentSource = (from, to, amps) => { // arus mengalir from -> to
      const i = nodeIndex.get(from); const j = nodeIndex.get(to);
      if (i !== undefined) b[i] -= amps;
      if (j !== undefined) b[j] += amps;
    };

    active.forEach((c) => {
      if (c.type === 'resistor') {
        stampConductance(c.from, c.to, 1 / c.value);
      } else if (c.type === 'current') {
        stampCurrentSource(c.from, c.to, c.value);
      } else if (c.type === 'led') {
        if (ledState.get(c.id)) {
          const g = 1 / c.rd;
          stampConductance(c.from, c.to, g);
          // I = G*(Vdiff - Vf): suku -G*Vf dipindah ke ruas kanan.
          const i = nodeIndex.get(c.from); const j = nodeIndex.get(c.to);
          if (i !== undefined) b[i] += g * c.vf;
          if (j !== undefined) b[j] -= g * c.vf;
        } else {
          stampConductance(c.from, c.to, 1e-9); // bocor sangat kecil agar tegangan terdefinisi
        }
      } else if (c.type === 'voltage' || (c.type === 'switch' && c.closed)) {
        const k = branchIndex.get(c.id);
        const i = nodeIndex.get(c.from); const j = nodeIndex.get(c.to);
        const v = c.type === 'voltage' ? c.value : 0;
        if (i !== undefined) { A[i][k] += 1; A[k][i] += 1; }
        if (j !== undefined) { A[j][k] -= 1; A[k][j] -= 1; }
        b[k] = v;
      }
    });

    solution = size === 0 ? [] : solveLinear(A, b);
    if (!solution) {
      return circuitError('FLOATING_NODE',
        'Rangkaian tidak dapat diselesaikan: ada node melayang (floating) atau kendala redundan. ' +
        'Pastikan setiap node punya jalur DC ke GND dan tidak ada sumber tegangan paralel yang identik.');
    }

    const voltageOf = (node) => (node === 'GND' ? 0 : solution[nodeIndex.get(node)]);
    let changed = false;
    active.filter((c) => c.type === 'led').forEach((c) => {
      const vdiff = voltageOf(c.from) - voltageOf(c.to);
      const on = ledState.get(c.id);
      const current = on ? (vdiff - c.vf) / c.rd : vdiff * 1e-9;
      if (on && current < -1e-12) { ledState.set(c.id, false); changed = true; }
      if (!on && vdiff > c.vf + 1e-9) { ledState.set(c.id, true); changed = true; }
    });
    if (!changed) break;
  }

  const nodeVoltages = { GND: 0 };
  nodes.forEach((n) => { nodeVoltages[n] = solution[nodeIndex.get(n)]; });
  const voltageOf = (node) => (node === 'GND' ? 0 : (nodeVoltages[node] !== undefined ? nodeVoltages[node] : 0));

  const results = circuit.components.map((c) => {
    const vdiff = voltageOf(c.from) - voltageOf(c.to);
    let current = 0;
    if (!c.enabled || (c.type === 'switch' && !c.closed)) current = 0;
    else if (c.type === 'resistor') current = vdiff / c.value;
    else if (c.type === 'current') current = c.value;
    else if (c.type === 'led') current = ledState.get(c.id) ? (vdiff - c.vf) / c.rd : vdiff * 1e-9;
    else if (c.type === 'voltage' || c.type === 'switch') current = solution[branchIndex.get(c.id)] || 0;
    const powerAbsorbed = vdiff * current;
    return Object.assign({}, c, {
      voltage: vdiff, current, power: powerAbsorbed,
      ledOn: c.type === 'led' ? Boolean(c.enabled && ledState.get(c.id) && current > 1e-9) : undefined
    });
  });

  let totalSupplied = 0; let totalLoad = 0;
  results.forEach((r) => {
    if (r.power < 0) totalSupplied += -r.power; else totalLoad += r.power;
  });

  const mainSource = results.find((r) => r.type === 'voltage' && r.enabled);
  let equivalentResistance = null;
  if (mainSource && Math.abs(mainSource.value) > EPS) {
    const suppliedCurrent = -mainSource.current; // arus keluar dari terminal +
    if (suppliedCurrent > 1e-12) equivalentResistance = Math.abs(mainSource.value) / suppliedCurrent;
  }

  const result = {
    ok: true, code: 'OK', message: 'Rangkaian berhasil diselesaikan dengan MNA.',
    nodeVoltages, nodes: ['GND'].concat(nodes), components: results,
    totalSupplied, totalLoad, balanceError: Math.abs(totalSupplied - totalLoad),
    equivalentResistance, mainSourceName: mainSource ? mainSource.name : null,
    iterations: iterations + 1, warnings: []
  };
  result.warnings = analyzeWarnings(circuit, result);
  result.insights = buildInsights(circuit, result);
  return result;
}

/* ---------- Peringatan & insight ---------- */
function analyzeWarnings(circuit, result) {
  const warnings = [];
  if (!result || !result.ok) return warnings;
  result.components.forEach((r) => {
    if (!r.enabled) return;
    if (r.type === 'resistor' && r.power > r.rating) {
      warnings.push('Resistor "' + r.name + '" menyerap ' + formatPower(r.power) +
        ', melebihi rating ' + formatPower(r.rating) + ' — berisiko panas/rusak.');
    }
    if (r.type === 'led' && r.current > 0.02) {
      warnings.push('LED "' + r.name + '" dialiri ' + formatCurrent(r.current) +
        ' (> 20 mA) — arus berlebih untuk LED indikator umum.');
    }
    if (r.type === 'led' && r.voltage < -5) {
      warnings.push('LED "' + r.name + '" mendapat tegangan balik ' + formatVoltage(r.voltage) +
        ' yang mungkin melebihi batas balik LED umum (~5 V).');
    }
    if (Math.abs(r.current) > 100) {
      warnings.push('Arus sangat besar pada "' + r.name + '" (' + formatCurrent(r.current) +
        ') — kemungkinan hubung singkat.');
    }
  });
  if (result.balanceError > 1e-6 && result.balanceError > result.totalSupplied * 1e-6) {
    warnings.push('Keseimbangan energi tidak tertutup (selisih ' + formatPower(result.balanceError) + ').');
  }
  return warnings;
}

function buildInsights(circuit, result) {
  const insights = [];
  if (!result || !result.ok) return insights;
  const loads = result.components.filter((r) => r.enabled && r.power > 0)
    .sort((a, b) => b.power - a.power);
  if (loads.length) {
    insights.push('Komponen paling boros: ' + loads[0].name + ' menyerap ' +
      formatPower(loads[0].power) + ' (' +
      (result.totalLoad > 0 ? trimNumber((loads[0].power / result.totalLoad) * 100) : '0') +
      '% dari total beban).');
  }
  const useful = result.components
    .filter((r) => r.enabled && (r.type === 'resistor' || r.type === 'led') && r.power > 0)
    .reduce((s, r) => s + r.power, 0);
  if (result.totalSupplied > 0) {
    insights.push('Efisiensi penyaluran ke beban resistif/LED: ' +
      trimNumber(Math.min(100, (useful / result.totalSupplied) * 100)) + '% dari daya sumber ' +
      formatPower(result.totalSupplied) + '.');
  }
  if (result.equivalentResistance !== null) {
    insights.push('Resistansi ekivalen yang dilihat sumber utama' +
      (result.mainSourceName ? ' (' + result.mainSourceName + ')' : '') + ': ' +
      formatResistance(result.equivalentResistance) + '.');
  }
  // Deteksi pembagi tegangan sederhana: node tengah diapit dua resistor,
  // ujung lain salah satunya GND dan satunya node bertegangan sumber.
  const resistors = result.components.filter((r) => r.type === 'resistor' && r.enabled);
  for (const mid of Object.keys(result.nodeVoltages)) {
    if (mid === 'GND') continue;
    const touching = resistors.filter((r) => r.from === mid || r.to === mid);
    if (touching.length !== 2) continue;
    const others = touching.map((r) => (r.from === mid ? r.to : r.from));
    if (others.includes('GND')) {
      insights.push('Pembagi tegangan terdeteksi di node ' + mid + ': tegangan keluaran ' +
        formatVoltage(result.nodeVoltages[mid]) + ' dari ' + touching[0].name + ' dan ' + touching[1].name + '.');
      break;
    }
  }
  const led = result.components.find((r) => r.type === 'led' && r.enabled);
  if (led) {
    insights.push(led.ledOn
      ? 'LED ' + led.name + ' menyala dengan arus ' + formatCurrent(led.current) + '.'
      : 'LED ' + led.name + ' mati (tegangan maju belum tercapai atau terbalik).');
  }
  return insights;
}

/* ---------- Preset ---------- */
function comp(name, type, from, to, value, extra) {
  return makeComponent(Object.assign({ name, type, from, to, value }, extra || {}));
}
const PRESETS = [
  {
    id: 'pembagi-tegangan', name: 'Pembagi Tegangan',
    description: 'Sumber 10 V dibagi R1 1 kΩ dan R2 2 kΩ; node OUT sekitar 6,67 V.',
    circuit: { name: 'Pembagi Tegangan', components: [
      comp('V1', 'voltage', 'VCC', 'GND', 10),
      comp('R1', 'resistor', 'VCC', 'OUT', 1000, { rating: 0.25 }),
      comp('R2', 'resistor', 'OUT', 'GND', 2000, { rating: 0.25 })
    ] }
  },
  {
    id: 'paralel-resistor', name: 'Resistor Paralel',
    description: 'Tiga resistor paralel pada 12 V; arus total adalah jumlah arus cabang.',
    circuit: { name: 'Resistor Paralel', components: [
      comp('V1', 'voltage', 'VCC', 'GND', 12),
      comp('R1', 'resistor', 'VCC', 'GND', 100, { rating: 2 }),
      comp('R2', 'resistor', 'VCC', 'GND', 220, { rating: 1 }),
      comp('R3', 'resistor', 'VCC', 'GND', 470, { rating: 0.5 })
    ] }
  },
  {
    id: 'jembatan-wheatstone', name: 'Jembatan Wheatstone Seimbang',
    description: 'Empat lengan seimbang; beda tegangan node tengah B dan D mendekati nol.',
    circuit: { name: 'Jembatan Wheatstone', components: [
      comp('V1', 'voltage', 'VCC', 'GND', 10),
      comp('R1', 'resistor', 'VCC', 'B', 1000),
      comp('R2', 'resistor', 'B', 'GND', 1000),
      comp('R3', 'resistor', 'VCC', 'D', 2000),
      comp('R4', 'resistor', 'D', 'GND', 2000),
      comp('Rg', 'resistor', 'B', 'D', 10000)
    ] }
  },
  {
    id: 'led-pembatas', name: 'LED + Resistor Pembatas',
    description: 'LED merah (Vf 2 V) pada 5 V dengan resistor pembatas 220 Ω.',
    circuit: { name: 'LED + Resistor Pembatas', components: [
      comp('V1', 'voltage', 'VCC', 'GND', 5),
      comp('R1', 'resistor', 'VCC', 'ANODA', 220, { rating: 0.25 }),
      comp('LED1', 'led', 'ANODA', 'GND', 0, { vf: 2.0, rd: 10 })
    ] }
  },
  {
    id: 'dua-loop', name: 'Dua Loop (Kirchhoff)',
    description: 'Dua sumber dan tiga resistor; cocok untuk memeriksa hukum Kirchhoff.',
    circuit: { name: 'Dua Loop Kirchhoff', components: [
      comp('V1', 'voltage', 'A', 'GND', 12),
      comp('R1', 'resistor', 'A', 'B', 100, { rating: 1 }),
      comp('R2', 'resistor', 'B', 'GND', 200, { rating: 1 }),
      comp('R3', 'resistor', 'B', 'C', 150, { rating: 1 }),
      comp('V2', 'voltage', 'C', 'GND', 6)
    ] }
  },
  {
    id: 'saklar-led', name: 'Saklar Mengendalikan LED',
    description: 'Saklar tertutup menyalakan LED; buka saklar untuk memutus arus.',
    circuit: { name: 'Saklar Mengendalikan LED', components: [
      comp('V1', 'voltage', 'VCC', 'GND', 5),
      comp('S1', 'switch', 'VCC', 'SW', 0, { closed: true }),
      comp('R1', 'resistor', 'SW', 'ANODA', 330, { rating: 0.25 }),
      comp('LED1', 'led', 'ANODA', 'GND', 0, { vf: 2.0, rd: 10 })
    ] }
  }
];

function getPreset(id) {
  const preset = PRESETS.find((p) => p.id === id);
  return preset ? cloneCircuit(preset.circuit) : null;
}

function toCSV(result) {
  const lines = ['Bagian,Nama,Tipe,Node asal,Node tujuan,Tegangan (V),Arus (A),Daya serap (W)'];
  if (!result || !result.ok) return lines.join('\n') + '\n';
  Object.keys(result.nodeVoltages).sort().forEach((node) => {
    lines.push(['Node', node, '', '', '', result.nodeVoltages[node].toPrecision(10), '', ''].join(','));
  });
  result.components.forEach((r) => {
    lines.push(['Komponen', '"' + String(r.name).replace(/"/g, '""') + '"', r.type, r.from, r.to,
      r.voltage.toPrecision(10), r.current.toPrecision(10), r.power.toPrecision(10)].join(','));
  });
  lines.push(['Ringkasan', 'Total daya sumber', '', '', '', '', '', result.totalSupplied.toPrecision(10)].join(','));
  lines.push(['Ringkasan', 'Total daya beban', '', '', '', '', '', result.totalLoad.toPrecision(10)].join(','));
  return lines.join('\n') + '\n';
}

const api = {
  TYPES, TYPE_LABELS, uid, makeComponent, cloneCircuit, validateCircuit,
  solveCircuit, analyzeWarnings, buildInsights, findVoltageLoopConflict,
  formatVoltage, formatCurrent, formatPower, formatResistance, formatUnit,
  PRESETS, getPreset, toCSV
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.SirkuitKu = api;
