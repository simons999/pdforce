"""
Database abstraction layer supporting both SQLite (local dev) and PostgreSQL (production).

Provides a `Database` wrapper with `fetch_all`, `fetch_one`, `execute`, `executemany`,
and `commit` methods. When using PostgreSQL, `?` placeholders are auto-translated to
`$1, $2, ...` numbered params.
"""

from __future__ import annotations

import re

import aiosqlite

from app.core.config import DATABASE_PATH, DATABASE_URL, IS_POSTGRES

_db: Database | None = None


# ── Placeholder translation ──────────────────────────────────────────────────

_PLACEHOLDER_RE = re.compile(r"\?")


def _translate_placeholders(sql: str) -> str:
    """Replace `?` with `$1, $2, ...` for PostgreSQL, skipping single-quoted strings."""
    parts: list[str] = []
    counter = 0
    in_quote = False
    i = 0
    while i < len(sql):
        ch = sql[i]
        if ch == "'" and not in_quote:
            in_quote = True
            # Find closing quote (handle escaped '')
            j = i + 1
            while j < len(sql):
                if sql[j] == "'":
                    if j + 1 < len(sql) and sql[j + 1] == "'":
                        j += 2
                        continue
                    break
                j += 1
            parts.append(sql[i : j + 1])
            i = j + 1
            in_quote = False
            continue
        if ch == "?":
            counter += 1
            parts.append(f"${counter}")
            i += 1
            continue
        parts.append(ch)
        i += 1
    return "".join(parts)


# ── Schema ────────────────────────────────────────────────────────────────────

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

