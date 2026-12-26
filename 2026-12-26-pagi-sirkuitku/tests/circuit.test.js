'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  solveCircuit, validateCircuit, getPreset, PRESETS,
  formatVoltage, formatCurrent, formatPower, formatResistance, toCSV
} = require('../assets/circuit.js');

const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} tidak mendekati ${expected}`);
const byName = (result, name) => result.components.find((c) => c.name === name);

test('pembagi tegangan eksak: OUT = 10 * 2k/(1k+2k)', () => {
  const r = solveCircuit(getPreset('pembagi-tegangan'));
  assert.equal(r.ok, true);
  close(r.nodeVoltages.OUT, 20 / 3, 1e-9);
  close(byName(r, 'R1').current, 10 / 3000, 1e-12);
});

test('resistor seri: arus sama dan tegangan terbagi', () => {
  const r = solveCircuit({ name: 'seri', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 9 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'MID', value: 100 },
    { name: 'R2', type: 'resistor', from: 'MID', to: 'GND', value: 200 }
  ] });
  assert.equal(r.ok, true);
  close(r.nodeVoltages.MID, 6);
  close(byName(r, 'R1').current, 0.03);
  close(byName(r, 'R2').current, 0.03);
});

test('resistor paralel: resistansi ekivalen dan arus cabang', () => {
  const r = solveCircuit(getPreset('paralel-resistor'));
  assert.equal(r.ok, true);
  const req = 1 / (1 / 100 + 1 / 220 + 1 / 470);
  close(r.equivalentResistance, req, 1e-9);
  close(byName(r, 'R1').current, 0.12);
  close(-byName(r, 'V1').current, 12 / req, 1e-12);
});

test('jembatan Wheatstone seimbang: beda node tengah nol', () => {
  const r = solveCircuit(getPreset('jembatan-wheatstone'));
  assert.equal(r.ok, true);
  close(r.nodeVoltages.B - r.nodeVoltages.D, 0, 1e-9);
  close(byName(r, 'Rg').current, 0, 1e-12);
});

test('dua loop memenuhi hukum Kirchhoff (KCL di node B)', () => {
  const r = solveCircuit(getPreset('dua-loop'));
  assert.equal(r.ok, true);
  // KCL node B: arus masuk dari R1 = keluar ke R2 + R3
  close(byName(r, 'R1').current, byName(r, 'R2').current + byName(r, 'R3').current, 1e-12);
  // Nilai analitik: (12-Vb)/100 = Vb/200 + (Vb-6)/150
  const vb = (12 / 100 + 6 / 150) / (1 / 100 + 1 / 200 + 1 / 150);
  close(r.nodeVoltages.B, vb, 1e-9);
});

test('sumber arus menggerakkan resistor paralel', () => {
  const r = solveCircuit({ name: 'arus', components: [
    { name: 'I1', type: 'current', from: 'GND', to: 'A', value: 0.01 },
    { name: 'R1', type: 'resistor', from: 'A', to: 'GND', value: 1000 }
  ] });
  assert.equal(r.ok, true);
  close(r.nodeVoltages.A, 10);
  close(byName(r, 'R1').current, 0.01);
});

test('LED menyala dengan resistor pembatas', () => {
  const r = solveCircuit(getPreset('led-pembatas'));
  assert.equal(r.ok, true);
  const led = byName(r, 'LED1');
  assert.equal(led.ledOn, true);
  close(led.current, (5 - 2) / (220 + 10), 1e-9);
  assert.ok(r.warnings.length === 0);
});

test('LED terbalik mati dan arus mendekati nol', () => {
  const r = solveCircuit({ name: 'led balik', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'K', value: 220 },
    { name: 'LED1', type: 'led', from: 'GND', to: 'K', vf: 2, rd: 10 }
  ] });
  assert.equal(r.ok, true);
  assert.equal(byName(r, 'LED1').ledOn, false);
  assert.ok(Math.abs(byName(r, 'LED1').current) < 1e-6);
});

test('saklar terbuka: arus nol di cabang LED', () => {
  const circuit = getPreset('saklar-led');
  circuit.components.find((c) => c.name === 'S1').closed = false;
  const r = solveCircuit(circuit);
  assert.equal(r.ok, true);
  close(byName(r, 'R1').current, 0, 1e-12);
  assert.equal(byName(r, 'LED1').ledOn, false);
});

test('saklar tertutup mengalirkan arus yang benar', () => {
  const r = solveCircuit(getPreset('saklar-led'));
  assert.equal(r.ok, true);
  close(byName(r, 'LED1').current, 3 / 340, 1e-9);
  close(byName(r, 'S1').voltage, 0, 1e-12);
});

test('error node melayang terdeteksi', () => {
  const r = solveCircuit({ name: 'float', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'R1', type: 'resistor', from: 'X', to: 'Y', value: 100 }
  ] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'FLOATING_NODE');
});

test('error tanpa GND terdeteksi', () => {
  const r = solveCircuit({ name: 'tanpa gnd', components: [
    { name: 'V1', type: 'voltage', from: 'A', to: 'B', value: 5 },
    { name: 'R1', type: 'resistor', from: 'A', to: 'B', value: 100 }
  ] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NO_GND');
});

test('hubung singkat sumber tegangan oleh saklar terdeteksi', () => {
  const r = solveCircuit({ name: 'short', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'S1', type: 'switch', from: 'VCC', to: 'GND', closed: true }
  ] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SHORT_CIRCUIT');
});

test('dua sumber tegangan paralel berbeda terdeteksi sebagai loop tak konsisten', () => {
  const r = solveCircuit({ name: 'paralel sumber', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'V2', type: 'voltage', from: 'VCC', to: 'GND', value: 3 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'GND', value: 100 }
  ] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'SHORT_CIRCUIT');
});

test('resistor 0 ohm ditolak dengan pesan jelas', () => {
  const r = solveCircuit({ name: 'nol', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'GND', value: 0 }
  ] });
  assert.equal(r.ok, false);
  assert.equal(r.code, 'ZERO_RESISTANCE');
});

test('keseimbangan daya: daya sumber sama dengan daya beban', () => {
  for (const preset of PRESETS) {
    const r = solveCircuit(getPreset(preset.id));
    assert.equal(r.ok, true, preset.id);
    assert.ok(r.balanceError < 1e-9, preset.id + ' selisih ' + r.balanceError);
    assert.ok(r.totalSupplied > 0, preset.id);
  }
});

test('format satuan engineering rapi', () => {
  assert.equal(formatVoltage(6.6666), '6,667 V');
  assert.equal(formatCurrent(0.01304), '13,04 mA');
  assert.equal(formatPower(0.25), '250 mW');
  assert.equal(formatResistance(4700), '4,7 kΩ');
  assert.equal(formatResistance(null), '—');
  assert.equal(formatCurrent(2), '2 A');
});

test('validasi impor menolak format salah dan menerima format benar', () => {
  assert.equal(validateCircuit(null).ok, false);
  assert.equal(validateCircuit({ components: 'bukan array' }).ok, false);
  assert.equal(validateCircuit({ components: [
    { name: 'X', type: 'kapasitor', from: 'A', to: 'GND', value: 1 }
  ] }).ok, false);
  assert.equal(validateCircuit({ components: [
    { name: 'R1', type: 'resistor', from: 'A', to: 'A', value: 100 }
  ] }).ok, false);
  const good = validateCircuit(getPreset('pembagi-tegangan'));
  assert.equal(good.ok, true);
  assert.equal(good.circuit.components.length, 3);
});

test('resistansi ekivalen pembagi tegangan 3 kohm', () => {
  const r = solveCircuit(getPreset('pembagi-tegangan'));
  close(r.equivalentResistance, 3000, 1e-9);
});

test('peringatan rating resistor terlampaui terdeteksi', () => {
  const r = solveCircuit({ name: 'panas', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 12 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'GND', value: 100, rating: 0.25 }
  ] });
  assert.equal(r.ok, true);
  assert.ok(r.warnings.some((w) => w.includes('melebihi rating')));
});

test('peringatan LED arus berlebih terdeteksi', () => {
  const r = solveCircuit({ name: 'led panas', components: [
    { name: 'V1', type: 'voltage', from: 'VCC', to: 'GND', value: 5 },
    { name: 'R1', type: 'resistor', from: 'VCC', to: 'A', value: 47 },
    { name: 'LED1', type: 'led', from: 'A', to: 'GND', vf: 2, rd: 10 }
  ] });
  assert.ok(byName(r, 'LED1').current > 0.02);
  assert.ok(r.warnings.some((w) => w.includes('20 mA')));
});

test('insight menyebut komponen paling boros dan pembagi tegangan', () => {
  const r = solveCircuit(getPreset('pembagi-tegangan'));
  assert.ok(r.insights.some((s) => s.includes('paling boros')));
  assert.ok(r.insights.some((s) => s.includes('Pembagi tegangan terdeteksi')));
});

test('komponen nonaktif tidak ikut dihitung', () => {
  const circuit = getPreset('paralel-resistor');
  circuit.components.find((c) => c.name === 'R1').enabled = false;
  const r = solveCircuit(circuit);
  assert.equal(r.ok, true);
  close(byName(r, 'R1').current, 0, 1e-12);
  close(r.equivalentResistance, 1 / (1 / 220 + 1 / 470), 1e-9);
});

test('ekspor CSV memuat node, komponen, dan ringkasan daya', () => {
  const csv = toCSV(solveCircuit(getPreset('pembagi-tegangan')));
  assert.ok(csv.includes('Node,OUT'));
  assert.ok(csv.includes('Komponen,"R1",resistor'));
  assert.ok(csv.includes('Total daya sumber'));
});

test('semua preset tersedia minimal lima dan bisa diselesaikan', () => {
  assert.ok(PRESETS.length >= 5);
  for (const preset of PRESETS) {
    assert.equal(solveCircuit(getPreset(preset.id)).ok, true, preset.id);
  }
});
