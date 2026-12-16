/* GitPulse UI — fetch API publik GitHub, render dasbor, banding, ekspor/impor. */
(function () {
  'use strict';
  const C = window.GitPulseCore;
  const $ = (id) => document.getElementById(id);
  const COLORS = ['#58a6ff', '#3fb950', '#d29922', '#bc8cff', '#f778ba', '#39c5cf', '#ff7b72', '#a5d6ff'];
  const state = { main: null, compare: null, source: '' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function setStatus(msg, kind) {
    const el = $('status');
    el.textContent = msg;
    el.className = 'status' + (kind ? ' ' + kind : '');
  }

  /* ---------- riwayat (localStorage) ---------- */
  const HISTORY_KEY = 'gitpulse-history';
  function loadHistory() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch { return []; }
  }
  function renderHistory() {
    const list = loadHistory();
    $('history').innerHTML = list.map((u) =>
      `<button type="button" data-user="${esc(u)}">@${esc(u)}</button>`).join('');
    $('history').querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => { $('inputUser').value = b.dataset.user; analyze(); }));
  }
  function pushHistory(username) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(C.addHistory(loadHistory(), username))); } catch { /* abaikan */ }
    renderHistory();
  }

  /* ---------- ambil data dari API publik (tanpa token) ---------- */
  async function fetchJson(url) {
    const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.status === 404) throw new Error('Pengguna tidak ditemukan di GitHub.');
    if (res.status === 403 || res.status === 429) {
      const reset = res.headers.get('x-ratelimit-reset');
      const when = reset ? new Date(+reset * 1000).toLocaleTimeString('id-ID') : 'nanti';
      throw new Error(`Batas API publik tercapai (±60 request/jam). Coba lagi sekitar ${when}, atau pakai Data contoh / impor snapshot.`);
    }
    if (!res.ok) throw new Error('GitHub API menjawab ' + res.status + '. Coba lagi sebentar.');
    return res.json();
  }
  async function fetchProfile(username) {
    const user = await fetchJson('https://api.github.com/users/' + encodeURIComponent(username));
    const repos = [];
    for (let page = 1; page <= 3; page++) { // maks 300 repo terbaru
      const batch = await fetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&page=${page}&sort=pushed`);
      repos.push(...batch);
      if (batch.length < 100) break;
    }
    return { user, repos };
  }

  async function analyze() {
    const main = C.parseUsername($('inputUser').value);
    const compareName = C.parseUsername($('inputCompare').value);
    if (!main) { setStatus('Username utama tidak valid. Contoh: dan1sh-code atau https://github.com/dan1sh-code', 'error'); return; }
    if ($('inputCompare').value.trim() && !compareName) { setStatus('Username pembanding tidak valid.', 'error'); return; }
    $('btnAnalyze').disabled = true;
    setStatus('Mengambil data publik @' + main + (compareName ? ' dan @' + compareName : '') + ' dari api.github.com…');
    try {
      const mainData = await fetchProfile(main);
      const compareData = compareName ? await fetchProfile(compareName) : null;
      show(mainData, compareData, 'live');
      pushHistory(main);
      setStatus(`Selesai — ${mainData.repos.length} repo @${mainData.user.login} dianalisis dari API publik.` +
        (mainData.user.public_repos > mainData.repos.length ? ` (dibatasi 300 repo push terakhir dari ${mainData.user.public_repos} repo publik)` : ''), 'ok');
    } catch (err) {
      setStatus(err.message + ' Menampilkan data contoh sebagai cadangan.', 'error');
      show(window.GitPulseSample, compareName ? window.GitPulseSample.compare : null, 'contoh');
    } finally { $('btnAnalyze').disabled = false; }
  }

  /* ---------- render ---------- */
  function show(mainData, compareData, source) {
    state.main = mainData; state.compare = compareData; state.source = source;
    $('emptyState').hidden = true;
    $('results').hidden = false;
    $('btnExportJson').disabled = false;
    $('btnExportCsv').disabled = false;
    const scored = C.profileScore(mainData.user, mainData.repos);
    renderProfile(mainData, scored);
    renderScore(scored);
    renderLanguages(scored.summary.languages);
    renderActivity(mainData.repos);
    renderInsights(mainData, scored);
    renderCompare(scored, compareData);
    fillLanguageFilter(mainData.repos);
    renderRepos();
  }

  function renderProfile(data, scored) {
    const u = data.user, s = scored.summary;
    $('profileCard').innerHTML = `
      <div class="profile-head">
        ${u.avatar_url ? `<img class="avatar" src="${esc(u.avatar_url)}" alt="Avatar ${esc(u.login)}">` : '<div class="avatar"></div>'}
        <div><h2>${esc(u.name || u.login)}</h2>
        <a class="login" href="${esc(u.html_url || '#')}" target="_blank" rel="noopener">@${esc(u.login)}</a>
        <p class="muted">${esc(u.bio || '— bio kosong —')}</p>
        <p class="muted small">${esc(u.location || '')}${u.blog ? ' · ' + esc(u.blog) : ''} · akun ${s.ageYears} tahun</p></div>
      </div>
      <div class="stat-row">
        <div class="stat"><b>${C.formatNumber(s.totalStars)}</b><span>⭐ repo sendiri</span></div>
        <div class="stat"><b>${C.formatNumber(s.followers)}</b><span>followers</span></div>
        <div class="stat"><b>${s.ownRepos}</b><span>repo sendiri</span></div>
        <div class="stat"><b>${s.activeLast90}</b><span>aktif 90 hari</span></div>
      </div>`;
  }

  function renderScore(scored) {
    $('profileScore').textContent = scored.total;
    $('profileGrade').textContent = 'Grade ' + scored.grade + ' dari 100';
    const rows = [['Kualitas repo', scored.parts.quality, 40], ['Dampak', scored.parts.impact, 25],
      ['Konsistensi', scored.parts.consistency, 20], ['Kelengkapan', scored.parts.completeness, 15]];
    $('scoreBreakdown').innerHTML = rows.map(([label, v, max]) =>
      `<div class="bar-row"><span>${label}</span><span class="bar"><i style="width:${Math.round(v / max * 100)}%"></i></span><span>${v}/${max}</span></div>`).join('');
    drawDonut($('scoreChart'), [scored.total, 100 - scored.total], ['#3fb950', '#21262d']);
  }

  function renderLanguages(langs) {
    const top = langs.slice(0, 7);
    const rest = langs.slice(7).reduce((a, l) => a + l.percent, 0);
    const slices = top.map((l) => l.percent).concat(rest > 0 ? [Math.round(rest * 10) / 10] : []);
    drawDonut($('langChart'), slices.length ? slices : [1], COLORS);
    $('langLegend').innerHTML = (top.length ? top.map((l, i) =>
      `<li><span class="dot" style="background:${COLORS[i]}"></span>${esc(l.language)} — ${l.percent}% <span class="muted">(${l.repos} repo, ⭐${l.stars})</span></li>`).join('')
      : '<li class="muted">Tidak ada bahasa terdeteksi.</li>') +
      (rest > 0 ? `<li><span class="dot" style="background:${COLORS[7]}"></span>Lainnya — ${Math.round(rest * 10) / 10}%</li>` : '');
  }

  function renderActivity(repos) {
    const buckets = C.activityBuckets(repos, 12);
    const cv = $('activityChart'), ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height, pad = 28;
    ctx.clearRect(0, 0, W, H);
    const max = Math.max(1, ...buckets.map((b) => b.count));
    const bw = (W - pad * 2) / buckets.length;
    ctx.font = '11px system-ui'; ctx.textAlign = 'center';
    buckets.forEach((b, i) => {
      const h = (H - pad * 2) * (b.count / max);
      ctx.fillStyle = b.count ? '#3fb950' : '#30363d';
      ctx.fillRect(pad + i * bw + 3, H - pad - h, bw - 6, Math.max(h, 2));
      ctx.fillStyle = '#8b949e';
      ctx.fillText(b.label, pad + i * bw + bw / 2, H - 8);
      if (b.count) { ctx.fillStyle = '#e6edf3'; ctx.fillText(String(b.count), pad + i * bw + bw / 2, H - pad - h - 5); }
    });
  }

  function renderInsights(data, scored) {
    $('insights').innerHTML = C.insights(data.user, data.repos).map((t) => `<li>${esc(t)}</li>`).join('');
    $('topRepos').innerHTML = scored.summary.topRepos.map(({ repo, score }) =>
      `<li><a href="${esc(repo.html_url || '#')}" target="_blank" rel="noopener">${esc(repo.name)}</a>
       <span class="badge">skor ${score.total} · ${score.grade}</span>
       <span class="muted small">⭐${repo.stargazers_count || 0} · ${esc(repo.language || '—')}</span></li>`).join('') ||
      '<li class="muted">Belum ada repo.</li>';
  }

  function renderCompare(scored, compareData) {
    const card = $('compareCard');
    if (!compareData) { card.hidden = true; return; }
    const other = C.profileScore(compareData.user, compareData.repos);
    const rows = C.compareProfiles(scored, other);
    const winsA = rows.filter((r) => r.winner === 'a').length;
    const winsB = rows.filter((r) => r.winner === 'b').length;
    card.hidden = false;
    $('compareTable').innerHTML =
      `<thead><tr><th>Metrik</th><th>@${esc(state.main.user.login)}</th><th>@${esc(compareData.user.login)}</th></tr></thead><tbody>` +
      rows.map((r) => `<tr><td>${esc(r.label)}</td><td class="${r.winner === 'a' ? 'win' : ''}">${r.a}</td><td class="${r.winner === 'b' ? 'win' : ''}">${r.b}</td></tr>`).join('') +
      `<tr><td><b>Menang di</b></td><td class="${winsA > winsB ? 'win' : ''}"><b>${winsA} metrik</b></td><td class="${winsB > winsA ? 'win' : ''}"><b>${winsB} metrik</b></td></tr></tbody>`;
  }

  function fillLanguageFilter(repos) {
    const langs = [...new Set(repos.map((r) => r.language).filter(Boolean))].sort();
    $('filterLang').innerHTML = '<option value="">Semua bahasa</option>' +
      langs.map((l) => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
  }

  function renderRepos() {
    if (!state.main) return;
    const list = C.filterRepos(state.main.repos, {
      query: $('filterQuery').value, language: $('filterLang').value, sort: $('filterSort').value,
      includeForks: $('filterForks').checked, includeArchived: $('filterArchived').checked,
    });
    $('repoCount').textContent = `(${list.length} dari ${state.main.repos.length})`;
    $('repoEmpty').hidden = list.length > 0;
    $('repoTable').querySelector('tbody').innerHTML = list.map((r) => {
      const sc = C.repoScore(r);
      const cls = sc.total >= 60 ? 'good' : sc.total >= 40 ? 'mid' : 'low';
      const pushed = r.pushed_at ? new Date(r.pushed_at).toLocaleDateString('id-ID') : '—';
      return `<tr><td><a class="repo-name" href="${esc(r.html_url || '#')}" target="_blank" rel="noopener">${esc(r.name)}</a>
        ${r.fork ? '<span class="badge">fork</span>' : ''}${r.archived ? '<span class="badge">arsip</span>' : ''}
        <div class="muted small">${esc(r.description || '')}</div></td>
        <td>${esc(r.language || '—')}</td><td>${r.stargazers_count || 0}</td><td>${r.forks_count || 0}</td>
        <td>${pushed}<div class="muted small">${C.daysSince(r.pushed_at)} hari lalu</div></td>
        <td><span class="score-pill ${cls}">${sc.total} ${sc.grade}</span></td>
        <td class="muted small">${esc(sc.notes.join('; ') || 'sehat')}</td></tr>`;
    }).join('');
  }

  function drawDonut(cv, values, colors) {
    const ctx = cv.getContext('2d');
    const total = values.reduce((a, v) => a + v, 0) || 1;
    const cx = cv.width / 2, cy = cv.height / 2, radius = Math.min(cx, cy) - 6;
    ctx.clearRect(0, 0, cv.width, cv.height);
    let angle = -Math.PI / 2;
    values.forEach((v, i) => {
      const sweep = (v / total) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, angle, angle + sweep); ctx.closePath();
      ctx.fillStyle = colors[i % colors.length]; ctx.fill();
      angle += sweep;
    });
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath(); ctx.arc(cx, cy, radius * 0.58, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  /* ---------- ekspor / impor ---------- */
  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $('btnExportJson').addEventListener('click', () => {
    if (!state.main) return;
    download(`gitpulse-${state.main.user.login}.json`,
      JSON.stringify(C.makeSnapshot(state.main.user, state.main.repos), null, 2), 'application/json');
  });
  $('btnExportCsv').addEventListener('click', () => {
    if (!state.main) return;
    download(`gitpulse-${state.main.user.login}-repos.csv`, C.reposToCsv(state.main.repos), 'text/csv');
  });
  $('fileImport').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = C.parseSnapshot(await file.text());
      show(data, null, 'snapshot');
      setStatus(`Snapshot @${data.user.login} dimuat (${data.repos.length} repo) — mode offline.`, 'ok');
    } catch (err) { setStatus(err.message, 'error'); }
    e.target.value = '';
  });

  $('searchForm').addEventListener('submit', (e) => { e.preventDefault(); analyze(); });
  $('btnSample').addEventListener('click', () => {
    show(window.GitPulseSample, window.GitPulseSample.compare, 'contoh');
    setStatus('Menampilkan data contoh fiktif (@contoh-dev vs @pembanding-dev). Masukkan username asli untuk data live.', 'ok');
  });
  ['filterQuery', 'filterLang', 'filterSort', 'filterForks', 'filterArchived'].forEach((id) =>
    $(id).addEventListener('input', renderRepos));
  renderHistory();
})();
