import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  planVLSM, freeBlocks, planToCSV, splitToCSV, planSummaryText,
  validateRequirements, EXAMPLE_REQUIREMENTS,
} from '../js/vlsm.js';
import { splitSubnets, parseIPv4 } from '../js/ip.js';
import {
  mulberry32, generateQuestion, checkAnswer, createScore, recordAnswer, accuracy,
} from '../js/quiz.js';

test('planVLSM mengalokasikan contoh kampus tanpa tumpang tindih', () => {
  const plan = planVLSM('192.168.10.0/24', EXAMPLE_REQUIREMENTS);
  assert.equal(plan.allocations.length, 6);
  // Terbesar dulu: Lab 60 host -> /26 di awal blok.
  assert.equal(plan.allocations[0].name, 'Lab Komputer');
  assert.equal(plan.allocations[0].cidr, '192.168.10.0/26');
  const ranges = plan.allocations.map((a) => [a.start, a.end]).sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < ranges.length; i++) {
    assert.ok(ranges[i][0] > ranges[i - 1][1], 'alokasi tidak boleh tumpang tindih');
  }
  for (const a of plan.allocations) {
    assert.ok(a.usableHosts >= a.requestedHosts, `${a.name} harus muat`);
    assert.equal(a.wastedHosts, a.usableHosts - a.requestedHosts);
  }
  assert.ok(plan.usageRatio > 0 && plan.usageRatio < 1);
  assert.equal(plan.usedAddresses + plan.freeAddresses, 256);
});

test('planVLSM menghormati alignment blok', () => {
  const plan = planVLSM('10.0.0.0/24', [
    { name: 'Kecil', hosts: 2 },
    { name: 'Besar', hosts: 100 },
  ]);
  const besar = plan.allocations.find((a) => a.name === 'Besar');
  const kecil = plan.allocations.find((a) => a.name === 'Kecil');
  assert.equal(besar.cidr, '10.0.0.0/25');
  assert.equal(kecil.network, '10.0.0.128');
});

test('planVLSM gagal jelas bila blok induk tidak cukup', () => {
  assert.throws(
    () => planVLSM('192.168.1.0/24', [{ name: 'Raksasa', hosts: 500 }]),
    /tidak cukup/,
  );
  assert.throws(
    () => planVLSM('192.168.1.0/25', [
      { name: 'A', hosts: 100 }, { name: 'B', hosts: 100 },
    ]),
    /tidak cukup/,
  );
});

test('planVLSM menormalkan blok induk yang tidak selaras', () => {
  const plan = planVLSM('192.168.1.77/24', [{ name: 'A', hosts: 10 }]);
  assert.equal(plan.base, '192.168.1.0/24');
  assert.equal(plan.allocations[0].network, '192.168.1.0');
});

test('validateRequirements menolak nama ganda dan host invalid', () => {
  assert.throws(() => validateRequirements([
    { name: 'Lab', hosts: 10 }, { name: 'lab', hosts: 5 },
  ]), /dua kali/);
  assert.throws(() => validateRequirements([{ name: '', hosts: 5 }]));
  assert.throws(() => validateRequirements([{ name: 'X', hosts: 0 }]));
  assert.throws(() => validateRequirements([{ name: 'X', hosts: 2.5 }]));
});

test('freeBlocks mendekomposisi sisa ruang jadi blok CIDR', () => {
  const blocks = freeBlocks(parseIPv4('192.168.1.192'), parseIPv4('192.168.1.255'));
  assert.deepEqual(blocks.map((b) => b.cidr), ['192.168.1.192/26']);
  const mixed = freeBlocks(parseIPv4('10.0.0.96'), parseIPv4('10.0.0.255'));
  assert.deepEqual(mixed.map((b) => b.cidr), ['10.0.0.96/27', '10.0.0.128/25']);
  assert.equal(mixed.reduce((s, b) => s + b.addresses, 0), 160);
});

test('CSV dan ringkasan teks berisi semua segmen', () => {
  const plan = planVLSM('192.168.10.0/24', EXAMPLE_REQUIREMENTS);
  const csv = planToCSV(plan);
  assert.match(csv, /^Segmen,Host Dibutuhkan,CIDR/);
  assert.match(csv, /Lab Komputer,60,192\.168\.10\.0\/26/);
  assert.equal(csv.trim().split('\n').length, 7);
  const summary = planSummaryText(plan);
  assert.match(summary, /Rencana VLSM dari blok 192\.168\.10\.0\/24/);
  assert.match(summary, /Sisa bebas:/);
});

test('splitToCSV', () => {
  const csv = splitToCSV(splitSubnets('192.168.1.0/24', 26));
  assert.equal(csv.trim().split('\n').length, 5);
  assert.match(csv, /1,192\.168\.1\.0\/26,255\.255\.255\.192/);
});

test('generateQuestion deterministik dengan seed dan jawaban konsisten', () => {
  const q1 = generateQuestion(mulberry32(42), 'sedang');
  const q2 = generateQuestion(mulberry32(42), 'sedang');
  assert.deepEqual(q1, q2);
  assert.ok(q1.prompt.length > 10);
  assert.ok(q1.explanation.includes('network'));
  assert.equal(checkAnswer(q1, q1.answer), true);
  assert.equal(checkAnswer(q1, 'jawaban ngawur'), false);
  assert.equal(checkAnswer(q1, ''), false);
});

test('level kuis membatasi rentang prefix', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const easy = generateQuestion(mulberry32(seed), 'mudah');
    assert.ok(easy.prefix >= 24 && easy.prefix <= 30);
    const hard = generateQuestion(mulberry32(seed), 'sulit');
    assert.ok(hard.prefix >= 8 && hard.prefix <= 30);
  }
});

test('checkAnswer menerima pemisah ribuan dan spasi ekstra', () => {
  const q = { answer: '1022' };
  assert.equal(checkAnswer(q, ' 1.022 '), true);
  assert.equal(checkAnswer({ answer: '192.168.1.0' }, ' 192.168.1.0 '), true);
  assert.equal(checkAnswer({ answer: '192.168.1.0' }, '192.168.1.1'), false);
});

test('skor kuis: streak dan akurasi', () => {
  let score = createScore();
  assert.equal(accuracy(score), null);
  score = recordAnswer(score, true);
  score = recordAnswer(score, true);
  score = recordAnswer(score, false);
  assert.deepEqual(score, { correct: 2, total: 3, streak: 0, bestStreak: 2 });
  assert.ok(Math.abs(accuracy(score) - 2 / 3) < 1e-9);
});
