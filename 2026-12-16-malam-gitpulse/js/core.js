/* GitPulse core — logika murni, tanpa DOM/fetch. Dipakai browser & node --test. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GitPulseCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 86400000;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const num = (v) => (Number.isFinite(+v) ? +v : 0);

  /** Terima "user", "@user", "github.com/user", URL profil penuh. */
  function parseUsername(input) {
    if (typeof input !== 'string') return '';
    let s = input.trim();
    if (!s || /\s/.test(s)) return '';
    s = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (/^github\.com\//i.test(s)) s = s.replace(/^github\.com\//i, '');
    s = s.replace(/^@/, '').split(/[/?#\s]/)[0];
    // Aturan username GitHub: alfanumerik/tanda hubung, maks 39, tak diawali/diakhiri hubung.
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(s)) return '';
    if (s.includes('--')) return '';
    return s;
  }

  function daysSince(iso, now) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return Infinity;
    return Math.max(0, Math.floor(((now || Date.now()) - t) / DAY));
  }
  function accountAgeYears(createdAt, now) {
    const d = daysSince(createdAt, now);
    return Number.isFinite(d) ? Math.round((d / 365.25) * 10) / 10 : 0;
  }
  function formatNumber(n) {
    n = num(n);
    if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'jt';
    if (Math.abs(n) >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'rb';
    return String(Math.round(n));
  }

  /** Skor kesehatan satu repo 0–100 + rincian + catatan perbaikan. */
  function repoScore(repo, now) {
    const r = repo || {};
    const notes = [];
    let stars = clamp(Math.log10(1 + num(r.stargazers_count)) * 12, 0, 30);
    let forks = clamp(Math.log10(1 + num(r.forks_count)) * 8, 0, 15);
    const age = daysSince(r.pushed_at || r.updated_at, now);
    let freshness = age <= 30 ? 20 : age <= 90 ? 16 : age <= 180 ? 12 : age <= 365 ? 8 : age <= 730 ? 4 : 0;
    if (age > 365) notes.push('tidak di-push >1 tahun');
    let docs = 0;
    if (r.description && String(r.description).trim().length >= 10) docs += 10; else notes.push('deskripsi kosong/terlalu pendek');
    if (Array.isArray(r.topics) && r.topics.length) docs += 5; else notes.push('belum ada topik');
    if (r.homepage) docs += 5;
    let hygiene = 0;
    if (r.license && (r.license.spdx_id || r.license.name)) hygiene += 8; else notes.push('belum ada lisensi');
    if (r.language) hygiene += 4;
    if (!r.fork) hygiene += 3;
    let total = stars + forks + freshness + docs + hygiene;
    if (r.archived) { total *= 0.5; notes.push('diarsipkan'); }
    if (r.fork) notes.push('fork');
    total = Math.round(clamp(total, 0, 100));
    return { total, grade: gradeOf(total), notes,
      parts: { stars: r1(stars), forks: r1(forks), freshness, docs, hygiene } };
  }
  const r1 = (n) => Math.round(n * 10) / 10;
  function gradeOf(score) {
    return score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'E';
  }

  /** Statistik bahasa berbobot ukuran repo (KB), fork & arsip dikeluarkan. */
  function languageStats(repos) {
    const map = new Map();
    for (const r of repos || []) {
      if (!r || r.fork || r.archived || !r.language) continue;
      const e = map.get(r.language) || { language: r.language, repos: 0, sizeKb: 0, stars: 0 };
      e.repos++; e.sizeKb += num(r.size); e.stars += num(r.stargazers_count);
      map.set(r.language, e);
    }
    const list = [...map.values()];
    const totalSize = list.reduce((a, e) => a + e.sizeKb, 0);
    const totalRepos = list.reduce((a, e) => a + e.repos, 0);
    for (const e of list) {
      // Campuran bobot ukuran (70%) + jumlah repo (30%) agar satu repo raksasa tak mendominasi.
      e.percent = Math.round(((totalSize ? e.sizeKb / totalSize : 0) * 0.7 +
        (totalRepos ? e.repos / totalRepos : 0) * 0.3) * 1000) / 10;
    }
    return list.sort((a, b) => b.percent - a.percent || b.stars - a.stars);
  }

  /** Ember aktivitas push per bulan, N bulan terakhir (termasuk bulan berjalan). */
  function activityBuckets(repos, months, now) {
    const n = clamp(Math.round(months || 12), 1, 36);
    const base = new Date(now || Date.now());
    const buckets = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() - i, 1));
      buckets.push({ key: d.toISOString().slice(0, 7), label: d.toISOString().slice(2, 7), count: 0, stars: 0 });
    }
    const idx = new Map(buckets.map((b, i) => [b.key, i]));
    for (const r of repos || []) {
      const key = String(r.pushed_at || '').slice(0, 7);
      if (idx.has(key)) { const b = buckets[idx.get(key)]; b.count++; b.stars += num(r.stargazers_count); }
    }
    return buckets;
  }

  function summarize(user, repos, now) {
    const list = Array.isArray(repos) ? repos : [];
    const own = list.filter((r) => !r.fork);
    const scored = list.map((r) => ({ repo: r, score: repoScore(r, now) }));
    const ownScored = scored.filter((s) => !s.repo.fork && !s.repo.archived);
    const avg = ownScored.length ? ownScored.reduce((a, s) => a + s.score.total, 0) / ownScored.length : 0;
    return {
      username: (user && user.login) || '',
      totalRepos: list.length,
      ownRepos: own.length,
      forks: list.length - own.length,
      archived: list.filter((r) => r.archived).length,
      totalStars: own.reduce((a, r) => a + num(r.stargazers_count), 0),
      totalForks: own.reduce((a, r) => a + num(r.forks_count), 0),
      followers: num(user && user.followers),
      following: num(user && user.following),
      publicRepos: num(user && user.public_repos),
      ageYears: accountAgeYears(user && user.created_at, now),
      avgRepoScore: Math.round(avg),
      stale: own.filter((r) => !r.archived && daysSince(r.pushed_at, now) > 365).length,
      noDescription: own.filter((r) => !r.description).length,
      noLicense: own.filter((r) => !(r.license && (r.license.spdx_id || r.license.name))).length,
      activeLast90: own.filter((r) => daysSince(r.pushed_at, now) <= 90).length,
      languages: languageStats(list),
      topRepos: [...scored].sort((a, b) => b.score.total - a.score.total ||
        num(b.repo.stargazers_count) - num(a.repo.stargazers_count)).slice(0, 5),
    };
  }

  /** Skor profil 0–100 dari ringkasan: kualitas repo, dampak, konsistensi, kelengkapan. */
  function profileScore(user, repos, now) {
    const s = summarize(user, repos, now);
    const quality = clamp(s.avgRepoScore * 0.4, 0, 40);
    const impact = clamp(Math.log10(1 + s.totalStars) * 7 + Math.log10(1 + s.followers) * 4, 0, 25);
    const consistency = s.ownRepos ? clamp((s.activeLast90 / Math.max(1, Math.min(s.ownRepos, 10))) * 20, 0, 20) : 0;
    let completeness = 0;
    if (user && user.bio) completeness += 4;
    if (user && user.blog) completeness += 3;
    if (user && user.location) completeness += 2;
    if (user && user.name) completeness += 2;
    if (s.languages.length >= 3) completeness += 4; else if (s.languages.length) completeness += 2;
    completeness = clamp(completeness, 0, 15);
    const total = Math.round(clamp(quality + impact + consistency + completeness, 0, 100));
    return { total, grade: gradeOf(total), summary: s,
      parts: { quality: r1(quality), impact: r1(impact), consistency: r1(consistency), completeness } };
  }

  function insights(user, repos, now) {
    const s = summarize(user, repos, now);
    const out = [];
    if (!s.totalRepos) return ['Belum ada repo publik yang terambil — profil terlihat kosong bagi pengunjung.'];
    if (s.languages[0]) out.push(`Bahasa dominan ${s.languages[0].language} (${s.languages[0].percent}% berbobot) dari ${s.languages.length} bahasa terdeteksi.`);
    if (s.noDescription) out.push(`${s.noDescription} repo sendiri tanpa deskripsi — tambahkan 1 kalimat masalah yang diselesaikan agar mudah dipindai recruiter.`);
    if (s.noLicense) out.push(`${s.noLicense} repo sendiri tanpa lisensi — orang lain secara hukum belum boleh memakai ulang kodenya.`);
    if (s.stale) out.push(`${s.stale} repo tidak di-push lebih dari setahun — arsipkan yang memang selesai, atau beri catatan status di README.`);
    if (s.forks > s.ownRepos && s.totalRepos >= 4) out.push('Jumlah fork melebihi repo sendiri — pin repo orisinal terbaik agar profil tidak terlihat seperti cerminan proyek orang lain.');
    if (s.activeLast90 >= 3) out.push(`Ritme bagus: ${s.activeLast90} repo di-push dalam 90 hari terakhir.`);
    else if (s.activeLast90 === 0) out.push('Tidak ada push dalam 90 hari terakhir — satu commit bermakna minggu ini menghidupkan kembali grafik kontribusi.');
    if (s.topRepos[0]) out.push(`Repo terkuat saat ini: ${s.topRepos[0].repo.name} (skor ${s.topRepos[0].score.total}). Jadikan kandidat pin utama.`);
    if (user && !user.bio) out.push('Bio profil kosong — satu baris peran + fokus teknologi sangat membantu kesan pertama.');
    return out.slice(0, 7);
  }

  function filterRepos(repos, opts, now) {
    const o = Object.assign({ query: '', language: '', sort: 'score', includeForks: true, includeArchived: false }, opts || {});
    const q = String(o.query).trim().toLowerCase();
    let list = (repos || []).filter((r) => {
      if (!o.includeForks && r.fork) return false;
      if (!o.includeArchived && r.archived) return false;
      if (o.language && r.language !== o.language) return false;
      if (q) {
        const hay = [r.name, r.description || '', (r.topics || []).join(' '), r.language || ''].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const by = {
      score: (a, b) => repoScore(b, now).total - repoScore(a, now).total,
      stars: (a, b) => num(b.stargazers_count) - num(a.stargazers_count),
      pushed: (a, b) => String(b.pushed_at || '').localeCompare(String(a.pushed_at || '')),
      name: (a, b) => String(a.name).localeCompare(String(b.name)),
      size: (a, b) => num(b.size) - num(a.size),
    };
    return list.sort(by[o.sort] || by.score);
  }

  const COMPARE_ROWS = [
    ['Skor profil', (p) => p.total], ['Rata-rata skor repo', (p) => p.summary.avgRepoScore],
    ['Total bintang (repo sendiri)', (p) => p.summary.totalStars],
    ['Total fork diterima', (p) => p.summary.totalForks],
    ['Followers', (p) => p.summary.followers], ['Repo sendiri', (p) => p.summary.ownRepos],
    ['Aktif 90 hari', (p) => p.summary.activeLast90],
    ['Bahasa terdeteksi', (p) => p.summary.languages.length],
    ['Umur akun (tahun)', (p) => p.summary.ageYears],
    ['Repo basi >1 tahun', (p) => p.summary.stale, true], // lebih kecil lebih baik
  ];
  function compareProfiles(a, b) {
    return COMPARE_ROWS.map(([label, get, lowerBetter]) => {
      const va = get(a), vb = get(b);
      const winner = va === vb ? 'seri' : (lowerBetter ? va < vb : va > vb) ? 'a' : 'b';
      return { label, a: va, b: vb, winner };
    });
  }

  const csvCell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  function reposToCsv(repos, now) {
    const head = ['name', 'language', 'stars', 'forks', 'size_kb', 'pushed_at', 'score', 'grade', 'fork', 'archived', 'license', 'description', 'url'];
    const lines = [head.map(csvCell).join(',')];
    for (const r of repos || []) {
      const sc = repoScore(r, now);
      lines.push([r.name, r.language || '', num(r.stargazers_count), num(r.forks_count), num(r.size),
        r.pushed_at || '', sc.total, sc.grade, !!r.fork, !!r.archived,
        (r.license && (r.license.spdx_id || r.license.name)) || '', r.description || '', r.html_url || '']
        .map(csvCell).join(','));
    }
    return lines.join('\n') + '\n';
  }

  function makeSnapshot(user, repos, now) {
    return { app: 'gitpulse', version: 1, exportedAt: new Date(now || Date.now()).toISOString(),
      user: user || {}, repos: Array.isArray(repos) ? repos : [] };
  }
  function parseSnapshot(text) {
    let data;
    try { data = typeof text === 'string' ? JSON.parse(text) : text; }
    catch { throw new Error('File bukan JSON yang valid.'); }
    if (!data || data.app !== 'gitpulse' || !data.user || !Array.isArray(data.repos) || !data.user.login)
      throw new Error('Snapshot tidak dikenali — gunakan file hasil ekspor GitPulse.');
    return { user: data.user, repos: data.repos.filter((r) => r && r.name) };
  }

  /** Riwayat pencarian: terbaru di depan, tanpa duplikat (case-insensitive), dibatasi. */
  function addHistory(list, username, cap) {
    const u = parseUsername(username);
    if (!u) return Array.isArray(list) ? list.slice() : [];
    const rest = (Array.isArray(list) ? list : []).filter((x) => String(x).toLowerCase() !== u.toLowerCase());
    return [u, ...rest].slice(0, clamp(cap || 8, 1, 50));
  }

  return { parseUsername, daysSince, accountAgeYears, formatNumber, repoScore, gradeOf,
    languageStats, activityBuckets, summarize, profileScore, insights, filterRepos,
    compareProfiles, reposToCsv, makeSnapshot, parseSnapshot, addHistory };
});
