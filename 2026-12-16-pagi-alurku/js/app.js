/* AlurKu — lapisan UI: papan drag-and-drop, dialog kartu, filter, analitik. */
(function () {
  'use strict';
  const C = window.AlurKuCore;
  const STORAGE_KEY = 'alurku-board-v1';

  const els = {
    board: document.getElementById('board'),
    alerts: document.getElementById('alerts'),
    analytics: document.getElementById('analytics'),
    query: document.getElementById('filter-query'),
    assignee: document.getElementById('filter-assignee'),
    priority: document.getElementById('filter-priority'),
    tag: document.getElementById('filter-tag'),
    sort: document.getElementById('sort-mode'),
    onlyBlocked: document.getElementById('filter-blocked'),
    onlyOverdue: document.getElementById('filter-overdue'),
    filterCount: document.getElementById('filter-count'),
    dialog: document.getElementById('task-dialog'),
    form: document.getElementById('task-form'),
    toast: document.getElementById('toast'),
  };

  let state = load();
  let toastTimer = null;

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = C.importBoard(raw);
        if (parsed.tasks.length) return parsed;
      }
    } catch (e) { /* data rusak -> pakai data contoh */ }
    return C.seedBoard();
  }
  function save() {
    localStorage.setItem(STORAGE_KEY, C.exportBoard(state.tasks, state.limits));
  }
  function toast(message, isError) {
    els.toast.textContent = message;
    els.toast.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { els.toast.className = 'toast'; }, 3400);
  }
  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtDate(isoText) {
    if (!isoText) return '';
    return new Date(isoText).toLocaleDateString('id-ID',
      { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function initials(name) {
    return name.split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  }
  function fmtDays(value) {
    return value == null ? '—' : String(value).replace('.', ',') + ' hari';
  }

  function currentFilters() {
    return {
      query: els.query.value,
      assignee: els.assignee.value,
      priority: els.priority.value,
      tag: els.tag.value,
      onlyBlocked: els.onlyBlocked.checked,
      onlyOverdue: els.onlyOverdue.checked,
    };
  }

  function refreshFilterOptions() {
    const keep = (select, values, allLabel) => {
      const current = select.value;
      select.innerHTML = '<option value="">' + allLabel + '</option>' +
        values.map((v) => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
      select.value = values.includes(current) ? current : '';
    };
    keep(els.assignee, [...new Set(state.tasks.map((t) => t.assignee))].sort(), 'Semua orang');
    keep(els.tag, [...new Set(state.tasks.flatMap((t) => t.tags || []))].sort(), 'Semua tag');
  }

  function cardHtml(task, now) {
    const blocked = C.isBlocked(state.tasks, task);
    const overdue = C.isOverdue(task, now);
    const blockers = C.openBlockers(state.tasks, task);
    const age = C.ageInColumn(task, now);
    const chips = [
      '<span class="chip prio-' + task.priority + '">' + esc(task.priority) + '</span>',
      ...(task.tags || []).map((t) => '<span class="chip tag">#' + esc(t) + '</span>'),
      task.estimate != null ? '<span class="chip">' + task.estimate + ' poin</span>' : '',
      task.due ? '<span class="chip' + (overdue ? ' overdue' : '') + '">🗓 ' +
        fmtDate(task.due) + (overdue ? ' · lewat!' : '') + '</span>' : '',
      blocked ? '<span class="chip blocked-chip">🚧 menunggu: ' +
        esc(blockers.map((b) => b.title).join(', ')) + '</span>' : '',
      task.column !== 'done' && task.column !== 'backlog'
        ? '<span class="chip">⏱ ' + String(age).replace('.', ',') + ' hari di kolom ini</span>' : '',
    ].join('');
    return '<article class="card prio-' + task.priority + (blocked ? ' blocked' : '') +
      '" draggable="true" data-id="' + task.id + '" tabindex="0" aria-label="' + esc(task.title) + '">' +
      '<h3>' + esc(task.title) + '</h3>' +
      (task.description ? '<p class="desc">' + esc(task.description) + '</p>' : '') +
      '<div class="meta">' + chips + '</div>' +
      '<div class="card-foot"><span><span class="avatar" title="' + esc(task.assignee) + '">' +
      esc(initials(task.assignee)) + '</span> <span class="muted">' + esc(task.assignee) + '</span></span>' +
      '<span class="card-actions">' +
      '<button class="icon-btn" data-action="edit" data-id="' + task.id + '" title="Ubah">✎</button>' +
      (task.column !== 'done'
        ? '<button class="icon-btn" data-action="advance" data-id="' + task.id + '" title="Maju satu kolom">→</button>'
        : '') +
      '</span></div></article>';
  }

  function renderBoard() {
    const now = Date.now();
    const visible = C.filterTasks(state.tasks, currentFilters(), now);
    const wip = C.wipStatus(state.tasks, state.limits);
    els.filterCount.textContent = visible.length + ' dari ' + state.tasks.length + ' kartu tampil';
    els.board.innerHTML = C.COLUMNS.map((col) => {
      const status = wip.find((s) => s.column === col.id);
      const cards = C.sortTasks(visible.filter((t) => t.column === col.id), els.sort.value, now);
      const countClass = status.over ? ' over' : status.full ? ' full' : '';
      const wipEditor = col.id === 'doing' || col.id === 'review'
        ? '<label class="wip-editor" title="Batas work-in-progress (0 = tanpa batas)">WIP ' +
          '<input type="number" min="0" max="20" data-wip="' + col.id + '" value="' + status.limit + '"></label>'
        : '';
      return '<section class="column' + (status.over ? ' over-wip' : '') +
        '" data-column="' + col.id + '">' +
        '<div class="column-head"><h2>' + col.label + '</h2>' +
        '<span class="count' + countClass + '">' + status.count +
        (status.limit ? ' / ' + status.limit : '') + '</span>' + wipEditor + '</div>' +
        '<p class="column-hint">' + col.hint + '</p>' +
        '<div class="cards">' +
        (cards.length ? cards.map((t) => cardHtml(t, now)).join('')
          : '<div class="empty">Tidak ada kartu di sini.<br>Seret kartu ke kolom ini atau buat baru.</div>') +
        '</div>' +
        '<button class="btn ghost add-in-column" data-add="' + col.id + '">+ Tambah kartu</button>' +
        '</section>';
    }).join('');
    bindBoardEvents();
    renderAlerts(now);
    if (!els.analytics.hidden) renderAnalytics(now);
  }

  function renderAlerts(now) {
    const metrics = C.boardMetrics(state.tasks, now, state.limits);
    const alerts = [];
    for (const v of metrics.wipViolations) {
      alerts.push('<div class="alert danger">⚠️ Kolom <b>' + esc(v.label) + '</b> melebihi batas WIP (' +
        v.count + ' dari maks ' + v.limit + '). Terlalu banyak yang berjalan bersamaan = semua jadi lambat.</div>');
    }
    if (metrics.overdue.length) {
      alerts.push('<div class="alert">🗓 <b>' + metrics.overdue.length + ' kartu</b> lewat tenggat: ' +
        esc(metrics.overdue.map((t) => t.title).join('; ')) + '.</div>');
    }
    if (metrics.blocked.length) {
      alerts.push('<div class="alert">🚧 <b>' + metrics.blocked.length + ' kartu</b> terblokir dependensi. ' +
        'Selesaikan kartu penghalangnya dulu supaya alur tidak macet.</div>');
    }
    els.alerts.innerHTML = alerts.join('');
  }

  function bindBoardEvents() {
    els.board.querySelectorAll('.card').forEach((card) => {
      card.addEventListener('dragstart', (e) => {
        card.classList.add('dragging');
        e.dataTransfer.setData('text/plain', card.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => card.classList.remove('dragging'));
      card.addEventListener('dblclick', () => openDialog(card.dataset.id));
    });
    els.board.querySelectorAll('.column').forEach((column) => {
      column.addEventListener('dragover', (e) => {
        e.preventDefault();
        column.classList.add('drag-over');
      });
      column.addEventListener('dragleave', () => column.classList.remove('drag-over'));
      column.addEventListener('drop', (e) => {
        e.preventDefault();
        column.classList.remove('drag-over');
        tryMove(e.dataTransfer.getData('text/plain'), column.dataset.column);
      });
    });
    els.board.querySelectorAll('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = state.tasks.find((t) => t.id === btn.dataset.id);
        if (!task) return;
        if (btn.dataset.action === 'edit') openDialog(task.id);
        if (btn.dataset.action === 'advance') {
          const next = C.COLUMN_IDS[C.COLUMN_IDS.indexOf(task.column) + 1];
          if (next) tryMove(task.id, next);
        }
      });
    });
    els.board.querySelectorAll('[data-add]').forEach((btn) => {
      btn.addEventListener('click', () => openDialog(null, btn.dataset.add));
    });
    els.board.querySelectorAll('[data-wip]').forEach((input) => {
      input.addEventListener('change', () => {
        const value = Math.max(0, Math.min(20, Number(input.value) || 0));
        state.limits[input.dataset.wip] = value;
        save(); renderBoard();
        toast('Batas WIP diperbarui' + (value ? ' menjadi ' + value + '.' : ' (tanpa batas).'));
      });
    });
  }

  function tryMove(taskId, toColumn) {
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task || task.column === toColumn) return;
    try {
      state.tasks = C.moveTask(state.tasks, taskId, toColumn, Date.now(), { limits: state.limits });
      save(); renderBoard();
      const label = C.COLUMNS.find((c) => c.id === toColumn).label;
      toast('"' + task.title + '" pindah ke ' + label + '.');
    } catch (err) {
      toast(err.message, true);
      renderBoard();
    }
  }

  /* ---------- Dialog kartu ---------- */
  const field = (id) => document.getElementById(id);
  function openDialog(taskId, presetColumn) {
    const task = taskId ? state.tasks.find((t) => t.id === taskId) : null;
    document.getElementById('dialog-title').textContent = task ? 'Ubah kartu' : 'Kartu baru';
    field('field-id').value = task ? task.id : '';
    field('field-title').value = task ? task.title : '';
    field('field-description').value = task ? task.description : '';
    field('field-column').value = task ? task.column : (presetColumn || 'backlog');
    field('field-priority').value = task ? task.priority : 'sedang';
    field('field-assignee').value = task ? task.assignee : '';
    field('field-estimate').value = task && task.estimate != null ? task.estimate : '';
    field('field-due').value = task && task.due ? task.due.slice(0, 10) : '';
    field('field-tags').value = task ? (task.tags || []).join(', ') : '';
    const blockedSelect = field('field-blocked-by');
    blockedSelect.innerHTML = state.tasks
      .filter((t) => !task || t.id !== task.id)
      .map((t) => '<option value="' + t.id + '"' +
        (task && (task.blockedBy || []).includes(t.id) ? ' selected' : '') + '>' +
        esc(t.title) + ' (' + t.column + ')</option>').join('');
    document.getElementById('btn-delete').hidden = !task;
    field('form-error').textContent = '';
    els.dialog.showModal();
    field('field-title').focus();
  }

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = field('field-id').value;
    const blockedBy = [...field('field-blocked-by').selectedOptions].map((o) => o.value);
    const input = {
      title: field('field-title').value,
      description: field('field-description').value,
      column: field('field-column').value,
      priority: field('field-priority').value,
      assignee: field('field-assignee').value,
      estimate: field('field-estimate').value,
      due: field('field-due').value || null,
      tags: field('field-tags').value,
      blockedBy,
    };
    try {
      if (id && C.wouldCycle(state.tasks, id, blockedBy)) {
        throw new Error('Dependensi itu membentuk siklus — kartu tidak bisa saling menunggu.');
      }
      if (id) {
        const existing = state.tasks.find((t) => t.id === id);
        if (input.column !== existing.column) {
          const check = C.canMove(state.tasks, id, input.column, state.limits);
          if (!check.ok) throw new Error(check.reason);
        }
        state.tasks = state.tasks.map((t) => (t.id === id ? C.updateTask(t, input) : t));
        toast('Kartu diperbarui.');
      } else {
        const task = C.createTask(input);
        if (input.column !== 'backlog') {
          const check = C.canMove([...state.tasks, Object.assign({}, task, { column: 'backlog' })],
                                  task.id, input.column, state.limits);
          if (!check.ok) throw new Error(check.reason);
        }
        if (C.wouldCycle([...state.tasks, task], task.id, blockedBy)) {
          throw new Error('Dependensi itu membentuk siklus.');
        }
        state.tasks = [...state.tasks, task];
        toast('Kartu "' + task.title + '" ditambahkan.');
      }
      save(); refreshFilterOptions(); renderBoard();
      els.dialog.close();
    } catch (err) {
      field('form-error').textContent = err.message;
    }
  });
  document.getElementById('btn-cancel').addEventListener('click', () => els.dialog.close());
  document.getElementById('btn-delete').addEventListener('click', () => {
    const id = field('field-id').value;
    const task = state.tasks.find((t) => t.id === id);
    if (!task || !confirm('Hapus kartu "' + task.title + '"?')) return;
    state.tasks = state.tasks
      .filter((t) => t.id !== id)
      .map((t) => Object.assign({}, t, { blockedBy: (t.blockedBy || []).filter((b) => b !== id) }));
    save(); refreshFilterOptions(); renderBoard();
    els.dialog.close();
    toast('Kartu dihapus.');
  });
  document.getElementById('btn-add').addEventListener('click', () => openDialog(null));

  /* ---------- Analitik ---------- */
  function metricCard(value, label, sub) {
    return '<div class="metric"><div class="value">' + esc(value) + '</div>' +
      '<div class="label">' + esc(label) + '</div>' +
      (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
  }
  function renderAnalytics(now) {
    const m = C.boardMetrics(state.tasks, now, state.limits);
    document.getElementById('metric-cards').innerHTML = [
      metricCard(m.done + ' / ' + m.total, 'Kartu selesai', String(m.completionRate).replace('.', ',') + '% tuntas · ' +
        m.pointsDone + ' dari ' + (m.pointsDone + m.pointsOpen) + ' poin'),
      metricCard(fmtDays(m.avgCycleDays), 'Rata-rata cycle time', 'P85: ' + fmtDays(m.p85CycleDays) +
        ' (85% kartu selesai ≤ itu)'),
      metricCard(fmtDays(m.avgLeadDays), 'Rata-rata lead time', 'Dari kartu dibuat sampai selesai'),
      metricCard(String(m.throughputPerDay).replace('.', ','), 'Throughput / hari',
        'Rata-rata 14 hari terakhir'),
      metricCard(m.forecastDays == null ? '—' : fmtDays(m.forecastDays),
        'Ramalan sisa pekerjaan habis',
        m.forecastDays == null ? 'Belum ada kartu selesai untuk diramal'
          : m.open + ' kartu terbuka ÷ throughput harian'),
      metricCard(String(m.blocked.length + m.overdue.length), 'Kartu bermasalah',
        m.blocked.length + ' terblokir · ' + m.overdue.length + ' lewat tenggat'),
    ].join('');

    window.AlurKuCharts.barChart(document.getElementById('chart-throughput'),
      m.throughput14.map((b) => ({ label: b.date, value: b.count })),
      { emptyText: 'Belum ada kartu yang selesai dalam 14 hari terakhir.' });
    document.getElementById('throughput-note').textContent =
      'Total ' + m.throughput14.reduce((s, b) => s + b.count, 0) +
      ' kartu selesai dalam 14 hari. Throughput stabil lebih sehat daripada lonjakan sesekali.';

    const colors = { backlog: '#5b6b8c', doing: '#4f8cff', review: '#f5b544', done: '#22c58b' };
    window.AlurKuCharts.barChart(document.getElementById('chart-columns'),
      m.wip.map((s) => ({ label: s.label, value: s.count, color: colors[s.column], color2: colors[s.column] })),
      {});
    document.getElementById('columns-note').textContent =
      'Kolom tengah yang menumpuk menandakan bottleneck — batasi WIP dan selesaikan yang berjalan dulu.';

    const list = (id, items, emptyText) => {
      document.getElementById(id).innerHTML = items.length ? items.join('')
        : '<li><span class="muted">' + emptyText + '</span></li>';
    };
    list('aging-list', m.aging.map((t) =>
      '<li><span>' + esc(t.title) + ' <span class="muted">(' + t.column + ')</span></span>' +
      '<span class="num">' + fmtDays(t.days) + '</span></li>'),
      'Tidak ada kartu yang sedang berjalan.');
    list('risk-list', [
      ...m.blocked.map((t) => '<li><span>🚧 ' + esc(t.title) + '</span><span class="num">menunggu: ' +
        esc(t.blockers.join(', ')) + '</span></li>'),
      ...m.overdue.map((t) => '<li><span>🗓 ' + esc(t.title) + '</span><span class="num">' +
        esc(t.assignee) + ' · tenggat ' + fmtDate(t.due) + '</span></li>'),
    ], 'Aman — tidak ada yang terblokir atau lewat tenggat. 🎉');
    const maxLoad = Math.max(1, ...m.byAssignee.map((a) => a.count));
    list('assignee-list', m.byAssignee.map((a) =>
      '<li class="bar-row"><span>' + esc(a.name) + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="display:block;width:' +
      Math.round((a.count / maxLoad) * 100) + '%"></span></span>' +
      '<span class="num">' + a.count + ' kartu</span></li>'),
      'Semua pekerjaan sudah selesai.');
    list('next-list', m.nextUp.map((t, i) =>
      '<li><span>' + (i + 1) + '. ' + esc(t.title) + '</span>' +
      '<span class="num">skor ' + String(t.score).replace('.', ',') + '</span></li>'),
      'Backlog kosong atau semua terblokir.');
  }
  document.getElementById('btn-analytics').addEventListener('click', () => {
    els.analytics.hidden = !els.analytics.hidden;
    if (!els.analytics.hidden) {
      renderAnalytics(Date.now());
      els.analytics.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  /* ---------- Impor / ekspor / reset ---------- */
  function download(filename, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }
  document.getElementById('btn-export-json').addEventListener('click', () => {
    download('alurku-papan.json', C.exportBoard(state.tasks, state.limits), 'application/json');
    toast('Papan diekspor ke JSON.');
  });
  document.getElementById('btn-export-csv').addEventListener('click', () => {
    download('alurku-kartu.csv', C.tasksToCsv(state.tasks), 'text/csv');
    toast('Daftar kartu diekspor ke CSV.');
  });
  document.getElementById('input-import').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const imported = C.importBoard(text);
        if (!confirm('Impor ' + imported.tasks.length + ' kartu? Papan saat ini akan diganti.')) return;
        state = imported;
        save(); refreshFilterOptions(); renderBoard();
        toast('Impor berhasil: ' + imported.tasks.length + ' kartu.');
      } catch (err) { toast('Impor gagal: ' + err.message, true); }
      e.target.value = '';
    });
  });
  document.getElementById('btn-reset').addEventListener('click', () => {
    if (!confirm('Ganti papan dengan data contoh? Data saat ini hilang (ekspor dulu bila perlu).')) return;
    state = C.seedBoard();
    save(); refreshFilterOptions(); renderBoard();
    toast('Data contoh dimuat ulang.');
  });

  [els.query, els.assignee, els.priority, els.tag, els.sort, els.onlyBlocked, els.onlyOverdue]
    .forEach((el) => el.addEventListener('input', renderBoard));

  refreshFilterOptions();
  renderBoard();
})();
