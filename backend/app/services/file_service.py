import json
from pathlib import Path

from app.core.config import PDF_DIR, OUTPUT_DIR, EXPORT_DIR, KNOWLEDGE_BASE_DIR


def _ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def init_directories() -> None:
    """Create all runtime directories and seed the knowledge base."""
    _ensure_dir(PDF_DIR)
    _ensure_dir(OUTPUT_DIR)
    _ensure_dir(EXPORT_DIR)
    _ensure_dir(KNOWLEDGE_BASE_DIR)

    # Seed knowledge base files if they don't exist
    kb_json = KNOWLEDGE_BASE_DIR / "knowledge_base.json"
    if not kb_json.exists():
        kb_json.write_text(json.dumps({
            "version": "1.0",
            "field_mappings": {},
            "validation_rules": {},
            "extraction_patterns": {},
        }, indent=2, ensure_ascii=False))

    lessons_md = KNOWLEDGE_BASE_DIR / "lessons_learned.md"
    if not lessons_md.exists():
        lessons_md.write_text("# Lessons Learned\n\nThis file is auto-populated as the AI learns from extractions.\n")


def slugify(text: str) -> str:
    """Simple slug: lowercase, replace spaces/special chars with hyphens."""
    slug = text.lower().strip()
    for ch in " /\\.:;,!?&()[]{}":
        slug = slug.replace(ch, "-")
    # Collapse multiple hyphens
    while "--" in slug:
        slug = slug.replace("--", "-")
    return slug.strip("-")


def ensure_company_dirs(org_number: str, name: str) -> tuple[Path, Path]:
    """Create and return (pdf_dir, output_dir) for a company."""
    folder_name = f"{org_number}-{slugify(name)}"
    pdf_path = PDF_DIR / folder_name
    output_path = OUTPUT_DIR / folder_name
    _ensure_dir(pdf_path)
    _ensure_dir(output_path)
    return pdf_path, output_path


def remove_company_dirs(org_number: str, name: str) -> None:
    """Remove a company's PDF and output folders from disk."""
    folder_name = f"{org_number}-{slugify(name)}"
    for base in (PDF_DIR, OUTPUT_DIR):
        target = base / folder_name
        if target.exists():
            _rm_tree(target)


def _rm_tree(path: Path) -> None:
    """Recursively delete a directory."""
    for child in path.iterdir():
        if child.is_dir():
            _rm_tree(child)
        else:
            child.unlink()
    path.rmdir()
