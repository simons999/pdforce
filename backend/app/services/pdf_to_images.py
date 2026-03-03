"""
Convert PDF pages to images for Claude vision processing.
Uses PyMuPDF (fitz) which is fast and reliable.
"""

import base64
import json
import logging
import re
from pathlib import Path

import fitz  # PyMuPDF

logger = logging.getLogger(__name__)

# Default keywords config path
KEYWORDS_CONFIG_PATH = Path("data/financial_keywords.json")


def load_financial_keywords() -> list[str]:
    """
    Load financial page-detection keywords from config file.
    If no config file exists, creates one with defaults.

    Edit data/financial_keywords.json to add/remove keywords
    without touching any code.
    """
    if KEYWORDS_CONFIG_PATH.exists():
        try:
            with open(KEYWORDS_CONFIG_PATH, "r", encoding="utf-8") as f:
                config = json.load(f)
            keywords = config.get("keywords", [])
            logger.info("Loaded %d financial keywords from config", len(keywords))
            return keywords
        except Exception as e:
            logger.warning("Failed to load keywords config: %s, using defaults", e)

    # Default keywords — create the config file for easy editing
    defaults = {
        "_comment": (
            "Add or remove keywords to control which PDF pages are sent to Claude "
            "for extraction. Case-insensitive matching. Edit freely."
        ),
        "keywords": [
            # Swedish: Financial Statements
            "resultaträkning",
            "balansräkning",
            "kassaflödesanalys",
            "kassaflöde",
            "förändring i eget kapital",
            "förändringar i eget kapital",
            "flerårsöversikt",
            # Swedish: Income Statement Terms
            "nettoomsättning",
            "rörelseresultat",
            "rörelsens intäkter",
            "rörelsens kostnader",
            "finansiella poster",
            "årets resultat",
            "bruttoresultat",
            # Swedish: Balance Sheet Terms
            "tillgångar",
            "anläggningstillgångar",
            "omsättningstillgångar",
            "eget kapital",
            "skulder",
            "avsättningar",
            "kortfristiga skulder",
            "långfristiga skulder",
            "obeskattade reserver",
            # Swedish: Cash Flow Terms
            "den löpande verksamheten",
            "investeringsverksamheten",
            "finansieringsverksamheten",
            "likvida medel",
            # Swedish: Units & Labels
            "tkr",
            "mkr",
            "msek",
            "ksek",
            "tusental",
            "belopp i",
            # Swedish: Entity & Section Labels
            "koncern",
            "moderbolag",
            "moderföretag",
            "nyckeltal",
            "noter",
            "not ",
            "summa",
            # English: Financial Statements
            "income statement",
            "balance sheet",
            "cash flow statement",
            "statement of financial position",
            "statement of comprehensive income",
            "changes in equity",
            # English: Key Terms
            "total assets",
            "total equity",
            "net sales",
            "revenue",
            "operating profit",
            "total liabilities",
            "shareholders equity",
            "retained earnings",
            "profit for the year",
            "net income",
            # English: Units
            "tsek",
            "sek thousand",
            "in thousands",
            "eur thousand",
            # Patterns (catch table-heavy pages)
            "note ",
            "group ",
            "parent company",
        ],
    }

    # Create the config file
    KEYWORDS_CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    with open(KEYWORDS_CONFIG_PATH, "w", encoding="utf-8") as f:
        json.dump(defaults, f, ensure_ascii=False, indent=2)

    logger.info("Created default keywords config at %s", KEYWORDS_CONFIG_PATH)
    return defaults["keywords"]


def pdf_to_page_images(
    pdf_path: str,
    dpi: int = 200,
    financial_pages_only: bool = True,
) -> list[dict]:
    """
    Convert PDF pages to base64-encoded PNG images.

    Args:
        pdf_path: Path to the PDF file.
        dpi: Resolution. 200 is good balance of quality vs size.
        financial_pages_only: If True, only return pages that likely
                             contain financial tables.

    Returns:
        List of dicts with page_number, image_base64, width, height,
        has_text_layer, text_hint.
    """
    doc = fitz.open(pdf_path)
    total_pages = len(doc)
    pages = []

    financial_keywords = load_financial_keywords()

    for page_num in range(total_pages):
        page = doc[page_num]

        # Check text layer for financial content
        text = page.get_text("text") or ""
        text_lower = text.lower()
        has_text_layer = len(text.strip()) > 50

        # Check if this page likely contains financial tables
        is_financial = any(kw in text_lower for kw in financial_keywords)

        # Also check for numbers that look financial (e.g., "1 234", "56 789")
        has_numbers = bool(re.search(r"\d[\s\xa0]\d{3}", text))

        if financial_pages_only and not is_financial and not has_numbers:
            # Skip non-financial pages, but include pages with no text
            # layer (scanned) since we can't tell what's on them
            if has_text_layer:
                continue

        # Render page to image
        zoom = dpi / 72  # 72 is default PDF DPI
        matrix = fitz.Matrix(zoom, zoom)
        pixmap = page.get_pixmap(matrix=matrix)

        # Convert to PNG bytes, then base64
        png_bytes = pixmap.tobytes("png")

        # Auto-compress oversized images (Claude API limit: 5 MB)
        MAX_IMAGE_BYTES = 4_500_000  # Leave headroom for base64 overhead
        if len(png_bytes) > MAX_IMAGE_BYTES:
            logger.warning(
                "Page %d image too large (%d bytes), reducing DPI",
                page_num + 1, len(png_bytes),
            )
            reduced = False
            for fallback_dpi in (150, 120, 100):
                zoom_fb = fallback_dpi / 72
                matrix_fb = fitz.Matrix(zoom_fb, zoom_fb)
                pixmap = page.get_pixmap(matrix=matrix_fb)
                png_bytes = pixmap.tobytes("png")
                if len(png_bytes) <= MAX_IMAGE_BYTES:
                    logger.info(
                        "Page %d reduced to %d bytes at %d DPI",
                        page_num + 1, len(png_bytes), fallback_dpi,
                    )
                    reduced = True
                    break
            if not reduced:
                logger.error(
                    "Page %d still too large (%d bytes) at 100 DPI, skipping",
                    page_num + 1, len(png_bytes),
                )
                continue

        image_base64 = base64.b64encode(png_bytes).decode("utf-8")

        pages.append(
            {
                "page_number": page_num + 1,  # 1-indexed
                "image_base64": image_base64,
                "width": pixmap.width,
                "height": pixmap.height,
                "has_text_layer": has_text_layer,
                "text_hint": text[:200].strip() if text else "",
            }
        )

    doc.close()

    logger.info(
        "Converted %d pages from %s (total pages: %d)",
        len(pages),
        pdf_path,
        total_pages,
    )

    return pages


def get_total_pages(pdf_path: str) -> int:
    """Get total page count of a PDF."""
    doc = fitz.open(pdf_path)
    count = len(doc)
    doc.close()
    return count
