"""Render hasil analisis LogLens ke teks terminal, JSON, CSV, dan HTML.

Laporan HTML adalah satu file mandiri (CSS inline, tanpa JavaScript dan
tanpa aset eksternal) sehingga aman dibuka offline dan gampang dilampirkan
ke tiket insiden.
"""

from __future__ import annotations

import csv
import html
import io
import json
from datetime import datetime

from .analyzer import Analysis, human_bytes

_SEVERITY_ID = {
    "critical": "KRITIS",
    "high": "TINGGI",
    "medium": "SEDANG",
    "low": "RENDAH",
}
_SEVERITY_COLOR = {
    "critical": "#b91c1c",
    "high": "#ea580c",
    "medium": "#ca8a04",
    "low": "#2563eb",
}


def analysis_to_dict(analysis: Analysis, *, source: str = "") -> dict:
    return {
        "source": source,
        "generated_at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "total_requests": analysis.total,
        "skipped_lines": analysis.skipped,
        "unique_ips": analysis.unique_ips,
        "total_bytes": analysis.total_bytes,
        "error_rate_percent": round(analysis.error_rate, 2),
        "risk_score": analysis.risk_score,
        "risk_label": analysis.risk_label,
        "period": {
            "first": analysis.first_seen.isoformat() if analysis.first_seen else None,
            "last": analysis.last_seen.isoformat() if analysis.last_seen else None,
        },
        "status_classes": analysis.status_classes,
        "status_codes": [{"status": s, "count": c} for s, c in analysis.status_codes],
        "methods": [{"method": m, "count": c} for m, c in analysis.methods],
        "top_ips": [{"ip": ip, "count": c} for ip, c in analysis.top_ips],
        "top_paths": [{"path": p, "count": c} for p, c in analysis.top_paths],
        "top_error_paths": [{"path": p, "count": c} for p, c in analysis.top_error_paths],
        "hourly": [
            {"hour": h, "requests": r, "errors": e} for h, r, e in analysis.hourly
        ],
        "latency_ms": (
            {k: round(v, 2) for k, v in analysis.latency_ms.items()}
            if analysis.latency_ms else None
        ),
        "findings": [f.to_dict() for f in analysis.findings],
    }


def render_json(analysis: Analysis, *, source: str = "") -> str:
    return json.dumps(analysis_to_dict(analysis, source=source),
                      indent=2, ensure_ascii=False) + "\n"


def render_findings_csv(analysis: Analysis) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["severity", "kind", "title", "ip", "count", "detail"])
    for finding in analysis.findings:
        writer.writerow([finding.severity, finding.kind, finding.title,
                         finding.ip or "", finding.count, finding.detail])
    return buffer.getvalue()


def _bar(count: int, maximum: int, width: int = 28) -> str:
    if maximum <= 0:
        return ""
    filled = max(1, round(count / maximum * width)) if count else 0
    return "█" * filled + "░" * (width - filled)


def render_text(analysis: Analysis, *, source: str = "") -> str:
    lines: list[str] = []
    add = lines.append
    add("=" * 64)
    add("  LogLens — Laporan Analisis Log Server")
    if source:
        add(f"  Sumber : {source}")
    if analysis.first_seen and analysis.last_seen:
        add(f"  Periode: {analysis.first_seen:%d %b %Y %H:%M} s.d. "
            f"{analysis.last_seen:%d %b %Y %H:%M}")
    add("=" * 64)
    add(f"Total request   : {analysis.total:,}".replace(",", "."))
    add(f"IP unik         : {analysis.unique_ips:,}".replace(",", "."))
    add(f"Data terkirim   : {human_bytes(analysis.total_bytes)}")
    add(f"Error (4xx+5xx) : {analysis.error_count} ({analysis.error_rate:.1f}%)")
    if analysis.skipped:
        add(f"Baris dilewati  : {analysis.skipped} (format tidak dikenali)")
    if analysis.latency_ms:
        lat = analysis.latency_ms
        add(f"Latensi (ms)    : rata-rata {lat['avg']:.0f} · p50 {lat['p50']:.0f} · "
            f"p95 {lat['p95']:.0f} · p99 {lat['p99']:.0f} · maks {lat['max']:.0f}")
    add(f"Skor risiko     : {analysis.risk_score}/100 ({analysis.risk_label})")
    add("")

    add("Kelas status:")
    max_class = max(analysis.status_classes.values(), default=0)
    for cls, count in analysis.status_classes.items():
        add(f"  {cls}  {_bar(count, max_class)}  {count}")
    add("")

    def table(title: str, rows: list[tuple[str, int]]) -> None:
        if not rows:
            return
        add(title)
        maximum = max(c for _, c in rows)
        for label, count in rows:
            add(f"  {count:>6}  {_bar(count, maximum, 20)}  {label}")
        add("")

    table("IP teratas:", analysis.top_ips)
    table("Path teratas:", analysis.top_paths)
    table("Path error teratas:", analysis.top_error_paths)
    table("Method:", analysis.methods)

    if analysis.hourly:
        add("Trafik per jam (request / error):")
        maximum = max(r for _, r, _ in analysis.hourly)
        for hour, requests, errors in analysis.hourly:
            add(f"  {hour}  {_bar(requests, maximum, 24)}  {requests} / {errors}")
        add("")

    add(f"Temuan ({len(analysis.findings)}):")
    if not analysis.findings:
        add("  Tidak ada pola mencurigakan yang terdeteksi. 🎉")
    for finding in analysis.findings:
        add(f"  [{_SEVERITY_ID[finding.severity]}] {finding.title}")
        add(f"      {finding.detail}")
        for example in finding.examples:
            add(f"      contoh: {example}")
    add("")
    return "\n".join(lines)


