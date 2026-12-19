/* JadwalKu core — logika murni tanpa DOM.
   Dipakai browser (window.JadwalCore) dan unit test Node (module.exports).
   Model data:
     course  = { id, code, name, sks, priority: 'wajib'|'pilihan',
                 sections: [section] }
     section = { id, label, lecturer, meetings: [meeting] }
     meeting = { day: 0..5 (Senin..Sabtu), start: 'HH:MM', end: 'HH:MM', room }
   selection = { [courseId]: sectionId }  (mata kuliah tanpa entri = tidak diambil)
*/
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.JadwalCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const DAY_SHORT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  /* ---------- waktu ---------- */
  function timeToMin(t) {
    if (typeof t !== 'string') return NaN;
    const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
    if (!m) return NaN;
    const h = +m[1], min = +m[2];
    if (h > 23 || min > 59) return NaN;
    return h * 60 + min;
  }
  function minToTime(min) {
    const h = Math.floor(min / 60), m = min % 60;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  function fmtDuration(min) {
    if (min < 60) return min + ' mnt';
    const h = Math.floor(min / 60), m = min % 60;
    return m ? h + 'j ' + m + 'mnt' : h + ' jam';
  }

  /* ---------- bentrok ---------- */
  // Dua pertemuan bentrok bila hari sama dan intervalnya beririsan.
  // Kelas yang selesai tepat saat kelas lain mulai TIDAK bentrok.
  function meetingsOverlap(a, b) {
    if (a.day !== b.day) return false;
    return timeToMin(a.start) < timeToMin(b.end) &&
           timeToMin(b.start) < timeToMin(a.end);
  }
  // Semua pasangan pertemuan yang bentrok antara dua section.
  function sectionConflicts(s1, s2) {
    const out = [];
    for (const a of s1.meetings)
      for (const b of s2.meetings)
        if (meetingsOverlap(a, b)) out.push({ a, b });
    return out;
  }
  function sectionsConflict(s1, s2) { return sectionConflicts(s1, s2).length > 0; }

  // Bentrok internal: pertemuan dalam satu section yang saling tumpang tindih.
  function internalConflicts(section) {
    const out = [];
    const ms = section.meetings;
    for (let i = 0; i < ms.length; i++)
      for (let j = i + 1; j < ms.length; j++)
        if (meetingsOverlap(ms[i], ms[j])) out.push({ a: ms[i], b: ms[j] });
    return out;
  }

  /* ---------- validasi ---------- */
  function validateCourse(c) {
    const errors = [];
    if (!c || typeof c !== 'object') return ['Data mata kuliah tidak valid'];
    if (!String(c.code || '').trim()) errors.push('Kode mata kuliah wajib diisi');
    if (!String(c.name || '').trim()) errors.push('Nama mata kuliah wajib diisi');
    if (!(Number.isFinite(c.sks) && c.sks > 0 && c.sks <= 6))
      errors.push('SKS harus antara 1 dan 6');
    if (!['wajib', 'pilihan'].includes(c.priority))
      errors.push('Prioritas harus "wajib" atau "pilihan"');
    if (!Array.isArray(c.sections) || c.sections.length === 0)
      errors.push('Minimal satu pilihan kelas (section)');
    (c.sections || []).forEach((s, i) => {
      const label = s.label || ('Kelas ' + (i + 1));
      if (!Array.isArray(s.meetings) || s.meetings.length === 0)
        errors.push(label + ': minimal satu pertemuan');
      (s.meetings || []).forEach((m) => {
        if (!(m.day >= 0 && m.day <= 5)) errors.push(label + ': hari tidak valid');
        const a = timeToMin(m.start), b = timeToMin(m.end);
        if (Number.isNaN(a) || Number.isNaN(b))
          errors.push(label + ': format jam harus HH:MM');
        else if (b <= a)
          errors.push(label + ': jam selesai harus setelah jam mulai (' +
                      m.start + '–' + m.end + ')');
      });
      if (s.meetings && internalConflicts(s).length)
        errors.push(label + ': ada pertemuan yang bentrok dengan dirinya sendiri');
    });
    return errors;
  }
  function validateDataset(courses) {
    const errors = [];
    const codes = new Map();
    for (const c of courses) {
      for (const e of validateCourse(c)) errors.push((c.code || '?') + ': ' + e);
      const code = String(c.code || '').trim().toUpperCase();
      if (code && codes.has(code)) errors.push('Kode duplikat: ' + code);
      codes.set(code, true);
    }
    return errors;
  }

  /* ---------- util selection ---------- */
  function findSection(course, sectionId) {
    return (course.sections || []).find((s) => s.id === sectionId) || null;
  }
  function selectionSks(courses, selection) {
    let total = 0;
    for (const c of courses) if (selection[c.id]) total += c.sks;
    return total;
  }
  // Daftar pertemuan terpilih, diperkaya info mata kuliahnya.
  function selectedMeetings(courses, selection) {
    const out = [];
    for (const c of courses) {
      const s = selection[c.id] ? findSection(c, selection[c.id]) : null;
      if (!s) continue;
      for (const m of s.meetings)
        out.push({ course: c, section: s, meeting: m,
                   startMin: timeToMin(m.start), endMin: timeToMin(m.end) });
    }
    return out.sort((x, y) => x.meeting.day - y.meeting.day || x.startMin - y.startMin);
  }
  // Semua bentrok dalam sebuah selection (untuk memeriksa pilihan manual).
  function selectionConflicts(courses, selection) {
    const picked = courses
      .filter((c) => selection[c.id])
      .map((c) => ({ course: c, section: findSection(c, selection[c.id]) }))
      .filter((x) => x.section);
    const out = [];
    for (let i = 0; i < picked.length; i++)
      for (let j = i + 1; j < picked.length; j++) {
        const pairs = sectionConflicts(picked[i].section, picked[j].section);
        if (pairs.length)
          out.push({ a: picked[i].course, b: picked[j].course, pairs });
      }
    return out;
  }

  /* ---------- penilaian solusi ---------- */
  const DEFAULT_PREFS = {
    preferMorning: false,   // kelas pagi lebih disukai
    preferCompact: true,    // jeda kosong antar kelas sekecil mungkin
    preferFewDays: true,    // hari kuliah sesedikit mungkin
    avoidDays: [],          // hari yang ingin dikosongkan, mis. [4] = Jumat
    maxSks: 24,
  };

  function analyzeSelection(courses, selection) {
    const meets = selectedMeetings(courses, selection);
    const byDay = DAYS.map(() => []);
    for (const x of meets) byDay[x.meeting.day].push(x);
    let gapMinutes = 0, classMinutes = 0, daysUsed = 0;
    let earliest = Infinity, latest = -Infinity;
    const perDay = byDay.map((list, day) => {
      list.sort((a, b) => a.startMin - b.startMin);
      let gap = 0, mins = 0;
      for (let i = 0; i < list.length; i++) {
        mins += list[i].endMin - list[i].startMin;
        if (i > 0) gap += Math.max(0, list[i].startMin - list[i - 1].endMin);
      }
      if (list.length) {
        daysUsed++;
        earliest = Math.min(earliest, list[0].startMin);
        latest = Math.max(latest, list[list.length - 1].endMin);
      }
      gapMinutes += gap; classMinutes += mins;
      return { day, count: list.length, classMinutes: mins, gapMinutes: gap,
               first: list.length ? list[0].startMin : null,
               last: list.length ? list[list.length - 1].endMin : null };
    });
    const skippedOptional = courses.filter(
      (c) => c.priority === 'pilihan' && !selection[c.id]).length;
    const takenOptional = courses.filter(
      (c) => c.priority === 'pilihan' && selection[c.id]).length;
    return {
      sks: selectionSks(courses, selection),
      courseCount: Object.keys(selection).length,
      meetings: meets.length, classMinutes, gapMinutes, daysUsed, perDay,
      earliest: earliest === Infinity ? null : earliest,
      latest: latest === -Infinity ? null : latest,
      skippedOptional, takenOptional,
    };
  }

  // Skor 0..~1000, makin besar makin baik. Breakdown dikembalikan agar UI
  // bisa menjelaskan KENAPA sebuah solusi unggul, bukan angka gaib.
  function scoreSelection(courses, selection, prefs) {
    const p = Object.assign({}, DEFAULT_PREFS, prefs || {});
    const a = analyzeSelection(courses, selection);
    const parts = [];
    let score = 500;
    parts.push({ label: 'Skor dasar', value: 500 });

    const sksPart = a.sks * 8;
    score += sksPart;
    parts.push({ label: 'Total ' + a.sks + ' SKS terambil', value: sksPart });

    if (a.skippedOptional) {
      const v = -90 * a.skippedOptional;
      score += v;
      parts.push({ label: a.skippedOptional + ' mata kuliah pilihan dilewati', value: v });
    }
    if (p.preferCompact && a.gapMinutes) {
      const v = -Math.round(a.gapMinutes / 6); // -10 per jam jeda
      score += v;
      parts.push({ label: 'Jeda kosong total ' + fmtDuration(a.gapMinutes), value: v });
    }
    if (p.preferFewDays && a.daysUsed) {
      const v = -35 * a.daysUsed;
      score += v;
      parts.push({ label: 'Kuliah ' + a.daysUsed + ' hari/minggu', value: v });
    }
    if (p.preferMorning && a.latest != null) {
      // Selesai sebelum 15.00 dapat bonus; lewat 17.00 kena penalti.
      const v = Math.round((15 * 60 - a.latest) / 6);
      score += v;
      parts.push({ label: 'Kelas terakhir selesai ' + minToTime(a.latest), value: v });
    }
    for (const d of p.avoidDays || []) {
      if (a.perDay[d] && a.perDay[d].count) {
        score -= 220;
        parts.push({ label: 'Tetap ada kelas di ' + DAYS[d] + ' (ingin dikosongkan)', value: -220 });
      } else {
        score += 60;
        parts.push({ label: DAYS[d] + ' berhasil kosong', value: 60 });
      }
    }
    return { score, parts, analysis: a };
  }

  /* ---------- solver backtracking ---------- */
  // Mencari kombinasi section tanpa bentrok. Mata kuliah wajib HARUS diambil;
  // pilihan boleh dilewati (kena penalti skor). Urutan penjelajahan:
  // mata kuliah dengan section paling sedikit dulu (fail-first) supaya
  // cabang buntu ketahuan sedini mungkin.
  function solve(courses, prefs, options) {
    const p = Object.assign({}, DEFAULT_PREFS, prefs || {});
    const limit = (options && options.limit) || 10;
    const maxEnumerate = (options && options.maxEnumerate) || 20000;
    const valid = courses.filter((c) => validateCourse(c).length === 0);
    const invalid = courses.filter((c) => validateCourse(c).length > 0);

    const order = valid.slice().sort((a, b) =>
      (a.sections.length - b.sections.length) ||
      (a.priority === b.priority ? 0 : a.priority === 'wajib' ? -1 : 1));

    const solutions = [];
    const selection = {};
    const chosenSections = []; // section terpilih, untuk cek bentrok cepat
    let nodes = 0, enumerated = 0, truncated = false;

    function fits(section) {
      for (const s of chosenSections) if (sectionsConflict(s, section)) return false;
      return true;
    }
    function dfs(idx, sksSoFar) {
      if (truncated) return;
      nodes++;
      if (idx === order.length) {
        enumerated++;
        const sel = Object.assign({}, selection);
        const scored = scoreSelection(valid, sel, p);
        solutions.push({ selection: sel, score: scored.score,
                         parts: scored.parts, analysis: scored.analysis });
        if (enumerated >= maxEnumerate) truncated = true;
        return;
      }
      const course = order[idx];
      // Coba semua section yang muat dan tidak melanggar batas SKS.
      for (const s of course.sections) {
        if (sksSoFar + course.sks > p.maxSks) break;
        if (!fits(s)) continue;
        selection[course.id] = s.id;
        chosenSections.push(s);
        dfs(idx + 1, sksSoFar + course.sks);
        chosenSections.pop();
        delete selection[course.id];
        if (truncated) return;
      }
      // Mata kuliah pilihan boleh dilewati; wajib tidak.
      if (course.priority === 'pilihan') dfs(idx + 1, sksSoFar);
    }
    dfs(0, 0);

    solutions.sort((a, b) => b.score - a.score);
    return {
      solutions: solutions.slice(0, limit),
      totalFound: enumerated, truncated, nodes,
      invalidCourses: invalid,
      feasible: solutions.length > 0,
    };
  }

  // Penjelasan saat tidak ada solusi: pasangan mata kuliah wajib yang
  // SEMUA kombinasi section-nya bentrok, plus total SKS wajib vs batas.
  function explainUnsat(courses, prefs) {
    const p = Object.assign({}, DEFAULT_PREFS, prefs || {});
    const wajib = courses.filter((c) => c.priority === 'wajib' &&
                                       validateCourse(c).length === 0);
    const impossiblePairs = [];
    for (let i = 0; i < wajib.length; i++)
      for (let j = i + 1; j < wajib.length; j++) {
        const a = wajib[i], b = wajib[j];
        const anyFit = a.sections.some((sa) =>
          b.sections.some((sb) => !sectionsConflict(sa, sb)));
        if (!anyFit) impossiblePairs.push({ a, b });
      }
    const wajibSks = wajib.reduce((s, c) => s + c.sks, 0);
    return {
      impossiblePairs, wajibSks, maxSks: p.maxSks,
      overSks: wajibSks > p.maxSks,
      noSection: courses.filter((c) => !c.sections || !c.sections.length),
    };
  }

  /* ---------- CSV ---------- */
  // Format impor/ekspor: satu baris per pertemuan.
  // kode,nama,sks,prioritas,kelas,dosen,hari,mulai,selesai,ruang
  const CSV_HEADER = 'kode,nama,sks,prioritas,kelas,dosen,hari,mulai,selesai,ruang';
  function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function coursesToCSV(courses) {
    const rows = [CSV_HEADER];
    for (const c of courses)
      for (const s of c.sections)
        for (const m of s.meetings)
          rows.push([c.code, c.name, c.sks, c.priority, s.label, s.lecturer || '',
                     DAY_SHORT[m.day], m.start, m.end, m.room || '']
                    .map(csvEscape).join(','));
    return rows.join('\n') + '\n';
  }
  function parseCSVLine(line) {
    const out = []; let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else if (ch === '"') inQ = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  }
  let idCounter = 0;
  function uid(prefix) {
    idCounter++;
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + idCounter;
  }
  function parseCoursesCSV(text) {
    const lines = String(text).split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return { courses: [], errors: ['CSV kosong'] };
    const start = /kode/i.test(lines[0]) ? 1 : 0;
    const byCode = new Map(); const errors = [];
    for (let i = start; i < lines.length; i++) {
      const f = parseCSVLine(lines[i]);
      if (f.length < 9) { errors.push('Baris ' + (i + 1) + ': kolom kurang'); continue; }
      const [code, name, sks, priority, label, lecturer, dayName, startT, endT, room] = f;
      const day = DAY_SHORT.findIndex((d) =>
        d.toLowerCase() === String(dayName).slice(0, 3).toLowerCase()) ;
      const dayFull = DAYS.findIndex((d) =>
        d.toLowerCase() === String(dayName).toLowerCase());
      const d = dayFull >= 0 ? dayFull : day;
      if (d < 0) { errors.push('Baris ' + (i + 1) + ': hari "' + dayName + '" tidak dikenal'); continue; }
      let course = byCode.get(code.toUpperCase());
      if (!course) {
        course = { id: uid('mk'), code, name, sks: Number(sks),
                   priority: priority === 'pilihan' ? 'pilihan' : 'wajib',
                   sections: [] };
        byCode.set(code.toUpperCase(), course);
      }
      let section = course.sections.find((s) => s.label === label);
      if (!section) {
        section = { id: uid('sec'), label: label || 'A', lecturer: lecturer || '', meetings: [] };
        course.sections.push(section);
      }
      section.meetings.push({ day: d, start: startT, end: endT, room: room || '' });
    }
    const courses = [...byCode.values()];
    return { courses, errors: errors.concat(validateDataset(courses)) };
  }

  // Jadwal terpilih sebagai CSV ringkas untuk dicetak/dibagikan.
  function selectionToCSV(courses, selection) {
    const rows = ['hari,mulai,selesai,kode,mata kuliah,kelas,sks,ruang,dosen'];
    for (const x of selectedMeetings(courses, selection))
      rows.push([DAYS[x.meeting.day], x.meeting.start, x.meeting.end,
                 x.course.code, x.course.name, x.section.label, x.course.sks,
                 x.meeting.room || '', x.section.lecturer || '']
                .map(csvEscape).join(','));
    return rows.join('\n') + '\n';
  }

  return {
    DAYS, DAY_SHORT, DEFAULT_PREFS, CSV_HEADER,
    timeToMin, minToTime, fmtDuration, uid,
    meetingsOverlap, sectionConflicts, sectionsConflict, internalConflicts,
    validateCourse, validateDataset, findSection, selectionSks,
    selectedMeetings, selectionConflicts, analyzeSelection, scoreSelection,
    solve, explainUnsat, coursesToCSV, parseCoursesCSV, selectionToCSV,
  };
});
