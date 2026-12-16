'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const NOW = Date.parse('2026-12-16T12:00:00Z');
const daysAgo = (d) => new Date(NOW - d * 86400000).toISOString();
const repo = (over) => Object.assign({
  name: 'repo', language: 'JavaScript', stargazers_count: 0, forks_count: 0, size: 100,
  pushed_at: daysAgo(5), description: 'Deskripsi yang cukup panjang', topics: ['x'],
  homepage: '', fork: false, archived: false, license: { spdx_id: 'MIT' },
  html_url: 'https://github.com/u/repo',
}, over || {});
const user = (over) => Object.assign({
  login: 'u', name: 'U', bio: 'dev', blog: 'https://u.dev', location: 'ID',
  followers: 10, following: 5, public_repos: 3, created_at: daysAgo(730),
}, over || {});

test('parseUsername menerima username, @, dan URL profil', () => {
  assert.equal(C.parseUsername('dan1sh-code'), 'dan1sh-code');
  assert.equal(C.parseUsername('@dan1sh-code'), 'dan1sh-code');
  assert.equal(C.parseUsername('https://github.com/dan1sh-code?tab=repositories'), 'dan1sh-code');
  assert.equal(C.parseUsername('github.com/dan1sh-code/'), 'dan1sh-code');
});
test('parseUsername menolak input tidak valid', () => {
  for (const bad of ['', '  ', '-abc', 'abc-', 'a--b', 'a b', 'a_b', null, 42, 'x'.repeat(40)])
    assert.equal(C.parseUsername(bad), '', JSON.stringify(bad));
});
test('daysSince dan umur akun', () => {
  assert.equal(C.daysSince(daysAgo(10), NOW), 10);
  assert.equal(C.daysSince('bukan-tanggal', NOW), Infinity);
  assert.equal(C.accountAgeYears(daysAgo(365), NOW), 1);
});
test('formatNumber ringkas Indonesia', () => {
  assert.equal(C.formatNumber(999), '999');
  assert.equal(C.formatNumber(1500), '1.5rb');
  assert.equal(C.formatNumber(2000000), '2jt');
});
test('repoScore: repo sehat & populer skor tinggi', () => {
  const sc = C.repoScore(repo({ stargazers_count: 500, forks_count: 80, homepage: 'https://x.dev' }), NOW);
  assert.ok(sc.total >= 85, String(sc.total));
  assert.equal(sc.grade, 'A');
  assert.deepEqual(sc.notes, []);
});
test('repoScore: repo kosong & basi skor rendah + catatan lengkap', () => {
  const sc = C.repoScore(repo({ description: '', topics: [], license: null, language: null, pushed_at: daysAgo(900) }), NOW);
  assert.ok(sc.total < 25, String(sc.total));
  assert.ok(sc.notes.some((n) => n.includes('deskripsi')));
  assert.ok(sc.notes.some((n) => n.includes('lisensi')));
  assert.ok(sc.notes.some((n) => n.includes('>1 tahun')));
});
test('repoScore: arsip memotong skor, fork dicatat', () => {
  const base = repo({ stargazers_count: 100 });
  assert.ok(C.repoScore(repo({ stargazers_count: 100, archived: true }), NOW).total <
            C.repoScore(base, NOW).total);
  assert.ok(C.repoScore(repo({ fork: true }), NOW).notes.includes('fork'));
});
test('gradeOf batas-batasnya', () => {
  assert.equal(C.gradeOf(85), 'A'); assert.equal(C.gradeOf(84), 'B');
  assert.equal(C.gradeOf(55), 'C'); assert.equal(C.gradeOf(40), 'D'); assert.equal(C.gradeOf(39), 'E');
});
test('languageStats berbobot dan mengabaikan fork/arsip/tanpa bahasa', () => {
  const stats = C.languageStats([
    repo({ language: 'JavaScript', size: 900 }), repo({ language: 'Python', size: 100 }),
    repo({ language: 'Python', size: 100 }),
    repo({ language: 'Go', size: 99999, fork: true }),
    repo({ language: 'Rust', size: 99999, archived: true }),
    repo({ language: null }),
  ]);
  assert.deepEqual(stats.map((s) => s.language).sort(), ['JavaScript', 'Python']);
  assert.equal(stats[0].language, 'JavaScript');
  const sum = stats.reduce((a, s) => a + s.percent, 0);
  assert.ok(Math.abs(sum - 100) < 0.2, String(sum));
});
test('activityBuckets 12 bulan menempatkan push di ember yang benar', () => {
  const b = C.activityBuckets([repo({ pushed_at: daysAgo(0) }), repo({ pushed_at: daysAgo(40) }),
    repo({ pushed_at: daysAgo(400) })], 12, NOW);
  assert.equal(b.length, 12);
  assert.equal(b[11].count, 1);
  assert.equal(b.reduce((a, x) => a + x.count, 0), 2); // yang 400 hari di luar jendela
});
test('summarize menghitung bintang hanya repo sendiri', () => {
  const s = C.summarize(user(), [
    repo({ stargazers_count: 10 }), repo({ stargazers_count: 100, fork: true }),
    repo({ name: 'basi', pushed_at: daysAgo(500), description: '', license: null }),
  ], NOW);
  assert.equal(s.totalStars, 10);
  assert.equal(s.ownRepos, 2); assert.equal(s.forks, 1);
  assert.equal(s.stale, 1); assert.equal(s.noDescription, 1); assert.equal(s.noLicense, 1);
});
test('profileScore dalam 0..100 dan profil lengkap > profil kosong', () => {
  const good = C.profileScore(user({ followers: 500 }),
    [repo({ stargazers_count: 200 }), repo({ name: 'b', language: 'Python' }), repo({ name: 'c', language: 'Go' })], NOW);
  const empty = C.profileScore(user({ bio: '', blog: '', location: '', name: '', followers: 0 }), [], NOW);
  assert.ok(good.total > empty.total);
  assert.ok(good.total <= 100 && empty.total >= 0);
  assert.equal(good.parts.completeness, 15);
});
test('insights menyorot masalah nyata dan repo terkuat', () => {
  const out = C.insights(user({ bio: '' }), [
    repo({ name: 'kuat', stargazers_count: 300 }),
    repo({ name: 'lemah', description: '', license: null, pushed_at: daysAgo(600) }),
  ], NOW);
  assert.ok(out.some((t) => t.includes('tanpa deskripsi')));
  assert.ok(out.some((t) => t.includes('kuat')));
  assert.ok(out.some((t) => t.includes('Bio')));
  assert.deepEqual(C.insights(user(), [], NOW).length, 1);
});
test('filterRepos: query, bahasa, fork/arsip, urutan', () => {
  const repos = [repo({ name: 'alpha', stargazers_count: 1 }),
    repo({ name: 'beta', language: 'Python', stargazers_count: 50, description: 'mesin pencari' }),
    repo({ name: 'gamma', fork: true }), repo({ name: 'delta', archived: true })];
  assert.deepEqual(C.filterRepos(repos, { query: 'pencari' }, NOW).map((r) => r.name), ['beta']);
  assert.deepEqual(C.filterRepos(repos, { language: 'Python' }, NOW).map((r) => r.name), ['beta']);
  assert.deepEqual(C.filterRepos(repos, { includeForks: false }, NOW).map((r) => r.name).sort(), ['alpha', 'beta']);
  assert.ok(C.filterRepos(repos, { includeArchived: true }, NOW).some((r) => r.name === 'delta'));
  assert.equal(C.filterRepos(repos, { sort: 'stars' }, NOW)[0].name, 'beta');
  assert.equal(C.filterRepos(repos, { sort: 'name' }, NOW)[0].name, 'alpha');
});
test('compareProfiles menentukan pemenang, termasuk metrik lebih-kecil-lebih-baik', () => {
  const a = C.profileScore(user({ followers: 100 }), [repo({ stargazers_count: 50 })], NOW);
  const b = C.profileScore(user({ login: 'v', followers: 1 }),
    [repo({ pushed_at: daysAgo(600) }), repo({ name: 'x', pushed_at: daysAgo(700) })], NOW);
  const rows = C.compareProfiles(a, b);
  assert.equal(rows.find((r) => r.label === 'Followers').winner, 'a');
  assert.equal(rows.find((r) => r.label.includes('basi')).winner, 'a');
  assert.ok(rows.every((r) => ['a', 'b', 'seri'].includes(r.winner)));
});
test('reposToCsv: header, quoting koma & kutip, skor terisi', () => {
  const csv = C.reposToCsv([repo({ name: 'a,b', description: 'dia berkata "halo"' })], NOW);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('"name","language"'));
  assert.ok(lines[1].includes('"a,b"'));
  assert.ok(lines[1].includes('""halo""'));
});
test('snapshot round-trip dan penolakan file asing', () => {
  const snap = C.makeSnapshot(user(), [repo(), { tanpa: 'nama' }], NOW);
  const back = C.parseSnapshot(JSON.stringify(snap));
  assert.equal(back.user.login, 'u');
  assert.equal(back.repos.length, 1);
  assert.throws(() => C.parseSnapshot('{"app":"lain"}'), /tidak dikenali/);
  assert.throws(() => C.parseSnapshot('bukan json'), /bukan JSON/);
});
test('addHistory: dedupe case-insensitive, terbaru di depan, dibatasi', () => {
  let h = [];
  h = C.addHistory(h, 'Alpha'); h = C.addHistory(h, 'beta'); h = C.addHistory(h, 'ALPHA');
  assert.deepEqual(h, ['ALPHA', 'beta']);
  assert.equal(C.addHistory(h, 'tidak valid!').length, 2);
  assert.equal(C.addHistory(h, '!!!').length, 2);
  let many = [];
  for (let i = 0; i < 20; i++) many = C.addHistory(many, 'user' + i);
  assert.equal(many.length, 8);
  assert.equal(many[0], 'user19');
});
