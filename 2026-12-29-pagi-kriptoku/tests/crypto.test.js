'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require('../js/crypto.js');

test('Caesar geser & roundtrip, huruf kecil/spasi dipertahankan', () => {
  assert.equal(K.caesar('Halo Dunia', 3), 'Kdor Gxqld');
  assert.equal(K.caesar(K.caesar('Serangan fajar!', 11), 11, true), 'Serangan fajar!');
  assert.equal(K.caesar('ABC', 29), 'DEF');
});
test('Affine enkripsi/dekripsi & tolak pengali tidak koprima', () => {
  assert.equal(K.affine('AFFINE', 5, 8), 'IHHWVC');
  assert.equal(K.affine('IHHWVC', 5, 8, true), 'AFFINE');
  assert.throws(() => K.affine('ABC', 4, 1), /koprima/);
  assert.throws(() => K.affine('ABC', 13, 1), /koprima/);
});
test('Vigenère vektor klasik ATTACKATDAWN/LEMON', () => {
  assert.equal(K.vigenere('ATTACKATDAWN', 'LEMON'), 'LXFOPVEFRNHR');
  assert.equal(K.vigenere('LXFOPVEFRNHR', 'LEMON', true), 'ATTACKATDAWN');
  assert.throws(() => K.vigenere('ABC', '123'), /minimal satu huruf/);
});
test('Playfair: bujur sangkar 25 huruf unik tanpa J, sisip X huruf ganda', () => {
  const sq = K.playfairSquare('NUSANTARA');
  assert.equal(sq.length, 25);
  assert.equal(new Set(sq).size, 25);
  assert.ok(!sq.includes('J'));
  assert.deepEqual(K.playfairPrepare('HELLO'), [['H', 'E'], ['L', 'X'], ['L', 'O']]);
  const enc = K.playfair('TEMUI AKU DI TAMAN', 'NUSANTARA');
  assert.equal(K.onlyLetters(K.playfair(enc, 'NUSANTARA', true)), 'TEMUIAKUDITAMANX'); // X penutup pasangan terakhir
});
test('Hill 2x2 roundtrip & tolak determinan tidak koprima', () => {
  const enc = K.hill('HELP', 'HILL');
  assert.equal(K.onlyLetters(K.hill(enc, 'HILL', true)), 'HELP');
  assert.throws(() => K.hill('HELP', 'GYBN'), /Determinan/);
  assert.throws(() => K.hill('HELP', 'AB'), /4 huruf/);
});
test('frekuensi huruf & entropi', () => {
  const f = K.letterFrequency('AAAB');
  assert.equal(f[0].count, 3);
  assert.equal(f[0].pct, 75);
  assert.equal(K.entropy('AAAA'), 0);
  assert.ok(K.entropy(K.SAMPLE_ID) > 3.5 && K.entropy(K.SAMPLE_ID) < 4.7);
});
test('chi-square teks Indonesia asli jauh lebih kecil dari hasil geser', () => {
  assert.ok(K.chiSquare(K.SAMPLE_ID, 'id') < K.chiSquare(K.caesar(K.SAMPLE_ID, 7), 'id'));
});
test('pemecah Caesar menemukan geseran yang benar', () => {
  for (const shift of [1, 5, 11, 25]) {
    assert.equal(K.crackCaesar(K.caesar(K.SAMPLE_ID, shift), 'id')[0].shift, shift);
  }
});
test('IoC bahasa alami > IoC ciphertext Vigenère > acak', () => {
  const natural = K.indexOfCoincidence(K.SAMPLE_ID);
  const vig = K.indexOfCoincidence(K.vigenere(K.SAMPLE_ID, 'RAHASIA'));
  assert.ok(natural > 0.065, `IoC alami ${natural}`);
  assert.ok(vig < natural);
  assert.equal(K.indexOfCoincidence('A'), 0);
});
test('estimasi panjang kunci Vigenère menempatkan 7 di kandidat atas', () => {
  const enc = K.vigenere(K.SAMPLE_ID.repeat(2), 'RAHASIA');
  const top = K.estimateKeyLengths(enc).slice(0, 3).map(r => r.length);
  assert.ok(top.includes(7), `kandidat: ${top}`);
});
test('pemecah Vigenère memulihkan kunci RAHASIA dari ciphertext saja', () => {
  const enc = K.vigenere(K.SAMPLE_ID, 'RAHASIA');
  const best = K.autoCrackVigenere(enc, 'id')[0];
  assert.equal(best.key, 'RAHASIA');
  assert.equal(K.onlyLetters(best.plain), K.onlyLetters(K.SAMPLE_ID));
  assert.equal(K.crackVigenere(enc, 7, 'id').key, 'RAHASIA');
});
test('modPow & invers modular', () => {
  assert.equal(K.modPow(4, 13, 497), 445n);
  assert.equal(K.modInverse(3, 26), 9);
  assert.throws(() => K.modInverse(2, 26), /invers/);
});
test('isPrime & daftar prima', () => {
  assert.ok(K.isPrime(61) && K.isPrime(2) && !K.isPrime(1) && !K.isPrime(91));
  assert.deepEqual(K.primesBetween(10, 20), [11, 13, 17, 19]);
});
test('RSA keygen vektor klasik p=61 q=53 e=17 → d=2753', () => {
  const r = K.rsaKeygen(61, 53, 17);
  assert.equal(r.n, 3233n);
  assert.equal(r.phi, 3120n);
  assert.equal(r.d, 2753n);
  assert.equal((r.e * r.d) % r.phi, 1n);
});
test('RSA enkripsi/dekripsi teks UTF-8 roundtrip', () => {
  const r = K.rsaKeygen(61, 53, 17);
  const msg = 'Halo, Bandar Lampung! 123';
  assert.equal(K.rsaDecryptText(K.rsaEncryptText(msg, r.e, r.n), r.d, r.n), msg);
});
test('RSA menolak p/q bukan prima, p=q, e tidak koprima, n terlalu kecil', () => {
  assert.throws(() => K.rsaKeygen(60, 53), /bukan bilangan prima/);
  assert.throws(() => K.rsaKeygen(53, 53), /harus berbeda/);
  assert.throws(() => K.rsaKeygen(61, 53, 15), /tidak koprima/);
  const small = K.rsaKeygen(11, 13);
  assert.throws(() => K.rsaEncryptText('A', small.e, small.n), /terlalu kecil/);
});
test('faktorisasi semiprima membongkar kunci mainan', () => {
  assert.deepEqual(K.factorSemiprime(3233), [53, 61]);
  assert.equal(K.factorSemiprime(61), null);
});
test('Diffie–Hellman: rahasia bersama cocok & log diskret brute-force', () => {
  const r = K.diffieHellman(23, 5, 6, 15);
  assert.equal(r.A, 8n);
  assert.equal(r.B, 19n);
  assert.equal(r.shared, 2n);
  assert.ok(r.match);
  assert.equal(K.discreteLogBrute(23, 5, 8), 6);
  assert.throws(() => K.diffieHellman(24, 5, 6, 15), /harus prima/);
});
test('SHA-256 cocok vektor uji baku (kosong, abc, pesan panjang)', () => {
  assert.equal(K.sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(K.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    K.sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
});
test('avalanche: satu karakter berubah → ±separuh bit berubah', () => {
  const r = K.avalanche('halo dunia', 'halo dunia!');
  assert.ok(r.diffBits > 80 && r.diffBits < 176, `diffBits=${r.diffBits}`);
  assert.equal(K.avalanche('sama', 'sama').diffBits, 0);
});
test('validasi eksperimen & ekspor CSV ber-escape', () => {
  const x = K.validateExperiment({ title: 'Uji "A"', algo: 'caesar', key: '3', input: 'a,b', output: 'd,e' });
  assert.equal(x.algo, 'caesar');
  assert.throws(() => K.validateExperiment({ algo: 'aes-256' }), /tidak dikenal/);
  const csv = K.experimentsToCsv([x]);
  assert.ok(csv.startsWith('judul,algoritma'));
  assert.ok(csv.includes('"Uji ""A"""'));
  assert.ok(csv.includes('"a,b"'));
});
test('semua cipher di registri bisa roundtrip lewat antarmuka seragam', () => {
  const cases = { caesar: '7', affine: '5,8', vigenere: 'KUNCI', playfair: 'NUSANTARA', hill: 'HILL' };
  for (const [algo, key] of Object.entries(cases)) {
    const enc = K.CIPHERS[algo].run('TEMUIAKUDITAMAN', key, false);
    const dec = K.onlyLetters(K.CIPHERS[algo].run(enc, key, true));
    assert.ok(dec === 'TEMUIAKUDITAMAN' || dec === 'TEMUIAKUDITAMANX', `${algo}: ${dec}`); // Playfair/Hill menambah X penutup
  }
});
