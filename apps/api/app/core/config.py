"""Repo paths and environment loading. Import before reading os.environ."""

from pathlib import Path

from dotenv import load_dotenv

# app/core/config.py -> core, app, api, apps, <repo root>
REPO_ROOT = Path(__file__).resolve().parents[4]

# Keys (e.g. FRED_API_KEY) live in the gitignored <repo>/.env. Variables already
# set in the environment (shell, Electron main) take precedence.
load_dotenv(REPO_ROOT / ".env", override=False)