def _esc(value: object) -> str:
    return html.escape(str(value), quote=True)


def _html_table(title: str, headers: list[str], rows: list[list[object]]) -> str:
    if not rows:
        return ""
    head = "".join(f"<th>{_esc(h)}</th>" for h in headers)
    body = ""
    maximum = max((int(r[-1]) for r in rows if isinstance(r[-1], int)), default=0)
    for row in rows:
        cells = ""
        for index, cell in enumerate(row):
            if index == len(row) - 1 and isinstance(cell, int) and maximum:
                pct = cell / maximum * 100
                cells += (f'<td class="num"><span class="bar" '
                          f'style="width:{pct:.0f}%"></span>{cell:,}</td>'
                          .replace(",", "."))
            elif isinstance(cell, int):
                cells += f'<td class="num">{cell:,}</td>'.replace(",", ".")
            else:
                cells += f"<td><code>{_esc(cell)}</code></td>"
        body += f"<tr>{cells}</tr>"
    return (f'<section class="card"><h2>{_esc(title)}</h2>'
            f"<table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"
            f"</section>")


def render_html(analysis: Analysis, *, source: str = "") -> str:
    risk_color = ("#b91c1c" if analysis.risk_score >= 70 else
                  "#ea580c" if analysis.risk_score >= 40 else
                  "#ca8a04" if analysis.risk_score >= 15 else "#16a34a")
    period = ""
    if analysis.first_seen and analysis.last_seen:
        period = (f"{analysis.first_seen:%d %b %Y %H:%M} s.d. "
                  f"{analysis.last_seen:%d %b %Y %H:%M}")
    findings_html = ""
    if analysis.findings:
        for finding in analysis.findings:
            color = _SEVERITY_COLOR[finding.severity]
            examples = ""
            if finding.examples:
                items = "".join(f"<li><code>{_esc(e)}</code></li>"
                                for e in finding.examples)
                examples = f"<ul>{items}</ul>"
            findings_html += (
                f'<article class="finding" style="border-left-color:{color}">'
                f'<span class="badge" style="background:{color}">'
                f"{_SEVERITY_ID[finding.severity]}</span> "
                f"<strong>{_esc(finding.title)}</strong>"
                f"<p>{_esc(finding.detail)}</p>{examples}</article>"
            )
    else:
        findings_html = '<p class="ok">Tidak ada pola mencurigakan yang terdeteksi. 🎉</p>'
    latency_card = ""
    if analysis.latency_ms:
        lat = analysis.latency_ms
        latency_card = (
            f'<div class="stat"><span>p95 latensi</span>'
            f"<strong>{lat['p95']:.0f} ms</strong>"
            f"<small>p50 {lat['p50']:.0f} · p99 {lat['p99']:.0f} · "
            f"maks {lat['max']:.0f} ms</small></div>"
        )
    hourly_rows = [[h, r, e] for h, r, e in analysis.hourly]
    return _fix_thousands(_render_html_page(
        analysis, source, period, risk_color,
        findings_html, latency_card, hourly_rows))


def _fix_thousands(text: str) -> str:
    # Angka di HTML memakai pemisah ribuan koma dari f-string; ubah pola
    # digit,koma,3digit menjadi titik hanya di dalam <strong> statistik.
    import re

    return re.sub(r"(\d),(\d{3})\b", r"\1.\2", text)


