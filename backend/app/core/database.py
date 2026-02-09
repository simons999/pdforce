import aiosqlite

from app.core.config import DATABASE_PATH

_db: aiosqlite.Connection | None = None

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS project (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sectors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    color TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    org_number TEXT UNIQUE NOT NULL,
    sector TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pdfs (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    fiscal_year INTEGER,
    page_count INTEGER,
    tables_detected INTEGER DEFAULT 0,
    file_path TEXT NOT NULL,
    status TEXT DEFAULT 'uploaded' CHECK(status IN (
        'uploaded', 'queued', 'extracting', 'extracted',
        'validating', 'passed', 'failed', 'retrying', 'manual_review', 'manual_entry'
    )),
    attempt_count INTEGER DEFAULT 0,
    quality_score INTEGER DEFAULT 0,
    processing_started_at TIMESTAMP,
    processing_completed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS extracted_data (
    id TEXT PRIMARY KEY,
    pdf_id TEXT NOT NULL REFERENCES pdfs(id) ON DELETE CASCADE,
    company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    fiscal_year INTEGER NOT NULL,
    field_category TEXT NOT NULL,
    field_key TEXT NOT NULL,
    field_value REAL,
    unit TEXT DEFAULT 'SEK',
    confidence_score REAL DEFAULT 0,
    source_page INTEGER,
    source TEXT DEFAULT 'auto',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(pdf_id, field_key)
);

CREATE TABLE IF NOT EXISTS validation_results (
    id TEXT PRIMARY KEY,
    pdf_id TEXT NOT NULL REFERENCES pdfs(id) ON DELETE CASCADE,
    check_name TEXT NOT NULL,
    passed BOOLEAN NOT NULL,
    detail TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS processing_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pdf_id TEXT REFERENCES pdfs(id),
    company_id TEXT REFERENCES companies(id),
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pdf_id TEXT REFERENCES pdfs(id),
    prompt_type TEXT NOT NULL,
    model TEXT NOT NULL,
    input_tokens INTEGER,
    output_tokens INTEGER,
    duration_seconds REAL,
    success BOOLEAN,
    error TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pipeline_runs (
    id TEXT PRIMARY KEY,
    started_at TIMESTAMP NOT NULL,
    completed_at TIMESTAMP,
    status TEXT DEFAULT 'running' CHECK(status IN ('running', 'completed', 'cancelled', 'failed')),
    mode TEXT NOT NULL,
    total_pdfs INTEGER DEFAULT 0,
    passed INTEGER DEFAULT 0,
    failed INTEGER DEFAULT 0,
    manual_review INTEGER DEFAULT 0,
    duration_seconds REAL,
    company_ids TEXT
);

CREATE TABLE IF NOT EXISTS exports (
    id TEXT PRIMARY KEY,
    type TEXT DEFAULT 'financial' CHECK(type IN ('financial', 'combined')),
    status TEXT DEFAULT 'generating' CHECK(status IN ('generating', 'ready', 'failed')),
    formats TEXT NOT NULL,
    company_count INTEGER,
    file_count INTEGER,
    total_size_bytes INTEGER,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS export_files (
    id TEXT PRIMARY KEY,
    export_id TEXT NOT NULL REFERENCES exports(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    format TEXT NOT NULL,
    size_bytes INTEGER,
    file_path TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS funding_rounds (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    round_type TEXT NOT NULL CHECK(round_type IN (
        'pre_seed', 'seed', 'angel', 'series_a', 'series_b',
        'series_c', 'series_d_plus', 'bridge', 'convertible_note',
        'grant', 'debt', 'other'
    )),
    date TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'SEK',
    amount_sek REAL NOT NULL,
    valuation REAL,
    lead_investor TEXT,
    other_investors TEXT,
    source_url TEXT,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_funding_rounds_company ON funding_rounds(company_id);
CREATE INDEX IF NOT EXISTS idx_funding_rounds_date ON funding_rounds(date);
"""

DEFAULT_SETTINGS = {
    "oauth_token": "",
    "max_retries": "3",
    "confidence_threshold": "70",
    "ai_model": "claude-sonnet-4-5-20250929",
    "auto_learn": "true",
    "ai_mode": "sdk",
    "ai_delay_seconds": "1",
}

DEFAULT_SECTORS = [
    ("sect_fintech", "Fintech", "fintech", "#3B82F6"),
    ("sect_hrtech", "HR Tech / Workforce", "hr_tech", "#8B5CF6"),
    ("sect_devtools", "Developer Tools / Infrastructure", "developer_tools", "#10B981"),
    ("sect_ecom", "E-commerce SaaS", "ecommerce_saas", "#F59E0B"),
]


async def get_db() -> aiosqlite.Connection:
    """Return the shared database connection."""
    global _db
    if _db is None:
        raise RuntimeError("Database not initialized. Call init_db() first.")
    return _db


async def _migrate_companies_drop_check(db: aiosqlite.Connection) -> None:
    """Recreate companies table without the sector CHECK constraint (existing DBs)."""
    cursor = await db.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='companies'"
    )
    row = await cursor.fetchone()
    if row is None:
        return  # table doesn't exist yet; fresh DB
    create_sql: str = row[0]
    if "CHECK" not in create_sql:
        return  # already migrated

    await db.execute("PRAGMA foreign_keys=OFF")
    await db.executescript("""
        CREATE TABLE IF NOT EXISTS companies_backup (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            org_number TEXT UNIQUE NOT NULL,
            sector TEXT NOT NULL,
            notes TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        INSERT OR IGNORE INTO companies_backup SELECT id, name, org_number, sector, notes, created_at, updated_at FROM companies;
        DROP TABLE companies;
        ALTER TABLE companies_backup RENAME TO companies;
    """)
    await db.execute("PRAGMA foreign_keys=ON")


async def _migrate_add_columns(
    db: aiosqlite.Connection, table: str, columns: list[tuple[str, str]]
) -> None:
    """Add columns to a table if they don't already exist (idempotent)."""
    cursor = await db.execute(f"PRAGMA table_info({table})")
    existing = {row[1] for row in await cursor.fetchall()}
    for col_name, col_type in columns:
        if col_name not in existing:
            await db.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}")


async def _migrate_pdfs_add_manual_entry(db: aiosqlite.Connection) -> None:
    """Recreate pdfs table with manual_entry in CHECK constraint if needed."""
    cursor = await db.execute(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='pdfs'"
    )
    row = await cursor.fetchone()
    if row is None:
        return
    create_sql: str = row[0]
    if "manual_entry" in create_sql:
        return  # already has it

    await db.execute("PRAGMA foreign_keys=OFF")
    await db.executescript("""
        CREATE TABLE IF NOT EXISTS pdfs_backup (
            id TEXT PRIMARY KEY,
            company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
            filename TEXT NOT NULL,
            original_filename TEXT NOT NULL,
            fiscal_year INTEGER,
            page_count INTEGER,
            tables_detected INTEGER DEFAULT 0,
            file_path TEXT NOT NULL,
            status TEXT DEFAULT 'uploaded' CHECK(status IN (
                'uploaded', 'queued', 'extracting', 'extracted',
                'validating', 'passed', 'failed', 'retrying', 'manual_review', 'manual_entry'
            )),
            attempt_count INTEGER DEFAULT 0,
            quality_score INTEGER DEFAULT 0,
            processing_started_at TIMESTAMP,
            processing_completed_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
        INSERT OR IGNORE INTO pdfs_backup
            SELECT id, company_id, filename, original_filename, fiscal_year,
                   page_count, tables_detected, file_path, status, attempt_count,
                   COALESCE(quality_score, 0),
                   processing_started_at, processing_completed_at,
                   created_at, updated_at
            FROM pdfs;
        DROP TABLE pdfs;
        ALTER TABLE pdfs_backup RENAME TO pdfs;
    """)
    await db.execute("PRAGMA foreign_keys=ON")


async def init_db() -> None:
    """Open the database connection, enable WAL + foreign keys, and create tables."""
    global _db
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    _db = await aiosqlite.connect(str(DATABASE_PATH))
    _db.row_factory = aiosqlite.Row
    await _db.execute("PRAGMA journal_mode=WAL")
    await _db.execute("PRAGMA foreign_keys=ON")

    # Migrate existing DBs: drop CHECK constraint from companies
    await _migrate_companies_drop_check(_db)

    await _db.executescript(SCHEMA_SQL)

    # Migrate: add columns to pdfs if missing
    await _migrate_add_columns(_db, "pdfs", [
        ("processing_started_at", "TIMESTAMP"),
        ("processing_completed_at", "TIMESTAMP"),
        ("quality_score", "INTEGER DEFAULT 0"),
    ])

    # Migrate: add source column to extracted_data if missing
    await _migrate_add_columns(_db, "extracted_data", [
        ("source", "TEXT DEFAULT 'auto'"),
    ])

    # Migrate: add type column to exports if missing
    await _migrate_add_columns(_db, "exports", [
        ("type", "TEXT DEFAULT 'financial'"),
    ])

    # Migrate: update pdfs CHECK constraint to include manual_entry
    await _migrate_pdfs_add_manual_entry(_db)

    # Seed default settings (skip if already set)
    for key, value in DEFAULT_SETTINGS.items():
        await _db.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
            (key, value),
        )

    # Seed default sectors (skip if already set)
    for sect_id, name, slug, color in DEFAULT_SECTORS:
        await _db.execute(
            "INSERT OR IGNORE INTO sectors (id, name, slug, color) VALUES (?, ?, ?, ?)",
            (sect_id, name, slug, color),
        )

    await _db.commit()


async def close_db() -> None:
    """Close the database connection."""
    global _db
    if _db is not None:
        await _db.close()
        _db = None
