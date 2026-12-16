'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-12-01T09:00:00Z');

function board() {
  return [
    C.createTask({ id: 'a', title: 'Kartu A', assignee: 'Sari', tags: 'Backend, bug', priority: 'tinggi' }, T0),
    C.createTask({ id: 'b', title: 'Kartu B', assignee: 'Bimo', tags: ['ui'] }, T0),
    C.createTask({ id: 'c', title: 'Kartu C', assignee: 'Sari', blockedBy: ['a'] }, T0),
  ];
}

test('createTask menormalisasi tag dan mengisi nilai bawaan', () => {
  const [a] = board();
  assert.deepEqual(a.tags, ['backend', 'bug']);
  assert.equal(a.column, 'backlog');
  assert.equal(a.startedAt, null);
  assert.equal(a.history.length, 1);
});

test('createTask menolak judul kosong dan prioritas asing', () => {
  assert.throws(() => C.createTask({ title: '  ' }), /Judul wajib/);
  assert.throws(() => C.createTask({ title: 'X', priority: 'super' }), /Prioritas/);
  assert.throws(() => C.createTask({ title: 'X', estimate: -1 }), /Estimasi/);
});

test('normalizeTags membuang duplikat dan mengubah spasi jadi strip', () => {
  assert.deepEqual(C.normalizeTags('UI Design, ui-design, , Bug'), ['ui-design', 'bug']);
});

test('moveTask mencatat riwayat, startedAt, dan doneAt', () => {
  let tasks = board();
  tasks = C.moveTask(tasks, 'a', 'doing', T0 + DAY);
  assert.equal(tasks[0].startedAt, new Date(T0 + DAY).toISOString());
  tasks = C.moveTask(tasks, 'a', 'done', T0 + 4 * DAY);
  assert.equal(tasks[0].doneAt, new Date(T0 + 4 * DAY).toISOString());
  assert.deepEqual(tasks[0].history.map((h) => h.column), ['backlog', 'doing', 'done']);
  // Kembali ke backlog mengosongkan startedAt/doneAt
  tasks = C.moveTask(tasks, 'a', 'backlog', T0 + 5 * DAY);
  assert.equal(tasks[0].startedAt, null);
  assert.equal(tasks[0].doneAt, null);
});

test('moveTask tidak mengubah array asal (imutabel)', () => {
  const tasks = board();
  const moved = C.moveTask(tasks, 'a', 'doing', T0 + DAY);
  assert.equal(tasks[0].column, 'backlog');
  assert.equal(moved[0].column, 'doing');
});

test('batas WIP menolak kartu masuk ke kolom penuh', () => {
  let tasks = board();
  tasks = C.moveTask(tasks, 'a', 'doing', T0, { limits: { doing: 1 } });
  const check = C.canMove(tasks, 'b', 'doing', { doing: 1 });
  assert.equal(check.ok, false);
  assert.match(check.reason, /batas WIP 1/);
  assert.throws(() => C.moveTask(tasks, 'b', 'doing', T0, { limits: { doing: 1 } }), /penuh/);
  // Batas 0 = tanpa batas
  assert.equal(C.canMove(tasks, 'b', 'doing', { doing: 0 }).ok, true);
});

test('kartu terblokir tidak bisa mulai dikerjakan sebelum penghalangnya selesai', () => {
  let tasks = board();
  assert.equal(C.isBlocked(tasks, tasks[2]), true);
  assert.equal(C.canMove(tasks, 'c', 'doing').ok, false);
  tasks = C.moveTask(tasks, 'a', 'done', T0 + DAY, { ignoreWip: true });
  assert.equal(C.isBlocked(tasks, tasks[2]), false);
  assert.equal(C.canMove(tasks, 'c', 'doing').ok, true);
});

test('wouldCycle mendeteksi dependensi melingkar langsung dan tidak langsung', () => {
  const tasks = [
    C.createTask({ id: 'x', title: 'X', blockedBy: ['y'] }, T0),
    C.createTask({ id: 'y', title: 'Y', blockedBy: ['z'] }, T0),
    C.createTask({ id: 'z', title: 'Z' }, T0),
  ];
  assert.equal(C.wouldCycle(tasks, 'z', ['x']), true);
  assert.equal(C.wouldCycle(tasks, 'z', ['z']), true);
  assert.equal(C.wouldCycle(tasks, 'x', ['z']), false);
});

