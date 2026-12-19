/* JadwalKu grid — render jadwal mingguan (Senin–Sabtu, 06.00–21.00)
   sebagai blok absolut per hari, lengkap dengan penanda jeda kosong. */
(function (root) {
  'use strict';
  const C = root.JadwalCore;
  const START_HOUR = 6, END_HOUR = 21, HOUR_PX = 52;
  const PALETTE = ['#7dd3fc', '#a5b4fc', '#6ee7b7', '#fcd34d', '#f9a8d4',
                   '#fdba74', '#5eead4', '#c4b5fd', '#fca5a5', '#bef264',
                   '#93c5fd', '#fde68a'];

  function colorFor(courseId, courses) {
    const idx = courses.findIndex((c) => c.id === courseId);
    return PALETTE[Math.abs(idx) % PALETTE.length];
  }
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[ch]));
  }
  function topPx(min) { return (min - START_HOUR * 60) / 60 * HOUR_PX; }

  function renderWeekGrid(container, courses, selection) {
    const meets = C.selectedMeetings(courses, selection);
    const byDay = C.DAYS.map(() => []);
    for (const x of meets) byDay[x.meeting.day].push(x);
    const height = (END_HOUR - START_HOUR) * HOUR_PX;
    const todayIdx = (new Date().getDay() + 6) % 7; // Senin=0

    let html = '<div class="week-grid">';
    html += '<div class="week-head"><div></div>' + C.DAYS.map((d, i) =>
      '<div class="' + (i === todayIdx ? 'today' : '') + '">' + d +
      (i === todayIdx ? ' •' : '') + '</div>').join('') + '</div>';
    html += '<div class="week-body" style="height:' + height + 'px">';

    // Kolom label jam
    html += '<div style="position:relative">';
    for (let h = START_HOUR; h <= END_HOUR; h++)
      html += '<div class="hour-label" style="position:absolute;top:' +
              topPx(h * 60) + 'px;right:0">' +
              String(h).padStart(2, '0') + '.00</div>';
    html += '</div>';

    byDay.forEach((list) => {
      html += '<div class="day-col">';
      for (let h = START_HOUR; h < END_HOUR; h++)
        html += '<div class="hour-line" style="position:absolute;top:' +
                topPx(h * 60) + 'px;left:0;right:0"></div>';
      list.sort((a, b) => a.startMin - b.startMin);
      list.forEach((x, i) => {
        // Penanda jeda kosong >= 50 menit antar kelas berurutan.
        if (i > 0) {
          const gapStart = list[i - 1].endMin, gapEnd = x.startMin;
          if (gapEnd - gapStart >= 50)
            html += '<div class="gap-block" style="top:' + topPx(gapStart) +
                    'px;height:' + (topPx(gapEnd) - topPx(gapStart)) +
                    'px">jeda ' + C.fmtDuration(gapEnd - gapStart) + '</div>';
        }
        const top = Math.max(0, topPx(x.startMin));
        const hgt = Math.max(26, topPx(x.endMin) - topPx(x.startMin));
        html += '<div class="class-block" style="top:' + top + 'px;height:' +
                hgt + 'px;background:' + colorFor(x.course.id, courses) +
                '" title="' + esc(x.course.name) + ' — Kelas ' +
                esc(x.section.label) + (x.section.lecturer ? ' • ' + esc(x.section.lecturer) : '') + '">' +
                '<div class="t">' + esc(x.course.code) + ' · ' + esc(x.section.label) + '</div>' +
                '<div>' + esc(x.course.name) + '</div>' +
                '<div class="sub">' + x.meeting.start + '–' + x.meeting.end +
                (x.meeting.room ? ' · ' + esc(x.meeting.room) : '') + '</div></div>';
      });
      html += '</div>';
    });
    html += '</div></div>';
    container.innerHTML = html;
  }

  function renderStats(container, courses, selection) {
    const a = C.analyzeSelection(courses, selection);
    const conflicts = C.selectionConflicts(courses, selection).length;
    const cards = [
      [a.sks + ' SKS', 'total terambil'],
      [a.courseCount, 'mata kuliah'],
      [a.daysUsed + ' hari', 'kuliah / minggu'],
      [C.fmtDuration(a.classMinutes), 'jam kelas'],
      [C.fmtDuration(a.gapMinutes), 'jeda kosong'],
      [conflicts === 0 ? '0 ✓' : conflicts + ' ⚠', 'bentrok'],
    ];
    container.innerHTML = cards.map(([v, k]) =>
      '<div class="stat"><div class="v">' + esc(v) + '</div>' +
      '<div class="k">' + esc(k) + '</div></div>').join('');
    return a;
  }

  function renderDayLoad(container, analysis) {
    const max = Math.max(1, ...analysis.perDay.map((d) => d.classMinutes));
    container.innerHTML = '<h3>Beban per hari</h3>' + analysis.perDay.map((d) => {
      const pct = Math.round(d.classMinutes / max * 100);
      const info = d.count
        ? d.count + ' kelas · ' + C.fmtDuration(d.classMinutes) + ' · ' +
          C.minToTime(d.first) + '–' + C.minToTime(d.last)
        : 'kosong 🎉';
      return '<div class="load-row"><span>' + C.DAYS[d.day] + '</span>' +
        '<div class="load-bar"><div class="load-fill" style="width:' + pct +
        '%"></div></div><span class="muted">' + info + '</span></div>';
    }).join('');
  }

  root.JadwalGrid = { renderWeekGrid, renderStats, renderDayLoad, colorFor, esc };
})(typeof self !== 'undefined' ? self : this);
