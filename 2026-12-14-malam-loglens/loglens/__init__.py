"""LogLens — analyzer log server offline dengan deteksi pola serangan.

Pakai sebagai CLI::

    python -m loglens analyze access.log --html laporan.html

atau sebagai pustaka::

    from loglens.parser import parse_file
    from loglens.analyzer import analyze
    from loglens.report import render_html

    parsed = parse_file("access.log")
    analysis = analyze(parsed.entries, skipped=parsed.skipped)
    open("laporan.html", "w").write(render_html(analysis))
"""

from .analyzer import Analysis, Finding, analyze, filter_entries
from .parser import LogEntry, ParseResult, parse_file, parse_line, parse_lines

__version__ = "1.0.0"

__all__ = [
    "Analysis",
    "Finding",
    "LogEntry",
    "ParseResult",
    "__version__",
    "analyze",
    "filter_entries",
    "parse_file",
    "parse_line",
    "parse_lines",
]