# PostgreSQL schema: individual statements, SERIAL instead of AUTOINCREMENT
PG_SCHEMA_STATEMENTS = [
    """CREATE TABLE IF NOT EXISTS project (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS sectors (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
        color TEXT NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS companies (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, org_number TEXT UNIQUE NOT NULL,
        sector TEXT NOT NULL, notes TEXT DEFAULT '',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS pdfs (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        filename TEXT NOT NULL, original_filename TEXT NOT NULL,
        fiscal_year INTEGER, page_count INTEGER, tables_detected INTEGER DEFAULT 0,
        file_path TEXT NOT NULL,
        status TEXT DEFAULT 'uploaded' CHECK(status IN (
            'uploaded','queued','extracting','extracted','validating',
            'passed','failed','retrying','manual_review','manual_entry')),
        attempt_count INTEGER DEFAULT 0, quality_score INTEGER DEFAULT 0,
        processing_started_at TIMESTAMP, processing_completed_at TIMESTAMP,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS extracted_data (
        id TEXT PRIMARY KEY,
        pdf_id TEXT NOT NULL REFERENCES pdfs(id) ON DELETE CASCADE,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        fiscal_year INTEGER NOT NULL, field_category TEXT NOT NULL,
        field_key TEXT NOT NULL, field_value REAL, unit TEXT DEFAULT 'SEK',
        confidence_score REAL DEFAULT 0, source_page INTEGER,
        source TEXT DEFAULT 'auto',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(pdf_id, field_key))""",
    """CREATE TABLE IF NOT EXISTS validation_results (
        id TEXT PRIMARY KEY,
        pdf_id TEXT NOT NULL REFERENCES pdfs(id) ON DELETE CASCADE,
        check_name TEXT NOT NULL, passed BOOLEAN NOT NULL, detail TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS processing_log (
        id SERIAL PRIMARY KEY,
        pdf_id TEXT REFERENCES pdfs(id),
        company_id TEXT REFERENCES companies(id),
        event_type TEXT NOT NULL, message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY, value TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS ai_usage_log (
        id SERIAL PRIMARY KEY,
        pdf_id TEXT REFERENCES pdfs(id),
        prompt_type TEXT NOT NULL, model TEXT NOT NULL,
        input_tokens INTEGER, output_tokens INTEGER,
        duration_seconds REAL, success BOOLEAN, error TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS pipeline_runs (
        id TEXT PRIMARY KEY, started_at TIMESTAMP NOT NULL,
        completed_at TIMESTAMP,
        status TEXT DEFAULT 'running' CHECK(status IN ('running','completed','cancelled','failed')),
        mode TEXT NOT NULL, total_pdfs INTEGER DEFAULT 0,
        passed INTEGER DEFAULT 0, failed INTEGER DEFAULT 0,
        manual_review INTEGER DEFAULT 0, duration_seconds REAL, company_ids TEXT)""",
    """CREATE TABLE IF NOT EXISTS exports (
        id TEXT PRIMARY KEY,
        type TEXT DEFAULT 'financial' CHECK(type IN ('financial','combined')),
        status TEXT DEFAULT 'generating' CHECK(status IN ('generating','ready','failed')),
        formats TEXT NOT NULL, company_count INTEGER, file_count INTEGER,
        total_size_bytes INTEGER, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    """CREATE TABLE IF NOT EXISTS export_files (
        id TEXT PRIMARY KEY,
        export_id TEXT NOT NULL REFERENCES exports(id) ON DELETE CASCADE,
        filename TEXT NOT NULL, format TEXT NOT NULL, size_bytes INTEGER,
        file_path TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS funding_rounds (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
        round_type TEXT NOT NULL CHECK(round_type IN (
            'pre_seed','seed','angel','series_a','series_b','series_c',
            'series_d_plus','bridge','convertible_note','grant','debt','other')),
        date TEXT NOT NULL, amount REAL NOT NULL,
        currency TEXT NOT NULL DEFAULT 'SEK', amount_sek REAL NOT NULL,
        valuation REAL, lead_investor TEXT, other_investors TEXT,
        source_url TEXT, notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)""",
    "CREATE INDEX IF NOT EXISTS idx_funding_rounds_company ON funding_rounds(company_id)",
    "CREATE INDEX IF NOT EXISTS idx_funding_rounds_date ON funding_rounds(date)",
]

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


# ── Database wrapper ─────────────────────────────────────────────────────────


class Database:
    """Thin wrapper providing a unified interface over aiosqlite and asyncpg."""

    def __init__(self) -> None:
        self._is_pg = IS_POSTGRES
        self._sqlite: aiosqlite.Connection | None = None
        self._pg_pool = None  # asyncpg.Pool

    # ── Connection lifecycle ─────────────────────────────────────────────────

    async def connect(self) -> None:
        if self._is_pg:
            import asyncpg
            url = DATABASE_URL
            # asyncpg needs postgresql:// (not postgres://)
            if url.startswith("postgres://"):
                url = "postgresql://" + url[len("postgres://"):]
            self._pg_pool = await asyncpg.create_pool(url, min_size=2, max_size=10)
        else:
            DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
            self._sqlite = await aiosqlite.connect(str(DATABASE_PATH))
            self._sqlite.row_factory = aiosqlite.Row
            await self._sqlite.execute("PRAGMA journal_mode=WAL")
            await self._sqlite.execute("PRAGMA foreign_keys=ON")

    async def close(self) -> None:
        if self._is_pg and self._pg_pool:
            await self._pg_pool.close()
            self._pg_pool = None
        elif self._sqlite:
            await self._sqlite.close()
            self._sqlite = None

    # ── Query methods ────────────────────────────────────────────────────────

    async def fetch_all(self, sql: str, params: tuple | list = ()) -> list:
        """Execute a SELECT and return all rows."""
        if self._is_pg:
            translated = _translate_placeholders(sql)
            async with self._pg_pool.acquire() as conn:
                return await conn.fetch(translated, *params)
        else:
            cursor = await self._sqlite.execute(sql, params)
            return await cursor.fetchall()

    async def fetch_one(self, sql: str, params: tuple | list = ()):
        """Execute a SELECT and return one row or None."""
        if self._is_pg:
            translated = _translate_placeholders(sql)
            async with self._pg_pool.acquire() as conn:
                return await conn.fetchrow(translated, *params)
        else:
            cursor = await self._sqlite.execute(sql, params)
            return await cursor.fetchone()

    async def execute(self, sql: str, params: tuple | list = ()) -> None:
        """Execute an INSERT/UPDATE/DELETE statement."""
        if self._is_pg:
            translated = _translate_placeholders(sql)
            async with self._pg_pool.acquire() as conn:
                await conn.execute(translated, *params)
        else:
            await self._sqlite.execute(sql, params)

    async def executemany(self, sql: str, params_list: list) -> None:
        """Execute a statement with multiple parameter sets."""
        if self._is_pg:
            translated = _translate_placeholders(sql)
            async with self._pg_pool.acquire() as conn:
                for params in params_list:
                    await conn.execute(translated, *params)
        else:
            await self._sqlite.executemany(sql, params_list)

    async def commit(self) -> None:
        """Commit for SQLite; no-op for PostgreSQL (auto-commit per statement)."""
        if not self._is_pg and self._sqlite:
            await self._sqlite.commit()


# ── Public API (unchanged signatures) ────────────────────────────────────────


async def get_db() -> Database:
    """Return the shared Database wrapper."""
    global _db
    if _db is None:
        raise RuntimeError("Database not initialized. Call init_db() first.")
    return _db


# ── SQLite migrations (only run for SQLite) ──────────────────────────────────


async def _migrate_companies_drop_check(db: Database) -> None:
    """Recreate companies table without the sector CHECK constraint (existing DBs)."""
    row = await db.fetch_one(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='companies'"
    )
    if row is None:
        return
    create_sql: str = row[0]
    if "CHECK" not in create_sql:
        return

    await db.execute("PRAGMA foreign_keys=OFF")
    await db._sqlite.executescript("""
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
    db: Database, table: str, columns: list[tuple[str, str]]
) -> None:
    """Add columns to a table if they don't already exist (idempotent). SQLite only."""
    rows = await db.fetch_all(f"PRAGMA table_info({table})")
    existing = {row[1] for row in rows}
    for col_name, col_type in columns:
        if col_name not in existing:
            await db.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}")


