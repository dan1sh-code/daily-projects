/* TidurKu app — state, render, CRUD, impor/ekspor. Logika di core.js. */
(function () {
  'use strict';
  const C = window.TidurCore;
  const KEY = 'tidurku-v1';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let state = { sessions: [], age: 21 };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = Object.assign(state, JSON.parse(raw));
  } catch (e) { /* localStorage rusak -> mulai bersih */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };
  const need = () => C.sleepNeedForAge(Number(state.age) || 21);
  const todayStr = () => {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
           '-' + String(d.getDate()).padStart(2, '0');
  };

  /* ---------- render ---------- */
  function card(label, value, sub, cls) {
    return `<div class="card ${cls || ''}"><div class="label">${label}</div>` +
           `<div class="value">${value}</div><div class="sub">${sub}</div></div>`;
  }
  function render() {
    const s = state.sessions, n = need();
    $('needLabel').textContent = '· kebutuhan ' + C.fmtDuration(n);
    $('ageInput').value = state.age;
    $('emptyState').classList.toggle('hidden', s.length > 0);
    $('dashboard').classList.toggle('hidden', s.length === 0);
    if (s.length) {
      const sum = C.summarize(s, n);
      const debtCls = sum.debt.debt === 0 ? 'good' : sum.debt.debt < 300 ? 'warn' : 'bad';
      const regCls = !sum.regularity ? '' : sum.regularity.score >= 75 ? 'good' : sum.regularity.score >= 55 ? 'warn' : 'bad';
      $('statCards').innerHTML = [
        card('Skor tidur', sum.overall + '<small>/100</small>',
             sum.count + ' malam tercatat', sum.overall >= 75 ? 'good' : sum.overall >= 55 ? 'warn' : 'bad'),
        card('Rata-rata tidur', C.fmtDuration(sum.avgSleep),
             'malam ' + C.fmtDuration(sum.avgNight) + ' · cukup ' + sum.pctEnough + '% malam',
             sum.avgSleep >= n ? 'good' : 'warn'),
        card('Utang tidur 14 hari', C.fmtDuration(sum.debt.debt),
             sum.debt.debt ? 'cicil ±' + sum.debt.recoveryNights + ' malam (+1 jam)' : 'tidak ada utang', debtCls),
        card('Keteraturan', sum.regularity ? sum.regularity.score + '<small>/100</small>' : '—',
             sum.regularity ? 'titik tengah ±' + sum.regularity.midStd + ' mnt' : 'butuh ≥2 malam', regCls),
        card('Jam rata-rata', C.fmtTime(sum.avgBed) + ' → ' + C.fmtTime(sum.avgWake),
             'kronotipe: ' + sum.chronotype.label),
        card('Social jetlag', sum.jetlag ? C.fmtDuration(Math.abs(sum.jetlag.minutes)) : '—',
             sum.jetlag ? 'akhir pekan vs hari kerja' : 'butuh data akhir pekan',
             sum.jetlag && Math.abs(sum.jetlag.minutes) >= 60 ? 'warn' : 'good'),
        card('Efisiensi', Math.round(sum.avgEfficiency * 100) + '%',
             'kualitas rata-rata ' + sum.avgQuality.toFixed(1) + '/5',
             sum.avgEfficiency >= 0.85 ? 'good' : 'warn'),
        card('Streak cukup tidur', sum.streak.current + ' malam',
             'terbaik ' + sum.streak.best + ' malam' +
             (sum.trendPerWeek != null ? ' · tren ' + (sum.trendPerWeek >= 0 ? '+' : '') +
              Math.round(sum.trendPerWeek) + ' mnt/mgg' : '')),
      ].join('');
      C && window.TidurCharts.durationChart($('chartDuration'),
        C.dailySeries(s, 14, s.map(v => v.date).sort().pop()), n);
      window.TidurCharts.windowChart($('chartWindow'), s);
      $('insights').innerHTML = C.insights(s, n).map(t => `<li>${esc(t)}</li>`).join('');
      renderPlan();
    }
    renderList();
    updatePreview();
  }

  function renderPlan() {
    const wake = $('planWake').value || '06:00';
    const plan = C.tonightPlan(state.sessions, need(), wake);
    if (!plan) { $('planOut').textContent = ''; $('cycleOut').innerHTML = ''; return; }
    $('planOut').innerHTML =
      `Tidur jam <b>${plan.bed}</b> untuk bangun ${esc(wake)} ` +
      `(${plan.cycles} siklus = ${C.fmtDuration(plan.plannedSleep)} tidur, latensi ±${plan.latency} mnt).` +
      (plan.extra ? `<br>Termasuk cicilan utang tidur ${C.fmtDuration(plan.extra)} dari total ${C.fmtDuration(plan.debt)}.` :
                    '<br>Tidak ada utang tidur yang perlu dicicil.');
    const lat = plan.latency;
    $('cycleOut').innerHTML = C.bedtimesForWake(wake, lat).map(o =>
      `<div class="cycle ${o.cycles === plan.cycles ? 'best' : ''}"><b>${o.bed}</b>` +
      `<span>${o.cycles} siklus · ${C.fmtDuration(o.sleep)}</span></div>`).join('');
  }

  function filtered() {
    const q = $('search').value.trim().toLowerCase();
    const fq = $('filterQuality').value, ff = $('filterFlag').value;
    const n = need();
    let rows = state.sessions.filter(s => {
      if (q && !(s.note.toLowerCase().includes(q) || s.date.includes(q))) return false;
      if (fq === 'low' && s.quality > 2) return false;
      if (fq === 'high' && s.quality < 4) return false;
      if (ff === 'caffeine' && !s.caffeine) return false;
      if (ff === 'screen' && !s.screen) return false;
      if (ff === 'short' && C.totalSleep(s) >= n) return false;
      if (ff === 'weekend' && !C.isWeekend(s.date)) return false;
      return true;
    });
    const sort = $('sortBy').value;
    rows.sort((a, b) => {
      if (sort === 'date-asc') return C.byDate(a, b);
      if (sort === 'dur-asc') return C.totalSleep(a) - C.totalSleep(b);
      if (sort === 'dur-desc') return C.totalSleep(b) - C.totalSleep(a);
      if (sort === 'quality-asc') return a.quality - b.quality || C.byDate(b, a);
      return C.byDate(b, a);
    });
    return rows;
  }

  function renderList() {
    const rows = filtered(), n = need();
    $('listCount').textContent = `(${rows.length} dari ${state.sessions.length})`;
    $('listEmpty').classList.toggle('hidden', rows.length > 0);
    $('tbody').innerHTML = rows.map(s => {
      const total = C.totalSleep(s);
      const factors = [s.caffeine ? '☕ kafein' : '', s.screen ? '📱 layar' : '',
                       s.awakenings ? '⏰×' + s.awakenings : ''].filter(Boolean).join(' ');
      return `<tr class="${C.isWeekend(s.date) ? 'weekend' : ''}">
        <td>${s.date}</td><td>${s.bed} → ${s.wake}</td>
        <td>${C.fmtDuration(total)} <span class="pill ${total >= n ? 'enough' : 'short'}">${total >= n ? 'cukup' : 'kurang'}</span></td>
        <td>${Math.round(C.efficiency(s) * 100)}%</td>
        <td>${'★'.repeat(s.quality)}${'☆'.repeat(5 - s.quality)}</td>
        <td>${s.latency} mnt</td><td>${s.nap ? s.nap + ' mnt' : '—'}</td>
        <td>${factors || '—'}</td><td class="note">${esc(s.note)}</td>
        <td><button class="row-btn" data-edit="${s.id}">Edit</button>` +
           `<button class="row-btn" data-del="${s.id}">Hapus</button></td></tr>`;
    }).join('');
  }

  /* ---------- formulir ---------- */
  function formData() {
    return {
      id: $('fId').value || undefined,
      date: $('fDate').value, bed: $('fBed').value, wake: $('fWake').value,
      latency: Number($('fLatency').value) || 0,
      awakenings: Number($('fAwakenings').value) || 0,
      quality: Number($('fQuality').value) || 3,
      nap: Number($('fNap').value) || 0,
      caffeine: $('fCaffeine').checked, screen: $('fScreen').checked,
      note: $('fNote').value.trim(),
    };
  }
  function updatePreview() {
    const d = formData();
    if (C.parseTime(d.bed) == null || C.parseTime(d.wake) == null) { $('formPreview').textContent = ''; return; }
    $('formPreview').textContent =
      `Di kasur ${C.fmtDuration(C.timeInBed(d))} · tidur ${C.fmtDuration(C.sleepMinutes(d))} · ` +
      `efisiensi ${Math.round(C.efficiency(d) * 100)}% · titik tengah ${C.fmtTime(C.midpoint(d))}`;
  }
  function resetForm() {
    $('sessionForm').reset();
    $('fId').value = ''; $('fDate').value = todayStr();
    $('fBed').value = '23:00'; $('fWake').value = '06:00';
    $('fLatency').value = 15; $('fQuality').value = 3;
    $('formTitle').textContent = '➕ Catat tidur';
    $('btnSave').textContent = 'Simpan';
    $('btnCancelEdit').classList.add('hidden');
    $('formError').textContent = '';
    updatePreview();
  }
  $('sessionForm').addEventListener('submit', ev => {
    ev.preventDefault();
    const d = formData();
    const errs = C.validateSession(d);
    if (errs.length) { $('formError').textContent = errs.join('; '); return; }
    const clash = state.sessions.find(s => s.date === d.date && s.id !== d.id);
    if (clash) { $('formError').textContent = 'Sudah ada catatan untuk tanggal ' + d.date + ' — edit catatan itu.'; return; }
    const norm = C.normalizeSession(d);
    if (d.id) state.sessions = state.sessions.map(s => s.id === d.id ? norm : s);
    else state.sessions.push(norm);
    save(); resetForm(); render();
  });
  $('sessionForm').addEventListener('input', updatePreview);
  $('btnCancelEdit').addEventListener('click', resetForm);
  $('tbody').addEventListener('click', ev => {
    const editId = ev.target.dataset.edit, delId = ev.target.dataset.del;
    if (editId) {
      const s = state.sessions.find(v => v.id === editId);
      if (!s) return;
      $('fId').value = s.id; $('fDate').value = s.date;
      $('fBed').value = s.bed; $('fWake').value = s.wake;
      $('fLatency').value = s.latency; $('fAwakenings').value = s.awakenings;
      $('fQuality').value = s.quality; $('fNap').value = s.nap;
      $('fCaffeine').checked = s.caffeine; $('fScreen').checked = s.screen;
      $('fNote').value = s.note;
      $('formTitle').textContent = '✏️ Edit catatan ' + s.date;
      $('btnSave').textContent = 'Simpan perubahan';
      $('btnCancelEdit').classList.remove('hidden');
      updatePreview();
      window.scrollTo({ top: $('sessionForm').offsetTop - 90, behavior: 'smooth' });
    }
    if (delId) {
      const s = state.sessions.find(v => v.id === delId);
      if (s && confirm('Hapus catatan tidur ' + s.date + '?')) {
        state.sessions = state.sessions.filter(v => v.id !== delId);
        save(); render();
      }
    }
  });

  /* ---------- toolbar ---------- */
  ['search', 'filterQuality', 'filterFlag', 'sortBy'].forEach(id =>
    $(id).addEventListener('input', renderList));
  $('ageInput').addEventListener('change', () => {
    state.age = Math.max(1, Math.min(110, Number($('ageInput').value) || 21));
    save(); render();
  });
  $('planWake').addEventListener('input', renderPlan);
  function loadSample() {
    if (state.sessions.length && !confirm('Ganti semua data dengan data contoh 28 hari?')) return;
    state.sessions = C.sampleData(todayStr());
    save(); render();
  }
  $('btnSample').addEventListener('click', loadSample);
  $('btnSample2').addEventListener('click', loadSample);

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  $('btnExportJson').addEventListener('click', () =>
    download('tidurku.json', JSON.stringify({ app: 'tidurku', age: state.age, sessions: state.sessions }, null, 2), 'application/json'));
  $('btnExportCsv').addEventListener('click', () =>
    download('tidurku.csv', C.toCSV(state.sessions), 'text/csv'));
  $('fileImport').addEventListener('change', ev => {
    const file = ev.target.files[0];
    if (!file) return;
    file.text().then(text => {
      const res = file.name.endsWith('.csv') ? C.parseCSV(text) : C.parseImportJSON(text);
      if (!res.sessions.length) { alert('Impor gagal:\n' + res.errors.join('\n')); return; }
      const byDateMap = new Map(state.sessions.map(s => [s.date, s]));
      res.sessions.forEach(s => byDateMap.set(s.date, s)); // tanggal sama ditimpa
      state.sessions = [...byDateMap.values()];
      save(); render();
      alert(`Impor selesai: ${res.sessions.length} catatan` +
            (res.errors.length ? `\n${res.errors.length} baris dilewati:\n` + res.errors.slice(0, 5).join('\n') : ''));
    });
    ev.target.value = '';
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 180);
  });

  resetForm();
  render();
})();
