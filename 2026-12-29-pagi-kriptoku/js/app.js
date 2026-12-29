'use strict';
const K = window.Kripto;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS_KEY = 'kriptoku-experiments-v1';

/* ---------- Cipher klasik ---------- */
const algoSel = $('algo');
for (const [id, c] of Object.entries(K.CIPHERS)) {
  algoSel.insertAdjacentHTML('beforeend', `<option value="${id}">${c.label}</option>`);
  $('filterAlgo').insertAdjacentHTML('beforeend', `<option value="${id}">${c.label}</option>`);
}
for (const extra of ['rsa', 'dh', 'sha256', 'crack']) {
  $('filterAlgo').insertAdjacentHTML('beforeend', `<option value="${extra}">${extra.toUpperCase()}</option>`);
}
algoSel.value = 'vigenere';
$('input').value = 'Serangan dimulai saat fajar, tunggu aba-aba dari menara.';

function runCipher() {
  const algo = algoSel.value;
  $('keyHint').textContent = `(${K.CIPHERS[algo].keyHint})`;
  $('cipherError').textContent = '';
  try {
    $('output').value = K.CIPHERS[algo].run($('input').value, $('key').value, $('decrypt').checked);
  } catch (e) {
    $('output').value = '';
    $('cipherError').textContent = e.message;
  }
  const sq = $('playfairSquare');
  if (algo === 'playfair') {
    sq.hidden = false;
    sq.innerHTML = K.playfairSquare($('key').value).map(c => `<div>${c}</div>`).join('');
  } else sq.hidden = true;
  renderFrequency();
}
['algo', 'key', 'input', 'decrypt'].forEach(id => $(id).addEventListener('input', runCipher));
$('btnSample').addEventListener('click', () => { $('input').value = K.SAMPLE_ID; runCipher(); });
$('btnSwap').addEventListener('click', () => {
  $('input').value = $('output').value;
  $('decrypt').checked = !$('decrypt').checked;
  runCipher();
});
$('btnCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('output').value); $('btnCopy').textContent = 'Tersalin ✓'; }
  catch { $('output').select(); document.execCommand('copy'); }
  setTimeout(() => $('btnCopy').textContent = 'Salin hasil', 1500);
});

/* ---------- Frekuensi & pemecah ---------- */
function renderFrequency() {
  const text = $('input').value;
  const freq = K.letterFrequency(text);
  const ref = $('lang').value === 'en' ? K.FREQ_EN : K.FREQ_ID;
  const max = Math.max(...freq.map(f => f.pct), ...Object.values(ref), 1);
  $('freqChart').innerHTML = freq.map(f => `
    <div class="bar" title="${f.letter}: ${f.pct.toFixed(1)}% (acuan ${ref[f.letter]}%)">
      <div style="display:grid;align-items:end;height:100%">
        <div class="fill" style="height:${Math.max(f.pct / max * 100, 1.5)}%"></div>
      </div><span>${f.letter}</span>
    </div>`).join('');
  const n = K.onlyLetters(text).length;
  $('freqStats').innerHTML = `
    <span class="stat">Huruf dianalisis <b>${n}</b></span>
    <span class="stat">Index of Coincidence <b>${K.indexOfCoincidence(text).toFixed(4)}</b> <span class="muted">(bahasa alami ≈0,07 · acak ≈0,038)</span></span>
    <span class="stat">Entropi <b>${K.entropy(text).toFixed(2)} bit/huruf</b> <span class="muted">(maks 4,70)</span></span>
    <span class="stat">Chi-square vs acuan <b>${Number.isFinite(K.chiSquare(text, $('lang').value)) ? K.chiSquare(text, $('lang').value).toFixed(1) : '—'}</b></span>`;
  renderHero();
}
$('lang').addEventListener('input', renderFrequency);

