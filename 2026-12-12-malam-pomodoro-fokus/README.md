# 🍅 Pomodoro Fokus

Timer Pomodoro satu file HTML untuk belajar dan kerja: 25 menit fokus,
5 menit istirahat, dan istirahat panjang 15 menit setelah 4 sesi fokus.
Tanpa instalasi, tanpa API key, tanpa internet.

## Cara menjalankan

Buka `index.html` langsung di browser (klik dua kali), atau jalankan server lokal:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

## Fitur

- **Tiga mode**: Fokus (25 menit), Istirahat (5 menit), Istirahat Panjang (15 menit)
- **Siklus otomatis**: setelah sesi fokus selesai langsung lanjut istirahat;
  setiap 4 sesi fokus dapat istirahat panjang (ditandai 4 titik progres)
- **Ring progres** melingkar + hitung mundur di judul tab browser
- **Bunyi bel** (Web Audio) dan notifikasi browser saat sesi selesai
- **Daftar tugas**: tulis mau fokus ngerjain apa, centang kalau selesai
- **Statistik harian**: jumlah sesi fokus, total menit fokus, tugas selesai —
  tersimpan di `localStorage`, jadi tidak hilang saat halaman ditutup
- **Akurat walau tab tidak aktif** (dihitung dari timestamp target, bukan interval)
- **Shortcut keyboard**: `Space` mulai/jeda, `R` reset, `S` lewati sesi

## Teknologi

HTML + CSS + JavaScript vanilla dalam satu file (`index.html`).
