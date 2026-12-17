/*
 * NilaiKu — logika inti (murni, tanpa DOM).
 * Dipakai browser (window.NilaiKuCore) dan Node test (module.exports).
 *
 * Model data:
 *   course = { id, name, code, sks, semester,
 *              components: [{ id, name, weight, score|null }] }
 *   weight = persen bobot komponen (total ideal 100)
 *   score  = 0..100, atau null kalau belum ada nilai
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NilaiKuCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Skala huruf umum perguruan tinggi Indonesia.
  const GRADE_SCALE = [
    { letter: 'A',  min: 85, points: 4.0 },
    { letter: 'AB', min: 80, points: 3.5 },
    { letter: 'B',  min: 75, points: 3.0 },
    { letter: 'BC', min: 70, points: 2.5 },
    { letter: 'C',  min: 65, points: 2.0 },
    { letter: 'D',  min: 50, points: 1.0 },
    { letter: 'E',  min: 0,  points: 0.0 },
  ];

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const round2 = (v) => Math.round(v * 100) / 100;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  function letterFor(score) {
    if (!isNum(score)) return null;
    const s = clamp(score, 0, 100);
    return GRADE_SCALE.find((g) => s >= g.min) || GRADE_SCALE[GRADE_SCALE.length - 1];
  }

  function thresholdFor(letter) {
    const g = GRADE_SCALE.find((x) => x.letter === String(letter).toUpperCase());
    return g ? g.min : null;
  }

  function weightSum(course) {
    return (course.components || []).reduce((a, c) => a + (isNum(c.weight) ? c.weight : 0), 0);
  }

  function scoredComponents(course) {
    return (course.components || []).filter((c) => isNum(c.score));
  }

  function isComplete(course) {
    return (course.components || []).length > 0 &&
      course.components.every((c) => isNum(c.score));
  }

  /** Poin yang sudah terkunci dari komponen yang sudah dinilai (skala 0..100). */
  function earnedPoints(course) {
    return scoredComponents(course)
      .reduce((a, c) => a + (clamp(c.score, 0, 100) * c.weight) / 100, 0);
  }

  function remainingWeight(course) {
    return (course.components || [])
      .filter((c) => !isNum(c.score))
      .reduce((a, c) => a + (isNum(c.weight) ? c.weight : 0), 0);
  }

  /** Nilai akhir kalau semua komponen sudah dinilai; selain itu null. */
  function finalScore(course) {
    if (!isComplete(course)) return null;
    const total = weightSum(course);
    if (total <= 0) return null;
    // Normalisasi terhadap total bobot supaya bobot != 100 tetap adil.
    return round2((earnedPoints(course) / total) * 100);
  }

  /** Rentang nilai akhir yang masih mungkin: [min jika sisa 0, max jika sisa 100]. */
  function possibleRange(course) {
    const total = weightSum(course);
    if (total <= 0) return { min: 0, max: 0 };
    const earned = earnedPoints(course);
    return {
      min: round2((earned / total) * 100),
      max: round2(((earned + remainingWeight(course)) / total) * 100),
    };
  }

  /** Rata-rata berjalan dari komponen yang sudah dinilai (pace saat ini). */
  function currentPace(course) {
    const done = scoredComponents(course);
    const w = done.reduce((a, c) => a + c.weight, 0);
    if (w <= 0) return null;
    return round2(done.reduce((a, c) => a + clamp(c.score, 0, 100) * c.weight, 0) / w);
  }

  /**
   * Solver target: rata-rata yang dibutuhkan di semua komponen tersisa
   * supaya nilai akhir mencapai targetScore.
   * status: 'complete' | 'secured' (sudah pasti tercapai) |
   *         'possible' | 'impossible'
   */
  function neededForTarget(course, targetScore) {
    const total = weightSum(course);
    const range = possibleRange(course);
    if (total <= 0) return { status: 'impossible', neededAverage: null, ...range };
    if (isComplete(course)) {
      const f = finalScore(course);
      return { status: 'complete', neededAverage: null, achieved: f >= targetScore, final: f, ...range };
    }
    if (range.min >= targetScore) {
      return { status: 'secured', neededAverage: 0, ...range };
    }
    const rem = remainingWeight(course);
    if (rem <= 0) return { status: 'impossible', neededAverage: null, ...range };
    // earned + needed*rem/100 = target*total/100
    const needed = ((targetScore * total) / 100 - earnedPoints(course)) * 100 / rem;
    if (needed > 100) return { status: 'impossible', neededAverage: round2(needed), ...range };
    return { status: 'possible', neededAverage: round2(Math.max(0, needed)), ...range };
  }

  /**
   * Solver satu komponen: nilai yang dibutuhkan pada komponen tertentu,
   * dengan asumsi komponen kosong lain mendapat assumedScore (default = pace,
   * atau 75 bila belum ada nilai sama sekali).
   */
  function neededOnComponent(course, componentId, targetScore, assumedScore) {
    const total = weightSum(course);
    const comp = (course.components || []).find((c) => c.id === componentId);
    if (!comp || total <= 0 || comp.weight <= 0) {
      return { status: 'impossible', needed: null };
    }
    if (isNum(comp.score)) {
      return { status: 'complete', needed: null, current: comp.score };
    }
    const pace = currentPace(course);
    const assumed = isNum(assumedScore) ? clamp(assumedScore, 0, 100)
      : (pace !== null ? pace : 75);
    const others = (course.components || [])
      .filter((c) => c.id !== componentId)
      .reduce((a, c) => a + ((isNum(c.score) ? clamp(c.score, 0, 100) : assumed) * c.weight) / 100, 0);
    const needed = ((targetScore * total) / 100 - others) * 100 / comp.weight;
    if (needed <= 0) return { status: 'secured', needed: 0, assumed };
    if (needed > 100) return { status: 'impossible', needed: round2(needed), assumed };
    return { status: 'possible', needed: round2(needed), assumed };
  }

  function validateCourse(course) {
    const errors = [];
    if (!course || typeof course !== 'object') return ['Data mata kuliah tidak valid'];
    if (!String(course.name || '').trim()) errors.push('Nama mata kuliah wajib diisi');
    if (!isNum(course.sks) || course.sks < 1 || course.sks > 6) {
      errors.push('SKS harus antara 1 dan 6');
    }
    if (!isNum(course.semester) || course.semester < 1 || course.semester > 14) {
      errors.push('Semester harus antara 1 dan 14');
    }
    const comps = course.components || [];
    if (comps.length === 0) errors.push('Minimal satu komponen penilaian');
    comps.forEach((c, i) => {
      if (!String(c.name || '').trim()) errors.push(`Komponen ${i + 1}: nama wajib diisi`);
      if (!isNum(c.weight) || c.weight <= 0 || c.weight > 100) {
        errors.push(`Komponen ${i + 1}: bobot harus 1–100`);
      }
      if (c.score !== null && c.score !== undefined &&
          (!isNum(c.score) || c.score < 0 || c.score > 100)) {
        errors.push(`Komponen ${i + 1}: nilai harus 0–100 atau kosong`);
      }
    });
    const total = weightSum(course);
    if (comps.length && Math.abs(total - 100) > 0.001) {
      errors.push(`Total bobot ${round2(total)}% — harus tepat 100%`);
    }
    return errors;
  }

  /** IP/IPK berbobot SKS, hanya dari mata kuliah yang nilainya lengkap. */
  function gpa(courses) {
    let points = 0, credits = 0, counted = 0;
    for (const c of courses) {
      const f = finalScore(c);
      if (f === null) continue;
      points += letterFor(f).points * c.sks;
      credits += c.sks;
      counted += 1;
    }
    return {
      value: credits ? round2(points / credits) : null,
      credits,
      counted,
      totalCredits: courses.reduce((a, c) => a + (isNum(c.sks) ? c.sks : 0), 0),
    };
  }

  function semesterStats(courses) {
    const bySem = new Map();
    for (const c of courses) {
      if (!bySem.has(c.semester)) bySem.set(c.semester, []);
      bySem.get(c.semester).push(c);
    }
    const rows = [...bySem.entries()].sort((a, b) => a[0] - b[0]).map(([semester, list]) => {
      const g = gpa(list);
      return { semester, courses: list.length, ip: g.value, credits: g.credits, totalCredits: g.totalCredits };
    });
    // IPK kumulatif sampai semester tersebut
    let cumPoints = 0, cumCredits = 0;
    for (const row of rows) {
      const list = bySem.get(row.semester);
      for (const c of list) {
        const f = finalScore(c);
        if (f !== null) { cumPoints += letterFor(f).points * c.sks; cumCredits += c.sks; }
      }
      row.ipk = cumCredits ? round2(cumPoints / cumCredits) : null;
    }
    return rows;
  }

  function distribution(courses) {
    const dist = GRADE_SCALE.map((g) => ({ letter: g.letter, count: 0, sks: 0 }));
    for (const c of courses) {
      const f = finalScore(c);
      if (f === null) continue;
      const row = dist.find((d) => d.letter === letterFor(f).letter);
      row.count += 1; row.sks += c.sks;
    }
    return dist;
  }

  function predicate(ipk) {
    if (!isNum(ipk)) return null;
    if (ipk >= 3.51) return 'Cum Laude (syarat IPK)';
    if (ipk >= 3.01) return 'Sangat Memuaskan';
    if (ipk >= 2.76) return 'Memuaskan';
    return 'Cukup';
  }

  /** Insight otomatis: terkuat, terlemah, berisiko, dan peluang target. */
  function insights(courses) {
    const done = courses.map((c) => ({ course: c, final: finalScore(c) }))
      .filter((x) => x.final !== null)
      .sort((a, b) => b.final - a.final);
    const atRisk = courses.filter((c) => {
      if (isComplete(c)) return finalScore(c) < 65;
      const range = possibleRange(c);
      const pace = currentPace(c);
      return range.max < 65 || (pace !== null && pace < 65 && remainingWeight(c) > 0);
    });
    const g = gpa(courses);
    return {
      strongest: done[0] || null,
      weakest: done[done.length - 1] || null,
      atRisk,
      ipk: g.value,
      predicate: predicate(g.value),
      incomplete: courses.filter((c) => !isComplete(c)).length,
    };
  }

  function filterCourses(courses, { query = '', semester = 'all', status = 'all', sort = 'semester' } = {}) {
    const q = String(query).trim().toLowerCase();
    let list = courses.filter((c) => {
      if (semester !== 'all' && c.semester !== Number(semester)) return false;
      if (status === 'complete' && !isComplete(c)) return false;
      if (status === 'progress' && isComplete(c)) return false;
      if (q && !(`${c.name} ${c.code || ''}`.toLowerCase().includes(q))) return false;
      return true;
    });
    const finalOrPace = (c) => {
      const f = finalScore(c);
      return f !== null ? f : (currentPace(c) ?? -1);
    };
    const sorters = {
      semester: (a, b) => a.semester - b.semester || a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
      scoreDesc: (a, b) => finalOrPace(b) - finalOrPace(a),
      scoreAsc: (a, b) => finalOrPace(a) - finalOrPace(b),
      sksDesc: (a, b) => b.sks - a.sks || a.name.localeCompare(b.name),
    };
    return list.sort(sorters[sort] || sorters.semester);
  }

  // ---------- CSV (satu baris per komponen) ----------
  const CSV_HEADER = ['mata_kuliah', 'kode', 'sks', 'semester', 'komponen', 'bobot', 'nilai'];

  function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function toCSV(courses) {
    const lines = [CSV_HEADER.join(',')];
    for (const c of courses) {
      for (const comp of c.components) {
        lines.push([c.name, c.code || '', c.sks, c.semester, comp.name, comp.weight,
          isNum(comp.score) ? comp.score : ''].map(csvEscape).join(','));
      }
    }
    return lines.join('\n') + '\n';
  }

  function parseCSVRows(text) {
    const rows = [];
    let row = [], field = '', inQuotes = false;
    const src = String(text).replace(/\r\n?/g, '\n');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQuotes) {
        if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else field += ch;
      } else if (ch === '"') inQuotes = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((f) => String(f).trim() !== ''));
  }

  let uidCounter = 0;
  function uid(prefix) {
    uidCounter += 1;
    return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
  }

  function fromCSV(text) {
    const rows = parseCSVRows(text);
    if (!rows.length) throw new Error('CSV kosong');
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const idx = {};
    CSV_HEADER.forEach((h) => { idx[h] = header.indexOf(h); });
    if (idx.mata_kuliah < 0 || idx.komponen < 0 || idx.bobot < 0) {
      throw new Error(`Header CSV harus memuat: ${CSV_HEADER.join(', ')}`);
    }
    const byKey = new Map();
    for (const r of rows.slice(1)) {
      const name = (r[idx.mata_kuliah] || '').trim();
      if (!name) continue;
      const code = idx.kode >= 0 ? (r[idx.kode] || '').trim() : '';
      const semester = idx.semester >= 0 ? Number(r[idx.semester]) || 1 : 1;
      const key = `${name}|${code}|${semester}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          id: uid('mk'), name, code,
          sks: idx.sks >= 0 ? Number(r[idx.sks]) || 3 : 3,
          semester, components: [],
        });
      }
      const scoreRaw = idx.nilai >= 0 ? (r[idx.nilai] || '').trim() : '';
      byKey.get(key).components.push({
        id: uid('komp'),
        name: (r[idx.komponen] || 'Komponen').trim(),
        weight: Number(r[idx.bobot]) || 0,
        score: scoreRaw === '' ? null : Number(scoreRaw),
      });
    }
    const courses = [...byKey.values()];
    if (!courses.length) throw new Error('Tidak ada baris data di CSV');
    return courses;
  }

  function sanitizeCourse(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const components = (Array.isArray(raw.components) ? raw.components : [])
      .filter((c) => c && typeof c === 'object')
      .map((c) => ({
        id: String(c.id || uid('komp')),
        name: String(c.name || 'Komponen'),
        weight: isNum(Number(c.weight)) ? Number(c.weight) : 0,
        score: c.score === null || c.score === undefined || c.score === ''
          ? null : clamp(Number(c.score), 0, 100),
      }));
    if (!String(raw.name || '').trim() || !components.length) return null;
    return {
      id: String(raw.id || uid('mk')),
      name: String(raw.name).trim(),
      code: String(raw.code || ''),
      sks: clamp(Math.round(Number(raw.sks) || 3), 1, 6),
      semester: clamp(Math.round(Number(raw.semester) || 1), 1, 14),
      components,
    };
  }

  function seedCourses() {
    const mk = (name, code, sks, semester, comps) => ({
      id: uid('mk'), name, code, sks, semester,
      components: comps.map(([n, w, s]) => ({ id: uid('komp'), name: n, weight: w, score: s })),
    });
    return [
      mk('Kalkulus I', 'MAT101', 3, 1, [['Tugas', 20, 88], ['Kuis', 10, 82], ['UTS', 30, 79], ['UAS', 40, 86]]),
      mk('Pemrograman Dasar', 'KOM101', 3, 1, [['Praktikum', 30, 95], ['Tugas', 20, 90], ['UTS', 20, 88], ['UAS', 30, 92]]),
      mk('Bahasa Inggris', 'ING101', 2, 1, [['Tugas', 30, 85], ['Presentasi', 20, 88], ['UTS', 20, 80], ['UAS', 30, 84]]),
      mk('Struktur Data', 'KOM201', 3, 2, [['Praktikum', 25, 90], ['Tugas', 15, 85], ['UTS', 25, 76], ['UAS', 35, 81]]),
      mk('Sistem Basis Data', 'KOM202', 3, 2, [['Praktikum', 30, 93], ['Proyek', 20, 89], ['UTS', 20, 84], ['UAS', 30, 87]]),
      mk('Statistika', 'MAT201', 3, 2, [['Tugas', 20, 78], ['Kuis', 10, 72], ['UTS', 30, 68], ['UAS', 40, 74]]),
      mk('Sistem Operasi', 'KOM301', 3, 3, [['Tugas', 15, 86], ['Praktikum', 25, 91], ['UTS', 25, 82], ['UAS', 35, null]]),
      mk('Jaringan Komputer', 'KOM302', 3, 3, [['Tugas', 15, 80], ['Praktikum', 25, 88], ['UTS', 25, 74], ['UAS', 35, null]]),
      mk('Kecerdasan Buatan', 'KOM303', 3, 3, [['Tugas', 20, 92], ['Proyek', 30, null], ['UTS', 20, 85], ['UAS', 30, null]]),
      mk('Keamanan Siber', 'KOM304', 2, 3, [['Tugas', 20, 89], ['Lab', 30, 94], ['UTS', 20, 83], ['UAS', 30, null]]),
    ];
  }

  return {
    GRADE_SCALE, clamp, round2, letterFor, thresholdFor, weightSum,
    isComplete, earnedPoints, remainingWeight, finalScore, possibleRange,
    currentPace, neededForTarget, neededOnComponent, validateCourse,
    gpa, semesterStats, distribution, predicate, insights, filterCourses,
    toCSV, fromCSV, parseCSVRows, sanitizeCourse, seedCourses, uid,
  };
});
