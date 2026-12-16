/*
 * AlurKu — logika inti papan kanban + analitik alur kerja.
 * Murni (tanpa DOM) supaya bisa diuji dengan `node --test`
 * dan dipakai ulang di browser lewat window.AlurKuCore.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlurKuCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COLUMNS = [
    { id: 'backlog', label: 'Backlog', hint: 'Belum dikerjakan', wipLimit: 0 },
    { id: 'doing', label: 'Dikerjakan', hint: 'Sedang berjalan', wipLimit: 3 },
    { id: 'review', label: 'Review', hint: 'Menunggu diperiksa', wipLimit: 2 },
    { id: 'done', label: 'Selesai', hint: 'Sudah tuntas', wipLimit: 0 },
  ];
  const COLUMN_IDS = COLUMNS.map((c) => c.id);
  const PRIORITIES = ['rendah', 'sedang', 'tinggi', 'kritis'];
  const PRIORITY_WEIGHT = { rendah: 1, sedang: 2, tinggi: 4, kritis: 7 };
  const DAY_MS = 24 * 60 * 60 * 1000;

  let counter = 0;
  function uid(prefix) {
    counter += 1;
    return (prefix || 't') + '-' + Date.now().toString(36) + '-' + counter.toString(36) +
      Math.floor(Math.random() * 1e6).toString(36);
  }

  function toTime(value) {
    if (value == null) return null;
    const t = typeof value === 'number' ? value : Date.parse(value);
    return Number.isFinite(t) ? t : null;
  }
  function iso(time) { return new Date(time).toISOString(); }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function round2(n) { return Math.round(n * 100) / 100; }

  function normalizeTags(tags) {
    const raw = Array.isArray(tags) ? tags : String(tags || '').split(',');
    const seen = new Set();
    const out = [];
    for (const item of raw) {
      const tag = String(item || '').trim().toLowerCase().replace(/\s+/g, '-');
      if (tag && !seen.has(tag)) { seen.add(tag); out.push(tag); }
    }
    return out.slice(0, 8);
  }

  function validateTaskInput(input) {
    const errors = [];
    const data = input || {};
    if (!String(data.title || '').trim()) errors.push('Judul wajib diisi.');
    if (String(data.title || '').trim().length > 140) errors.push('Judul maksimal 140 karakter.');
    if (data.column && !COLUMN_IDS.includes(data.column)) errors.push('Kolom tidak dikenal: ' + data.column);
    if (data.priority && !PRIORITIES.includes(data.priority)) errors.push('Prioritas tidak dikenal: ' + data.priority);
    if (data.due && toTime(data.due) == null) errors.push('Tanggal tenggat tidak valid.');
    if (data.estimate != null && data.estimate !== '' &&
        (!Number.isFinite(Number(data.estimate)) || Number(data.estimate) < 0)) {
      errors.push('Estimasi harus angka >= 0 (poin).');
    }
    return errors;
  }

  function createTask(input, now) {
    const errors = validateTaskInput(input);
    if (errors.length) throw new Error(errors.join(' '));
    const at = toTime(now) != null ? toTime(now) : Date.now();
    const column = input.column || 'backlog';
    return {
      id: input.id || uid('task'),
      title: String(input.title).trim(),
      description: String(input.description || '').trim(),
      column,
      priority: input.priority || 'sedang',
      assignee: String(input.assignee || '').trim() || 'Belum ditugaskan',
      tags: normalizeTags(input.tags),
      estimate: input.estimate === '' || input.estimate == null ? null : Number(input.estimate),
      due: input.due ? iso(toTime(input.due)) : null,
      blockedBy: Array.isArray(input.blockedBy) ? [...new Set(input.blockedBy)] : [],
      createdAt: iso(at),
      startedAt: column !== 'backlog' ? iso(at) : null,
      doneAt: column === 'done' ? iso(at) : null,
      history: [{ column, at: iso(at) }],
    };
  }

  function updateTask(task, patch, now) {
    const merged = Object.assign({}, task, patch, { id: task.id });
    const errors = validateTaskInput(merged);
    if (errors.length) throw new Error(errors.join(' '));
    const next = Object.assign({}, task, {
      title: String(merged.title).trim(),
      description: String(merged.description || '').trim(),
      priority: merged.priority || 'sedang',
      assignee: String(merged.assignee || '').trim() || 'Belum ditugaskan',
      tags: normalizeTags(merged.tags),
      estimate: merged.estimate === '' || merged.estimate == null ? null : Number(merged.estimate),
      due: merged.due ? iso(toTime(merged.due)) : null,
      blockedBy: Array.isArray(merged.blockedBy) ? [...new Set(merged.blockedBy)].filter((id) => id !== task.id) : [],
    });
    if (patch.column && patch.column !== task.column) {
      return moveTask([next], next.id, patch.column, now, { ignoreWip: true })[0];
    }
    return next;
  }

  function columnTasks(tasks, columnId) {
    return tasks.filter((t) => t.column === columnId);
  }

  function wipStatus(tasks, limits) {
    const lim = limits || {};
    return COLUMNS.map((col) => {
      const limit = lim[col.id] != null ? Number(lim[col.id]) : col.wipLimit;
      const count = columnTasks(tasks, col.id).length;
      return { column: col.id, label: col.label, count, limit,
               over: limit > 0 && count > limit, full: limit > 0 && count >= limit };
    });
  }

  /** Apakah kartu boleh pindah? Menegakkan batas WIP dan dependensi. */
  function canMove(tasks, taskId, toColumn, limits) {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return { ok: false, reason: 'Kartu tidak ditemukan.' };
    if (!COLUMN_IDS.includes(toColumn)) return { ok: false, reason: 'Kolom tujuan tidak dikenal.' };
    if (task.column === toColumn) return { ok: true, reason: '' };
    if (toColumn !== 'backlog' && toColumn !== 'done' && isBlocked(tasks, task)) {
      const blockers = openBlockers(tasks, task).map((b) => '"' + b.title + '"').join(', ');
      return { ok: false, reason: 'Masih terblokir oleh ' + blockers + '. Selesaikan dulu kartu itu.' };
    }
    const status = wipStatus(tasks, limits).find((s) => s.column === toColumn);
    if (status.limit > 0 && status.count >= status.limit) {
      return { ok: false, reason: 'Kolom ' + status.label + ' sudah penuh (batas WIP ' +
               status.limit + '). Selesaikan kartu yang ada sebelum menarik yang baru.' };
    }
    return { ok: true, reason: '' };
  }

  /** Pindahkan kartu, catat riwayat kolom, startedAt, dan doneAt. Mengembalikan array baru. */
  function moveTask(tasks, taskId, toColumn, now, options) {
    const opts = options || {};
    if (!opts.ignoreWip) {
      const check = canMove(tasks, taskId, toColumn, opts.limits);
      if (!check.ok) throw new Error(check.reason);
    }
    const at = toTime(now) != null ? toTime(now) : Date.now();
    return tasks.map((task) => {
      if (task.id !== taskId || task.column === toColumn) return task;
      const next = Object.assign({}, task, {
        column: toColumn,
        history: [...(task.history || []), { column: toColumn, at: iso(at) }],
      });
      if (toColumn !== 'backlog' && !next.startedAt) next.startedAt = iso(at);
      if (toColumn === 'backlog') next.startedAt = null;
      next.doneAt = toColumn === 'done' ? iso(at) : null;
      return next;
    });
  }

  function openBlockers(tasks, task) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    return (task.blockedBy || []).map((id) => byId.get(id)).filter((b) => b && b.column !== 'done');
  }
  function isBlocked(tasks, task) { return openBlockers(tasks, task).length > 0; }

  /** Deteksi siklus dependensi bila `taskId` dibuat bergantung pada `blockerIds`. */
  function wouldCycle(tasks, taskId, blockerIds) {
    const byId = new Map(tasks.map((t) => [t.id, t]));
    const stack = [...(blockerIds || [])];
    const seen = new Set();
    while (stack.length) {
      const id = stack.pop();
      if (id === taskId) return true;
      if (seen.has(id)) continue;
      seen.add(id);
      const node = byId.get(id);
      if (node) stack.push(...(node.blockedBy || []));
    }
    return false;
  }

  function daysBetween(a, b) {
    const ta = toTime(a); const tb = toTime(b);
    if (ta == null || tb == null) return null;
    return round2((tb - ta) / DAY_MS);
  }

  /** Berapa lama kartu sudah berada di kolomnya sekarang (hari). */
  function ageInColumn(task, now) {
    const at = toTime(now) != null ? toTime(now) : Date.now();
    const history = task.history || [];
    const entered = history.length ? toTime(history[history.length - 1].at) : toTime(task.createdAt);
    if (entered == null) return 0;
    return round2(Math.max(0, (at - entered) / DAY_MS));
  }

  function isOverdue(task, now) {
    if (!task.due || task.column === 'done') return false;
    const at = toTime(now) != null ? toTime(now) : Date.now();
    return toTime(task.due) < at;
  }

  /**
   * Skor urutan pengerjaan: bobot prioritas + urgensi tenggat + umur kartu,
   * dikurangi bila terblokir. Makin besar, makin layak ditarik duluan.
   */
  function priorityScore(task, now) {
    const at = toTime(now) != null ? toTime(now) : Date.now();
    let score = (PRIORITY_WEIGHT[task.priority] || 2) * 10;
    if (task.due && task.column !== 'done') {
      const daysLeft = (toTime(task.due) - at) / DAY_MS;
      if (daysLeft < 0) score += 40 + Math.min(20, Math.abs(daysLeft) * 2);
      else if (daysLeft <= 1) score += 30;
      else if (daysLeft <= 3) score += 18;
      else if (daysLeft <= 7) score += 8;
    }
    const ageDays = Math.max(0, (at - (toTime(task.createdAt) || at)) / DAY_MS);
    score += Math.min(15, ageDays);
    if ((task.blockedBy || []).length) score -= 12;
    return round2(score);
  }

  function filterTasks(tasks, filters, now) {
    const f = filters || {};
    const query = String(f.query || '').trim().toLowerCase();
    return tasks.filter((task) => {
      if (f.column && task.column !== f.column) return false;
      if (f.assignee && task.assignee !== f.assignee) return false;
      if (f.priority && task.priority !== f.priority) return false;
      if (f.tag && !(task.tags || []).includes(f.tag)) return false;
      if (f.onlyBlocked && !isBlocked(tasks, task)) return false;
      if (f.onlyOverdue && !isOverdue(task, now)) return false;
      if (query) {
        const haystack = [task.title, task.description, task.assignee,
                          ...(task.tags || [])].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }

  function sortTasks(tasks, mode, now) {
    const list = [...tasks];
    if (mode === 'skor') list.sort((a, b) => priorityScore(b, now) - priorityScore(a, now));
    else if (mode === 'tenggat') {
      list.sort((a, b) => (toTime(a.due) || Infinity) - (toTime(b.due) || Infinity));
    } else if (mode === 'terbaru') {
      list.sort((a, b) => (toTime(b.createdAt) || 0) - (toTime(a.createdAt) || 0));
    } else if (mode === 'terlama-di-kolom') {
      list.sort((a, b) => ageInColumn(b, now) - ageInColumn(a, now));
    }
    return list;
  }

  function average(values) {
    const nums = values.filter((v) => Number.isFinite(v));
    if (!nums.length) return null;
    return round2(nums.reduce((s, v) => s + v, 0) / nums.length);
  }
  function percentile(values, p) {
    const nums = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
    if (!nums.length) return null;
    const idx = clamp(Math.ceil((p / 100) * nums.length) - 1, 0, nums.length - 1);
    return round2(nums[idx]);
  }

  /** Throughput: jumlah kartu selesai per hari selama `days` hari terakhir. */
  function throughputSeries(tasks, days, now) {
    const at = toTime(now) != null ? toTime(now) : Date.now();
    const startOfToday = new Date(at); startOfToday.setHours(0, 0, 0, 0);
    const buckets = [];
    for (let i = days - 1; i >= 0; i--) {
      const dayStart = startOfToday.getTime() - i * DAY_MS;
      buckets.push({ date: iso(dayStart).slice(0, 10), count: 0, start: dayStart });
    }
    for (const task of tasks) {
      const done = toTime(task.doneAt);
      if (done == null) continue;
      const bucket = buckets.find((b) => done >= b.start && done < b.start + DAY_MS);
      if (bucket) bucket.count += 1;
    }
    return buckets.map(({ date, count }) => ({ date, count }));
  }

  function countBy(tasks, keyFn) {
    const map = new Map();
    for (const task of tasks) {
      for (const key of [].concat(keyFn(task))) {
        if (key) map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return [...map.entries()].map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  /**
   * Ringkasan analitik papan: WIP, cycle/lead time, throughput,
   * kartu menua & lewat tenggat, beban per orang, dan ramalan selesai
   * (sisa pekerjaan / rata-rata throughput harian).
   */
  function boardMetrics(tasks, now, limits) {
    const at = toTime(now) != null ? toTime(now) : Date.now();
    const done = columnTasks(tasks, 'done');
    const open = tasks.filter((t) => t.column !== 'done');
    const cycleTimes = done.map((t) => daysBetween(t.startedAt || t.createdAt, t.doneAt));
    const leadTimes = done.map((t) => daysBetween(t.createdAt, t.doneAt));
    const series14 = throughputSeries(tasks, 14, at);
    const finished14 = series14.reduce((s, b) => s + b.count, 0);
    const throughputPerDay = round2(finished14 / 14);
    const aging = open
      .map((t) => ({ id: t.id, title: t.title, column: t.column, days: ageInColumn(t, at) }))
      .filter((t) => t.column !== 'backlog')
      .sort((a, b) => b.days - a.days);
    const overdue = open.filter((t) => isOverdue(t, at))
      .map((t) => ({ id: t.id, title: t.title, due: t.due, assignee: t.assignee }));
    const blocked = open.filter((t) => isBlocked(tasks, t))
      .map((t) => ({ id: t.id, title: t.title,
                     blockers: openBlockers(tasks, t).map((b) => b.title) }));
    return {
      total: tasks.length,
      open: open.length,
      done: done.length,
      completionRate: tasks.length ? round2((done.length / tasks.length) * 100) : 0,
      wip: wipStatus(tasks, limits),
      wipViolations: wipStatus(tasks, limits).filter((s) => s.over),
      avgCycleDays: average(cycleTimes),
      p85CycleDays: percentile(cycleTimes, 85),
      avgLeadDays: average(leadTimes),
      throughput14: series14,
      throughputPerDay,
      forecastDays: throughputPerDay > 0 ? round2(open.length / throughputPerDay) : null,
      aging: aging.slice(0, 5),
      overdue,
      blocked,
      byAssignee: countBy(open, (t) => t.assignee),
      byTag: countBy(tasks, (t) => t.tags || []),
      byPriority: countBy(open, (t) => t.priority),
      pointsOpen: open.reduce((s, t) => s + (Number(t.estimate) || 0), 0),
      pointsDone: done.reduce((s, t) => s + (Number(t.estimate) || 0), 0),
      nextUp: sortTasks(open.filter((t) => t.column === 'backlog' && !isBlocked(tasks, t)), 'skor', at)
        .slice(0, 3).map((t) => ({ id: t.id, title: t.title, score: priorityScore(t, at) })),
    };
  }

  function csvEscape(value) {
    const text = String(value == null ? '' : value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }
  function tasksToCsv(tasks) {
    const header = ['id', 'judul', 'kolom', 'prioritas', 'penanggung_jawab', 'tag',
                    'estimasi_poin', 'tenggat', 'dibuat', 'dimulai', 'selesai', 'terblokir_oleh'];
    const rows = tasks.map((t) => [t.id, t.title, t.column, t.priority, t.assignee,
      (t.tags || []).join(';'), t.estimate == null ? '' : t.estimate, t.due || '',
      t.createdAt, t.startedAt || '', t.doneAt || '', (t.blockedBy || []).join(';')]
      .map(csvEscape).join(','));
    return [header.join(','), ...rows].join('\n') + '\n';
  }

  function exportBoard(tasks, limits) {
    return JSON.stringify({ app: 'alurku', version: 1, exportedAt: iso(Date.now()),
                            limits: limits || {}, tasks }, null, 2);
  }

  /** Validasi + normalisasi hasil impor JSON. Melempar Error bila rusak. */
  function importBoard(jsonText) {
    let data;
    try { data = JSON.parse(jsonText); } catch (e) { throw new Error('File bukan JSON yang valid.'); }
    const rawTasks = Array.isArray(data) ? data : data.tasks;
    if (!Array.isArray(rawTasks)) throw new Error('Struktur tidak dikenal: butuh daftar "tasks".');
    const tasks = rawTasks.map((raw, i) => {
      const errors = validateTaskInput(raw || {});
      if (errors.length) throw new Error('Kartu ke-' + (i + 1) + ': ' + errors.join(' '));
      const created = toTime(raw.createdAt) != null ? toTime(raw.createdAt) : Date.now();
      const task = createTask(raw, created);
      task.id = raw.id || task.id;
      task.startedAt = raw.startedAt || task.startedAt;
      task.doneAt = raw.doneAt || task.doneAt;
      if (Array.isArray(raw.history) && raw.history.length) task.history = raw.history;
      return task;
    });
    const ids = new Set(tasks.map((t) => t.id));
    if (ids.size !== tasks.length) throw new Error('Ada id kartu yang duplikat.');
    for (const task of tasks) {
      task.blockedBy = (task.blockedBy || []).filter((id) => ids.has(id) && id !== task.id);
    }
    return { tasks, limits: (data && data.limits) || {} };
  }

  /** Data contoh: tim kecil menggarap rilis aplikasi, riwayat tersebar 12 hari. */
  function seedBoard(now) {
    const at = toTime(now) != null ? toTime(now) : Date.now();
    const day = (n, hour) => { const d = new Date(at - n * DAY_MS); d.setHours(hour || 9, 0, 0, 0); return d.getTime(); };
    const make = (input, createdDaysAgo, moves) => {
      let task = createTask(Object.assign({ column: 'backlog' }, input), day(createdDaysAgo));
      let list = [task];
      for (const [column, daysAgo] of moves || []) {
        list = moveTask(list, task.id, column, day(daysAgo, 15), { ignoreWip: true });
      }
      return list[0];
    };
    const tasks = [
      make({ title: 'Riset kebutuhan pengguna untuk fitur laporan', priority: 'tinggi', assignee: 'Sari', tags: ['riset', 'produk'], estimate: 3 },
           12, [['doing', 11], ['review', 9], ['done', 8]]),
      make({ title: 'Desain ulang halaman dasbor', priority: 'sedang', assignee: 'Bimo', tags: ['desain', 'ui'], estimate: 5 },
           11, [['doing', 10], ['review', 7], ['done', 6]]),
      make({ title: 'Perbaiki bug login di Safari', priority: 'kritis', assignee: 'Raka', tags: ['bug', 'frontend'], estimate: 2 },
           9, [['doing', 9], ['done', 7]]),
      make({ title: 'Tulis dokumentasi API publik', priority: 'sedang', assignee: 'Sari', tags: ['dokumentasi'], estimate: 3 },
           8, [['doing', 6], ['review', 4], ['done', 3]]),
      make({ title: 'Migrasi database ke skema v2', priority: 'tinggi', assignee: 'Raka', tags: ['backend', 'database'], estimate: 8, due: iso(day(-2)) },
           7, [['doing', 5]]),
      make({ title: 'Tambah ekspor CSV pada laporan', priority: 'tinggi', assignee: 'Dewi', tags: ['fitur', 'backend'], estimate: 5, due: iso(day(-1)) },
           6, [['doing', 3], ['review', 1]]),
      make({ title: 'Audit aksesibilitas halaman utama', priority: 'sedang', assignee: 'Bimo', tags: ['ui', 'a11y'], estimate: 3, due: iso(day(1)) },
           5, [['doing', 2]]),
      make({ title: 'Siapkan halaman rilis & catatan perubahan', priority: 'sedang', assignee: 'Dewi', tags: ['rilis'], estimate: 2 },
           4, []),
      make({ title: 'Uji beban endpoint laporan', priority: 'tinggi', assignee: 'Raka', tags: ['backend', 'uji'], estimate: 5, due: iso(day(-4)) },
           4, []),
      make({ title: 'Terjemahkan antarmuka ke Bahasa Inggris', priority: 'rendah', assignee: 'Sari', tags: ['i18n'], estimate: 3 },
           3, []),
      make({ title: 'Perbarui dependensi & perbaiki peringatan keamanan', priority: 'tinggi', assignee: 'Dewi', tags: ['keamanan'], estimate: 2, due: iso(day(0)) },
           2, [['doing', 1]]),
      make({ title: 'Buat video demo 60 detik', priority: 'rendah', assignee: 'Bimo', tags: ['marketing'], estimate: 2 },
           1, []),
    ];
    const byTitle = (frag) => tasks.find((t) => t.title.includes(frag)).id;
    tasks.find((t) => t.title.includes('halaman rilis')).blockedBy =
      [byTitle('ekspor CSV'), byTitle('Migrasi database')];
    tasks.find((t) => t.title.includes('Uji beban')).blockedBy = [byTitle('Migrasi database')];
    tasks.find((t) => t.title.includes('video demo')).blockedBy = [byTitle('halaman rilis')];
    return { tasks, limits: { doing: 3, review: 2 } };
  }

  return { COLUMNS, COLUMN_IDS, PRIORITIES, PRIORITY_WEIGHT, normalizeTags,
           validateTaskInput, createTask, updateTask, columnTasks, wipStatus,
           canMove, moveTask, openBlockers, isBlocked, wouldCycle, daysBetween,
           ageInColumn, isOverdue, priorityScore, filterTasks, sortTasks,
           average, percentile, throughputSeries, boardMetrics, tasksToCsv,
           exportBoard, importBoard, seedBoard };
});