$('btnCrackCaesar').addEventListener('click', () => {
  const rows = K.crackCaesar($('input').value, $('lang').value).slice(0, 5);
  $('crackResult').innerHTML = `<div class="result-box"><b>5 kandidat Caesar terbaik</b> (chi-square terkecil = paling mirip bahasa alami)
    <table><tr><th>Peringkat</th><th>Geser</th><th>Chi-square</th><th>Pratinjau plaintext</th></tr>
    ${rows.map((r, i) => `<tr><td>${i + 1}${i === 0 ? ' 🏆' : ''}</td><td>${r.shift}</td><td>${r.score.toFixed(1)}</td><td class="mono">${esc(r.plain.slice(0, 90))}…</td></tr>`).join('')}
    </table></div>`;
});
$('btnCrackVigenere').addEventListener('click', () => {
  const text = $('input').value;
  const n = K.onlyLetters(text).length;
  if (n < 80) {
    $('crackResult').innerHTML = `<div class="result-box">⚠ Teks cuma ${n} huruf — pemecah Vigenère butuh teks panjang (≥80 huruf, idealnya ratusan). Muat teks contoh, enkripsi Vigenère, tukar hasil jadi masukan, lalu pecahkan.</div>`;
    return;
  }
  const lengths = K.estimateKeyLengths(text).slice(0, 5);
  const best = K.autoCrackVigenere(text, $('lang').value).slice(0, 4);
  $('crackResult').innerHTML = `<div class="result-box">
    <p><b>Panjang kunci paling mungkin</b> (rata-rata IoC kolom tertinggi): ${lengths.map(l => `<span class="badge">${l.length} · IoC ${l.avgIoC.toFixed(3)}</span>`).join(' ')}</p>
    <table><tr><th>Kunci tebakan</th><th>Panjang</th><th>Pratinjau plaintext</th></tr>
    ${best.map((r, i) => `<tr><td class="mono"><b>${esc(r.key)}</b>${i === 0 ? ' 🏆' : ''}</td><td>${r.keyLength}</td><td class="mono">${esc(r.plain.slice(0, 90))}…</td></tr>`).join('')}
    </table>
    <p class="muted">Tiap kolom diperlakukan sebagai Caesar dan dipecahkan sendiri-sendiri — itulah kenapa Vigenère runtuh begitu panjang kuncinya ketahuan.</p></div>`;
});

/* ---------- RSA ---------- */
let rsaKeys = null;
function makeRsaKeys() {
  $('rsaError').textContent = '';
  try {
    rsaKeys = K.rsaKeygen(Number($('rsaP').value), Number($('rsaQ').value), $('rsaE').value || undefined);
    $('rsaStats').innerHTML = `
      <span class="stat">n = p·q <b>${rsaKeys.n}</b> (${rsaKeys.bits} bit)</span>
      <span class="stat">φ(n) <b>${rsaKeys.phi}</b></span>
      <span class="stat">Publik (e, n) <b>(${rsaKeys.e}, ${rsaKeys.n})</b></span>
      <span class="stat">Privat (d, n) <b>(${rsaKeys.d}, ${rsaKeys.n})</b></span>
      <span class="badge warn">RSA sungguhan ≥2048 bit — ini ${rsaKeys.bits} bit, gampang difaktorkan</span>`;
  } catch (e) { rsaKeys = null; $('rsaStats').innerHTML = ''; $('rsaError').textContent = e.message; }
}
$('btnRsaKeys').addEventListener('click', makeRsaKeys);
$('btnRsaRandom').addEventListener('click', () => {
  const primes = K.primesBetween(100, 999);
  const pick = () => primes[Math.floor(Math.random() * primes.length)];
  let p = pick(), q = pick();
  while (q === p) q = pick();
  $('rsaP').value = p; $('rsaQ').value = q; $('rsaE').value = '';
  makeRsaKeys();
});
$('btnRsaEnc').addEventListener('click', () => {
  $('rsaError').textContent = '';
  try {
    if (!rsaKeys) makeRsaKeys();
    $('rsaCipher').value = K.rsaEncryptText($('rsaMsg').value, rsaKeys.e, rsaKeys.n).join(' ');
    $('rsaResult').innerHTML = `<div class="result-box">Tiap byte pesan m dienkripsi jadi <span class="mono">c = m^e mod n</span>. ${$('rsaCipher').value.split(' ').length} blok dihasilkan.</div>`;
  } catch (e) { $('rsaError').textContent = e.message; }
});
$('btnRsaDec').addEventListener('click', () => {
  $('rsaError').textContent = '';
  try {
    if (!rsaKeys) makeRsaKeys();
    const blocks = $('rsaCipher').value.trim().split(/\s+/).filter(Boolean);
    const plain = K.rsaDecryptText(blocks, rsaKeys.d, rsaKeys.n);
    $('rsaResult').innerHTML = `<div class="result-box">Hasil dekripsi <span class="mono">m = c^d mod n</span>:<br><b>${esc(plain)}</b></div>`;
  } catch (e) { $('rsaError').textContent = e.message; }
});
$('btnFactor').addEventListener('click', () => {
  $('rsaError').textContent = '';
  try {
    if (!rsaKeys) makeRsaKeys();
    const t0 = performance.now();
    const f = K.factorSemiprime(Number(rsaKeys.n));
    const ms = (performance.now() - t0).toFixed(1);
    if (!f) throw new Error('n tidak terfaktorkan (bukan semiprima?)');
    const phi = BigInt(f[0] - 1) * BigInt(f[1] - 1);
    $('rsaResult').innerHTML = `<div class="result-box">💥 <b>n = ${rsaKeys.n} = ${f[0]} × ${f[1]}</b> terfaktorkan dalam ${ms} ms dengan trial division.
      Dari situ penyerang menghitung φ(n)=${phi} lalu d = e⁻¹ mod φ(n) — kunci privat bocor total.
      Itulah alasan RSA sungguhan memakai prima ratusan digit: memfaktorkan hasil kalinya tidak feasible.</div>`;
  } catch (e) { $('rsaError').textContent = e.message; }
});

