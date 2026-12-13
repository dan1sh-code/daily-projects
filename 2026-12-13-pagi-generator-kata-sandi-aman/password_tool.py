#!/usr/bin/env python3
"""Generator Kata Sandi Aman — tool CLI Python tanpa dependensi.

Fitur:
  * generate    : buat kata sandi acak kriptografis (modul `secrets`)
  * passphrase  : buat frasa sandi dari kata-kata Bahasa Indonesia
  * check       : nilai kekuatan kata sandi (entropi, skor, saran)

Contoh:
  python3 password_tool.py generate --length 20 --count 5
  python3 password_tool.py passphrase --words 5
  python3 password_tool.py check          # input tersembunyi (getpass)
"""

from __future__ import annotations

import argparse
import getpass
import math
import secrets
import string
import sys

AMBIGUOUS = set("Il1O0o|`'\"")
WORDLIST = (
    "kucing oren ceria balon merah bintang bulan matahari hujan pelangi "
    "sungai gunung hutan laut pantai angin awan petir salju api tanah "
    "buku pensil kertas meja kursi pintu jendela lampu kunci roda kereta "
    "kapal pesawat sepeda motor jalan jembatan kota desa pasar taman "
    "apel pisang jeruk anggur mangga semangka kopi teh susu roti keju "
    "gitar piano drum biola lagu tari gambar warna biru hijau kuning ungu"
).split()


def _pool(use_symbols: bool, exclude_ambiguous: bool) -> list[str]:
    groups = [string.ascii_lowercase, string.ascii_uppercase, string.digits]
    if use_symbols:
        groups.append("!@#$%^&*()-_=+[]{};:,.<>?")
    if exclude_ambiguous:
        groups = ["".join(c for c in g if c not in AMBIGUOUS) for g in groups]
    return [g for g in groups if g]


def generate_password(length: int = 16, use_symbols: bool = True,
                      exclude_ambiguous: bool = False) -> str:
    """Buat kata sandi acak; minimal satu karakter dari tiap kelompok."""
    groups = _pool(use_symbols, exclude_ambiguous)
    if length < len(groups):
        raise ValueError(f"panjang minimal {len(groups)} karakter")
    chars = [secrets.choice(g) for g in groups]
    alphabet = "".join(groups)
    chars += [secrets.choice(alphabet) for _ in range(length - len(chars))]
    # Acak posisi pakai Fisher-Yates dengan sumber acak kriptografis.
    for i in range(len(chars) - 1, 0, -1):
        j = secrets.randbelow(i + 1)
        chars[i], chars[j] = chars[j], chars[i]
    return "".join(chars)


def generate_passphrase(words: int = 4, separator: str = "-",
                        add_number: bool = True) -> str:
    """Buat frasa sandi, mis. 'kucing-balon-ungu-42'."""
    if words < 3:
        raise ValueError("frasa sandi minimal 3 kata")
    picked = [secrets.choice(WORDLIST) for _ in range(words)]
    phrase = separator.join(picked)
    if add_number:
        phrase += separator + str(secrets.randbelow(90) + 10)
    return phrase


def entropy_bits(password: str) -> float:
    """Perkiraan entropi dari ukuran pool karakter yang dipakai."""
    pool = 0
    if any(c.islower() for c in password):
        pool += 26
    if any(c.isupper() for c in password):
        pool += 26
    if any(c.isdigit() for c in password):
        pool += 10
    if any(c in string.punctuation for c in password):
        pool += len(string.punctuation)
    if pool == 0:
        return 0.0
    return len(password) * math.log2(pool)


def check_strength(password: str) -> dict:
    """Nilai kekuatan kata sandi: skor 0-4, label, entropi, dan saran."""
    bits = entropy_bits(password)
    tips: list[str] = []
    if len(password) < 12:
        tips.append("pakai minimal 12 karakter")
    if not any(c.isupper() for c in password):
        tips.append("tambah huruf besar")
    if not any(c.islower() for c in password):
        tips.append("tambah huruf kecil")
    if not any(c.isdigit() for c in password):
        tips.append("tambah angka")
    if not any(c in string.punctuation for c in password):
        tips.append("tambah simbol")
    if len(set(password)) <= max(2, len(password) // 3):
        tips.append("hindari karakter yang berulang-ulang")

    if bits < 40:
        score, label = 0, "Sangat lemah"
    elif bits < 60:
        score, label = 1, "Lemah"
    elif bits < 80:
        score, label = 2, "Sedang"
    elif bits < 100:
        score, label = 3, "Kuat"
    else:
        score, label = 4, "Sangat kuat"

    # Perkiraan kasar: penyerang offline mencoba 10 miliar tebakan/detik.
    seconds = (2 ** bits) / 1e10 if bits else 0
    return {"score": score, "label": label, "entropy_bits": round(bits, 1),
            "crack_time": _human_time(seconds), "tips": tips}


def _human_time(seconds: float) -> str:
    if seconds < 60:
        return "kurang dari semenit"
    units = [("tahun", 365.25 * 24 * 3600), ("hari", 24 * 3600),
             ("jam", 3600), ("menit", 60)]
    for name, size in units:
        if seconds >= size:
            value = seconds / size
            if value >= 1e6:
                return f"lebih dari sejuta {name}"
            return f"sekitar {value:,.0f} {name}".replace(",", ".")
    return "kurang dari semenit"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Generator & pemeriksa kata sandi aman (tanpa dependensi).")
    sub = parser.add_subparsers(dest="command", required=True)

    gen = sub.add_parser("generate", help="buat kata sandi acak")
    gen.add_argument("--length", type=int, default=16)
    gen.add_argument("--count", type=int, default=1)
    gen.add_argument("--no-symbols", action="store_true")
    gen.add_argument("--no-ambiguous", action="store_true",
                     help="hindari karakter mirip seperti l, 1, O, 0")

    pas = sub.add_parser("passphrase", help="buat frasa sandi Bahasa Indonesia")
    pas.add_argument("--words", type=int, default=4)
    pas.add_argument("--count", type=int, default=1)
    pas.add_argument("--separator", default="-")
    pas.add_argument("--no-number", action="store_true")

    chk = sub.add_parser("check", help="cek kekuatan kata sandi")
    chk.add_argument("password", nargs="?",
                     help="kosongkan agar diminta diam-diam (tidak masuk history shell)")

    args = parser.parse_args(argv)
    try:
        if args.command == "generate":
            for _ in range(max(1, args.count)):
                pw = generate_password(args.length, not args.no_symbols,
                                       args.no_ambiguous)
                info = check_strength(pw)
                print(f"{pw}   [{info['label']}, {info['entropy_bits']} bit]")
        elif args.command == "passphrase":
            for _ in range(max(1, args.count)):
                phrase = generate_passphrase(args.words, args.separator,
                                             not args.no_number)
                print(phrase)
        elif args.command == "check":
            pw = args.password or getpass.getpass("Kata sandi: ")
            if not pw:
                print("Kata sandi kosong.", file=sys.stderr)
                return 1
            info = check_strength(pw)
            bar = "█" * info["score"] + "░" * (4 - info["score"])
            print(f"Kekuatan : {bar} {info['label']} (skor {info['score']}/4)")
            print(f"Entropi  : {info['entropy_bits']} bit")
            print(f"Perkiraan waktu retak (offline): {info['crack_time']}")
            if info["tips"]:
                print("Saran    : " + "; ".join(info["tips"]))
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
