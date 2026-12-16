/* Data contoh fiktif agar GitPulse bisa didemokan offline / saat rate-limit API. */
(function (root) {
  'use strict';
  const now = Date.now();
  const daysAgo = (d) => new Date(now - d * 86400000).toISOString();
  const repo = (name, language, stars, forks, size, pushedDays, extra) => Object.assign({
    name, language, stargazers_count: stars, forks_count: forks, size,
    pushed_at: daysAgo(pushedDays), updated_at: daysAgo(pushedDays),
    description: '', topics: [], homepage: '', fork: false, archived: false,
    license: null, html_url: 'https://github.com/contoh-dev/' + name,
  }, extra || {});
  const MIT = { spdx_id: 'MIT', name: 'MIT License' };

  root.GitPulseSample = {
    user: {
      login: 'contoh-dev', name: 'Contoh Developer', avatar_url: '',
      html_url: 'https://github.com/contoh-dev',
      bio: 'Full-stack developer · suka tooling kecil yang menyelesaikan masalah nyata',
      blog: 'https://contoh.dev', location: 'Bandar Lampung, Indonesia',
      followers: 128, following: 84, public_repos: 14,
      created_at: daysAgo(365 * 4 + 40),
    },
    repos: [
      repo('aruskas', 'JavaScript', 86, 12, 420, 2, { description: 'Dashboard keuangan pribadi dengan impor CSV, anggaran, dan insight otomatis', topics: ['finance', 'dashboard', 'csv'], homepage: 'https://contoh.dev/aruskas', license: MIT }),
      repo('pathlab', 'JavaScript', 54, 7, 610, 6, { description: 'Visualizer pathfinding A*, Dijkstra, BFS dengan editor grid interaktif', topics: ['algorithms', 'visualizer'], license: MIT }),
      repo('loglens', 'Python', 41, 5, 380, 13, { description: 'Analyzer log server: deteksi brute-force, scanner, dan SQL injection', topics: ['security', 'cli', 'logs'], license: MIT }),
      repo('subnetlab', 'JavaScript', 23, 3, 300, 21, { description: 'Visualizer subnet IPv4 dan perencana VLSM dengan kuis subnetting', topics: ['networking', 'education'], license: MIT }),
      repo('leksika', 'TypeScript', 18, 2, 520, 34, { description: 'Belajar kosakata dengan spaced repetition SM-2 dan kuis toleran typo', topics: ['learning', 'srs'], license: MIT }),
      repo('patunganku', 'JavaScript', 12, 1, 260, 48, { description: 'Split-bill multi-grup dengan penyelesaian utang transfer minimal', topics: ['split-bill'], license: MIT }),
      repo('api-catatan', 'Python', 9, 4, 840, 75, { description: 'REST API catatan markdown dengan pencarian full-text dan tag', topics: ['api', 'fastapi'], license: MIT }),
      repo('dotfiles', 'Shell', 6, 1, 90, 120, { description: 'Konfigurasi zsh, tmux, dan neovim untuk kerja harian' }),
      repo('latihan-sql', 'SQL', 3, 0, 140, 210, { description: 'Kumpulan latihan query SQL dari dasar sampai window function' }),
      repo('web-portofolio-lama', 'HTML', 2, 0, 180, 540, { description: 'Portofolio versi pertama', archived: true }),
      repo('tugas-kuliah', 'Java', 0, 0, 220, 700, {}),
      repo('belajar-react', 'JavaScript', 1, 0, 950, 95, { fork: true, description: 'Fork untuk belajar' }),
      repo('awesome-list', null, 4, 0, 60, 300, { fork: true, description: 'Fork daftar sumber belajar' }),
      repo('eksperimen-wasm', 'Rust', 7, 1, 1500, 16, { description: 'Eksperimen kompresi gambar di browser memakai WebAssembly', topics: ['wasm', 'rust'], license: MIT }),
    ],
    compare: {
      user: {
        login: 'pembanding-dev', name: 'Pembanding Dev', avatar_url: '',
        html_url: 'https://github.com/pembanding-dev', bio: '',
        blog: '', location: '', followers: 42, following: 210, public_repos: 9,
        created_at: daysAgo(365 * 2 + 10),
      },
      repos: [
        repo('todo-app', 'JavaScript', 5, 0, 200, 40, { description: 'Aplikasi to-do sederhana' }),
        repo('kalkulator', 'JavaScript', 2, 0, 80, 160, { description: 'Kalkulator web' }),
        repo('skripsi', 'Python', 8, 2, 2000, 25, { description: 'Kode skripsi: klasifikasi teks dengan transformer', topics: ['ml', 'nlp'], license: MIT }),
        repo('fork-1', 'Python', 0, 0, 500, 500, { fork: true }),
        repo('fork-2', 'JavaScript', 0, 0, 500, 600, { fork: true }),
        repo('fork-3', 'Go', 0, 0, 500, 800, { fork: true }),
      ],
    },
  };
})(typeof self !== 'undefined' ? self : this);
