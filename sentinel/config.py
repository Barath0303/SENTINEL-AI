"""Loads .env once for the whole sentinel package."""
import os

from dotenv import load_dotenv

load_dotenv()

ADAPTION_API_KEY = os.environ.get("ADAPTION_API_KEY", "")
CLAUDE_API_KEY = os.environ.get("CLAUDE_API_KEY", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
PIN = os.environ.get("PIN", "")
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")  # PAT with Contents + Pull-requests write access to GITHUB_REPO
GITHUB_REPO = os.environ.get("GITHUB_REPO", "")  # "owner/name" of the analyzed demo repo, e.g. MDN360X-cook/shop-app
