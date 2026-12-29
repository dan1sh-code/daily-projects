'use strict';
/* KriptoKu core — pure functions, no dependencies. Works in browser & Node. */
const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// Frekuensi huruf Bahasa Indonesia (perkiraan dari korpus umum, persen).
const FREQ_ID = {A:20.3,B:2.6,C:1.0,D:3.9,E:8.9,F:0.4,G:2.2,H:1.8,I:8.0,J:0.8,K:4.4,L:3.9,M:4.2,N:9.5,O:1.7,P:2.7,Q:0.0,R:4.7,S:4.3,T:5.3,U:4.7,V:0.2,W:0.6,X:0.0,Y:1.8,Z:0.1};
const FREQ_EN = {A:8.2,B:1.5,C:2.8,D:4.3,E:12.7,F:2.2,G:2.0,H:6.1,I:7.0,J:0.15,K:0.77,L:4.0,M:2.4,N:6.7,O:7.5,P:1.9,Q:0.1,R:6.0,S:6.3,T:9.1,U:2.8,V:1.0,W:2.4,X:0.15,Y:2.0,Z:0.07};
const mod = (n, m) => ((n % m) + m) % m;
function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
function egcd(a, b) { if (!b) return [a, 1, 0]; const [g, x, y] = egcd(b, a % b); return [g, y, x - Math.floor(a / b) * y]; }
function modInverse(a, m) {
  const [g, x] = egcd(mod(a, m), m);
  if (g !== 1) throw new Error(`${a} tidak punya invers modulo ${m} (gcd=${g}, harus 1)`);
  return mod(x, m);
}
const onlyLetters = s => String(s || '').toUpperCase().replace(/[^A-Z]/g, '');
function mapLetters(text, fn) {
  let i = 0;
  return String(text || '').replace(/[A-Za-z]/g, ch => {
    const up = ch === ch.toUpperCase();
    const out = fn(ch.toUpperCase().charCodeAt(0) - 65, i++);
    const c = A[mod(out, 26)];
    return up ? c : c.toLowerCase();
  });
}
/* ---------- Cipher klasik ---------- */
function caesar(text, shift, decrypt = false) {
  const s = mod(Number(shift) || 0, 26) * (decrypt ? -1 : 1);
  return mapLetters(text, x => x + s);
}
function affine(text, a, b, decrypt = false) {
  a = mod(Number(a), 26); b = mod(Number(b), 26);
  if (gcd(a, 26) !== 1) throw new Error(`Pengali a=${a} harus koprima dengan 26 (pilihan valid: 1,3,5,7,9,11,15,17,19,21,23,25)`);
  if (!decrypt) return mapLetters(text, x => a * x + b);
  const inv = modInverse(a, 26);
  return mapLetters(text, x => inv * (x - b));
}
function vigenere(text, key, decrypt = false) {
  const k = onlyLetters(key);
  if (!k) throw new Error('Kunci Vigenère harus berisi minimal satu huruf A–Z');
  const shifts = [...k].map(c => c.charCodeAt(0) - 65);
  return mapLetters(text, (x, i) => x + (decrypt ? -1 : 1) * shifts[i % shifts.length]);
}
function playfairSquare(key) {
  const seen = new Set(); const sq = [];
  for (const c of onlyLetters(key).replace(/J/g, 'I') + A.replace('J', '')) {
    if (!seen.has(c)) { seen.add(c); sq.push(c); }
  }
  return sq; // 25 huruf
}
function playfairPrepare(text) {
  const s = onlyLetters(text).replace(/J/g, 'I');
  const pairs = []; let i = 0;
  while (i < s.length) {
    const a = s[i]; let b = s[i + 1];
    if (b === undefined) { pairs.push([a, 'X']); i += 1; }
    else if (a === b) { pairs.push([a, 'X']); i += 1; }
    else { pairs.push([a, b]); i += 2; }
  }
  return pairs;
}
function playfair(text, key, decrypt = false) {
  const sq = playfairSquare(key);
  const pos = {}; sq.forEach((c, i) => pos[c] = [Math.floor(i / 5), i % 5]);
  const dir = decrypt ? -1 : 1;
  const pairs = decrypt
    ? (onlyLetters(text).replace(/J/g, 'I').match(/.{2}/g) || []).map(p => [p[0], p[1]])
    : playfairPrepare(text);
  return pairs.map(([a, b]) => {
    let [r1, c1] = pos[a], [r2, c2] = pos[b];
    if (r1 === r2) { c1 = mod(c1 + dir, 5); c2 = mod(c2 + dir, 5); }
    else if (c1 === c2) { r1 = mod(r1 + dir, 5); r2 = mod(r2 + dir, 5); }
    else { [c1, c2] = [c2, c1]; }
    return sq[r1 * 5 + c1] + sq[r2 * 5 + c2];
  }).join(' ');
}
function hillMatrix(key) {
  const k = onlyLetters(key);
  if (k.length < 4) throw new Error('Kunci Hill 2×2 butuh 4 huruf (mis. HILL)');
  return [k.charCodeAt(0) - 65, k.charCodeAt(1) - 65, k.charCodeAt(2) - 65, k.charCodeAt(3) - 65];
}
function hill(text, key, decrypt = false) {
  let [a, b, c, d] = hillMatrix(key);
  const det = mod(a * d - b * c, 26);
  if (gcd(det, 26) !== 1) throw new Error(`Determinan kunci Hill = ${det}, harus koprima dengan 26 agar bisa didekripsi. Coba kunci lain (mis. HILL, HILL, DEAR).`);
  if (decrypt) {
    const inv = modInverse(det, 26);
    [a, b, c, d] = [mod(inv * d, 26), mod(-inv * b, 26), mod(-inv * c, 26), mod(inv * a, 26)];
  }
  let s = onlyLetters(text);
  if (s.length % 2) s += 'X';
  let out = '';
  for (let i = 0; i < s.length; i += 2) {
    const x = s.charCodeAt(i) - 65, y = s.charCodeAt(i + 1) - 65;
    out += A[mod(a * x + b * y, 26)] + A[mod(c * x + d * y, 26)];
  }
  return out.replace(/(.{4})/g, '$1 ').trim();
}
const CIPHERS = {
  caesar: { label: 'Caesar', keyHint: 'geser 0–25, mis. 3', run: (t, k, dec) => caesar(t, parseInt(k, 10) || 0, dec) },
  affine: { label: 'Affine', keyHint: 'a,b mis. 5,8', run: (t, k, dec) => { const [a, b] = String(k).split(/[,\s]+/).map(Number); return affine(t, a, b || 0, dec); } },
  vigenere: { label: 'Vigenère', keyHint: 'kata kunci, mis. RAHASIA', run: (t, k, dec) => vigenere(t, k, dec) },
  playfair: { label: 'Playfair', keyHint: 'kata kunci, mis. NUSANTARA', run: (t, k, dec) => playfair(t, k, dec) },
  hill: { label: 'Hill 2×2', keyHint: '4 huruf, mis. HILL', run: (t, k, dec) => hill(t, k, dec) },
};
/* ---------- Analisis frekuensi & pemecah otomatis ---------- */
function letterFrequency(text) {
  const s = onlyLetters(text); const counts = {};
  for (const c of A) counts[c] = 0;
  for (const c of s) counts[c]++;
  const total = s.length || 1;
  return [...A].map(c => ({ letter: c, count: counts[c], pct: counts[c] / total * 100 }));
}
function chiSquare(text, lang = 'id') {
  const ref = lang === 'en' ? FREQ_EN : FREQ_ID;
  const s = onlyLetters(text); if (!s.length) return Infinity;
  const freq = letterFrequency(s);
  return freq.reduce((sum, f) => {
    const expected = Math.max(ref[f.letter] / 100 * s.length, 0.01);
    return sum + (f.count - expected) ** 2 / expected;
  }, 0);
}
function crackCaesar(text, lang = 'id') {
  return Array.from({ length: 26 }, (_, shift) => {
    const plain = caesar(text, shift, true);
    return { shift, plain, score: chiSquare(plain, lang) };
  }).sort((x, y) => x.score - y.score);
}
function indexOfCoincidence(text) {
  const s = onlyLetters(text); const n = s.length;
  if (n < 2) return 0;
  return letterFrequency(s).reduce((sum, f) => sum + f.count * (f.count - 1), 0) / (n * (n - 1));
}
function estimateKeyLengths(text, maxLen = 12) {
  const s = onlyLetters(text); const rows = [];
  for (let len = 1; len <= maxLen; len++) {
    let sum = 0;
    for (let col = 0; col < len; col++) {
      let column = '';
      for (let i = col; i < s.length; i += len) column += s[i];
      sum += indexOfCoincidence(column);
    }
    rows.push({ length: len, avgIoC: sum / len });
  }
  return rows.sort((a, b) => b.avgIoC - a.avgIoC);
}
function crackVigenere(text, keyLength, lang = 'id') {
  const s = onlyLetters(text);
  if (!s) throw new Error('Teks kosong');
  if (!Number.isInteger(keyLength) || keyLength < 1 || keyLength > 20) throw new Error('Panjang kunci harus 1–20');
  let key = '';
  for (let col = 0; col < keyLength; col++) {
    let column = '';
    for (let i = col; i < s.length; i += keyLength) column += s[i];
    key += A[crackCaesar(column, lang)[0].shift];
  }
  const plain = vigenere(text, key, true);
  return { key, plain, score: chiSquare(plain, lang) };
}
function autoCrackVigenere(text, lang = 'id', maxLen = 12) {
  const candidates = [];
  for (let len = 1; len <= maxLen; len++) candidates.push({ ...crackVigenere(text, len, lang), keyLength: len });
  // Skor chi-square per huruf agar panjang kunci berbeda bisa dibandingkan; kunci lebih pendek menang seri.
  const n = Math.max(onlyLetters(text).length, 1);
  return candidates.sort((a, b) => (a.score / n + a.keyLength * 0.02) - (b.score / n + b.keyLength * 0.02));
}
function entropy(text) {
  const s = onlyLetters(text); if (!s.length) return 0;
  return letterFrequency(s).reduce((h, f) => {
    if (!f.count) return h;
    const p = f.count / s.length;
    return h - p * Math.log2(p);
  }, 0);
}
/* ---------- RSA & Diffie–Hellman (BigInt, ukuran mainan) ---------- */
function modPow(base, exp, modN) {
  base = BigInt(base); exp = BigInt(exp); modN = BigInt(modN);
  if (modN === 1n) return 0n;
  let result = 1n; base %= modN;
  while (exp > 0n) { if (exp & 1n) result = result * base % modN; exp >>= 1n; base = base * base % modN; }
  return result;
}
function isPrime(n) {
  n = Number(n);
  if (!Number.isInteger(n) || n < 2) return false;
  if (n % 2 === 0) return n === 2;
  for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
  return true;
}
function primesBetween(lo, hi) { const out = []; for (let i = lo; i <= hi; i++) if (isPrime(i)) out.push(i); return out; }
function egcdBig(a, b) { if (!b) return [a, 1n, 0n]; const [g, x, y] = egcdBig(b, a % b); return [g, y, x - (a / b) * y]; }
function modInverseBig(a, m) {
  const [g, x] = egcdBig(((a % m) + m) % m, m);
  if (g !== 1n) throw new Error('Tidak ada invers modular');
  return ((x % m) + m) % m;
}
function rsaKeygen(p, q, e) {
  p = Number(p); q = Number(q);
  if (!isPrime(p)) throw new Error(`p=${p} bukan bilangan prima`);
  if (!isPrime(q)) throw new Error(`q=${q} bukan bilangan prima`);
  if (p === q) throw new Error('p dan q harus berbeda');
  const n = BigInt(p) * BigInt(q);
  const phi = BigInt(p - 1) * BigInt(q - 1);
  let eBig;
  if (e !== undefined && e !== null && e !== '') {
    eBig = BigInt(e);
    if (eBig <= 1n || eBig >= phi) throw new Error(`e harus 1 < e < φ(n)=${phi}`);
    if (egcdBig(eBig, phi)[0] !== 1n) throw new Error(`e=${eBig} tidak koprima dengan φ(n)=${phi}`);
  } else {
    eBig = [65537n, 257n, 17n, 5n, 3n].find(c => c < phi && egcdBig(c, phi)[0] === 1n);
    if (!eBig) { for (let c = 3n; c < phi; c += 2n) if (egcdBig(c, phi)[0] === 1n) { eBig = c; break; } }
  }
  const d = modInverseBig(eBig, phi);
  return { p, q, n, phi, e: eBig, d, bits: n.toString(2).length };
}
function rsaEncryptText(text, e, n) {
  const bytes = new TextEncoder().encode(String(text));
  if (BigInt(n) <= 255n) throw new Error(`n=${n} terlalu kecil: harus > 255 agar satu byte muat. Pilih p,q lebih besar.`);
  return [...bytes].map(b => modPow(BigInt(b), BigInt(e), BigInt(n)).toString());
}
function rsaDecryptText(blocks, d, n) {
  const bytes = blocks.map(b => {
    const m = modPow(BigInt(b), BigInt(d), BigInt(n));
    if (m > 255n) throw new Error(`Blok ${b} terdekripsi ke ${m} (>255) — kunci/blok tidak cocok`);
    return Number(m);
  });
  return new TextDecoder().decode(new Uint8Array(bytes));
}
function factorSemiprime(n) {
  n = Number(n);
  if (!Number.isInteger(n) || n < 4) throw new Error('n harus bilangan bulat ≥ 4');
  for (let i = 2; i * i <= n; i++) if (n % i === 0) return [i, n / i];
  return null;
}
function diffieHellman(p, g, a, b) {
  p = Number(p); g = Number(g); a = Number(a); b = Number(b);
  if (!isPrime(p)) throw new Error(`p=${p} harus prima`);
  if (!(g > 1 && g < p)) throw new Error('g harus 1 < g < p');
  if (!(a >= 2 && a < p) || !(b >= 2 && b < p)) throw new Error('Rahasia a,b harus 2 ≤ x < p');
  const Akey = modPow(g, a, p), Bkey = modPow(g, b, p);
  const sharedA = modPow(Bkey, a, p), sharedB = modPow(Akey, b, p);
  return { p, g, a, b, A: Akey, B: Bkey, shared: sharedA, match: sharedA === sharedB };
}
function discreteLogBrute(p, g, target) {
  for (let x = 1; x < p; x++) if (modPow(g, x, p) === BigInt(target)) return x;
  return null;
}
/* ---------- SHA-256 dari nol ---------- */
const SHA_K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));
function sha256Hex(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  // panjang 64-bit (cukup untuk teks lab)
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / 2 ** (8 * i)) % 256);
  let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const w = new Array(64);
  for (let block = 0; block < bytes.length; block += 64) {
    for (let i = 0; i < 16; i++) {
      const j = block + i * 4;
      w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA_K[i] + w[i]) | 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = h.map((v, i) => (v + [a, b, c, d, e, f, g, hh][i]) | 0);
  }
  return h.map(v => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
function avalanche(textA, textB) {
  const ha = sha256Hex(textA), hb = sha256Hex(textB);
  let diffBits = 0;
  for (let i = 0; i < 64; i++) {
    let x = parseInt(ha[i], 16) ^ parseInt(hb[i], 16);
    while (x) { diffBits += x & 1; x >>= 1; }
  }
  return { hashA: ha, hashB: hb, diffBits, totalBits: 256, pct: diffBits / 256 * 100 };
}
/* ---------- Koleksi eksperimen ---------- */
function validateExperiment(x) {
  if (!x || typeof x !== 'object') throw new Error('Eksperimen bukan objek');
  const algo = String(x.algo || '');
  if (!CIPHERS[algo] && !['rsa', 'dh', 'sha256', 'crack'].includes(algo)) throw new Error(`Algoritma tidak dikenal: ${algo}`);
  return {
    id: String(x.id || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
    title: String(x.title || 'Tanpa judul').slice(0, 120),
    algo, key: String(x.key || '').slice(0, 200),
    input: String(x.input || '').slice(0, 5000),
    output: String(x.output || '').slice(0, 5000),
    note: String(x.note || '').slice(0, 500),
    createdAt: String(x.createdAt || new Date().toISOString()),
  };
}
function experimentsToCsv(list) {
  const esc = v => `"${String(v).replace(/"/g, '""')}"`;
  return ['judul,algoritma,kunci,input,output,catatan,dibuat',
    ...list.map(x => [x.title, x.algo, x.key, x.input, x.output, x.note, x.createdAt].map(esc).join(','))].join('\n');
}
const SAMPLE_ID = 'Kriptografi adalah ilmu dan seni menjaga kerahasiaan pesan. Sejak zaman kuno manusia sudah menyembunyikan pesan dari musuh dengan berbagai cara sederhana. Caesar menggeser huruf, Vigenere memakai kata kunci, dan Playfair memakai pasangan huruf. Semua cipher klasik itu akhirnya bisa dipecahkan dengan analisis frekuensi karena bahasa manusia tidak acak: huruf tertentu muncul jauh lebih sering daripada huruf lain. Karena itu kriptografi modern memakai matematika yang jauh lebih kuat, seperti RSA yang bertumpu pada sulitnya memfaktorkan bilangan besar, dan fungsi hash yang berubah total walau inputnya berubah sedikit saja.';
const api = { A, FREQ_ID, FREQ_EN, mod, gcd, modInverse, onlyLetters, caesar, affine, vigenere, playfair, playfairSquare, playfairPrepare, hill, CIPHERS, letterFrequency, chiSquare, crackCaesar, indexOfCoincidence, estimateKeyLengths, crackVigenere, autoCrackVigenere, entropy, modPow, isPrime, primesBetween, rsaKeygen, rsaEncryptText, rsaDecryptText, factorSemiprime, diffieHellman, discreteLogBrute, sha256Hex, avalanche, validateExperiment, experimentsToCsv, SAMPLE_ID };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.Kripto = api;
