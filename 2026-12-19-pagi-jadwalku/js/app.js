/* JadwalKu app — state, CRUD mata kuliah, panel solver, impor/ekspor.
   Semua logika jadwal ada di core.js; file ini hanya mengurus DOM. */
(function () {
  'use strict';
  const C = window.JadwalCore;
  const G = window.JadwalGrid;
  const LS_KEY = 'jadwalku-v1';
  const $ = (id) => document.getElementById(id);
  const esc = G.esc;

  let courses = load() || structuredClone(window.JadwalSample);
  let solutions = [];
  let selectedSolution = -1;
  let currentSelection = {};
  let editingId = null;

  /* ---------- penyimpanan ---------- */
  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return Array.isArray(data.courses) ? data.courses : null;
    } catch { return null; }
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ courses })); }
    catch { /* penyimpanan penuh/nonaktif: abaikan, aplikasi tetap jalan */ }
  }
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { t.hidden = true; }, 3200);
  }

  /* ---------- daftar mata kuliah ---------- */
  function sectionSummary(s) {
    const meets = s.meetings.map((m) =>
      C.DAY_SHORT[m.day] + ' ' + m.start + '–' + m.end +
      (m.room ? ' (' + m.room + ')' : '')).join(', ');
    return 'Kelas ' + s.label + (s.lecturer ? ' · ' + s.lecturer : '') + ' — ' + meets;
  }
  function renderCourses() {
    const q = $('search').value.trim().toLowerCase();
    const prio = $('filter-priority').value;
    const visible = courses.filter((c) => {
      if (prio && c.priority !== prio) return false;
      if (!q) return true;
      const hay = (c.code + ' ' + c.name + ' ' +
        c.sections.map((s) => s.lecturer).join(' ')).toLowerCase();
      return hay.includes(q);
    });
    const wajibSks = courses.filter((c) => c.priority === 'wajib')
      .reduce((s, c) => s + c.sks, 0);
    const pilihanSks = courses.filter((c) => c.priority === 'pilihan')
      .reduce((s, c) => s + c.sks, 0);
    $('course-summary').textContent =
      courses.length + ' mata kuliah · wajib ' + wajibSks + ' SKS · pilihan ' +
      pilihanSks + ' SKS · total pilihan kelas ' +
      courses.reduce((s, c) => s + c.sections.length, 0);

    $('course-list').innerHTML = visible.length ? visible.map((c) => `
      <article class="course-card" style="border-left-color:${G.colorFor(c.id, courses)}">
        <div class="row">
          <span><span class="code">${esc(c.code)}</span>
            <span class="name">${esc(c.name)}</span></span>
          <span class="badge ${c.priority}">${c.priority}</span>
        </div>
        <div class="muted small">${c.sks} SKS · ${c.sections.length} pilihan kelas</div>
        <ul>${c.sections.map((s) => '<li>' + esc(sectionSummary(s)) + '</li>').join('')}</ul>
        <div class="actions">
          <button class="btn small" data-edit="${c.id}" type="button">Edit</button>
          <button class="btn small danger" data-del="${c.id}" type="button">Hapus</button>
        </div>
      </article>`).join('')
      : '<div class="empty">Tidak ada mata kuliah yang cocok.<br>' +
        'Tambah baru atau muat data contoh untuk mulai.</div>';

    $('course-list').querySelectorAll('[data-edit]').forEach((b) =>
      b.addEventListener('click', () => openEditor(b.dataset.edit)));
    $('course-list').querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        const c = courses.find((x) => x.id === b.dataset.del);
        if (c && confirm('Hapus ' + c.code + ' — ' + c.name + '?')) {
          courses = courses.filter((x) => x.id !== c.id);
          save(); renderCourses(); solve();
          toast('Mata kuliah dihapus');
        }
      }));
  }

  /* ---------- preferensi & solver ---------- */
  function readPrefs() {
    const avoidDays = [...$('pref-avoid').querySelectorAll('.day-chip.active')]
      .map((el) => Number(el.dataset.day));
    return {
      maxSks: Number($('pref-maxsks').value),
      preferCompact: $('pref-compact').checked,
      preferFewDays: $('pref-fewdays').checked,
      preferMorning: $('pref-morning').checked,
      avoidDays,
    };
  }
  function renderAvoidChips() {
    $('pref-avoid').innerHTML = C.DAYS.map((d, i) =>
      '<button type="button" class="day-chip" data-day="' + i + '">' + d +
      '</button>').join('');
    $('pref-avoid').querySelectorAll('.day-chip').forEach((chip) =>
      chip.addEventListener('click', () => { chip.classList.toggle('active'); solve(); }));
  }

  function solve() {
    const prefs = readPrefs();
    const result = C.solve(courses, prefs, { limit: 10 });
    solutions = result.solutions;
    selectedSolution = solutions.length ? 0 : -1;
    currentSelection = solutions.length ? solutions[0].selection : {};

    if (!courses.length) {
      $('solve-status').textContent = '';
      $('solutions').innerHTML = '';
    } else if (!result.feasible) {
      const ex = C.explainUnsat(courses, prefs);
      $('solve-status').textContent = 'Tidak ditemukan jadwal tanpa bentrok.';
      let html = '<div class="unsat"><h3>⚠ Tidak ada kombinasi yang muat</h3>';
      if (ex.overSks)
        html += '<p>Total mata kuliah wajib ' + ex.wajibSks +
                ' SKS melebihi batas ' + ex.maxSks + ' SKS. Naikkan batas SKS.</p>';
      if (ex.impossiblePairs.length) {
        html += '<p>Pasangan wajib ini bentrok di <strong>semua</strong> pilihan kelasnya:</p><ul>' +
          ex.impossiblePairs.map(({ a, b }) =>
            '<li>' + esc(a.code) + ' ' + esc(a.name) + ' ✕ ' +
            esc(b.code) + ' ' + esc(b.name) + '</li>').join('') + '</ul>';
      }
      if (result.invalidCourses.length)
        html += '<p>Ada mata kuliah dengan data tidak valid: ' +
          result.invalidCourses.map((c) => esc(c.code)).join(', ') + '</p>';
      if (!ex.overSks && !ex.impossiblePairs.length)
        html += '<p>Bentroknya melibatkan lebih dari dua mata kuliah sekaligus. ' +
                'Coba tambah pilihan kelas atau longgarkan preferensi.</p>';
      html += '</div>';
      $('solutions').innerHTML = html;
    } else {
      $('solve-status').textContent =
        'Ditemukan ' + result.totalFound + ' kombinasi tanpa bentrok' +
        (result.truncated ? ' (dihentikan di batas penjelajahan)' : '') +
        ' — menampilkan ' + solutions.length + ' terbaik.';
      $('solutions').innerHTML = solutions.map((s, i) => {
        const a = s.analysis;
        const skipped = courses.filter((c) =>
          c.priority === 'pilihan' && !s.selection[c.id])
          .map((c) => c.code).join(', ');
        return `<button type="button" class="solution ${i === selectedSolution ? 'selected' : ''}" data-sol="${i}">
          <span class="head"><span>${i === 0 ? '🏆 ' : ''}Solusi ${i + 1}</span>
            <span class="score">skor ${s.score}</span></span>
          <span class="meta">${a.sks} SKS · ${a.courseCount} mata kuliah · ${a.daysUsed} hari ·
            jeda ${C.fmtDuration(a.gapMinutes)}${a.latest != null ? ' · selesai maks ' + C.minToTime(a.latest) : ''}
            ${skipped ? '<br>Melewati pilihan: ' + esc(skipped) : ''}</span>
          <details><summary>Kenapa skornya segini?</summary><ul>
            ${s.parts.map((p) => '<li><span>' + esc(p.label) + '</span>' +
              '<span class="' + (p.value >= 0 ? 'pos' : 'neg') + '">' +
              (p.value >= 0 ? '+' : '') + p.value + '</span></li>').join('')}
          </ul></details>
        </button>`;
      }).join('');
      $('solutions').querySelectorAll('[data-sol]').forEach((el) =>
        el.addEventListener('click', (ev) => {
          if (ev.target.closest('details')) return; // biarkan details dibuka
          selectSolution(Number(el.dataset.sol));
        }));
    }
    renderGrid();
  }

  function selectSolution(i) {
    if (!solutions[i]) return;
    selectedSolution = i;
    currentSelection = solutions[i].selection;
    $('solutions').querySelectorAll('.solution').forEach((el, j) =>
      el.classList.toggle('selected', j === i));
    renderGrid();
  }

  function renderGrid() {
    const analysis = G.renderStats($('stats'), courses, currentSelection);
    if (Object.keys(currentSelection).length) {
      G.renderWeekGrid($('grid-wrap'), courses, currentSelection);
    } else {
      $('grid-wrap').innerHTML = '<div class="empty">Belum ada jadwal terpilih. ' +
        'Tambahkan mata kuliah lalu klik “Cari Jadwal Terbaik”.</div>';
    }
    G.renderDayLoad($('day-load'), analysis);
  }

  /* ---------- editor mata kuliah ---------- */
  function meetingRow(m) {
    m = m || { day: 0, start: '07:00', end: '09:30', room: '' };
    return `<div class="meeting-row">
      <label class="field"><span>Hari</span><select class="m-day">
        ${C.DAYS.map((d, i) => '<option value="' + i + '"' +
          (i === m.day ? ' selected' : '') + '>' + d + '</option>').join('')}
      </select></label>
      <label class="field"><span>Mulai</span>
        <input class="m-start" type="time" value="${esc(m.start)}" required></label>
      <label class="field"><span>Selesai</span>
        <input class="m-end" type="time" value="${esc(m.end)}" required></label>
      <label class="field"><span>Ruang</span>
        <input class="m-room" value="${esc(m.room || '')}" placeholder="GKB 2.1"></label>
      <button type="button" class="btn small danger m-del" title="Hapus pertemuan">✕</button>
    </div>`;
  }
  function sectionBox(s, idx) {
    s = s || { label: String.fromCharCode(65 + idx), lecturer: '', meetings: [null] };
    return `<div class="section-box" data-section-id="${esc(s.id || '')}">
      <div class="row">
        <label class="field"><span>Kelas</span>
          <input class="s-label" value="${esc(s.label)}" required></label>
        <label class="field" style="flex:2 1 200px"><span>Dosen</span>
          <input class="s-lecturer" value="${esc(s.lecturer || '')}" placeholder="Nama dosen"></label>
        <button type="button" class="btn small danger s-del">Hapus kelas</button>
      </div>
      <div class="meetings">${s.meetings.map(meetingRow).join('')}</div>
      <button type="button" class="btn small m-add" style="margin-top:.5rem">+ Pertemuan</button>
    </div>`;
  }
  function bindEditorButtons() {
    $('section-editor').querySelectorAll('.s-del').forEach((b) =>
      b.onclick = () => { b.closest('.section-box').remove(); });
    $('section-editor').querySelectorAll('.m-add').forEach((b) =>
      b.onclick = () => {
        b.closest('.section-box').querySelector('.meetings')
          .insertAdjacentHTML('beforeend', meetingRow());
        bindEditorButtons();
      });
    $('section-editor').querySelectorAll('.m-del').forEach((b) =>
      b.onclick = () => { b.closest('.meeting-row').remove(); });
  }
  function openEditor(courseId) {
    editingId = courseId || null;
    const c = editingId ? courses.find((x) => x.id === editingId) : null;
    $('modal-title').textContent = c ? 'Edit ' + c.code : 'Tambah Mata Kuliah';
    const form = $('course-form');
    form.code.value = c ? c.code : '';
    form.name.value = c ? c.name : '';
    form.sks.value = c ? c.sks : 3;
    form.priority.value = c ? c.priority : 'wajib';
    $('section-editor').innerHTML =
      (c ? c.sections : [null]).map((s, i) => sectionBox(s, i)).join('');
    $('form-error').textContent = '';
    bindEditorButtons();
    $('modal').hidden = false;
    form.code.focus();
  }
  function closeEditor() { $('modal').hidden = true; editingId = null; }

  function readEditor() {
    const form = $('course-form');
    const sections = [...$('section-editor').querySelectorAll('.section-box')]
      .map((box) => ({
        id: box.dataset.sectionId || C.uid('sec'),
        label: box.querySelector('.s-label').value.trim() || 'A',
        lecturer: box.querySelector('.s-lecturer').value.trim(),
        meetings: [...box.querySelectorAll('.meeting-row')].map((row) => ({
          day: Number(row.querySelector('.m-day').value),
          start: row.querySelector('.m-start').value,
          end: row.querySelector('.m-end').value,
          room: row.querySelector('.m-room').value.trim(),
        })),
      }));
    return {
      id: editingId || C.uid('mk'),
      code: form.code.value.trim().toUpperCase(),
      name: form.name.value.trim(),
      sks: Number(form.sks.value),
      priority: form.priority.value,
      sections,
    };
  }

  /* ---------- impor / ekspor ---------- */
  function download(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type: type || 'text/plain' }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function exportAll() {
    const choice = prompt('Format ekspor: ketik "json" atau "csv"', 'json');
    if (!choice) return;
    if (choice.trim().toLowerCase() === 'csv')
      download('jadwalku-mata-kuliah.csv', C.coursesToCSV(courses), 'text/csv');
    else
      download('jadwalku.json', JSON.stringify({ app: 'jadwalku', courses }, null, 2),
               'application/json');
    toast('Ekspor selesai');
  }
  function importFile(file) {
    file.text().then((text) => {
      let imported = null, errors = [];
      if (/\.csv$/i.test(file.name)) {
        ({ courses: imported, errors } = C.parseCoursesCSV(text));
      } else {
        try {
          const data = JSON.parse(text);
          imported = Array.isArray(data) ? data : data.courses;
          errors = C.validateDataset(imported || []);
        } catch { errors = ['File JSON tidak valid']; }
      }
      if (!imported || !imported.length) {
        alert('Impor gagal:\n' + (errors.join('\n') || 'tidak ada data'));
        return;
      }
      if (!confirm('Ganti ' + courses.length + ' mata kuliah saat ini dengan ' +
                   imported.length + ' dari file?' +
                   (errors.length ? '\n\nPeringatan:\n' + errors.join('\n') : '')))
        return;
      courses = imported;
      save(); renderCourses(); solve();
      toast('Impor berhasil: ' + imported.length + ' mata kuliah');
    });
  }

  /* ---------- wiring ---------- */
  $('btn-add').addEventListener('click', () => openEditor(null));
  $('modal-close').addEventListener('click', closeEditor);
  $('modal-cancel').addEventListener('click', closeEditor);
  $('modal').addEventListener('click', (e) => { if (e.target === $('modal')) closeEditor(); });
  $('btn-add-section').addEventListener('click', () => {
    const n = $('section-editor').querySelectorAll('.section-box').length;
    $('section-editor').insertAdjacentHTML('beforeend', sectionBox(null, n));
    bindEditorButtons();
  });
  $('course-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const course = readEditor();
    const errors = C.validateCourse(course);
    const dup = courses.some((c) => c.id !== course.id &&
      c.code.toUpperCase() === course.code);
    if (dup) errors.push('Kode ' + course.code + ' sudah dipakai mata kuliah lain');
    if (errors.length) { $('form-error').textContent = errors.join(' · '); return; }
    if (editingId) courses = courses.map((c) => c.id === editingId ? course : c);
    else courses.push(course);
    save(); closeEditor(); renderCourses(); solve();
    toast('Mata kuliah tersimpan');
  });
  $('search').addEventListener('input', renderCourses);
  $('filter-priority').addEventListener('change', renderCourses);
  $('pref-maxsks').addEventListener('input', () => {
    $('maxsks-val').textContent = $('pref-maxsks').value; solve();
  });
  ['pref-compact', 'pref-fewdays', 'pref-morning'].forEach((id) =>
    $(id).addEventListener('change', solve));
  $('btn-solve').addEventListener('click', () => {
    solve();
    toast(solutions.length
      ? 'Ketemu ' + solutions.length + ' solusi terbaik 🏆'
      : 'Tidak ada kombinasi tanpa bentrok');
  });
  $('btn-sample').addEventListener('click', () => {
    if (!confirm('Ganti data saat ini dengan data contoh?')) return;
    courses = structuredClone(window.JadwalSample);
    save(); renderCourses(); solve(); toast('Data contoh dimuat');
  });
  $('btn-export').addEventListener('click', exportAll);
  $('btn-import').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', (e) => {
    if (e.target.files[0]) importFile(e.target.files[0]);
    e.target.value = '';
  });
  $('btn-export-schedule').addEventListener('click', () => {
    if (!Object.keys(currentSelection).length) { toast('Belum ada jadwal terpilih'); return; }
    download('jadwal-saya.csv', C.selectionToCSV(courses, currentSelection), 'text/csv');
  });
  $('btn-print').addEventListener('click', () => window.print());

  renderAvoidChips();
  renderCourses();
  solve();
})();
