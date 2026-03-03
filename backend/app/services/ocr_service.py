"""
OCR service — detects and converts scanned PDFs to searchable PDFs.

Uses ocrmypdf (which wraps Tesseract) with Swedish language support.
"""

import logging
import subprocess
from pathlib import Path

import pdfplumber

logger = logging.getLogger(__name__)


def is_scanned_pdf(pdf_path: str, sample_pages: int = 3) -> bool:
    """
    Detect if a PDF is scanned (image-based) by checking extractable text.

    Checks the first few pages. If none have meaningful text (< 50 chars),
    it's likely a scanned document.
    """
    try:
        with pdfplumber.open(pdf_path) as pdf:
            pages_to_check = min(sample_pages, len(pdf.pages))
            for i in range(pages_to_check):
                text = pdf.pages[i].extract_text() or ""
                if len(text.strip()) > 50:
                    return False
            return True
    except Exception as e:
        logger.warning("Could not check if PDF is scanned: %s", e)
        return False


def run_ocr(pdf_path: str, output_path: str | None = None) -> str:
    """
    Run OCR on a scanned PDF using ocrmypdf.

    Returns the path to the OCR'd PDF (either output_path or derived from original).
    The original file is NOT modified.
    Uses Swedish + English language packs for Swedish annual reports.
    """
    if output_path is None:
        p = Path(pdf_path)
        output_path = str(p.parent / f"{p.stem}_ocr{p.suffix}")

    try:
        import sys

        result = subprocess.run(
            [
                sys.executable, "-m", "ocrmypdf",
                "--language", "swe+eng",
                "--deskew",
                "--clean",
                "--rotate-pages",
                "--skip-text",
                "--output-type", "pdf",
                "--jobs", "2",
                "--quiet",
                str(pdf_path),
                str(output_path),
            ],
            capture_output=True,
            text=True,
            timeout=300,
        )

        if result.returncode == 0:
            logger.info("OCR completed: %s -> %s", pdf_path, output_path)
            return output_path
        elif result.returncode == 6:
            # Exit code 6 = "already has text" — not an error
            logger.info("PDF already has text, no OCR needed: %s", pdf_path)
            return pdf_path
        else:
            logger.error(
                "OCR failed (code %d): %s", result.returncode, result.stderr[:500]
            )
            return pdf_path

    except subprocess.TimeoutExpired:
        logger.error("OCR timed out for %s", pdf_path)
        return pdf_path
    except FileNotFoundError:
        logger.error("ocrmypdf not installed. Install with: pip install ocrmypdf")
        return pdf_path


def ensure_searchable(pdf_path: str) -> str:
    """
    Main entry point. Returns a path to a searchable PDF.

    If already searchable, returns the original path unchanged.
    If scanned, runs OCR and returns the new path.
    """
    if is_scanned_pdf(pdf_path):
        logger.info("Scanned PDF detected, running OCR: %s", pdf_path)
        return run_ocr(pdf_path)
    logger.info("PDF already has text: %s", pdf_path)
    return pdf_path