async def _migrate_pdfs_add_manual_entry(db: Database) -> None:
    """Recreate pdfs table with manual_entry in CHECK constraint if needed."""
    row = await db.fetch_one(
        "SELECT sql FROM sqlite_master WHERE type='table' AND name='pdfs'"
    )
    if row is None:
        return
    create_sql: str = row[0]
    if "manual_entry" in create_sql:
        return

    await db.execute("PRAGMA foreign_keys=OFF")
    await db._sqlite.executescript("""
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


# ── init / close ─────────────────────────────────────────────────────────────


async def init_db() -> None:
    """Open the database connection, create tables, run migrations, seed defaults."""
    global _db
    _db = Database()
    await _db.connect()

    if IS_POSTGRES:
        # Create all tables via individual statements
        for stmt in PG_SCHEMA_STATEMENTS:
            await _db.execute(stmt)
    else:
        # SQLite: run migrations first, then create schema
        await _migrate_companies_drop_check(_db)
        await _db._sqlite.executescript(SCHEMA_SQL)

        await _migrate_add_columns(_db, "pdfs", [
            ("processing_started_at", "TIMESTAMP"),
            ("processing_completed_at", "TIMESTAMP"),
            ("quality_score", "INTEGER DEFAULT 0"),
        ])
        await _migrate_add_columns(_db, "extracted_data", [
            ("source", "TEXT DEFAULT 'auto'"),
        ])
        await _migrate_add_columns(_db, "exports", [
            ("type", "TEXT DEFAULT 'financial'"),
        ])
        await _migrate_pdfs_add_manual_entry(_db)

    # Seed default settings (skip if already set)
    for key, value in DEFAULT_SETTINGS.items():
        await _db.execute(
            "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT DO NOTHING",
            (key, value),
        )

    # Seed default sectors (skip if already set)
    for sect_id, name, slug, color in DEFAULT_SECTORS:
        await _db.execute(
            "INSERT INTO sectors (id, name, slug, color) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING",
            (sect_id, name, slug, color),
        )

    await _db.commit()


async def close_db() -> None:
    """Close the database connection."""
    global _db
    if _db is not None:
        await _db.close()
        _db = None