/* ---------- Diffie–Hellman ---------- */
function runDh() {
  $('dhError').textContent = '';
  try {
    const r = K.diffieHellman(Number($('dhP').value), Number($('dhG').value), Number($('dhA').value), Number($('dhB').value));
    const stolen = K.discreteLogBrute(r.p, r.g, r.A);
    $('dhResult').innerHTML = `<div class="result-box">
      <table>
        <tr><th>Langkah</th><th>Alice</th><th>Bob</th><th>Yang dilihat penyadap</th></tr>
        <tr><td>Rahasia</td><td class="mono">a=${r.a}</td><td class="mono">b=${r.b}</td><td>—</td></tr>
        <tr><td>Kirim publik</td><td class="mono">A=g^a mod p=${r.A}</td><td class="mono">B=g^b mod p=${r.B}</td><td class="mono">p=${r.p}, g=${r.g}, A=${r.A}, B=${r.B}</td></tr>
        <tr><td>Rahasia bersama</td><td class="mono">B^a mod p=${r.shared}</td><td class="mono">A^b mod p=${r.shared}</td><td>?</td></tr>
      </table>
      <p>${r.match ? '<span class="badge good">✓ Keduanya sampai di rahasia yang sama tanpa pernah mengirimnya</span>' : '<span class="badge warn">Tidak cocok</span>'}
      <span class="muted">Tapi p sekecil ini bisa diserang brute-force log diskret: dari A=${r.A} ketemu a=${stolen} dalam ${stolen} percobaan. DH sungguhan memakai p 2048 bit.</span></p></div>`;
  } catch (e) { $('dhError').textContent = e.message; $('dhResult').innerHTML = ''; }
}
$('btnDh').addEventListener('click', runDh);

/* ---------- SHA-256 avalanche ---------- */
function renderHash() {
  const r = K.avalanche($('hashA').value, $('hashB').value);
  const mark = (h, other) => [...h].map((c, i) => c === other[i] ? c : `<span class="diff">${c}</span>`).join('');
  $('hashResult').innerHTML = `<div class="result-box">
    <div class="hash-bits">A&nbsp; ${mark(r.hashA, r.hashB)}</div>
    <div class="hash-bits">B&nbsp; ${mark(r.hashB, r.hashA)}</div>
    <p><span class="badge ${r.diffBits > 90 ? 'good' : 'warn'}">${r.diffBits} dari 256 bit berubah (${r.pct.toFixed(1)}%)</span>
    <span class="muted">Idealnya ≈50%: ubah satu karakter saja, hash berubah total dan tak bisa ditebak arahnya. Itulah efek avalanche.</span></p></div>`;
}
['hashA', 'hashB'].forEach(id => $(id).addEventListener('input', renderHash));