def _render_html_page(analysis, source, period, risk_color,
                     findings_html, latency_card, hourly_rows) -> str:
    return f"""<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LogLens — Laporan Analisis Log</title>
<style>
  body {{ font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
         margin: 0; background: #0f172a; color: #e2e8f0; }}
  main {{ max-width: 1080px; margin: 0 auto; padding: 32px 20px 64px; }}
  h1 {{ margin: 0 0 4px; font-size: 28px; }}
  .sub {{ color: #94a3b8; margin-bottom: 24px; }}
  .stats {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 14px; margin-bottom: 22px; }}
  .stat {{ background: #1e293b; border: 1px solid #334155; border-radius: 14px;
           padding: 16px; }}
  .stat span {{ display: block; color: #94a3b8; font-size: 13px; }}
  .stat strong {{ display: block; font-size: 26px; margin: 4px 0; }}
  .stat small {{ color: #94a3b8; }}
  .card {{ background: #1e293b; border: 1px solid #334155; border-radius: 14px;
           padding: 18px; margin-bottom: 18px; overflow-x: auto; }}
  .card h2 {{ margin: 0 0 12px; font-size: 18px; }}
  table {{ width: 100%; border-collapse: collapse; font-size: 14px; }}
  th, td {{ text-align: left; padding: 7px 10px; border-bottom: 1px solid #334155; }}
  td.num {{ text-align: right; position: relative; min-width: 130px;
            font-variant-numeric: tabular-nums; }}
  td .bar {{ position: absolute; right: 0; top: 4px; bottom: 4px;
             background: rgba(56, 189, 248, .22); border-radius: 4px; }}
  code {{ font-family: ui-monospace, Consolas, monospace; font-size: 13px;
          word-break: break-all; }}
  .finding {{ background: #1e293b; border: 1px solid #334155; border-left: 5px solid;
              border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; }}
  .finding p {{ color: #cbd5e1; margin: 8px 0 0; }}
  .badge {{ color: #fff; font-size: 11px; font-weight: 700; letter-spacing: .05em;
            padding: 3px 8px; border-radius: 999px; vertical-align: 2px; }}
  .ok {{ color: #4ade80; }}
  footer {{ color: #64748b; font-size: 13px; margin-top: 28px; }}
  @media (max-width: 640px) {{ .stat strong {{ font-size: 21px; }} }}
</style>
</head>
<body>
<main>
  <h1>🔍 LogLens — Laporan Analisis Log Server</h1>
  <p class="sub">{_esc(source)}{" · " + _esc(period) if period else ""}
     · dibuat {datetime.now():%d %b %Y %H:%M}</p>

  <div class="stats">
    <div class="stat"><span>Total request</span>
      <strong>{analysis.total:,}</strong>
      <small>{analysis.skipped} baris dilewati</small></div>
    <div class="stat"><span>IP unik</span><strong>{analysis.unique_ips:,}</strong>
      <small>data terkirim {human_bytes(analysis.total_bytes)}</small></div>
    <div class="stat"><span>Error 4xx + 5xx</span>
      <strong>{analysis.error_count:,}</strong>
      <small>{analysis.error_rate:.1f}% dari total</small></div>
    <div class="stat"><span>Skor risiko</span>
      <strong style="color:{risk_color}">{analysis.risk_score}/100</strong>
      <small>{analysis.risk_label} · {len(analysis.findings)} temuan</small></div>
    {latency_card}
  </div>

  <section class="card"><h2>⚠️ Temuan keamanan &amp; operasional</h2>
    {findings_html}
  </section>

  {_html_table("Kelas status", ["Kelas", "Jumlah"],
               [[k, v] for k, v in analysis.status_classes.items()])}
  {_html_table("IP teratas", ["IP", "Request"],
               [[ip, c] for ip, c in analysis.top_ips])}
  {_html_table("Path teratas", ["Path", "Request"],
               [[p, c] for p, c in analysis.top_paths])}
  {_html_table("Path error teratas", ["Path", "Error"],
               [[p, c] for p, c in analysis.top_error_paths])}
  {_html_table("Trafik per jam", ["Jam", "Request", "Error"], hourly_rows)}

  <footer>Dibuat oleh LogLens — analyzer log offline, tanpa API key.
  Skor risiko adalah heuristik untuk triase, bukan vonis: selalu verifikasi
  temuan sebelum memblokir IP.</footer>
</main>
</body>
</html>
"""