test('ageInColumn dan isOverdue menghitung dari riwayat/tenggat', () => {
  let tasks = [C.createTask({ id: 'a', title: 'A', due: new Date(T0 + DAY).toISOString() }, T0)];
  tasks = C.moveTask(tasks, 'a', 'doing', T0 + 2 * DAY);
  assert.equal(C.ageInColumn(tasks[0], T0 + 5 * DAY), 3);
  assert.equal(C.isOverdue(tasks[0], T0 + 5 * DAY), true);
  const done = C.moveTask(tasks, 'a', 'done', T0 + 6 * DAY);
  assert.equal(C.isOverdue(done[0], T0 + 9 * DAY), false);
});

test('priorityScore: kritis + lewat tenggat mengalahkan rendah tanpa tenggat', () => {
  const urgent = C.createTask({ title: 'U', priority: 'kritis', due: new Date(T0 - DAY).toISOString() }, T0);
  const calm = C.createTask({ title: 'S', priority: 'rendah' }, T0);
  assert.ok(C.priorityScore(urgent, T0) > C.priorityScore(calm, T0) + 50);
  const blocked = C.createTask({ title: 'B', priority: 'kritis', blockedBy: ['x'] }, T0);
  const free = C.createTask({ title: 'F', priority: 'kritis' }, T0);
  assert.ok(C.priorityScore(blocked, T0) < C.priorityScore(free, T0));
});

test('filterTasks menyaring teks, orang, tag, terblokir, dan lewat tenggat', () => {
  const tasks = board();
  assert.equal(C.filterTasks(tasks, { query: 'kartu a' }).length, 1);
  assert.equal(C.filterTasks(tasks, { assignee: 'Sari' }).length, 2);
  assert.equal(C.filterTasks(tasks, { tag: 'ui' }).length, 1);
  assert.equal(C.filterTasks(tasks, { onlyBlocked: true }).length, 1);
  const withDue = [C.createTask({ title: 'D', due: new Date(T0 - DAY).toISOString() }, T0)];
  assert.equal(C.filterTasks(withDue, { onlyOverdue: true }, T0).length, 1);
});

test('sortTasks mode skor dan tenggat', () => {
  const tasks = [
    C.createTask({ id: '1', title: 'Rendah', priority: 'rendah' }, T0),
    C.createTask({ id: '2', title: 'Kritis', priority: 'kritis' }, T0),
  ];
  assert.equal(C.sortTasks(tasks, 'skor', T0)[0].id, '2');
  const dated = [
    C.createTask({ id: '1', title: 'Nanti', due: new Date(T0 + 9 * DAY).toISOString() }, T0),
    C.createTask({ id: '2', title: 'Segera', due: new Date(T0 + DAY).toISOString() }, T0),
    C.createTask({ id: '3', title: 'Tanpa tenggat' }, T0),
  ];
  assert.deepEqual(C.sortTasks(dated, 'tenggat', T0).map((t) => t.id), ['2', '1', '3']);
});

test('throughputSeries menghitung kartu selesai per hari', () => {
  let tasks = board();
  tasks = C.moveTask(tasks, 'a', 'done', T0 + 12 * DAY, { ignoreWip: true });
  tasks = C.moveTask(tasks, 'b', 'done', T0 + 13 * DAY, { ignoreWip: true });
  const series = C.throughputSeries(tasks, 14, T0 + 13 * DAY);
  assert.equal(series.length, 14);
  assert.equal(series.reduce((s, b) => s + b.count, 0), 2);
  assert.equal(series[13].count, 1);
});

test('boardMetrics: cycle time, lead time, ramalan, dan beban kerja', () => {
  let tasks = [
    C.createTask({ id: 'a', title: 'A', assignee: 'Sari', estimate: 3 }, T0),
    C.createTask({ id: 'b', title: 'B', assignee: 'Sari', estimate: 2 }, T0),
    C.createTask({ id: 'c', title: 'C', assignee: 'Bimo' }, T0),
  ];
  tasks = C.moveTask(tasks, 'a', 'doing', T0 + 1 * DAY);
  tasks = C.moveTask(tasks, 'a', 'done', T0 + 5 * DAY); // cycle 4 hari, lead 5 hari
  tasks = C.moveTask(tasks, 'b', 'doing', T0 + 2 * DAY);
  const m = C.boardMetrics(tasks, T0 + 6 * DAY, { doing: 3, review: 2 });
  assert.equal(m.total, 3);
  assert.equal(m.done, 1);
  assert.equal(m.avgCycleDays, 4);
  assert.equal(m.avgLeadDays, 5);
  assert.equal(m.p85CycleDays, 4);
  assert.equal(m.pointsDone, 3);
  assert.equal(m.byAssignee.find((x) => x.name === 'Sari').count, 1); // hanya yang terbuka
  assert.ok(m.forecastDays > 0);
  assert.equal(m.aging[0].id, 'b'); // 4 hari di doing
});

