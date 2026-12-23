/* TidurKu core — logika murni analitik tidur (tanpa DOM).
   Dipakai browser (window.TidurCore) dan Node (module.exports) untuk unit test. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TidurCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 1440;

  /* ---------- waktu ---------- */
  function parseTime(s) {
    if (typeof s !== 'string') return null;
    const m = s.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }
  function fmtTime(min) {
    const t = ((Math.round(min) % DAY) + DAY) % DAY;
    return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  }
  function fmtDuration(min) {
    if (min == null || !isFinite(min)) return '—';
    const sign = min < 0 ? '-' : '';
    const a = Math.abs(Math.round(min));
    const h = Math.floor(a / 60), m = a % 60;
    if (h === 0) return sign + m + ' mnt';
    return sign + h + ' jam' + (m ? ' ' + m + ' mnt' : '');
  }
  /* selisih melingkar terpendek a-b dalam menit, rentang (-720, 720] */
  function circDiff(a, b) {
    let d = ((a - b) % DAY + DAY) % DAY;
    if (d > DAY / 2) d -= DAY;
    return d;
  }
  /* rata-rata melingkar jam dinding (23:50 & 00:10 -> 00:00, bukan 12:00) */
  function circularMean(minutes) {
    if (!minutes.length) return null;
    let x = 0, y = 0;
    for (const m of minutes) {
      const a = (m / DAY) * 2 * Math.PI;
      x += Math.cos(a); y += Math.sin(a);
    }
    if (Math.abs(x) < 1e-12 && Math.abs(y) < 1e-12) return null;
    let ang = Math.atan2(y, x);
    if (ang < 0) ang += 2 * Math.PI;
    return (ang / (2 * Math.PI)) * DAY;
  }
  /* simpangan baku melingkar dalam menit (dari panjang resultan R) */
  function circularStd(minutes) {
    if (minutes.length < 2) return 0;
    let x = 0, y = 0;
    for (const m of minutes) {
      const a = (m / DAY) * 2 * Math.PI;
      x += Math.cos(a); y += Math.sin(a);
    }
    const R = Math.hypot(x, y) / minutes.length;
    if (R >= 1) return 0;
    if (R <= 0) return DAY / 2;
    return Math.sqrt(-2 * Math.log(R)) / (2 * Math.PI) * DAY;
  }

  /* ---------- kebutuhan tidur per usia (menit) ---------- */
  function sleepNeedForAge(age) {
    if (age == null || !isFinite(age) || age < 0) return 480;
    if (age < 1) return 14 * 60;
    if (age < 3) return 12 * 60;
    if (age < 6) return 11 * 60;
    if (age < 13) return 10 * 60;
    if (age < 18) return 9 * 60;
    if (age < 65) return 8 * 60;
    return 7.5 * 60;
  }

  /* ---------- sesi ----------
     {id, date:'YYYY-MM-DD' (tanggal bangun), bed:'HH:MM', wake:'HH:MM',
      latency: menit sampai tertidur, awakenings: jumlah terbangun,
      quality: 1..5, nap: menit tidur siang, caffeine: bool, screen: bool, note} */
  function timeInBed(s) {
    const bed = parseTime(s.bed), wake = parseTime(s.wake);
    if (bed == null || wake == null) return null;
    let d = wake - bed;
    if (d <= 0) d += DAY;
    return d;
  }
  function sleepMinutes(s) {
    const tib = timeInBed(s);
    if (tib == null) return null;
    return Math.max(0, tib - (Number(s.latency) || 0));
  }
  function totalSleep(s) { // malam + tidur siang
    const m = sleepMinutes(s);
    return m == null ? null : m + (Number(s.nap) || 0);
  }
  function efficiency(s) {
    const tib = timeInBed(s);
    if (!tib) return null;
    return sleepMinutes(s) / tib;
  }
  function midpoint(s) {
    const bed = parseTime(s.bed), tib = timeInBed(s);
    if (bed == null || tib == null) return null;
    return (bed + tib / 2) % DAY;
  }
  function validateSession(s) {
    const errs = [];
    if (!s || typeof s !== 'object') return ['data kosong'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date || '')) errs.push('tanggal harus YYYY-MM-DD');
    else if (isNaN(Date.parse(s.date + 'T12:00:00'))) errs.push('tanggal tidak valid');
    if (parseTime(s.bed) == null) errs.push('jam tidur harus HH:MM');
    if (parseTime(s.wake) == null) errs.push('jam bangun harus HH:MM');
    const tib = timeInBed(s);
    if (tib != null && (tib < 60 || tib > 16 * 60)) errs.push('durasi di kasur harus 1–16 jam');
    const lat = Number(s.latency) || 0;
    if (lat < 0 || lat > 240) errs.push('latensi 0–240 menit');
    if (tib != null && lat >= tib) errs.push('latensi harus lebih kecil dari durasi di kasur');
    const q = Number(s.quality);
    if (!(q >= 1 && q <= 5)) errs.push('kualitas 1–5');
    const nap = Number(s.nap) || 0;
    if (nap < 0 || nap > 480) errs.push('tidur siang 0–480 menit');
    const aw = Number(s.awakenings) || 0;
    if (aw < 0 || aw > 30) errs.push('terbangun 0–30 kali');
    return errs;
  }
  function normalizeSession(s, id) {
    return {
      id: s.id || id || ('s' + Math.random().toString(36).slice(2, 9)),
      date: s.date, bed: fmtTime(parseTime(s.bed)), wake: fmtTime(parseTime(s.wake)),
      latency: Math.round(Number(s.latency) || 0),
      awakenings: Math.round(Number(s.awakenings) || 0),
      quality: Math.round(Number(s.quality) || 3),
      nap: Math.round(Number(s.nap) || 0),
      caffeine: !!s.caffeine, screen: !!s.screen,
      note: String(s.note || '').slice(0, 200),
    };
  }
  const byDate = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
  function isWeekend(dateStr) {
    const d = new Date(dateStr + 'T12:00:00').getDay();
    return d === 0 || d === 6;
  }

  /* ---------- statistik ---------- */
  const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  function std(xs) {
    if (xs.length < 2) return 0;
    const m = avg(xs);
    return Math.sqrt(avg(xs.map(x => (x - m) ** 2)));
  }
  function pearson(xs, ys) {
    if (xs.length < 4 || xs.length !== ys.length) return null;
    const mx = avg(xs), my = avg(ys);
    let num = 0, dx = 0, dy = 0;
    xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); dx += (x - mx) ** 2; dy += (ys[i] - my) ** 2; });
    if (!dx || !dy) return null;
    return num / Math.sqrt(dx * dy);
  }
  /* regresi linear y terhadap indeks hari; slope menit/hari */
  function trendPerWeek(sessions) {
    const s = [...sessions].sort(byDate);
    if (s.length < 3) return null;
    const t0 = Date.parse(s[0].date + 'T12:00:00');
    const xs = s.map(v => (Date.parse(v.date + 'T12:00:00') - t0) / 86400000);
    const ys = s.map(totalSleep);
    const mx = avg(xs), my = avg(ys);
    let num = 0, den = 0;
    xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
    return den ? (num / den) * 7 : null;
  }

  /* Utang tidur 14 hari terakhir: defisit menumpuk penuh, surplus hanya
     membayar separuh (tidur balas dendam tidak 1:1), tidak pernah negatif. */
  function sleepDebt(sessions, need, days) {
    const win = days || 14;
    const s = [...sessions].sort(byDate).slice(-win);
    let debt = 0, deficitDays = 0;
    for (const v of s) {
      const diff = totalSleep(v) - need;
      if (diff < 0) { debt += -diff; deficitDays++; }
      else debt = Math.max(0, debt - diff * 0.5);
    }
    return {
      debt: Math.round(debt), days: s.length, deficitDays,
      recoveryNights: debt > 0 ? Math.ceil(debt / 60) : 0, // +1 jam/malam
    };
  }

  /* Skor keteraturan 0–100: penalti simpangan titik tengah & durasi.
     Titik tengah bergeser 60 mnt ≈ skor 50 (kalibrasi kasar SRI). */
  function regularityScore(sessions) {
    if (sessions.length < 2) return null;
    const midStd = circularStd(sessions.map(midpoint));
    const durStd = std(sessions.map(totalSleep));
    const score = 100 - midStd * 0.7 - durStd * 0.3;
    return { score: Math.max(0, Math.min(100, Math.round(score))), midStd: Math.round(midStd), durStd: Math.round(durStd) };
  }

  /* Social jetlag: selisih titik tengah akhir pekan vs hari kerja */
  function socialJetlag(sessions) {
    const wd = sessions.filter(s => !isWeekend(s.date)).map(midpoint);
    const we = sessions.filter(s => isWeekend(s.date)).map(midpoint);
    if (wd.length < 2 || we.length < 1) return null;
    const a = circularMean(wd), b = circularMean(we);
    return { minutes: Math.round(circDiff(b, a)), weekdayMid: a, weekendMid: b };
  }

  function chronotype(sessions) {
    if (!sessions.length) return null;
    const mid = circularMean(sessions.map(midpoint));
    // geser ke skala "jam sejak tengah hari" supaya perbandingan linear aman
    const shifted = (mid + DAY / 2) % DAY; // tengah malam -> 720
    let label;
    if (shifted < 660) label = 'Sangat pagi (lark)';
    else if (shifted < 780) label = 'Pagi';
    else if (shifted < 930) label = 'Tengah';
    else if (shifted < 1050) label = 'Malam (owl)';
    else label = 'Sangat malam (owl)';
    return { midpoint: mid, label };
  }

  function streak(sessions, need) {
    const s = [...sessions].sort(byDate);
    let cur = 0, best = 0;
    for (const v of s) {
      cur = totalSleep(v) >= need ? cur + 1 : 0;
      best = Math.max(best, cur);
    }
    return { current: cur, best };
  }

  function summarize(sessions, need) {
    const s = [...sessions].sort(byDate);
    if (!s.length) return null;
    const totals = s.map(totalSleep);
    const reg = regularityScore(s);
    const avgEff = avg(s.map(efficiency));
    const avgQ = avg(s.map(v => v.quality));
    const durScore = Math.max(0, Math.min(100, (avg(totals) / need) * 100));
    const overall = Math.round(
      durScore * 0.4 + (reg ? reg.score : 70) * 0.25 +
      avgEff * 100 * 0.2 + (avgQ / 5) * 100 * 0.15);
    return {
      count: s.length,
      avgSleep: Math.round(avg(totals)),
      avgNight: Math.round(avg(s.map(sleepMinutes))),
      minSleep: Math.min(...totals), maxSleep: Math.max(...totals),
      avgEfficiency: avgEff, avgQuality: avgQ,
      avgBed: circularMean(s.map(v => parseTime(v.bed))),
      avgWake: circularMean(s.map(v => parseTime(v.wake))),
      pctEnough: Math.round(100 * totals.filter(t => t >= need).length / s.length),
      debt: sleepDebt(s, need),
      regularity: reg,
      jetlag: socialJetlag(s),
      chronotype: chronotype(s),
      streak: streak(s, need),
      trendPerWeek: trendPerWeek(s),
      overall,
    };
  }

  /* deret N hari terakhir (termasuk hari kosong = null) untuk grafik */
  function dailySeries(sessions, days, endDateStr) {
    const map = new Map(sessions.map(s => [s.date, s]));
    const end = endDateStr ? new Date(endDateStr + 'T12:00:00') : new Date();
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(end); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const s = map.get(key);
      out.push({ date: key, weekend: isWeekend(key), session: s || null,
                 total: s ? totalSleep(s) : null, quality: s ? s.quality : null });
    }
    return out;
  }

  /* ---------- perencana siklus 90 menit ---------- */
  function bedtimesForWake(wakeStr, latency) {
    const wake = parseTime(wakeStr);
    if (wake == null) return [];
    const lat = Number(latency) || 0;
    return [6, 5, 4, 3].map(cycles => ({
      cycles, sleep: cycles * 90,
      bed: fmtTime(wake - cycles * 90 - lat),
    }));
  }
  function wakeTimesForBed(bedStr, latency) {
    const bed = parseTime(bedStr);
    if (bed == null) return [];
    const lat = Number(latency) || 0;
    return [3, 4, 5, 6].map(cycles => ({
      cycles, sleep: cycles * 90,
      wake: fmtTime(bed + lat + cycles * 90),
    }));
  }
  /* saran jam tidur malam ini: kejar kebutuhan + cicil utang maks 60 mnt,
     jaga titik tengah dekat rata-rata (keteraturan > balas dendam) */
  function tonightPlan(sessions, need, wakeStr) {
    const wake = parseTime(wakeStr);
    if (wake == null) return null;
    const debt = sleepDebt(sessions, need).debt;
    const extra = Math.min(60, debt);
    const target = need + extra;
    const cycles = Math.max(3, Math.round(target / 90));
    const lat = sessions.length ? Math.round(avg(sessions.map(s => s.latency))) : 15;
    return {
      target, extra, debt, cycles, latency: lat,
      bed: fmtTime(wake - cycles * 90 - lat),
      plannedSleep: cycles * 90,
    };
  }

  /* ---------- insight otomatis ---------- */
  function insights(sessions, need) {
    const out = [];
    const s = [...sessions].sort(byDate);
    if (s.length < 3) return ['Catat minimal 3 malam untuk insight otomatis.'];
    const sum = summarize(s, need);
    if (sum.debt.debt >= 300) out.push(`Utang tidur ${fmtDuration(sum.debt.debt)} dalam ${sum.debt.days} hari terakhir — cicil +1 jam selama ±${sum.debt.recoveryNights} malam, jangan balas dendam sekaligus.`);
    else if (sum.debt.debt === 0) out.push('Utang tidur nol — kebutuhan tidurmu tercukupi dua minggu terakhir. Pertahankan!');
    if (sum.jetlag && Math.abs(sum.jetlag.minutes) >= 60)
      out.push(`Social jetlag ${fmtDuration(Math.abs(sum.jetlag.minutes))}: titik tengah tidur akhir pekan bergeser jauh dari hari kerja. Geser bertahap 15 menit/hari.`);
    if (sum.regularity && sum.regularity.score < 60)
      out.push(`Keteraturan rendah (skor ${sum.regularity.score}, titik tengah bergeser ±${sum.regularity.midStd} menit). Jam bangun tetap adalah jangkar paling efektif.`);
    const caf = s.filter(v => v.caffeine), noCaf = s.filter(v => !v.caffeine);
    if (caf.length >= 3 && noCaf.length >= 3) {
      const dLat = avg(caf.map(v => v.latency)) - avg(noCaf.map(v => v.latency));
      if (Math.abs(dLat) >= 8) out.push(`Di hari berkafein sore/malam, kamu butuh ${fmtDuration(Math.abs(dLat))} ${dLat > 0 ? 'lebih lama' : 'lebih cepat'} untuk tertidur.`);
    }
    const scr = s.filter(v => v.screen), noScr = s.filter(v => !v.screen);
    if (scr.length >= 3 && noScr.length >= 3) {
      const dQ = avg(noScr.map(v => v.quality)) - avg(scr.map(v => v.quality));
      if (dQ >= 0.4) out.push(`Kualitas tidur tanpa layar sebelum tidur lebih tinggi ${dQ.toFixed(1)} poin (skala 5).`);
    }
    const r = pearson(s.map(v => v.latency), s.map(v => v.quality));
    if (r != null && r <= -0.4) out.push(`Makin lama susah tertidur, makin rendah kualitas (korelasi ${r.toFixed(2)}). Ritual wind-down 30 menit bisa membantu.`);
    if (sum.trendPerWeek != null && Math.abs(sum.trendPerWeek) >= 30)
      out.push(`Tren durasi ${sum.trendPerWeek > 0 ? 'naik' : 'turun'} ±${fmtDuration(Math.abs(sum.trendPerWeek))} per minggu.`);
    if (sum.avgEfficiency < 0.85) out.push(`Efisiensi tidur ${(sum.avgEfficiency * 100).toFixed(0)}% (ideal ≥85%) — kurangi waktu melek di kasur, bangun di jam yang sama.`);
    if (!out.length) out.push('Pola tidurmu terlihat stabil. Jaga jam bangun tetap, termasuk akhir pekan.');
    return out;
  }

  /* ---------- impor / ekspor ---------- */
  const CSV_HEAD = 'date,bed,wake,latency,awakenings,quality,nap,caffeine,screen,note';
  function toCSV(sessions) {
    const esc = v => /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    const rows = [...sessions].sort(byDate).map(s =>
      [s.date, s.bed, s.wake, s.latency, s.awakenings, s.quality, s.nap,
       s.caffeine ? 1 : 0, s.screen ? 1 : 0, esc(s.note || '')].join(','));
    return CSV_HEAD + '\n' + rows.join('\n') + '\n';
  }
  function parseCSV(text) {
    const lines = String(text).trim().split(/\r?\n/);
    if (lines.length < 2) return { sessions: [], errors: ['CSV kosong'] };
    const head = lines[0].split(',').map(h => h.trim());
    const idx = {}; head.forEach((h, i) => idx[h] = i);
    for (const col of ['date', 'bed', 'wake']) if (!(col in idx)) return { sessions: [], errors: ['kolom wajib hilang: ' + col] };
    const sessions = [], errors = [];
    lines.slice(1).forEach((line, n) => {
      if (!line.trim()) return;
      const cells = [];
      let cur = '', inQ = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inQ) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
        else if (c === '"') inQ = true;
        else if (c === ',') { cells.push(cur); cur = ''; }
        else cur += c;
      }
      cells.push(cur);
      const get = k => (idx[k] != null ? (cells[idx[k]] || '').trim() : '');
      const raw = {
        date: get('date'), bed: get('bed'), wake: get('wake'),
        latency: Number(get('latency')) || 0, awakenings: Number(get('awakenings')) || 0,
        quality: Number(get('quality')) || 3, nap: Number(get('nap')) || 0,
        caffeine: /^(1|true|ya)$/i.test(get('caffeine')),
        screen: /^(1|true|ya)$/i.test(get('screen')),
        note: get('note'),
      };
      const errs = validateSession(raw);
      if (errs.length) errors.push(`baris ${n + 2}: ${errs.join('; ')}`);
      else sessions.push(normalizeSession(raw));
    });
    return { sessions, errors };
  }
  function parseImportJSON(text) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return { sessions: [], errors: ['JSON tidak valid'] }; }
    const arr = Array.isArray(data) ? data : data.sessions;
    if (!Array.isArray(arr)) return { sessions: [], errors: ['format harus array atau {sessions:[...]}'] };
    const sessions = [], errors = [];
    arr.forEach((raw, i) => {
      const errs = validateSession(raw);
      if (errs.length) errors.push(`item ${i + 1}: ${errs.join('; ')}`);
      else sessions.push(normalizeSession(raw));
    });
    return { sessions, errors };
  }

  /* ---------- data contoh deterministik (28 hari) ---------- */
  function sampleData(endDateStr) {
    let seed = 20261223;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const end = endDateStr ? new Date(endDateStr + 'T12:00:00') : new Date();
    const out = [];
    for (let i = 27; i >= 0; i--) {
      const d = new Date(end); d.setDate(d.getDate() - i);
      const date = d.toISOString().slice(0, 10);
      const we = isWeekend(date);
      const bedBase = we ? 24 * 60 + 40 : 23 * 60 + 20; // 00:40 vs 23:20
      const bed = bedBase + Math.round((rnd() - 0.5) * 70);
      const dur = (we ? 500 : 445) + Math.round((rnd() - 0.5) * 90);
      const wake = bed + dur;
      const caffeine = rnd() < 0.35, screen = rnd() < 0.55;
      const latency = Math.max(3, Math.round(12 + (caffeine ? 16 : 0) + rnd() * 18));
      const quality = Math.max(1, Math.min(5, Math.round(
        2 + (dur - 380) / 90 - (screen ? 0.6 : 0) - latency / 45 + rnd() * 0.8)));
      out.push(normalizeSession({
        id: 'contoh-' + date, date, bed: fmtTime(bed), wake: fmtTime(wake),
        latency, awakenings: Math.floor(rnd() * 3), quality,
        nap: rnd() < 0.25 ? 20 + Math.floor(rnd() * 40) : 0,
        caffeine, screen, note: '',
      }));
    }
    return out;
  }

  return {
    parseTime, fmtTime, fmtDuration, circDiff, circularMean, circularStd,
    sleepNeedForAge, timeInBed, sleepMinutes, totalSleep, efficiency, midpoint,
    validateSession, normalizeSession, isWeekend, avg, std, pearson,
    trendPerWeek, sleepDebt, regularityScore, socialJetlag, chronotype,
    streak, summarize, dailySeries, bedtimesForWake, wakeTimesForBed,
    tonightPlan, insights, toCSV, parseCSV, parseImportJSON, sampleData, byDate,
  };
});
