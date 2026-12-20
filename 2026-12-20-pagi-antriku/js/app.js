'use strict';

/*
 * AntriKu — app.js
 * Logika UI: daftar skenario tersimpan (localStorage), form edit,
 * menjalankan simulasi + analitik, menggambar chart, panel
 * rekomendasi, perbandingan semua skenario, ekspor/impor.
 * Semua perhitungan ada di js/core.js (window.AntriCore) dan semua
 * gambar chart di js/charts.js (window.AntriCharts).
 */

(function () {
  const Core = window.AntriCore;
  const Charts = window.AntriCharts;
  const STORAGE_KEY = 'antriku.scenarios.v1';

  /* ---------------------------------------------------------------- */
  /* State                                                             */
  /* ---------------------------------------------------------------- */

  let scenarios = loadScenarios();
  let selectedId = scenarios.length > 0 ? scenarios[0].id : null;
  let isNewDraft = false; // form berisi skenario baru yang belum disimpan
  let lastRun = null;     // { scenario, sim, analytic, recommendation }

  /* ---------------------------------------------------------------- */
  /* Referensi DOM                                                     */
  /* ---------------------------------------------------------------- */

  const el = {};
  [
    'search-input', 'scenario-list', 'scenario-empty', 'btn-new',
    'btn-export-json', 'btn-export-csv', 'import-file', 'btn-reset',
    'scenario-form', 'form-title', 'form-errors', 'btn-save',
    'btn-duplicate', 'btn-delete', 'btn-run', 'run-context',
    'sum-wait-mean', 'sum-wait-p95', 'sum-util', 'sum-abandon',
    'sum-served', 'sum-max-queue', 'compare-table', 'insight-list',
    'recommendation-text', 'chart-sweep', 'sweep-table',
    'chart-histogram', 'chart-series', 'btn-compare-all', 'ranking-table',
    'f-name', 'f-lambda', 'f-service', 'f-servers', 'f-duration',
    'f-dist', 'f-cv', 'f-patience', 'f-target', 'f-cost', 'f-seed', 'f-note',
  ].forEach((id) => { el[id] = document.getElementById(id); });

  /* ---------------------------------------------------------------- */
  /* Utilitas                                                          */
  /* ---------------------------------------------------------------- */

  function escapeHtml(text) {
    return String(text === null || text === undefined ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function newId() {
    return 'skenario-' + Date.now().toString(36) + '-'
      + Math.floor(Math.random() * 1e6).toString(36);
  }

  function selectedScenario() {
    return scenarios.find((s) => s.id === selectedId) || null;
  }

  /* ---------------------------------------------------------------- */
  /* Penyimpanan                                                       */
  /* ---------------------------------------------------------------- */

  function loadScenarios() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const samples = Core.sampleScenarios();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(samples));
        return samples;
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return Core.sampleScenarios();
      return parsed.map((s, i) => Core.normalizeScenario(s, i));
    } catch (err) {
      // localStorage rusak / tidak tersedia: tetap jalan dengan contoh.
      return Core.sampleScenarios();
    }
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scenarios));
    } catch (err) {
      // Penyimpanan penuh/diblokir: aplikasi tetap berfungsi di memori.
    }
  }

  /* ---------------------------------------------------------------- */
  /* Daftar skenario                                                   */
  /* ---------------------------------------------------------------- */

  function renderScenarioList() {
    const query = el['search-input'].value.trim().toLowerCase();
    const visible = scenarios.filter((s) => {
      if (!query) return true;
      return (s.name + ' ' + (s.note || '')).toLowerCase().indexOf(query) !== -1;
    });

    el['scenario-list'].innerHTML = visible.map((s) => {
      const selectedClass = s.id === selectedId && !isNewDraft ? ' selected' : '';
      return '<li><button type="button" class="scenario-item' + selectedClass
        + '" data-id="' + escapeHtml(s.id) + '">'
        + '<span class="scenario-name">' + escapeHtml(s.name) + '</span>'
        + '<span class="scenario-meta">'
        + Core.formatNumber(s.lambdaPerHour, 0) + ' pelanggan/jam · layanan '
        + Core.formatNumber(s.meanServiceMin, 1) + ' menit · '
        + s.servers + ' petugas · target p95 ' + Core.formatMinutes(s.targetP95Min)
        + '</span></button></li>';
    }).join('');

    el['scenario-empty'].hidden = visible.length > 0;
    el['scenario-list'].hidden = visible.length === 0;

    el['scenario-list'].querySelectorAll('.scenario-item').forEach((button) => {
      button.addEventListener('click', () => {
        selectScenario(button.getAttribute('data-id'));
      });
    });
  }

  function selectScenario(id) {
    const scenario = scenarios.find((s) => s.id === id);
    if (!scenario) return;
    selectedId = id;
    isNewDraft = false;
    fillForm(scenario);
    renderScenarioList();
    runSimulation();
  }

  /* ---------------------------------------------------------------- */
  /* Form                                                              */
  /* ---------------------------------------------------------------- */

  function fillForm(s) {
    el['form-title'].textContent = isNewDraft ? 'Skenario Baru' : 'Edit Skenario';
    el['f-name'].value = s.name || '';
    el['f-lambda'].value = s.lambdaPerHour;
    el['f-service'].value = s.meanServiceMin;
    el['f-servers'].value = s.servers;
    el['f-duration'].value = s.durationHours;
    el['f-dist'].value = s.serviceDist || 'exponential';
    el['f-cv'].value = s.serviceCv;
    el['f-patience'].value = s.patienceMin;
    el['f-target'].value = s.targetP95Min;
    el['f-cost'].value = s.costPerServerHour;
    el['f-seed'].value = s.seed;
    el['f-note'].value = s.note || '';
    hideErrors();
  }

  function readForm() {
    const num = (input) => (input.value === '' ? NaN : Number(input.value));
    return {
      id: isNewDraft || !selectedId ? newId() : selectedId,
      name: el['f-name'].value.trim(),
      lambdaPerHour: num(el['f-lambda']),
      meanServiceMin: num(el['f-service']),
      servers: num(el['f-servers']),
      durationHours: num(el['f-duration']),
      serviceDist: el['f-dist'].value,
      serviceCv: num(el['f-cv']),
      patienceMin: num(el['f-patience']),
      targetP95Min: num(el['f-target']),
      costPerServerHour: num(el['f-cost']),
      seed: num(el['f-seed']),
      note: el['f-note'].value.trim(),
    };
  }

  function showErrors(errors) {
    if (!errors || errors.length === 0) {
      hideErrors();
      return;
    }
    el['form-errors'].innerHTML = '<strong>Periksa kembali:</strong><ul>'
      + errors.map((e) => '<li>' + escapeHtml(e) + '</li>').join('') + '</ul>';
    el['form-errors'].hidden = false;
  }

  function hideErrors() {
    el['form-errors'].hidden = true;
    el['form-errors'].innerHTML = '';
  }

  function saveFromForm(event) {
    event.preventDefault();
    const scenario = readForm();
    const errors = Core.validateScenario(scenario);
    if (errors.length > 0) {
      showErrors(errors);
      return; // skenario tidak valid tidak pernah disimpan
    }
    hideErrors();
    const existingIndex = scenarios.findIndex((s) => s.id === scenario.id);
    if (existingIndex >= 0 && !isNewDraft) {
      scenarios[existingIndex] = scenario;
    } else {
      scenarios.push(scenario);
    }
    selectedId = scenario.id;
    isNewDraft = false;
    persist();
    fillForm(scenario);
    renderScenarioList();
    runSimulation();
  }

  function startNewDraft() {
    isNewDraft = true;
    selectedId = null;
    fillForm({
      name: '',
      lambdaPerHour: 30,
      meanServiceMin: 4,
      servers: 3,
      durationHours: 4,
      serviceDist: 'lognormal',
      serviceCv: 1,
      patienceMin: 15,
      targetP95Min: 10,
      costPerServerHour: 30000,
      seed: Math.floor(Math.random() * 100000),
      note: '',
    });
    renderScenarioList();
    el['f-name'].focus();
  }

  function duplicateCurrent() {
    const source = readForm();
    const errors = Core.validateScenario(source);
    if (errors.length > 0) {
      showErrors(errors);
      return;
    }
    hideErrors();
    const copy = Object.assign({}, source, {
      id: newId(),
      name: source.name + ' (salinan)',
    });
    scenarios.push(copy);
    selectedId = copy.id;
    isNewDraft = false;
    persist();
    fillForm(copy);
    renderScenarioList();
    runSimulation();
  }

  function deleteCurrent() {
    if (isNewDraft || !selectedId) {
      // Draft baru yang belum disimpan: cukup bersihkan form.
      startNewDraft();
      return;
    }
    const scenario = selectedScenario();
    const label = scenario ? scenario.name : 'skenario ini';
    if (!window.confirm('Hapus skenario "' + label + '"? Tindakan ini tidak bisa dibatalkan.')) {
      return;
    }
    scenarios = scenarios.filter((s) => s.id !== selectedId);
    persist();
    if (scenarios.length > 0) {
      selectScenario(scenarios[0].id);
    } else {
      selectedId = null;
      renderScenarioList();
      startNewDraft();
    }
  }

  function resetToSamples() {
    if (!window.confirm('Reset semua skenario ke empat contoh bawaan? Skenario buatanmu akan hilang.')) {
      return;
    }
    scenarios = Core.sampleScenarios();
    persist();
    selectScenario(scenarios[0].id);
  }

  /* ---------------------------------------------------------------- */
  /* Ekspor / impor                                                    */
  /* ---------------------------------------------------------------- */

  function download(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function exportJson() {
    download('antriku-skenario.json', JSON.stringify(scenarios, null, 2), 'application/json');
  }

  function exportCsv() {
    download('antriku-skenario.csv', Core.scenariosToCsv(scenarios), 'text/csv');
  }

  function importFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      let imported = [];
      try {
        if (/\.csv$/i.test(file.name) || text.trim().charAt(0) !== '[' && text.trim().charAt(0) !== '{') {
          imported = Core.parseScenariosCsv(text);
        } else {
          const parsed = JSON.parse(text);
          const list = Array.isArray(parsed) ? parsed : [parsed];
          imported = list.map((s, i) => Core.normalizeScenario(s, i));
        }
      } catch (err) {
        window.alert('File tidak bisa dibaca. Pastikan formatnya JSON atau CSV hasil ekspor AntriKu.');
        return;
      }
      const valid = imported.filter((s) => Core.validateScenario(s).length === 0);
      if (valid.length === 0) {
        window.alert('Tidak ada skenario valid di file itu. Tidak ada yang diimpor.');
        return;
      }
      // Beri id baru agar tidak menimpa skenario yang sudah ada.
      valid.forEach((s) => { s.id = newId(); });
      scenarios = scenarios.concat(valid);
      persist();
      selectScenario(valid[0].id);
      window.alert(valid.length + ' skenario berhasil diimpor.');
    };
    reader.readAsText(file);
  }

  /* ---------------------------------------------------------------- */
  /* Menjalankan simulasi + merender hasil                             */
  /* ---------------------------------------------------------------- */

  function runSimulation() {
    const scenario = readForm();
    const errors = Core.validateScenario(scenario);
    if (errors.length > 0) {
      showErrors(errors);
      return;
    }
    hideErrors();

    const sim = Core.simulate(scenario);
    const analytic = Core.mmcMetrics(scenario);
    const recommendation = Core.recommendServers(scenario, { maxServers: 50 });
    lastRun = { scenario, sim, analytic, recommendation };

    el['run-context'].textContent = 'Skenario "' + scenario.name + '": '
      + Core.formatNumber(scenario.lambdaPerHour, 0) + ' pelanggan/jam, layanan rata-rata '
      + Core.formatNumber(scenario.meanServiceMin, 1) + ' menit, ' + scenario.servers
      + ' petugas, disimulasikan ' + Core.formatNumber(scenario.durationHours, 1)
      + ' jam (seed ' + scenario.seed + '). Dari ' + sim.arrived + ' pelanggan yang datang, '
      + sim.served + ' selesai dilayani, ' + sim.abandoned + ' pergi, '
      + sim.inSystemAtEnd + ' masih di sistem saat simulasi berakhir.';

    renderSummary(sim);
    renderCompareTable(scenario, sim, analytic);
    renderInsights(Core.insights(scenario, sim, analytic));
    renderRecommendation(scenario, recommendation);
    renderCharts(scenario, sim, recommendation);
  }

  function renderSummary(sim) {
    el['sum-wait-mean'].textContent = Core.formatMinutes(sim.wait.mean);
    el['sum-wait-p95'].textContent = Core.formatMinutes(sim.wait.p95);
    el['sum-util'].textContent = Core.formatPercent(sim.utilization);
    el['sum-abandon'].textContent = sim.abandoned + ' (' + Core.formatPercent(sim.abandonRate, 1) + ')';
    el['sum-served'].textContent = sim.served + ' / ' + sim.arrived;
    el['sum-max-queue'].textContent = String(sim.maxQueue);
  }

  function renderCompareTable(scenario, sim, analytic) {
    const rows = [
      ['Tunggu rata-rata di antrian',
        Core.formatMinutes(sim.wait.mean), Core.formatMinutes(analytic.wqMin)],
      ['Tunggu p95 (95% di bawah ini)',
        Core.formatMinutes(sim.wait.p95), Core.formatMinutes(analytic.waitP95Min)],
      ['Waktu rata-rata di sistem',
        Core.formatMinutes(sim.systemTime.mean), Core.formatMinutes(analytic.wMin)],
      ['Rata-rata pelanggan mengantri (Lq)',
        Core.formatNumber(sim.avgQueue, 2), Core.formatNumber(analytic.lq, 2)],
      ['Antrian terpanjang', String(sim.maxQueue), '-'],
      ['Utilisasi petugas',
        Core.formatPercent(sim.utilization), Core.formatPercent(analytic.utilization)],
      ['Probabilitas harus menunggu',
        sim.wait.count > 0
          ? Core.formatPercent(sim.wait.p50 === 0 ? estimateWaitShare(sim) : estimateWaitShare(sim))
          : '-',
        Core.formatPercent(analytic.probWait)],
      ['Throughput (selesai per jam)',
        Core.formatNumber(sim.throughputPerHour, 1), Core.formatNumber(scenario.lambdaPerHour, 1)],
      ['Status sistem',
        sim.abandonRate > 0.05 ? 'Banyak yang pergi' : 'Berjalan',
        analytic.stable ? 'Stabil' : 'Tidak stabil (rho >= 1)'],
    ];
    el['compare-table'].querySelector('tbody').innerHTML = rows.map((row) =>
      '<tr><td>' + escapeHtml(row[0]) + '</td><td>' + escapeHtml(row[1])
      + '</td><td>' + escapeHtml(row[2]) + '</td></tr>').join('');
  }

  // Perkiraan kasar porsi pelanggan yang menunggu dari histogram:
  // bin pertama yang mencakup 0 tidak bisa dipisah persis, jadi angka
  // ini diberi label perkiraan di tabel lewat nilai p50.
  function estimateWaitShare(sim) {
    if (!sim.histogram || sim.histogram.bins.length === 0 || sim.wait.count === 0) return null;
    const firstBin = sim.histogram.bins[0];
    const waitedAtLeastBinWidth = sim.wait.count - firstBin.count;
    return waitedAtLeastBinWidth / sim.wait.count;
  }

  function renderInsights(list) {
    el['insight-list'].innerHTML = list.map((item) =>
      '<li class="insight insight-' + escapeHtml(item.level) + '">'
      + escapeHtml(item.text) + '</li>').join('');
  }

  function renderRecommendation(scenario, recommendation) {
    if (recommendation.servers === null) {
      el['recommendation-text'].innerHTML = '<strong>Belum ada rekomendasi yang memenuhi target.</strong> '
        + escapeHtml(recommendation.reason);
    } else {
      const current = scenario.servers;
      const diff = recommendation.servers - current;
      let comparison = 'Jumlah ini sama dengan petugas saat ini.';
      if (diff > 0) comparison = 'Artinya tambah ' + diff + ' petugas dari sekarang (' + current + ').';
      if (diff < 0) comparison = 'Artinya bisa kurangi ' + Math.abs(diff) + ' petugas dari sekarang (' + current + ').';
      el['recommendation-text'].innerHTML = '<strong>Rekomendasi: '
        + recommendation.servers + ' petugas.</strong> '
        + escapeHtml(recommendation.reason) + ' ' + escapeHtml(comparison)
        + ' Biaya petugas pada jumlah ini: '
        + Core.formatRupiah(recommendation.metrics.costPerHour) + '/jam.';
    }

    // Tabel sweep ditampilkan di sekitar rekomendasi agar ringkas:
    // dari 1 sampai rekomendasi + 2 (atau 10 bila belum ada rekomendasi).
    const showUpTo = recommendation.servers === null
      ? Math.min(10, recommendation.sweep.length)
      : Math.min(recommendation.sweep.length, recommendation.servers + 2);
    const rows = recommendation.sweep.slice(0, showUpTo);
    el['sweep-table'].querySelector('tbody').innerHTML = rows.map((row) => {
      const highlight = row.servers === recommendation.servers ? ' class="highlight-row"' : '';
      const badge = !row.stable
        ? '<span class="badge badge-no">tidak stabil</span>'
        : row.meetsTarget
          ? '<span class="badge badge-ok">memenuhi</span>'
          : '<span class="badge badge-no">belum</span>';
      return '<tr' + highlight + '>'
        + '<td>' + row.servers + (row.servers === scenario.servers ? ' (sekarang)' : '') + '</td>'
        + '<td>' + Core.formatPercent(row.utilization) + '</td>'
        + '<td>' + Core.formatPercent(row.probWait) + '</td>'
        + '<td>' + Core.formatMinutes(row.wqMin) + '</td>'
        + '<td>' + Core.formatMinutes(row.waitP95Min) + '</td>'
        + '<td>' + Core.formatRupiah(row.costPerHour) + '</td>'
        + '<td>' + badge + '</td></tr>';
    }).join('');
  }

  function renderCharts(scenario, sim, recommendation) {
    // Histogram waktu tunggu.
    Charts.drawHistogram(el['chart-histogram'], sim.histogram.bins, {
      yLabel: 'jumlah pelanggan per rentang tunggu (menit)',
    });

    // Panjang antrian sepanjang waktu: rata-rata dan maksimum per bucket.
    Charts.drawLineChart(el['chart-series'], {
      yLabel: 'pelanggan mengantri',
      xLabel: 'menit sejak simulasi dimulai',
      formatX: (x) => String(Math.round(x)),
      series: [
        {
          label: 'rata-rata antrian',
          points: sim.series.map((b) => ({ x: b.tMin, y: b.avgQueue })),
        },
        {
          label: 'antrian terpanjang per interval',
          points: sim.series.map((b) => ({ x: b.tMin, y: b.maxQueue })),
        },
      ],
    });

    // Sweep jumlah petugas: bar p95 per c + garis target + sorotan rekomendasi.
    const showUpTo = recommendation.servers === null
      ? Math.min(10, recommendation.sweep.length)
      : Math.min(recommendation.sweep.length, recommendation.servers + 2);
    const rows = recommendation.sweep.slice(0, showUpTo);
    Charts.drawBarChart(el['chart-sweep'], {
      labels: rows.map((row) => row.servers + ' petugas'),
      values: rows.map((row) => row.waitP95Min),
      valueLabels: rows.map((row) => (row.stable ? null : 'tidak stabil')),
      highlightIndex: recommendation.servers === null ? -1 : recommendation.servers - 1,
      targetValue: scenario.targetP95Min,
      targetLabel: 'target p95 ' + Core.formatMinutes(scenario.targetP95Min),
      yLabel: 'p95 waktu tunggu (menit)',
      formatValue: (v) => Core.formatNumber(v, 1),
    });
  }

  /* ---------------------------------------------------------------- */
  /* Bandingkan semua skenario                                         */
  /* ---------------------------------------------------------------- */

  function renderRanking() {
    if (scenarios.length === 0) {
      el['ranking-table'].querySelector('tbody').innerHTML =
        '<tr><td colspan="7" class="muted">Belum ada skenario tersimpan untuk dibandingkan.</td></tr>';
      return;
    }
    const results = Core.compareScenarios(scenarios);
    el['ranking-table'].querySelector('tbody').innerHTML = results.map((row) => {
      if (row.errors.length > 0) {
        return '<tr><td>' + row.rank + '</td><td>' + escapeHtml(row.name)
          + '</td><td colspan="5" class="muted">Tidak valid: '
          + escapeHtml(row.errors.join(' ')) + '</td></tr>';
      }
      return '<tr><td>' + row.rank + '</td>'
        + '<td>' + escapeHtml(row.name) + '</td>'
        + '<td>' + row.scenario.servers + '</td>'
        + '<td>' + Core.formatMinutes(row.waitP95Min) + '</td>'
        + '<td>' + Core.formatPercent(row.utilization) + '</td>'
        + '<td>' + Core.formatRupiah(row.costPerHour) + '</td>'
        + '<td>' + Core.formatRupiah(row.totalCostPerHour) + '</td></tr>';
    }).join('');
  }

  /* ---------------------------------------------------------------- */
  /* Pengikatan event + inisialisasi                                   */
  /* ---------------------------------------------------------------- */

  el['search-input'].addEventListener('input', renderScenarioList);
  el['btn-new'].addEventListener('click', startNewDraft);
  el['scenario-form'].addEventListener('submit', saveFromForm);
  el['btn-duplicate'].addEventListener('click', duplicateCurrent);
  el['btn-delete'].addEventListener('click', deleteCurrent);
  el['btn-reset'].addEventListener('click', resetToSamples);
  el['btn-export-json'].addEventListener('click', exportJson);
  el['btn-export-csv'].addEventListener('click', exportCsv);
  el['import-file'].addEventListener('change', (event) => {
    importFile(event.target.files && event.target.files[0]);
    event.target.value = ''; // supaya file yang sama bisa diimpor lagi
  });
  el['btn-run'].addEventListener('click', runSimulation);
  el['btn-compare-all'].addEventListener('click', renderRanking);

  // Gambar ulang chart saat ukuran jendela berubah (canvas responsif).
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (lastRun) renderCharts(lastRun.scenario, lastRun.sim, lastRun.recommendation);
    }, 150);
  });

  renderScenarioList();
  if (scenarios.length > 0) {
    fillForm(scenarios[0]);
    runSimulation();
  } else {
    startNewDraft();
  }
})();
