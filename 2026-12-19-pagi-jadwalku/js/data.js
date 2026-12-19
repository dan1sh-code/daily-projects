/* Data contoh JadwalKu: satu semester mahasiswa Informatika.
   Sengaja dibuat ada beberapa kelas yang bentrok supaya solver
   benar-benar bekerja memilih kombinasi terbaik. */
(function (root) {
  'use strict';
  function sec(label, lecturer, meetings) {
    return { id: 'sec-' + label + '-' + Math.random().toString(36).slice(2, 7),
             label, lecturer,
             meetings: meetings.map((m) => ({ day: m[0], start: m[1], end: m[2], room: m[3] || '' })) };
  }
  // day: 0=Senin ... 5=Sabtu
  root.JadwalSample = [
    { id: 'mk-sbd', code: 'IF3201', name: 'Sistem Basis Data', sks: 3, priority: 'wajib',
      sections: [
        sec('A', 'Dr. Ratna Wijaya', [[0, '07:00', '09:30', 'GKB 2.1'], [2, '07:00', '08:40', 'Lab DB']]),
        sec('B', 'Dr. Ratna Wijaya', [[1, '09:30', '12:00', 'GKB 2.1'], [3, '09:30', '11:10', 'Lab DB']]),
        sec('C', 'Bimo Prasetyo, M.Kom.', [[4, '07:00', '09:30', 'GKB 3.4'], [4, '13:00', '14:40', 'Lab DB']]),
      ] },
    { id: 'mk-jarkom', code: 'IF3202', name: 'Jaringan Komputer', sks: 3, priority: 'wajib',
      sections: [
        sec('A', 'Prof. Hendra Gunawan', [[0, '09:30', '12:00', 'GKB 1.2']]),
        sec('B', 'Sari Utami, M.T.', [[2, '09:30', '12:00', 'GKB 1.2'], [4, '09:30', '11:10', 'Lab Jaringan']]),
        sec('C', 'Sari Utami, M.T.', [[1, '13:00', '15:30', 'GKB 2.3']]),
      ] },
    { id: 'mk-so', code: 'IF3203', name: 'Sistem Operasi', sks: 3, priority: 'wajib',
      sections: [
        sec('A', 'Dimas Aditya, M.Kom.', [[1, '07:00', '09:30', 'GKB 3.1']]),
        sec('B', 'Dimas Aditya, M.Kom.', [[3, '07:00', '09:30', 'GKB 3.1'], [5, '07:00', '08:40', 'Lab Komputasi']]),
      ] },
    { id: 'mk-ai', code: 'IF3204', name: 'Kecerdasan Buatan', sks: 3, priority: 'wajib',
      sections: [
        sec('A', 'Dr. Maya Kusuma', [[2, '13:00', '15:30', 'GKB 2.2']]),
        sec('B', 'Dr. Maya Kusuma', [[0, '13:00', '15:30', 'GKB 2.2']]),
        sec('C', 'Fajar Nugroho, M.Sc.', [[3, '13:00', '15:30', 'GKB 3.3']]),
      ] },
    { id: 'mk-rpl', code: 'IF3205', name: 'Rekayasa Perangkat Lunak', sks: 3, priority: 'wajib',
      sections: [
        sec('A', 'Intan Permata, M.Kom.', [[1, '09:30', '12:00', 'GKB 2.4']]),
        sec('B', 'Intan Permata, M.Kom.', [[4, '13:00', '15:30', 'GKB 2.4']]),
      ] },
    { id: 'mk-stat', code: 'IF3206', name: 'Statistika & Probabilitas', sks: 2, priority: 'wajib',
      sections: [
        sec('A', 'Yusuf Hamdani, M.Si.', [[0, '15:30', '17:10', 'GKB 1.1']]),
        sec('B', 'Yusuf Hamdani, M.Si.', [[3, '15:30', '17:10', 'GKB 1.1']]),
        sec('C', 'Laras Ayu, M.Si.', [[2, '07:00', '08:40', 'GKB 1.3']]),
      ] },
    { id: 'mk-english', code: 'IF3207', name: 'Bahasa Inggris Teknik', sks: 2, priority: 'wajib',
      sections: [
        sec('A', 'Nadia Rahma, M.Pd.', [[5, '09:30', '11:10', 'GKB 4.1']]),
        sec('B', 'Nadia Rahma, M.Pd.', [[2, '15:30', '17:10', 'GKB 4.1']]),
      ] },
    { id: 'mk-mobile', code: 'IF3301', name: 'Pemrograman Mobile', sks: 3, priority: 'pilihan',
      sections: [
        sec('A', 'Galih Saputra, M.Kom.', [[4, '09:30', '12:00', 'Lab Mobile']]),
        sec('B', 'Galih Saputra, M.Kom.', [[1, '15:30', '18:00', 'Lab Mobile']]),
      ] },
    { id: 'mk-ux', code: 'IF3302', name: 'Desain Antarmuka & UX', sks: 2, priority: 'pilihan',
      sections: [
        sec('A', 'Putri Ayudia, M.Ds.', [[3, '09:30', '11:10', 'Studio Desain']]),
        sec('B', 'Putri Ayudia, M.Ds.', [[5, '13:00', '14:40', 'Studio Desain']]),
      ] },
    { id: 'mk-iot', code: 'IF3303', name: 'Internet of Things', sks: 3, priority: 'pilihan',
      sections: [
        sec('A', 'Rizky Firmansyah, M.T.', [[0, '09:30', '12:00', 'Lab IoT']]),
        sec('B', 'Rizky Firmansyah, M.T.', [[4, '15:30', '18:00', 'Lab IoT']]),
      ] },
  ];
})(typeof self !== 'undefined' ? self : this);
