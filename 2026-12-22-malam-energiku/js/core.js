/*
 * EnergiKu — logika inti (murni, tanpa DOM).
 * Dipakai bersama oleh browser (window.EnergiCore) dan unit test Node (require).
 *
 * Model pemakaian satu peralatan:
 *   - daya aktif (W) x jumlah x jam/hari x hari/minggu  -> energi aktif mingguan
 *   - daya standby (W) mengisi sisa jam dalam seminggu (168 jam - jam aktif),
 *     karena alat yang tetap tercolok menyedot daya walau "mati".
 * Tagihan = kWh x tarif, lalu PPJ (%) dari biaya energi, ditambah biaya admin.
 */
(function (global) {
  'use strict';

  var CATEGORIES = [
    'Pendingin', 'Dapur', 'Pencahayaan', 'Hiburan', 'Laundry',
    'Air & Pompa', 'Kerja & Komputer', 'Lainnya'
  ];

  /* Tarif dasar listrik rumah tangga (perkiraan umum, bisa diubah pengguna).
   * Nilai riil mengikuti ketetapan tarif yang berlaku dan golongan pelanggan. */
  var PLANS = [
    { id: 'r1-450-subsidi', label: 'R-1 450 VA (subsidi)', va: 450, rate: 415 },
    { id: 'r1-900-subsidi', label: 'R-1 900 VA (subsidi)', va: 900, rate: 605 },
    { id: 'r1-900-rtm', label: 'R-1 900 VA (non-subsidi/RTM)', va: 900, rate: 1352 },
    { id: 'r1-1300', label: 'R-1 1.300 VA', va: 1300, rate: 1444.7 },
    { id: 'r1-2200', label: 'R-1 2.200 VA', va: 2200, rate: 1444.7 },
    { id: 'r2-3500', label: 'R-2 3.500–5.500 VA', va: 3500, rate: 1699.53 },
    { id: 'r3-6600', label: 'R-3 ≥6.600 VA', va: 6600, rate: 1699.53 }
  ];

  var CO2_KG_PER_KWH = 0.85;   // perkiraan faktor emisi grid Indonesia
  var POWER_FACTOR = 0.9;      // VA -> Watt pakai maksimum perkiraan
  var DEFAULT_SETTINGS = {
    planId: 'r1-1300', va: 1300, rate: 1444.7,
    ppjPercent: 5, adminFee: 0, daysInMonth: 30, budget: 500000
  };

  function num(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function round2(v) { return Math.round(v * 100) / 100; }

  function planById(id) {
    for (var i = 0; i < PLANS.length; i++) if (PLANS[i].id === id) return PLANS[i];
    return PLANS[3];
  }

  function normalizeSettings(raw) {
    var s = Object.assign({}, DEFAULT_SETTINGS, raw || {});
    var plan = planById(s.planId);
    s.planId = plan.id;
    s.va = clamp(num(s.va, plan.va), 100, 100000);
    s.rate = Math.max(0, num(s.rate, plan.rate));
    s.ppjPercent = clamp(num(s.ppjPercent, 5), 0, 30);
    s.adminFee = Math.max(0, num(s.adminFee, 0));
    s.daysInMonth = clamp(Math.round(num(s.daysInMonth, 30)), 28, 31);
    s.budget = Math.max(0, num(s.budget, 0));
    return s;
  }

  function validateAppliance(a) {
    var errors = [];
    if (!a || typeof a !== 'object') return ['Data peralatan tidak valid.'];
    if (!String(a.name || '').trim()) errors.push('Nama peralatan wajib diisi.');
    if (CATEGORIES.indexOf(a.category) === -1) errors.push('Kategori tidak dikenal.');
    if (!(num(a.qty) >= 1 && num(a.qty) <= 99)) errors.push('Jumlah unit harus 1–99.');
    if (!(num(a.watt) >= 0 && num(a.watt) <= 20000)) errors.push('Daya aktif harus 0–20.000 Watt.');
    if (!(num(a.standbyWatt) >= 0 && num(a.standbyWatt) <= 1000)) errors.push('Daya standby harus 0–1.000 Watt.');
    if (num(a.standbyWatt) > num(a.watt) && num(a.watt) > 0) errors.push('Daya standby tidak masuk akal melebihi daya aktif.');
    if (!(num(a.hoursPerDay) >= 0 && num(a.hoursPerDay) <= 24)) errors.push('Jam pakai per hari harus 0–24.');
    if (!(num(a.daysPerWeek) >= 0 && num(a.daysPerWeek) <= 7)) errors.push('Hari pakai per minggu harus 0–7.');
    if (!(num(a.startHour) >= 0 && num(a.startHour) <= 23)) errors.push('Jam mulai harus 0–23.');
    return errors;
  }

  function normalizeAppliance(a, idFactory) {
    return {
      id: String(a.id || (idFactory ? idFactory() : 'a-' + Math.random().toString(36).slice(2, 9))),
      name: String(a.name || '').trim().slice(0, 60),
      category: CATEGORIES.indexOf(a.category) >= 0 ? a.category : 'Lainnya',
      qty: clamp(Math.round(num(a.qty, 1)), 1, 99),
      watt: clamp(num(a.watt), 0, 20000),
      standbyWatt: clamp(num(a.standbyWatt), 0, 1000),
      hoursPerDay: clamp(num(a.hoursPerDay), 0, 24),
      daysPerWeek: clamp(Math.round(num(a.daysPerWeek, 7)), 0, 7),
      startHour: clamp(Math.round(num(a.startHour, 19)), 0, 23),
      priority: ['penting', 'normal', 'fleksibel'].indexOf(a.priority) >= 0 ? a.priority : 'normal'
    };
  }

  /* Energi harian rata-rata (kWh/hari), dirata-ratakan dari seminggu. */
  function dailyKwh(a) {
    var activeHoursWeek = a.hoursPerDay * a.daysPerWeek;
    var standbyHoursWeek = Math.max(0, 168 - activeHoursWeek);
    var active = a.watt * a.qty * activeHoursWeek;
    var standby = a.standbyWatt * a.qty * standbyHoursWeek;
    return { active: active / 7 / 1000, standby: standby / 7 / 1000, total: (active + standby) / 7 / 1000 };
  }

  function monthlyKwh(a, settings) {
    var d = dailyKwh(a);
    var days = normalizeSettings(settings).daysInMonth;
    return { active: d.active * days, standby: d.standby * days, total: d.total * days };
  }

  /* Biaya energi saja (sebelum PPJ/admin) untuk satu peralatan per bulan. */
  function applianceMonthlyCost(a, settings) {
    var s = normalizeSettings(settings);
    return monthlyKwh(a, s).total * s.rate * (1 + s.ppjPercent / 100);
  }

  function summarize(appliances, settings) {
    var s = normalizeSettings(settings);
    var rows = (appliances || []).map(function (raw) {
      var a = normalizeAppliance(raw);
      var m = monthlyKwh(a, s);
      return {
        appliance: a, kwhMonth: m.total, kwhActive: m.active, kwhStandby: m.standby,
        kwhDay: dailyKwh(a).total,
        costMonth: m.total * s.rate * (1 + s.ppjPercent / 100)
      };
    });
    var kwhMonth = rows.reduce(function (t, r) { return t + r.kwhMonth; }, 0);
    var kwhStandby = rows.reduce(function (t, r) { return t + r.kwhStandby; }, 0);
    var energyCost = kwhMonth * s.rate;
    var ppjCost = energyCost * s.ppjPercent / 100;
    var totalCost = energyCost + ppjCost + s.adminFee;
    rows.forEach(function (r) {
      r.sharePercent = kwhMonth > 0 ? r.kwhMonth / kwhMonth * 100 : 0;
    });
    var byCategory = {};
    rows.forEach(function (r) {
      var c = r.appliance.category;
      if (!byCategory[c]) byCategory[c] = { category: c, kwhMonth: 0, costMonth: 0, count: 0 };
      byCategory[c].kwhMonth += r.kwhMonth;
      byCategory[c].costMonth += r.costMonth;
      byCategory[c].count += r.appliance.qty;
    });
    var categories = Object.keys(byCategory).map(function (k) {
      var c = byCategory[k];
      c.sharePercent = kwhMonth > 0 ? c.kwhMonth / kwhMonth * 100 : 0;
      return c;
    }).sort(function (x, y) { return y.kwhMonth - x.kwhMonth; });

    return {
      settings: s, rows: rows.slice().sort(function (x, y) { return y.costMonth - x.costMonth; }),
      categories: categories,
      kwhDay: kwhMonth / s.daysInMonth, kwhMonth: kwhMonth, kwhYear: kwhMonth * 12,
      kwhStandbyMonth: kwhStandby,
      standbySharePercent: kwhMonth > 0 ? kwhStandby / kwhMonth * 100 : 0,
      energyCost: energyCost, ppjCost: ppjCost, adminFee: s.adminFee, totalCost: totalCost,
      costYear: totalCost * 12,
      co2KgMonth: kwhMonth * CO2_KG_PER_KWH,
      budget: s.budget,
      budgetDiff: s.budget - totalCost,
      budgetUsedPercent: s.budget > 0 ? totalCost / s.budget * 100 : 0,
      unitCount: rows.reduce(function (t, r) { return t + r.appliance.qty; }, 0)
    };
  }

  /*
   * Profil beban 24 jam (Watt rata-rata per jam) pada hari pemakaian.
   * Pemakaian aktif didistribusikan dari startHour selama hoursPerDay
   * (boleh pecahan, boleh melewati tengah malam); sisa jam diisi standby.
   */
  function hourlyProfile(appliances) {
    var profile = new Array(24).fill(0);
    (appliances || []).forEach(function (raw) {
      var a = normalizeAppliance(raw);
      if (a.daysPerWeek === 0) return;
      for (var h = 0; h < 24; h++) {
        var frac = activeFraction(a.startHour, a.hoursPerDay, h);
        profile[h] += a.qty * (a.watt * frac + a.standbyWatt * (1 - frac));
      }
    });
    return profile.map(round2);
  }

  /* Fraksi jam ke-h (interval [h, h+1)) yang tertutup jendela aktif. */
  function activeFraction(startHour, duration, hour) {
    if (duration <= 0) return 0;
    if (duration >= 24) return 1;
    var covered = 0;
    // Jendela bisa melewati tengah malam; periksa salinan di -24, 0, +24.
    [-24, 0, 24].forEach(function (shift) {
      var s = startHour + shift, e = s + duration;
      var overlap = Math.min(e, hour + 1) - Math.max(s, hour);
      if (overlap > 0) covered += overlap;
    });
    return clamp(covered, 0, 1);
  }

  function peakAnalysis(appliances, settings) {
    var s = normalizeSettings(settings);
    var profile = hourlyProfile(appliances);
    var peak = Math.max.apply(null, profile.concat([0]));
    var peakHour = profile.indexOf(peak);
    var capacityWatt = s.va * POWER_FACTOR;
    var utilization = capacityWatt > 0 ? peak / capacityWatt * 100 : 0;
    var status = utilization > 100 ? 'overload' : (utilization > 80 ? 'waspada' : 'aman');
    return {
      profile: profile, peakWatt: round2(peak), peakHour: peakHour,
      capacityWatt: round2(capacityWatt), va: s.va,
      utilizationPercent: round2(utilization),
      headroomWatt: round2(capacityWatt - peak), status: status,
      avgWatt: round2(profile.reduce(function (t, v) { return t + v; }, 0) / 24)
    };
  }

  /* Terapkan perubahan skenario: { idPeralatan: {watt?, hoursPerDay?, standbyWatt?, qty?} } */
  function applyScenario(appliances, changes) {
    return (appliances || []).map(function (raw) {
      var a = normalizeAppliance(raw);
      var c = (changes || {})[a.id];
      if (!c) return a;
      ['watt', 'hoursPerDay', 'standbyWatt', 'qty', 'daysPerWeek'].forEach(function (k) {
        if (c[k] !== undefined && c[k] !== null && c[k] !== '') a[k] = num(c[k], a[k]);
      });
      return normalizeAppliance(a);
    });
  }

  function compareScenario(appliances, changes, settings, investment) {
    var before = summarize(appliances, settings);
    var after = summarize(applyScenario(appliances, changes), settings);
    var savingMonth = before.totalCost - after.totalCost;
    var invest = Math.max(0, num(investment));
    return {
      before: before, after: after,
      savingKwhMonth: round2(before.kwhMonth - after.kwhMonth),
      savingMonth: round2(savingMonth),
      savingYear: round2(savingMonth * 12),
      savingPercent: before.totalCost > 0 ? round2(savingMonth / before.totalCost * 100) : 0,
      co2SavingKgMonth: round2((before.kwhMonth - after.kwhMonth) * CO2_KG_PER_KWH),
      investment: invest,
      paybackMonths: invest > 0 && savingMonth > 0 ? round2(invest / savingMonth) : null
    };
  }

  /*
   * Rencana mencapai anggaran: hasilkan kandidat langkah hemat per peralatan,
   * lalu pilih secara greedy langkah berhemat terbesar (satu langkah per
   * peralatan per putaran, dihitung ulang setelah dipilih) sampai anggaran
   * tercapai atau kandidat habis. Peralatan "penting" hanya ditawari
   * mematikan standby, tidak dikurangi jam pakainya.
   */
  function budgetPlan(appliances, settings) {
    var s = normalizeSettings(settings);
    var current = (appliances || []).map(function (a) { return normalizeAppliance(a); });
    var start = summarize(current, s);
    var steps = [];
    if (s.budget <= 0) return { reached: false, reason: 'Anggaran belum diatur.', steps: steps, start: start, projected: start };
    if (start.totalCost <= s.budget) {
      return { reached: true, reason: 'Sudah di bawah anggaran.', steps: steps, start: start, projected: start };
    }
    var usedKinds = {}; // id -> {kind:true}
    for (var guard = 0; guard < 60; guard++) {
      var now = summarize(current, s);
      if (now.totalCost <= s.budget) break;
      var candidates = [];
      current.forEach(function (a) {
        var used = usedKinds[a.id] || {};
        var options = [];
        if (a.standbyWatt > 0 && !used.standby) {
          options.push({ kind: 'standby', label: 'Matikan standby ' + a.name, change: { standbyWatt: 0 } });
        }
        if (a.priority !== 'penting' && a.hoursPerDay >= 1 && !used.hours25) {
          options.push({
            kind: 'hours25',
            label: 'Kurangi ' + a.name + ' jadi ' + trimNum(a.hoursPerDay * 0.75) + ' jam/hari (−25%)',
            change: { hoursPerDay: round2(a.hoursPerDay * 0.75) }
          });
        }
        if (a.priority === 'fleksibel' && a.hoursPerDay >= 2 && !used.hours50) {
          options.push({
            kind: 'hours50',
            label: 'Kurangi ' + a.name + ' jadi ' + trimNum(a.hoursPerDay * 0.5) + ' jam/hari (−50%)',
            change: { hoursPerDay: round2(a.hoursPerDay * 0.5) }
          });
        }
        if (a.watt >= 50 && !used.efficient) {
          options.push({
            kind: 'efficient',
            label: 'Ganti ' + a.name + ' ke model hemat (' + Math.round(a.watt * 0.7) + ' W, −30%)',
            change: { watt: Math.round(a.watt * 0.7) }
          });
        }
        options.forEach(function (opt) {
          var trial = {};
          trial[a.id] = opt.change;
          var saving = now.totalCost - summarize(applyScenario(current, trial), s).totalCost;
          if (saving > 0) candidates.push({ appliance: a, opt: opt, saving: saving });
        });
      });
      if (!candidates.length) break;
      candidates.sort(function (x, y) { return y.saving - x.saving; });
      var pick = candidates[0];
      var change = {};
      change[pick.appliance.id] = pick.opt.change;
      current = applyScenario(current, change);
      usedKinds[pick.appliance.id] = usedKinds[pick.appliance.id] || {};
      usedKinds[pick.appliance.id][pick.opt.kind] = true;
      steps.push({
        label: pick.opt.label, kind: pick.opt.kind, applianceId: pick.appliance.id,
        savingMonth: round2(pick.saving),
        projectedTotal: round2(summarize(current, s).totalCost)
      });
    }
    var projected = summarize(current, s);
    return {
      reached: projected.totalCost <= s.budget,
      reason: projected.totalCost <= s.budget
        ? 'Anggaran tercapai dengan ' + steps.length + ' langkah.'
        : 'Semua langkah wajar sudah dipakai, masih di atas anggaran — pertimbangkan naikkan anggaran atau kurangi peralatan besar.',
      steps: steps, start: start, projected: projected,
      savingMonth: round2(start.totalCost - projected.totalCost)
    };
  }

  function trimNum(v) { return String(round2(v)).replace(/\.?0+$/, ''); }

  /* Skor efisiensi 0–100: penalti standby besar, beban puncak mepet, satu alat mendominasi. */
  function efficiencyScore(appliances, settings) {
    var sum = summarize(appliances, settings);
    var peak = peakAnalysis(appliances, settings);
    if (!appliances || !appliances.length) return { score: 0, grade: '—', notes: ['Belum ada data.'] };
    var score = 100, notes = [];
    if (sum.standbySharePercent > 5) {
      var p1 = Math.min(30, (sum.standbySharePercent - 5) * 1.5);
      score -= p1; notes.push('Standby menyedot ' + sum.standbySharePercent.toFixed(1) + '% energi (−' + Math.round(p1) + ').');
    }
    if (peak.utilizationPercent > 80) {
      var p2 = Math.min(30, (peak.utilizationPercent - 80) * 1.2);
      score -= p2; notes.push('Beban puncak ' + peak.utilizationPercent.toFixed(0) + '% kapasitas (−' + Math.round(p2) + ').');
    }
    var top = sum.rows[0];
    if (top && top.sharePercent > 40) {
      var p3 = Math.min(20, (top.sharePercent - 40) * 0.5);
      score -= p3; notes.push(top.appliance.name + ' mendominasi ' + top.sharePercent.toFixed(0) + '% tagihan (−' + Math.round(p3) + ').');
    }
    if (sum.budget > 0 && sum.totalCost > sum.budget) {
      score -= 10; notes.push('Tagihan di atas anggaran (−10).');
    }
    score = Math.round(clamp(score, 0, 100));
    var grade = score >= 85 ? 'Sangat hemat' : score >= 70 ? 'Hemat' : score >= 50 ? 'Sedang' : 'Boros';
    if (!notes.length) notes.push('Tidak ada penalti: standby kecil, puncak aman, beban merata.');
    return { score: score, grade: grade, notes: notes };
  }

  function insights(appliances, settings) {
    var sum = summarize(appliances, settings);
    var peak = peakAnalysis(appliances, settings);
    var out = [];
    if (!appliances || !appliances.length) return ['Tambahkan peralatan untuk melihat insight.'];
    var top = sum.rows[0];
    if (top) out.push('Penyedot terbesar: ' + top.appliance.name + ' — ' + formatKwh(top.kwhMonth) +
      '/bulan (' + top.sharePercent.toFixed(0) + '% tagihan, ' + formatRp(top.costMonth) + ').');
    if (sum.kwhStandbyMonth > 0) {
      out.push('Standby (alat tercolok tapi "mati") memakan ' + formatKwh(sum.kwhStandbyMonth) +
        '/bulan ≈ ' + formatRp(sum.kwhStandbyMonth * sum.settings.rate * (1 + sum.settings.ppjPercent / 100)) +
        ' — saklar strip bisa memangkasnya.');
    }
    if (peak.status === 'overload') {
      out.push('⚠ Beban puncak ±' + Math.round(peak.peakWatt) + ' W pada jam ' + peak.peakHour +
        '.00 melebihi perkiraan kapasitas ' + Math.round(peak.capacityWatt) + ' W — MCB berisiko jeglek. Geser jam pakai alat besar.');
    } else if (peak.status === 'waspada') {
      out.push('Beban puncak ±' + Math.round(peak.peakWatt) + ' W pada jam ' + peak.peakHour +
        '.00 sudah ' + peak.utilizationPercent.toFixed(0) + '% kapasitas — hindari menyalakan alat besar bersamaan di jam itu.');
    } else {
      out.push('Beban puncak ±' + Math.round(peak.peakWatt) + ' W pada jam ' + peak.peakHour +
        '.00 masih aman (' + peak.utilizationPercent.toFixed(0) + '% kapasitas, sisa ±' + Math.round(peak.headroomWatt) + ' W).');
    }
    if (sum.budget > 0) {
      out.push(sum.totalCost <= sum.budget
        ? 'Tagihan perkiraan ' + formatRp(sum.totalCost) + ' masih di bawah anggaran ' + formatRp(sum.budget) + '.'
        : 'Tagihan perkiraan ' + formatRp(sum.totalCost) + ' melebihi anggaran ' + formatRp(sum.budget) +
          ' sebesar ' + formatRp(-sum.budgetDiff) + ' — lihat rencana capai anggaran.');
    }
    var eff = efficiencyScore(appliances, settings);
    out.push('Skor efisiensi ' + eff.score + '/100 (' + eff.grade + '). ' + eff.notes[0]);
    return out;
  }

  function formatRp(v) {
    var sign = v < 0 ? '−' : '';
    return sign + 'Rp' + Math.round(Math.abs(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }
  function formatKwh(v) {
    return (Math.round(v * 10) / 10).toString().replace('.', ',') + ' kWh';
  }

  function toCSV(appliances, settings) {
    var sum = summarize(appliances, settings);
    var head = ['nama', 'kategori', 'jumlah', 'watt', 'standby_watt', 'jam_per_hari', 'hari_per_minggu',
      'mulai_jam', 'prioritas', 'kwh_per_bulan', 'biaya_per_bulan_rp', 'porsi_persen'];
    var lines = [head.join(',')];
    sum.rows.forEach(function (r) {
      var a = r.appliance;
      lines.push([csvCell(a.name), csvCell(a.category), a.qty, a.watt, a.standbyWatt, a.hoursPerDay,
        a.daysPerWeek, a.startHour, a.priority, round2(r.kwhMonth), Math.round(r.costMonth),
        round2(r.sharePercent)].join(','));
    });
    return lines.join('\n') + '\n';
  }
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function serialize(appliances, settings) {
    return JSON.stringify({
      app: 'energiku', version: 1,
      settings: normalizeSettings(settings),
      appliances: (appliances || []).map(function (a) { return normalizeAppliance(a); })
    }, null, 2);
  }

  function parseImport(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('File bukan JSON yang valid.'); }
    var list = Array.isArray(data) ? data : data.appliances;
    if (!Array.isArray(list)) throw new Error('JSON tidak berisi daftar peralatan (appliances).');
    var appliances = [], errors = [];
    list.forEach(function (raw, i) {
      var errs = validateAppliance(raw);
      if (errs.length) errors.push('Baris ' + (i + 1) + ': ' + errs.join(' '));
      else appliances.push(normalizeAppliance(raw));
    });
    if (!appliances.length) throw new Error('Tidak ada peralatan valid. ' + errors.join(' '));
    return {
      appliances: appliances,
      settings: data.settings ? normalizeSettings(data.settings) : null,
      skipped: errors
    };
  }

  function sampleData() {
    var rows = [
      ['AC kamar 1 PK', 'Pendingin', 1, 735, 2, 7, 7, 21, 'normal'],
      ['Kulkas 2 pintu', 'Dapur', 1, 90, 0, 24, 7, 0, 'penting'],
      ['Mesin cuci', 'Laundry', 1, 350, 1, 1, 4, 9, 'normal'],
      ['Rice cooker', 'Dapur', 1, 400, 1, 2.5, 7, 6, 'penting'],
      ['Dispenser galon', 'Dapur', 1, 300, 5, 4, 7, 6, 'normal'],
      ['TV LED 43"', 'Hiburan', 1, 75, 1, 5, 7, 19, 'fleksibel'],
      ['Lampu LED rumah', 'Pencahayaan', 8, 9, 0, 6, 7, 18, 'penting'],
      ['Pompa air', 'Air & Pompa', 1, 250, 0, 1.5, 7, 5, 'penting'],
      ['Laptop + monitor', 'Kerja & Komputer', 1, 65, 2, 8, 6, 8, 'normal'],
      ['Kipas angin', 'Pendingin', 2, 45, 0, 10, 7, 12, 'fleksibel'],
      ['Setrika', 'Laundry', 1, 300, 0, 0.75, 3, 16, 'fleksibel'],
      ['Router WiFi', 'Kerja & Komputer', 1, 8, 0, 24, 7, 0, 'penting']
    ];
    return rows.map(function (r, i) {
      return normalizeAppliance({
        id: 'contoh-' + (i + 1), name: r[0], category: r[1], qty: r[2], watt: r[3],
        standbyWatt: r[4], hoursPerDay: r[5], daysPerWeek: r[6], startHour: r[7], priority: r[8]
      });
    });
  }

  var api = {
    CATEGORIES: CATEGORIES, PLANS: PLANS, DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    CO2_KG_PER_KWH: CO2_KG_PER_KWH, POWER_FACTOR: POWER_FACTOR,
    planById: planById, normalizeSettings: normalizeSettings,
    validateAppliance: validateAppliance, normalizeAppliance: normalizeAppliance,
    dailyKwh: dailyKwh, monthlyKwh: monthlyKwh, applianceMonthlyCost: applianceMonthlyCost,
    summarize: summarize, hourlyProfile: hourlyProfile, activeFraction: activeFraction,
    peakAnalysis: peakAnalysis, applyScenario: applyScenario, compareScenario: compareScenario,
    budgetPlan: budgetPlan, efficiencyScore: efficiencyScore, insights: insights,
    formatRp: formatRp, formatKwh: formatKwh, toCSV: toCSV,
    serialize: serialize, parseImport: parseImport, sampleData: sampleData
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.EnergiCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