/* ---------- Koleksi eksperimen ---------- */
let experiments = [];
try { experiments = JSON.parse(localStorage.getItem(LS_KEY) || '[]').map(K.validateExperiment); } catch { experiments = []; }
function persist() { localStorage.setItem(LS_KEY, JSON.stringify(experiments)); renderExperiments(); renderHero(); }
function renderHero() {
  $('heroStats').innerHTML = `
    <div class="stat"><b>5</b><span>cipher klasik</span></div>
    <div class="stat"><b>2</b><span>pemecah otomatis</span></div>
    <div class="stat"><b>${experiments.length}</b><span>eksperimen tersimpan</span></div>`;
}
function renderExperiments() {
  const q = $('search').value.trim().toLowerCase();
  const f = $('filterAlgo').value;
  const list = experiments.filter(x =>
    (!f || x.algo === f) &&
    (!q || `${x.title} ${x.algo} ${x.note} ${x.key}`.toLowerCase().includes(q)));
  $('expList').innerHTML = list.length ? list.map(x => `
    <article class="exp">
      <header><h3>${esc(x.title)}</h3>
        <span><span class="badge">${esc((K.CIPHERS[x.algo] || {}).label || x.algo.toUpperCase())}</span>
        <span class="muted">${new Date(x.createdAt).toLocaleString('id-ID')}</span></span></header>
      <p>Kunci: <span class="mono">${esc(x.key || '—')}</span>${x.note ? ` · ${esc(x.note)}` : ''}</p>
      <p class="mono">→ ${esc(x.input.slice(0, 140))}${x.input.length > 140 ? '…' : ''}</p>
      <p class="mono">← ${esc(x.output.slice(0, 140))}${x.output.length > 140 ? '…' : ''}</p>
      <div class="row">
        <button type="button" data-load="${x.id}">Muat ke lab</button>
        <button type="button" data-del="${x.id}">Hapus</button>
      </div>
    </article>`).join('')
    : '<div class="empty">Belum ada eksperimen yang cocok. Jalankan cipher di atas lalu klik “Simpan sebagai eksperimen”.</div>';
  $('expList').querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', () => {
    experiments = experiments.filter(x => x.id !== btn.dataset.del);
    persist();
  }));
  $('expList').querySelectorAll('[data-load]').forEach(btn => btn.addEventListener('click', () => {
    const x = experiments.find(e => e.id === btn.dataset.load);
    if (!x || !K.CIPHERS[x.algo]) return;
    algoSel.value = x.algo; $('key').value = x.key; $('input').value = x.input; $('decrypt').checked = false;
    runCipher();
    $('cipherCard').scrollIntoView({ behavior: 'smooth' });
  }));
}
['search', 'filterAlgo'].forEach(id => $(id).addEventListener('input', renderExperiments));
$('btnSaveExp').addEventListener('click', () => {
  const algo = algoSel.value;
  experiments.unshift(K.validateExperiment({
    title: `${K.CIPHERS[algo].label} · kunci ${$('key').value || '—'}`,
    algo, key: $('key').value, input: $('input').value, output: $('output').value,
    note: $('decrypt').checked ? 'dekripsi' : 'enkripsi',
  }));
  persist();
});
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
$('btnExportJson').addEventListener('click', () => download('kriptoku-eksperimen.json', JSON.stringify(experiments, null, 2), 'application/json'));
$('btnExportCsv').addEventListener('click', () => download('kriptoku-eksperimen.csv', K.experimentsToCsv(experiments), 'text/csv'));
$('importFile').addEventListener('change', async ev => {
  $('expError').textContent = '';
  try {
    const data = JSON.parse(await ev.target.files[0].text());
    if (!Array.isArray(data)) throw new Error('File harus berisi array JSON eksperimen');
    const incoming = data.map(K.validateExperiment);
    const ids = new Set(experiments.map(x => x.id));
    experiments = [...incoming.filter(x => !ids.has(x.id)), ...experiments];
    persist();
  } catch (e) { $('expError').textContent = `Impor gagal: ${e.message}`; }
  ev.target.value = '';
});

/* ---------- Init ---------- */
runCipher();
makeRsaKeys();
runDh();
renderHash();
renderExperiments();
renderHero();