test('boardMetrics tanpa kartu selesai: ramalan null, bukan NaN', () => {
  const m = C.boardMetrics(board(), T0, {});
  assert.equal(m.avgCycleDays, null);
  assert.equal(m.forecastDays, null);
  assert.equal(m.throughputPerDay, 0);
});

test('wipStatus menandai kolom penuh dan melebihi batas', () => {
  let tasks = board();
  tasks = C.moveTask(tasks, 'a', 'doing', T0, { ignoreWip: true });
  tasks = C.moveTask(tasks, 'b', 'doing', T0, { ignoreWip: true });
  const status = C.wipStatus(tasks, { doing: 1 }).find((s) => s.column === 'doing');
  assert.equal(status.count, 2);
  assert.equal(status.over, true);
});

test('updateTask mengubah isi dan memindahkan kolom dengan riwayat', () => {
  const [a] = board();
  const updated = C.updateTask(a, { title: 'Baru', column: 'review', tags: 'x, y' }, T0 + DAY);
  assert.equal(updated.title, 'Baru');
  assert.equal(updated.column, 'review');
  assert.deepEqual(updated.tags, ['x', 'y']);
  assert.equal(updated.history.length, 2);
  assert.throws(() => C.updateTask(a, { title: '' }), /Judul wajib/);
});

test('tasksToCsv meng-escape koma dan tanda kutip', () => {
  const tasks = [C.createTask({ title: 'Halo, "dunia"', assignee: 'Sari' }, T0)];
  const csv = C.tasksToCsv(tasks);
  assert.match(csv, /^id,judul,kolom,/);
  assert.ok(csv.includes('"Halo, ""dunia"""'));
});

test('exportBoard -> importBoard pulang-pergi tanpa kehilangan data', () => {
  const tasks = board();
  const imported = C.importBoard(C.exportBoard(tasks, { doing: 4 }));
  assert.equal(imported.tasks.length, 3);
  assert.equal(imported.limits.doing, 4);
  assert.deepEqual(imported.tasks[2].blockedBy, ['a']);
});

test('importBoard menolak JSON rusak, struktur asing, dan id duplikat', () => {
  assert.throws(() => C.importBoard('{bukan json'), /bukan JSON/);
  assert.throws(() => C.importBoard('{"foo":1}'), /tasks/);
  assert.throws(() => C.importBoard(JSON.stringify({ tasks: [
    { id: 'x', title: 'Satu' }, { id: 'x', title: 'Dua' },
  ] })), /duplikat/);
  // blockedBy yang menunjuk id tidak ada dibersihkan, bukan error
  const cleaned = C.importBoard(JSON.stringify({ tasks: [{ id: 'x', title: 'Satu', blockedBy: ['hantu'] }] }));
  assert.deepEqual(cleaned.tasks[0].blockedBy, []);
});

test('seedBoard menghasilkan papan contoh yang konsisten', () => {
  const seed = C.seedBoard(T0 + 20 * DAY);
  assert.ok(seed.tasks.length >= 10);
  const m = C.boardMetrics(seed.tasks, T0 + 20 * DAY, seed.limits);
  assert.ok(m.done >= 3);
  assert.ok(m.avgCycleDays > 0);
  assert.ok(m.blocked.length >= 1);
  // Semua blockedBy menunjuk kartu yang ada
  const ids = new Set(seed.tasks.map((t) => t.id));
  for (const t of seed.tasks) for (const b of t.blockedBy) assert.ok(ids.has(b));
});

test('percentile dan average menangani daftar kosong', () => {
  assert.equal(C.average([]), null);
  assert.equal(C.percentile([], 85), null);
  assert.equal(C.percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 85), 9);
});
