# Generator Kata Sandi Aman 🔐

Tool CLI Python untuk membuat kata sandi acak yang aman, membuat frasa sandi
Bahasa Indonesia yang mudah diingat, dan mengecek kekuatan kata sandi —
tanpa dependensi apa pun (cuma standard library).

## Cara menjalankan

Butuh Python 3.10+. Tidak perlu install apa-apa.

```bash
# Buat 5 kata sandi acak sepanjang 20 karakter
python3 password_tool.py generate --length 20 --count 5

# Tanpa simbol dan tanpa karakter yang mirip (l/1, O/0) — enak diketik manual
python3 password_tool.py generate --no-symbols --no-ambiguous

# Buat frasa sandi, mis. "kucing-balon-ungu-pelangi-42"
python3 password_tool.py passphrase --words 5

# Cek kekuatan kata sandi (input diminta diam-diam, tidak masuk history shell)
python3 password_tool.py check
```

## Fitur

- **Generate** — acak kriptografis pakai modul `secrets` (bukan `random`),
  dijamin ada huruf kecil, huruf besar, angka, dan simbol; panjang dan jumlah
  bisa diatur.
- **Passphrase** — frasa dari 65 kata Bahasa Indonesia + angka acak, kuat tapi
  gampang diingat dan diketik.
- **Check** — skor kekuatan 0–4, perkiraan entropi (bit), perkiraan waktu
  retak serangan offline, dan saran perbaikan yang konkret.

## Test

```bash
python3 -m unittest -v
```

## Catatan keamanan

Kata sandi hasil generate tidak disimpan ke mana pun oleh tool ini — salin
langsung ke password manager kamu. Jangan pakai kata sandi yang sama di
banyak akun, dan aktifkan verifikasi dua langkah (2FA) di mana pun bisa.
