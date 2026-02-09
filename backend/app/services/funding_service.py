"""Funding round CRUD service for the FundFlow module."""

import csv
import io
import re
import statistics
import uuid
from datetime import datetime, date

from app.core.database import get_db

ROUND_TYPE_LABELS = {
    "pre_seed": "Pre-seed",
    "seed": "Seed",
    "angel": "Angel",
    "series_a": "Series A",
    "series_b": "Series B",
    "series_c": "Series C",
    "series_d_plus": "Series D+",
    "bridge": "Bridge",
    "convertible_note": "Convertible Note",
    "grant": "Grant",
    "debt": "Debt",
    "other": "Other",
}

VALID_ROUND_TYPES = set(ROUND_TYPE_LABELS.keys())

# Map human-readable names to slugs (case-insensitive)
_ROUND_TYPE_ALIASES: dict[str, str] = {}
for slug, label in ROUND_TYPE_LABELS.items():
    _ROUND_TYPE_ALIASES[slug] = slug
    _ROUND_TYPE_ALIASES[label.lower()] = slug
    _ROUND_TYPE_ALIASES[label.lower().replace("-", "_")] = slug
    _ROUND_TYPE_ALIASES[slug.replace("_", " ")] = slug
# Extra aliases
_ROUND_TYPE_ALIASES["preseed"] = "pre_seed"
_ROUND_TYPE_ALIASES["pre seed"] = "pre_seed"
_ROUND_TYPE_ALIASES["series d"] = "series_d_plus"
_ROUND_TYPE_ALIASES["series d+"] = "series_d_plus"
_ROUND_TYPE_ALIASES["convertible"] = "convertible_note"
_ROUND_TYPE_ALIASES["note"] = "convertible_note"


def _normalize_round_type(raw: str) -> str | None:
    """Convert a round type string to a valid slug. Returns None if unrecognized."""
    key = raw.strip().lower().replace("-", "_")
    if key in VALID_ROUND_TYPES:
        return key
    return _ROUND_TYPE_ALIASES.get(key)


