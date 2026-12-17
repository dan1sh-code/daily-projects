/* NilaiKu — UI: CRUD mata kuliah, simulator, filter, impor/ekspor, localStorage. */
(function () {
  'use strict';
  const C = window.NilaiKuCore;
  const Charts = window.NilaiKuCharts;
  const STORAGE_KEY = 'nilaiku.courses.v1';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d = 2) => (v === null || v === undefined ? '—' : Number(v).toFixed(d));

  let courses = load();
  let editingId = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const list = (Array.isArray(parsed) ? parsed : []).map(C.sanitizeCourse).filter(Boolean);
        if (list.length) return list;
      }
    } catch (e) { /* data rusak -> pakai contoh */ }
    return C.seedCourses();
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(courses)); }
    catch (e) { toast('Gagal menyimpan ke localStorage: ' + e.message); }
  }

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
  }

  // ---------- Render ----------
  function renderStats() {
    const g = C.gpa(courses);
    const ins = C.insights(courses);
    const sems = C.semesterStats(courses);
    const lastSem = [...sems].reverse().find((s) => s.ip !== null);
    $('stats').innerHTML = `
      <div class="stat hero"><div class="label">IPK</div>
        <div class="value">${fmt(g.value)}</div>
        <div class="sub">${esc(ins.predicate || 'belum ada nilai lengkap')}</div></div>
      <div class="stat"><div class="label">IP semester terakhir</div>
        <div class="value">${lastSem ? fmt(lastSem.ip) : '—'}</div>
        <div class="sub">${lastSem ? 'semester ' + lastSem.semester : '—'}</div></div>
      <div class="stat"><div class="label">SKS selesai</div>
        <div class="value">${g.credits}<span style="font-size:16px;color:var(--muted)"> / ${g.totalCredits}</span></div>
        <div class="sub">${g.counted} dari ${courses.length} mata kuliah lengkap</div></div>
      <div class="stat"><div class="label">Sedang berjalan</div>
        <div class="value">${ins.incomplete}</div>
        <div class="sub">mata kuliah belum lengkap nilainya</div></div>
      <div class="stat"><div class="label">Perlu perhatian</div>
        <div class="value" style="color:${ins.atRisk.length ? 'var(--bad)' : 'var(--ok)'}">${ins.atRisk.length}</div>
        <div class="sub">${ins.atRisk.length ? esc(ins.atRisk.map((c) => c.name).join(', ')) : 'tidak ada yang berisiko < C'}</div></div>`;
  }

  function renderCharts() {
    $('chart-trend').innerHTML = Charts.trendChart(C.semesterStats(courses));
    $('chart-dist').innerHTML = Charts.distributionChart(C.distribution(courses));
    const ins = C.insights(courses);
    const rows = [];
    if (ins.strongest) rows.push(`🏆 Terkuat: <b>${esc(ins.strongest.course.name)}</b> (${fmt(ins.strongest.final, 1)} · ${C.letterFor(ins.strongest.final).letter})`);
    if (ins.weakest && ins.weakest !== ins.strongest) rows.push(`📉 Terlemah: <b>${esc(ins.weakest.course.name)}</b> (${fmt(ins.weakest.final, 1)} · ${C.letterFor(ins.weakest.final).letter})`);
    if (ins.ipk !== null) {
      const gap = C.round2(3.51 - ins.ipk);
      rows.push(gap <= 0
        ? '🎓 IPK sudah di atas ambang cum laude (3.51) — jaga konsistensinya.'
        : `🎓 Kurang <b>${fmt(gap)}</b> poin IPK lagi menuju ambang cum laude (3.51).`);
    }
    $('insights').innerHTML = rows.map((r) => `<div class="row"><span>${r}</span></div>`).join('');
  }

  function courseCard(course) {
    const final = C.finalScore(course);
    const pace = C.currentPace(course);
    const range = C.possibleRange(course);
    const grade = final !== null ? C.letterFor(final) : null;
    const badge = grade
      ? `<div class="grade-badge g-${grade.letter}">${grade.letter}<small>${fmt(final, 1)}</small></div>`
      : `<div class="grade-badge g-progress">…<small>${pace !== null ? 'pace ' + fmt(pace, 0) : 'belum dinilai'}</small></div>`;
    const compRows = course.components.map((comp) => `
      <tr>
        <td>${esc(comp.name)}</td>
        <td class="num">${comp.weight}%</td>
        <td class="num">${comp.score === null ? '<span class="hint">belum</span>' : fmt(comp.score, comp.score % 1 ? 1 : 0)}</td>
        <td><div class="meter"><div style="width:${comp.score === null ? 0 : comp.score}%"></div></div></td>
        <td class="num">${comp.score === null ? '—' : fmt((comp.score * comp.weight) / 100, 1)}</td>
      </tr>`).join('');
    const rangeText = final !== null ? ''
      : `<span class="chip gray">rentang akhir ${fmt(range.min, 0)}–${fmt(range.max, 0)}</span>`;
    return `<article class="course" data-id="${esc(course.id)}">
      <div class="course-head">
        <div>
          <span class="course-title">${esc(course.name)}</span>
          ${course.code ? `<span class="chip">${esc(course.code)}</span>` : ''}
          <span class="chip gray">Sem ${course.semester}</span>
          <span class="chip gray">${course.sks} SKS</span>
          ${rangeText}
        </div>
        <div style="display:flex;gap:10px;align-items:center">
          ${badge}
          <div class="course-actions">
            <button class="btn ghost small" data-act="sim" type="button">🎯 Target</button>
            <button class="btn ghost small" data-act="edit" type="button">Edit</button>
            <button class="btn ghost small danger" data-act="del" type="button">Hapus</button>
          </div>
        </div>
      </div>
      <table class="comp-table">
        <thead><tr><th>Komponen</th><th class="num">Bobot</th><th class="num">Nilai</th><th></th><th class="num">Kontribusi</th></tr></thead>
        <tbody>${compRows}</tbody>
      </table>
    </article>`;
  }

  function renderList() {
    const list = C.filterCourses(courses, {
      query: $('f-query').value,
      semester: $('f-semester').value,
      status: $('f-status').value,
      sort: $('f-sort').value,
    });
    $('course-list').innerHTML = list.map(courseCard).join('');
    $('empty-state').hidden = list.length > 0;
  }

  function renderSemesterFilter() {
    const sel = $('f-semester');
    const current = sel.value;
    const sems = [...new Set(courses.map((c) => c.semester))].sort((a, b) => a - b);
    sel.innerHTML = '<option value="all">Semua semester</option>' +
      sems.map((s) => `<option value="${s}">Semester ${s}</option>`).join('');
    sel.value = sems.includes(Number(current)) ? current : 'all';
  }

  function renderSimulatorOptions() {
    const sel = $('sim-course');
    const current = sel.value;
    const sorted = C.filterCourses(courses, { sort: 'semester' });
    sel.innerHTML = sorted.map((c) =>
      `<option value="${esc(c.id)}">Sem ${c.semester} — ${esc(c.name)}${C.isComplete(c) ? ' (selesai)' : ''}</option>`).join('');
    if (sorted.some((c) => c.id === current)) sel.value = current;
    else {
      const firstOpen = sorted.find((c) => !C.isComplete(c));
      if (firstOpen) sel.value = firstOpen.id;
    }
  }

  function renderSimulator() {
    const course = courses.find((c) => c.id === $('sim-course').value);
    const box = $('sim-result');
    if (!course) { box.innerHTML = 'Belum ada mata kuliah.'; return; }
    const target = Number($('sim-target').value);
    const letter = C.letterFor(target).letter;
    const assumed = Number($('sim-assumed').value);
    $('sim-assumed-out').textContent = assumed;
    const res = C.neededForTarget(course, target);
    const range = C.possibleRange(course);
    const bar = `<div class="range-bar">
        <div class="range-fill" style="left:${range.min}%;width:${Math.max(0, range.max - range.min)}%"></div>
        <div class="range-target" style="left:${target}%" title="Target ${target}"></div>
      </div>
      <div class="hint">Rentang nilai akhir yang masih mungkin: <b>${fmt(range.min, 1)} – ${fmt(range.max, 1)}</b> · garis merah = target ${letter} (${target})</div>`;
    let head = '';
    if (res.status === 'complete') {
      head = res.achieved
        ? `✅ Sudah selesai: nilai akhir <b>${fmt(res.final, 1)} (${C.letterFor(res.final).letter})</b> — target ${letter} tercapai.`
        : `Sudah selesai: nilai akhir <b>${fmt(res.final, 1)} (${C.letterFor(res.final).letter})</b> — di bawah target ${letter}.`;
    } else if (res.status === 'secured') {
      head = `🔒 <span class="big">Sudah terkunci!</span> Bahkan jika komponen sisa dapat 0, nilai akhir minimal ${fmt(range.min, 1)} — target ${letter} pasti tercapai.`;
    } else if (res.status === 'impossible') {
      head = `🚫 Target ${letter} sudah tidak terjangkau: butuh rata-rata <b>${fmt(res.neededAverage, 1)}</b> di komponen sisa (maksimum 100). Nilai akhir terbaik yang mungkin: <b>${fmt(range.max, 1)} (${C.letterFor(range.max).letter})</b>.`;
    } else {
      head = `Butuh rata-rata <span class="big">${fmt(res.neededAverage, 1)}</span> di semua komponen yang belum dinilai (${C.remainingWeight(course)}% bobot tersisa) untuk mencapai <b>${letter}</b>.`;
    }
    const openComps = course.components.filter((c) => c.score === null);
    let table = '';
    if (openComps.length && res.status !== 'complete') {
      const rows = openComps.map((comp) => {
        const r = C.neededOnComponent(course, comp.id, target, assumed);
        const txt = r.status === 'secured' ? 'sudah aman (0 pun cukup)'
          : r.status === 'impossible' ? `tidak terjangkau (butuh ${fmt(r.needed, 1)})`
          : `<b>${fmt(r.needed, 1)}</b>`;
        return `<tr><td>${esc(comp.name)} (${comp.weight}%)</td><td>${txt}</td></tr>`;
      }).join('');
      table = `<table><thead><tr><th>Jika fokus ke satu komponen…</th><th>Nilai dibutuhkan di komponen itu</th></tr></thead><tbody>${rows}</tbody></table>
        <div class="hint">Asumsi komponen kosong lainnya mendapat ${assumed} (geser slider untuk mengubah).</div>`;
    }
    box.innerHTML = head + bar + table;
  }

  function renderAll() {
    renderStats();
    renderCharts();
    renderSemesterFilter();
    renderList();
    renderSimulatorOptions();
    renderSimulator();
  }

  // ---------- Form tambah/edit ----------
  const PRESETS = {
    standar: [['Tugas', 20], ['Kuis', 10], ['UTS', 30], ['UAS', 40]],
    praktikum: [['Praktikum', 30], ['Tugas', 15], ['UTS', 25], ['UAS', 30]],
    proyek: [['Tugas', 20], ['Proyek', 30], ['UTS', 20], ['UAS', 30]],
  };

  function compRow(comp = { name: '', weight: '', score: null }) {
    const row = document.createElement('div');
    row.className = 'comp-row';
    row.innerHTML = `
      <input class="c-name" placeholder="cth. UAS" value="${esc(comp.name)}" aria-label="Nama komponen">
      <input class="c-weight" type="number" min="1" max="100" step="any" value="${comp.weight}" aria-label="Bobot persen">
      <input class="c-score" type="number" min="0" max="100" step="any" value="${comp.score === null ? '' : comp.score}" placeholder="kosong = belum" aria-label="Nilai">
      <button type="button" class="icon-btn c-del" aria-label="Hapus komponen">✕</button>`;
    row.querySelector('.c-del').addEventListener('click', () => { row.remove(); updateWeightTotal(); });
    row.querySelector('.c-weight').addEventListener('input', updateWeightTotal);
    return row;
  }

  function updateWeightTotal() {
    const total = [...document.querySelectorAll('#comp-rows .c-weight')]
      .reduce((a, el) => a + (Number(el.value) || 0), 0);
    const el = $('weight-total');
    el.textContent = `Total bobot: ${C.round2(total)}%`;
    el.className = 'weight-total ' + (Math.abs(total - 100) < 0.001 ? 'ok' : 'bad');
  }

  function setComponents(list) {
    const box = $('comp-rows');
    box.innerHTML = '';
    list.forEach((c) => box.appendChild(compRow(c)));
    updateWeightTotal();
  }

  function openDialog(course) {
    editingId = course ? course.id : null;
    $('dialog-title').textContent = course ? 'Edit mata kuliah' : 'Tambah mata kuliah';
    $('in-name').value = course ? course.name : '';
    $('in-code').value = course ? course.code : '';
    $('in-sks').value = course ? course.sks : 3;
    $('in-semester').value = course ? course.semester : 1;
    $('form-error').hidden = true;
    setComponents(course ? course.components
      : PRESETS.standar.map(([name, weight]) => ({ name, weight, score: null })));
    $('course-dialog').showModal();
    $('in-name').focus();
  }

  function readForm() {
    const components = [...document.querySelectorAll('#comp-rows .comp-row')].map((row) => {
      const scoreRaw = row.querySelector('.c-score').value.trim();
      return {
        id: C.uid('komp'),
        name: row.querySelector('.c-name').value.trim(),
        weight: Number(row.querySelector('.c-weight').value),
        score: scoreRaw === '' ? null : Number(scoreRaw),
      };
    });
    return {
      id: editingId || C.uid('mk'),
      name: $('in-name').value.trim(),
      code: $('in-code').value.trim(),
      sks: Number($('in-sks').value),
      semester: Number($('in-semester').value),
      components,
    };
  }

  $('course-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const course = readForm();
    const errors = C.validateCourse(course);
    if (errors.length) {
      const box = $('form-error');
      box.textContent = errors.join('\n');
      box.hidden = false;
      return;
    }
    if (editingId) {
      courses = courses.map((c) => (c.id === editingId ? course : c));
      toast(`"${course.name}" diperbarui.`);
    } else {
      courses.push(course);
      toast(`"${course.name}" ditambahkan.`);
    }
    save();
    $('course-dialog').close();
    renderAll();
  });
  $('btn-cancel').addEventListener('click', () => $('course-dialog').close());
  $('btn-add').addEventListener('click', () => openDialog(null));
  $('btn-add-comp').addEventListener('click', () => {
    $('comp-rows').appendChild(compRow());
    updateWeightTotal();
  });
  document.querySelectorAll('.preset').forEach((btn) => {
    btn.addEventListener('click', () => {
      setComponents(PRESETS[btn.dataset.preset].map(([name, weight]) => ({ name, weight, score: null })));
    });
  });

  // ---------- Aksi daftar ----------
  $('course-list').addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const card = ev.target.closest('.course');
    const course = courses.find((c) => c.id === card.dataset.id);
    if (!course) return;
    if (btn.dataset.act === 'edit') openDialog(course);
    if (btn.dataset.act === 'sim') {
      $('sim-course').value = course.id;
      renderSimulator();
      document.querySelector('.simulator').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (btn.dataset.act === 'del') {
      if (!confirm(`Hapus "${course.name}"? Tindakan ini tidak bisa dibatalkan.`)) return;
      courses = courses.filter((c) => c.id !== course.id);
      save();
      renderAll();
      toast(`"${course.name}" dihapus.`);
    }
  });

  ['f-query', 'f-semester', 'f-status', 'f-sort'].forEach((id) => {
    $(id).addEventListener('input', renderList);
    $(id).addEventListener('change', renderList);
  });
  ['sim-course', 'sim-target', 'sim-assumed'].forEach((id) => {
    $(id).addEventListener('input', renderSimulator);
    $(id).addEventListener('change', renderSimulator);
  });

  // ---------- Impor / ekspor ----------
  function download(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('btn-export-csv').addEventListener('click', () => {
    download('nilaiku.csv', C.toCSV(courses), 'text/csv');
    toast('CSV diekspor (satu baris per komponen).');
  });
  $('btn-export-json').addEventListener('click', () => {
    download('nilaiku-backup.json', JSON.stringify(courses, null, 2), 'application/json');
    toast('Backup JSON diekspor.');
  });
  $('file-import').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      let imported;
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        imported = (Array.isArray(parsed) ? parsed : []).map(C.sanitizeCourse).filter(Boolean);
        if (!imported.length) throw new Error('JSON tidak berisi mata kuliah yang valid');
      } else {
        imported = C.fromCSV(text).map(C.sanitizeCourse).filter(Boolean);
      }
      const invalid = imported.filter((c) => C.validateCourse(c).length);
      if (!confirm(`Impor ${imported.length} mata kuliah dari "${file.name}"? Data saat ini akan diganti.` +
          (invalid.length ? `\nCatatan: ${invalid.length} mata kuliah total bobotnya belum 100%.` : ''))) return;
      courses = imported;
      save();
      renderAll();
      toast(`${imported.length} mata kuliah berhasil diimpor.`);
    } catch (e) {
      toast('Impor gagal: ' + e.message);
    }
  });
  $('btn-reset').addEventListener('click', () => {
    if (!confirm('Ganti semua data dengan data contoh?')) return;
    courses = C.seedCourses();
    save();
    renderAll();
    toast('Data contoh dimuat.');
  });

  save();
  renderAll();
})();
