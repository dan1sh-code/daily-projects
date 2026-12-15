// quiz.js — generator soal latihan subnetting dengan RNG yang bisa
// di-seed (deterministik untuk unit test, acak untuk pengguna).

import { intToIPv4, analyze, usableHosts, maskFromPrefix } from './ip.js';

/** PRNG mulberry32: kecil, cepat, cukup untuk soal latihan. */
export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LEVELS = {
  mudah: { minPrefix: 24, maxPrefix: 30, label: 'Mudah' },
  sedang: { minPrefix: 16, maxPrefix: 30, label: 'Sedang' },
  sulit: { minPrefix: 8, maxPrefix: 30, label: 'Sulit' },
};

const QUESTION_TYPES = ['network', 'broadcast', 'firstHost', 'lastHost', 'usableHosts', 'netmask'];

function randomPrivateIp(rng) {
  const pools = [
    () => [192, 168, randInt(rng, 0, 255), randInt(rng, 1, 254)],
    () => [10, randInt(rng, 0, 255), randInt(rng, 0, 255), randInt(rng, 1, 254)],
    () => [172, randInt(rng, 16, 31), randInt(rng, 0, 255), randInt(rng, 1, 254)],
  ];
  return pools[Math.floor(rng() * pools.length)]().join('.');
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Buat satu soal. Mengembalikan { type, prompt, cidr, answer, explanation }.
 * `answer` selalu string persis seperti yang diharapkan dari pengguna.
 */
export function generateQuestion(rng = Math.random, level = 'sedang') {
  const { minPrefix, maxPrefix } = LEVELS[level] ?? LEVELS.sedang;
  const prefix = randInt(rng, minPrefix, maxPrefix);
  const ip = randomPrivateIp(rng);
  const cidr = `${ip}/${prefix}`;
  const info = analyze(cidr);
  const type = QUESTION_TYPES[Math.floor(rng() * QUESTION_TYPES.length)];

  const prompts = {
    network: `Berapa alamat network dari ${cidr}?`,
    broadcast: `Berapa alamat broadcast dari ${cidr}?`,
    firstHost: `Berapa host usable pertama dari ${cidr}?`,
    lastHost: `Berapa host usable terakhir dari ${cidr}?`,
    usableHosts: `Berapa jumlah host usable pada jaringan /${prefix}? (jawab angka saja)`,
    netmask: `Berapa subnet mask (dotted decimal) untuk prefix /${prefix}?`,
  };
  const answers = {
    network: info.network,
    broadcast: info.broadcast,
    firstHost: info.firstHost,
    lastHost: info.lastHost,
    usableHosts: String(usableHosts(prefix)),
    netmask: intToIPv4(maskFromPrefix(prefix)),
  };
  const explanation = `Blok ${info.cidr}: network ${info.network}, host ${info.firstHost}–${info.lastHost}, `
    + `broadcast ${info.broadcast}, mask ${info.netmask}, ${info.usableHosts} host usable `
    + `(2^${info.hostBits} − 2).`;
  return { type, level, cidr, prefix, prompt: prompts[type], answer: answers[type], explanation };
}

/** Normalisasi jawaban: spasi, pemisah ribuan, dan huruf tidak masalah. */
export function normalizeAnswer(text) {
  return String(text ?? '').trim().toLowerCase().replace(/[\s.]/g, (m, offset, whole) => {
    // Titik di alamat IP dipertahankan; titik pemisah ribuan dibuang.
    return whole.includes('.') && (whole.match(/\./g) || []).length >= 3 ? m : '';
  }).replace(/\s+/g, '');
}

export function checkAnswer(question, userText) {
  const given = normalizeAnswer(userText);
  const expected = normalizeAnswer(question.answer);
  return given !== '' && given === expected;
}

/** Skor sesi kuis: benar, total, streak saat ini & terbaik. */
export function createScore() {
  return { correct: 0, total: 0, streak: 0, bestStreak: 0 };
}

export function recordAnswer(score, wasCorrect) {
  const next = { ...score, total: score.total + 1 };
  if (wasCorrect) {
    next.correct += 1;
    next.streak += 1;
    next.bestStreak = Math.max(score.bestStreak, next.streak);
  } else {
    next.streak = 0;
  }
  return next;
}

export function accuracy(score) {
  return score.total === 0 ? null : score.correct / score.total;
}