def _parse_date(raw: str) -> str | None:
    """Parse various date formats into ISO date string (YYYY-MM-DD)."""
    raw = raw.strip()
    # Try ISO format first
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%m/%d/%Y", "%Y%m%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    # Try dateutil-style month names
    for fmt in ("%B %d %Y", "%B %d, %Y", "%d %B %Y", "%b %d %Y", "%b %d, %Y"):
        try:
            return datetime.strptime(raw, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _strip_org_number(org: str) -> str:
    """Strip dashes and spaces from org number for matching."""
    return re.sub(r"[\s\-]", "", org.strip())


def _add_calculated_fields(rounds: list[dict]) -> list[dict]:
    """Add days_since_previous and round_type_label to each round."""
    # Sort by date
    rounds.sort(key=lambda r: r.get("date", ""))
    prev_date = None
    for r in rounds:
        r["round_type_label"] = ROUND_TYPE_LABELS.get(r["round_type"], r["round_type"])
        try:
            current = date.fromisoformat(r["date"])
        except (ValueError, TypeError):
            r["days_since_previous"] = None
            continue
        if prev_date is not None:
            r["days_since_previous"] = (current - prev_date).days
        else:
            r["days_since_previous"] = None
        prev_date = current
    return rounds


class FundingService:
    """Manages funding round data for the FundFlow module."""

    async def get_all_rounds(
        self, company_id: str | None = None, sector: str | None = None
    ) -> list[dict]:
        db = await get_db()
        query = (
            "SELECT f.*, c.name AS company_name, c.org_number, c.sector "
            "FROM funding_rounds f "
            "JOIN companies c ON f.company_id = c.id"
        )
        params: list = []
        clauses: list[str] = []
        if company_id:
            clauses.append("f.company_id = ?")
            params.append(company_id)
        if sector:
            clauses.append("c.sector = ?")
            params.append(sector)
        if clauses:
            query += " WHERE " + " AND ".join(clauses)
        query += " ORDER BY c.name, f.date"

        cursor = await db.execute(query, params)
        rows = [dict(r) for r in await cursor.fetchall()]

        # Group by company to calculate days_since_previous
        by_company: dict[str, list[dict]] = {}
        for r in rows:
            by_company.setdefault(r["company_id"], []).append(r)
        result = []
        for company_rounds in by_company.values():
            result.extend(_add_calculated_fields(company_rounds))
        return result

    async def get_company_rounds(self, company_id: str) -> list[dict]:
        db = await get_db()
        cursor = await db.execute(
            "SELECT f.*, c.name AS company_name, c.org_number, c.sector "
            "FROM funding_rounds f "
            "JOIN companies c ON f.company_id = c.id "
            "WHERE f.company_id = ? ORDER BY f.date",
            (company_id,),
        )
        rounds = [dict(r) for r in await cursor.fetchall()]
        return _add_calculated_fields(rounds)

    async def add_round(self, data: dict) -> dict:
        db = await get_db()

        # Validate company exists
        cursor = await db.execute(
            "SELECT id FROM companies WHERE id = ?", (data["company_id"],)
        )
        if not await cursor.fetchone():
            raise ValueError(f"Company {data['company_id']} not found")

        round_id = f"fund_{uuid.uuid4().hex[:8]}"
        currency = data.get("currency", "SEK")
        amount = data["amount"]
        amount_sek = data.get("amount_sek")
        if amount_sek is None:
            amount_sek = amount  # default: assume SEK if not provided

        await db.execute(
            "INSERT INTO funding_rounds "
            "(id, company_id, round_type, date, amount, currency, amount_sek, "
            "valuation, lead_investor, other_investors, source_url, notes) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (
                round_id, data["company_id"], data["round_type"], data["date"],
                amount, currency, amount_sek,
                data.get("valuation"), data.get("lead_investor"),
                data.get("other_investors"), data.get("source_url"),
                data.get("notes"),
            ),
        )

        # Log to processing_log
        await db.execute(
            "INSERT INTO processing_log (company_id, event_type, message) "
            "VALUES (?, 'funding_added', ?)",
            (data["company_id"], f"Added {data['round_type']} round: {amount_sek:,.0f} SEK"),
        )
        await db.commit()

        # Return full round with calculated fields
        rounds = await self.get_company_rounds(data["company_id"])
        return next((r for r in rounds if r["id"] == round_id), rounds[-1])

    async def update_round(self, round_id: str, data: dict) -> dict | None:
        db = await get_db()

        cursor = await db.execute(
            "SELECT * FROM funding_rounds WHERE id = ?", (round_id,)
        )
        existing = await cursor.fetchone()
        if not existing:
            return None

        existing = dict(existing)
        updates = {}
        for field in (
            "round_type", "date", "amount", "currency", "amount_sek",
            "valuation", "lead_investor", "other_investors", "source_url", "notes",
        ):
            if field in data and data[field] is not None:
                updates[field] = data[field]

        if not updates:
            rounds = await self.get_company_rounds(existing["company_id"])
            return next((r for r in rounds if r["id"] == round_id), None)

        updates["updated_at"] = datetime.utcnow().isoformat()
        set_clause = ", ".join(f"{k} = ?" for k in updates)
        values = list(updates.values()) + [round_id]
        await db.execute(
            f"UPDATE funding_rounds SET {set_clause} WHERE id = ?", values
        )

        # Log
        await db.execute(
            "INSERT INTO processing_log (company_id, event_type, message) "
            "VALUES (?, 'funding_updated', ?)",
            (existing["company_id"], f"Updated funding round {round_id}"),
        )
        await db.commit()

        rounds = await self.get_company_rounds(existing["company_id"])
        return next((r for r in rounds if r["id"] == round_id), None)

    async def delete_round(self, round_id: str) -> bool:
        db = await get_db()
        cursor = await db.execute(
            "SELECT company_id, round_type, amount_sek FROM funding_rounds WHERE id = ?",
            (round_id,),
        )
        row = await cursor.fetchone()
        if not row:
            return False

        await db.execute("DELETE FROM funding_rounds WHERE id = ?", (round_id,))
        await db.execute(
            "INSERT INTO processing_log (company_id, event_type, message) "
            "VALUES (?, 'funding_deleted', ?)",
            (row["company_id"], f"Deleted {row['round_type']} round: {row['amount_sek']:,.0f} SEK"),
        )
        await db.commit()
        return True

    async def bulk_import(self, csv_bytes: bytes) -> dict:
        db = await get_db()

        # Build org_number → company_id lookup
        cursor = await db.execute("SELECT id, org_number FROM companies")
        org_map: dict[str, str] = {}
        for r in await cursor.fetchall():
            org_map[_strip_org_number(r["org_number"])] = r["id"]

        # Parse CSV
        text = csv_bytes.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))

        imported = 0
        skipped_duplicate = 0
        unmatched: list[dict] = []
        errors: list[dict] = []

        for row_num, row in enumerate(reader, start=2):  # row 1 is header
            # Normalize keys
            row = {k.strip().lower().replace(" ", "_"): v.strip() for k, v in row.items() if k}

            org_raw = row.get("company_org_number", row.get("org_number", ""))
            if not org_raw:
                errors.append({"row": row_num, "error": "Missing org_number"})
                continue

            company_id = org_map.get(_strip_org_number(org_raw))
            if not company_id:
                unmatched.append({
                    "row": row_num,
                    "org_number": org_raw,
                    "reason": "No matching company",
                })
                continue

            # Parse round type
            rt_raw = row.get("round_type", "")
            round_type = _normalize_round_type(rt_raw)
            if not round_type:
                errors.append({"row": row_num, "error": f"Invalid round_type: {rt_raw}"})
                continue

            # Parse date
            date_raw = row.get("date", "")
            parsed_date = _parse_date(date_raw)
            if not parsed_date:
                errors.append({"row": row_num, "error": f"Invalid date: {date_raw}"})
                continue

            # Parse amount
            try:
                amount_str = row.get("amount", "0").replace(",", "").replace(" ", "")
                amount = float(amount_str)
            except ValueError:
                errors.append({"row": row_num, "error": f"Invalid amount: {row.get('amount')}"})
                continue

            # Currency and amount_sek
            currency = row.get("currency", "SEK").upper() or "SEK"
            try:
                amount_sek_str = row.get("amount_sek", "").replace(",", "").replace(" ", "")
                amount_sek = float(amount_sek_str) if amount_sek_str else amount
            except ValueError:
                amount_sek = amount

            # Duplicate detection: same company + date + amount
            cursor = await db.execute(
                "SELECT id FROM funding_rounds WHERE company_id = ? AND date = ? AND amount = ?",
                (company_id, parsed_date, amount),
            )
            if await cursor.fetchone():
                skipped_duplicate += 1
                continue

            # Valuation
            valuation = None
            val_str = row.get("valuation", "").replace(",", "").replace(" ", "")
            if val_str:
                try:
                    valuation = float(val_str)
                except ValueError:
                    pass

            round_id = f"fund_{uuid.uuid4().hex[:8]}"
            await db.execute(
                "INSERT INTO funding_rounds "
                "(id, company_id, round_type, date, amount, currency, amount_sek, "
                "valuation, lead_investor, other_investors, source_url, notes) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    round_id, company_id, round_type, parsed_date,
                    amount, currency, amount_sek, valuation,
                    row.get("lead_investor", ""),
                    row.get("other_investors", ""),
                    row.get("source_url", ""),
                    row.get("notes", ""),
                ),
            )
            imported += 1

        if imported:
            await db.execute(
                "INSERT INTO processing_log (event_type, message) "
                "VALUES ('funding_bulk_import', ?)",
                (f"Bulk imported {imported} funding rounds",),
            )
            await db.commit()

        return {
            "imported": imported,
            "skipped_duplicate": skipped_duplicate,
            "unmatched": unmatched,
            "errors": errors,
        }

    async def get_company_funding_summary(self, company_id: str) -> dict:
        db = await get_db()
        cursor = await db.execute(
            "SELECT * FROM funding_rounds WHERE company_id = ? ORDER BY date",
            (company_id,),
        )
        rows = [dict(r) for r in await cursor.fetchall()]

        if not rows:
            return {
                "company_id": company_id,
                "total_rounds": 0,
                "total_raised_sek": 0,
                "latest_round": None,
                "round_types": [],
                "avg_days_between_rounds": None,
                "status": "no_data",
            }

        total_raised = sum(r["amount_sek"] for r in rows)
        latest = rows[-1]
        round_types = list(dict.fromkeys(r["round_type"] for r in rows))  # preserve order

        # Calculate avg days between rounds
        days_gaps = []
        prev = None
        for r in rows:
            try:
                current = date.fromisoformat(r["date"])
            except (ValueError, TypeError):
                continue
            if prev is not None:
                days_gaps.append((current - prev).days)
            prev = current

        avg_days = round(statistics.mean(days_gaps), 1) if days_gaps else None

        return {
            "company_id": company_id,
            "total_rounds": len(rows),
            "total_raised_sek": total_raised,
            "latest_round": {
                "type": latest["round_type"],
                "type_label": ROUND_TYPE_LABELS.get(latest["round_type"], latest["round_type"]),
                "date": latest["date"],
                "amount_sek": latest["amount_sek"],
            },
            "round_types": round_types,
            "avg_days_between_rounds": avg_days,
            "status": "complete",
        }

    async def get_funding_overview(self) -> dict:
        db = await get_db()

        # Companies with/without funding data
        cursor = await db.execute(
            "SELECT COUNT(DISTINCT company_id) FROM funding_rounds"
        )
        companies_with = (await cursor.fetchone())[0]

        cursor = await db.execute("SELECT COUNT(*) FROM companies")
        total_companies = (await cursor.fetchone())[0]
        companies_without = total_companies - companies_with

        # Total rounds
        cursor = await db.execute("SELECT COUNT(*) FROM funding_rounds")
        total_rounds = (await cursor.fetchone())[0]

        # By sector
        cursor = await db.execute(
            "SELECT c.sector, COUNT(DISTINCT f.company_id) AS companies, "
            "COUNT(f.id) AS rounds "
            "FROM funding_rounds f "
            "JOIN companies c ON f.company_id = c.id "
            "GROUP BY c.sector"
        )
        by_sector: dict[str, dict] = {}
        for r in await cursor.fetchall():
            sector = r["sector"]
            # Calculate median days between rounds for this sector
            cursor2 = await db.execute(
                "SELECT f.company_id, f.date FROM funding_rounds f "
                "JOIN companies c ON f.company_id = c.id "
                "WHERE c.sector = ? ORDER BY f.company_id, f.date",
                (sector,),
            )
            sector_rows = await cursor2.fetchall()
            gaps = []
            prev_company = None
            prev_date = None
            for sr in sector_rows:
                if sr["company_id"] != prev_company:
                    prev_company = sr["company_id"]
                    prev_date = None
                try:
                    current = date.fromisoformat(sr["date"])
                except (ValueError, TypeError):
                    continue
                if prev_date is not None:
                    gaps.append((current - prev_date).days)
                prev_date = current

            by_sector[sector] = {
                "companies": r["companies"],
                "rounds": r["rounds"],
                "median_days_between": round(statistics.median(gaps), 1) if gaps else None,
            }

        # By round type
        cursor = await db.execute(
            "SELECT round_type, COUNT(*) AS cnt, "
            "GROUP_CONCAT(amount_sek) AS amounts "
            "FROM funding_rounds GROUP BY round_type ORDER BY cnt DESC"
        )
        by_round_type: dict[str, dict] = {}
        for r in await cursor.fetchall():
            amounts = [float(a) for a in r["amounts"].split(",") if a]
            by_round_type[r["round_type"]] = {
                "count": r["cnt"],
                "label": ROUND_TYPE_LABELS.get(r["round_type"], r["round_type"]),
                "median_amount_sek": round(statistics.median(amounts), 0) if amounts else None,
            }

        return {
            "companies_with_data": companies_with,
            "companies_without_data": companies_without,
            "total_rounds": total_rounds,
            "by_sector": by_sector,
            "by_round_type": by_round_type,
        }


funding_service = FundingService()
