import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(os.getenv("DATA_DIR", "./data")).resolve()
DATABASE_PATH = DATA_DIR / "extractor.db"

# PostgreSQL connection (Railway auto-injects DATABASE_URL)
DATABASE_URL = os.getenv("DATABASE_URL", "")
IS_POSTGRES = DATABASE_URL.startswith(("postgresql://", "postgres://"))

HOST = os.getenv("HOST", "0.0.0.0")
PORT = int(os.getenv("PORT", "8000"))

# CORS — allow frontend origins
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:3000,http://localhost:8080").split(",")

# Frontend URL (for any redirects or links)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# Runtime directories
PDF_DIR = DATA_DIR / "pdfs"
OUTPUT_DIR = DATA_DIR / "output"
EXPORT_DIR = DATA_DIR / "exports"
KNOWLEDGE_BASE_DIR = BASE_DIR / "knowledge_base"
