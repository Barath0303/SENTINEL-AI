"""Loads .env once for the whole sentinel package."""
import os

from dotenv import load_dotenv

load_dotenv()

ADAPTION_API_KEY = os.environ.get("ADAPTION_API_KEY", "")
CLAUDE_API_KEY = os.environ.get("CLAUDE_API_KEY", "")
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
PIN = os.environ.get("PIN", "")
