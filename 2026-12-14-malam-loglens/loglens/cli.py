"""Antarmuka baris perintah LogLens.

Contoh:
    python -m loglens analyze examples/access.log
    python -m loglens analyze /var/log/nginx/access.log --html laporan.html
    python -m loglens analyze access.log.gz --json laporan.json --csv temuan.csv
    python -m loglens analyze access.log --ip 185.220.101.47 --min-status 400
    python -m loglens generate --output contoh.log --count 800
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import __version__
from .analyzer import analyze, filter_entries
from .generator import generate_sample_lines
from .parser import parse_file
from .report import render_findings_csv, render_html, render_json, render_text


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="loglens",
        description="Analyzer log server offline: statistik trafik, "
                    "deteksi brute-force/scanner/serangan, laporan HTML/JSON/CSV.",
    )
    parser.add_argument("--version", action="version",
                        version=f"LogLens {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    analyze_cmd = sub.add_parser(
        "analyze", help="analisis file log (combined/common/JSON, boleh .gz)")
    analyze_cmd.add_argument("logfile", help="path file log akses")
    analyze_cmd.add_argument("--html", metavar="FILE",
                             help="tulis laporan HTML mandiri ke FILE")
    analyze_cmd.add_argument("--json", metavar="FILE",
                             help="tulis hasil analisis sebagai JSON ke FILE")
    analyze_cmd.add_argument("--csv", metavar="FILE",
                             help="tulis daftar temuan sebagai CSV ke FILE")
    analyze_cmd.add_argument("--top", type=int, default=10,
                             help="jumlah baris pada tabel teratas (default 10)")
    analyze_cmd.add_argument("--quiet", action="store_true",
                             help="jangan cetak laporan teks ke terminal")
    # Filter investigasi
    analyze_cmd.add_argument("--ip", help="hanya request dari IP ini")
    analyze_cmd.add_argument("--min-status", type=int,
                             help="hanya status >= nilai ini (mis. 400)")
    analyze_cmd.add_argument("--path", help="hanya path yang mengandung teks ini")
    analyze_cmd.add_argument("--method", help="hanya method HTTP ini (GET/POST/...)")
    analyze_cmd.add_argument("--fail-on", choices=["critical", "high", "medium", "low"],
                             help="exit code 2 bila ada temuan setingkat ini atau "
                                  "lebih parah (berguna untuk CI/cron)")

    generate_cmd = sub.add_parser(
        "generate", help="buat log contoh realistis untuk demo/pengujian")
    generate_cmd.add_argument("--output", "-o", default="-",
                              help="file tujuan ('-' = stdout, default)")
    generate_cmd.add_argument("--count", type=int, default=600,
                              help="perkiraan jumlah baris (default 600)")
    generate_cmd.add_argument("--seed", type=int, default=42,
                              help="seed acak; seed sama menghasilkan log sama")
    return parser


_SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3}


def _write(path: str, content: str) -> None:
    Path(path).write_text(content, encoding="utf-8")
    print(f"Ditulis: {path}", file=sys.stderr)


def cmd_analyze(args: argparse.Namespace) -> int:
    log_path = Path(args.logfile)
    if not log_path.is_file():
        print(f"Error: file tidak ditemukan: {log_path}", file=sys.stderr)
        return 1

    parsed = parse_file(log_path)
    entries = filter_entries(
        parsed.entries, ip=args.ip, min_status=args.min_status,
        path_contains=args.path, method=args.method,
    )
    if not entries:
        print("Tidak ada baris log yang cocok / bisa diparse. "
              f"({parsed.skipped} baris dilewati)", file=sys.stderr)
        for example in parsed.skipped_examples:
            print(f"  contoh baris tak dikenali: {example}", file=sys.stderr)
        return 1

    analysis = analyze(entries, skipped=parsed.skipped, top_n=max(1, args.top))
    source = str(log_path)
    if args.ip or args.min_status or args.path or args.method:
        source += " (terfilter)"

    if not args.quiet:
        print(render_text(analysis, source=source))
    if args.html:
        _write(args.html, render_html(analysis, source=source))
    if args.json:
        _write(args.json, render_json(analysis, source=source))
    if args.csv:
        _write(args.csv, render_findings_csv(analysis))

    if args.fail_on:
        threshold = _SEVERITY_RANK[args.fail_on]
        if any(_SEVERITY_RANK[f.severity] <= threshold for f in analysis.findings):
            print(f"Ada temuan >= {args.fail_on}: exit 2", file=sys.stderr)
            return 2
    return 0


def cmd_generate(args: argparse.Namespace) -> int:
    lines = generate_sample_lines(count=max(50, args.count), seed=args.seed)
    content = "\n".join(lines) + "\n"
    if args.output == "-":
        sys.stdout.write(content)
    else:
        _write(args.output, content)
        print(f"{len(lines)} baris log contoh dibuat.", file=sys.stderr)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "analyze":
        return cmd_analyze(args)
    if args.command == "generate":
        return cmd_generate(args)
    return 1  # tidak tercapai: subparser wajib


if __name__ == "__main__":
    raise SystemExit(main())
