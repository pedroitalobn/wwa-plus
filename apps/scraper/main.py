"""Ponto de entrada do worker (pnpm dev / uv run python main.py)."""

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "src"))
os.environ.setdefault("CRAWL4AI_NO_CLOUD_NOTICE", "1")

from wwa_scraper.server import main  # noqa: E402

main()
