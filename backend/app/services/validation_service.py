"""
Validates extracted financial data using accounting rules and sanity checks.

9 checks (4 critical, 4 warning, 1 info):
  1. Balance sheet identity (critical)
  2. Income statement consistency (critical)
  3. Net income cross-reference (critical)
  4. Required fields present (critical)
  5. Sign convention (warning)
  6. Reasonable ranges (warning)
  7. Year-over-year sanity (warning)
  8. Subtotal consistency (warning)
  9. Extraction confidence (info)
"""

import uuid

from app.core.database import get_db

# Fields required for DuPont analysis (the thesis purpose)
REQUIRED_FIELDS = {
    "revenue",
    "operating_income",
    "income_before_tax",
    "net_income",
    "tax",
    "total_assets",
    "total_equity",
}


class ValidationService:
    """Validates extracted financial data using accounting rules and sanity checks."""

    async def validate_extraction(
        self, pdf_id: str, company_id: str, fiscal_year: int
    ) -> dict:
        """
        Run all validation checks on extracted data for one PDF.

        Returns: {
            "passed": bool,
            "score": int,
            "checks": [{"name", "category", "passed", "detail", "affected_fields"}],
            "field_count": int,
            "required_missing": list[str],
        }
        """
        db = await get_db()

        # Load extracted data
        cursor = await db.execute(
            "SELECT field_key, field_value, confidence_score FROM extracted_data WHERE pdf_id = ?",
            (pdf_id,),
        )
        rows = await cursor.fetchall()
        fields: dict[str, float | None] = {}
        field_rows: list[dict] = []
        for r in rows:
            fields[r["field_key"]] = r["field_value"]
            field_rows.append({
                "field_key": r["field_key"],
                "value": r["field_value"],
                "confidence": r["confidence_score"],
            })

        # Run all checks
        checks: list[dict] = []

        checks.append(await self.run_balance_sheet_identity(fields))
        checks.extend(await self.run_income_consistency(fields))
        checks.append(await self.run_net_income_crosscheck(fields))
        checks.append(await self.run_required_fields_check(fields))
        checks.append(await self.run_sign_convention_check(fields))
        checks.extend(await self.run_range_checks(fields))
        checks.append(await self.run_yoy_sanity_check(fields, company_id, fiscal_year))
        checks.extend(await self.run_subtotal_consistency(fields))
        checks.append(await self.run_confidence_check(field_rows))

        # Overall pass: all critical checks must pass
        critical_checks = [c for c in checks if c["category"] == "critical"]
        overall_passed = all(c["passed"] for c in critical_checks)

        required_missing = sorted(REQUIRED_FIELDS - set(fields.keys()))

        score = await self.calculate_quality_score(checks, field_rows)

        result = {
            "passed": overall_passed,
            "score": score,
            "checks": checks,
            "field_count": len(fields),
            "required_missing": required_missing,
        }

        # Save to DB
        await self.save_validation_results(pdf_id, result)

        return result

    # ── Check 1: Balance Sheet Identity (CRITICAL) ────────────────────────────

    async def run_balance_sheet_identity(self, fields: dict) -> dict:
        """Assets = Equity + Untaxed Reserves + Provisions + Liabilities."""
        total_assets = fields.get("total_assets")
        total_equity = fields.get("total_equity")
        total_liabilities = fields.get("total_liabilities")
        untaxed_reserves = fields.get("untaxed_reserves", 0) or 0
        provisions = fields.get("provisions", 0) or 0

        affected = ["total_assets", "total_equity", "total_liabilities"]

        if total_assets is None or total_equity is None:
            return {
                "name": "balance_sheet_identity",
                "category": "critical",
                "passed": False,
                "detail": "Cannot check — total_assets or total_equity missing",
                "affected_fields": affected,
            }

        # If total_liabilities is missing, try to compute from components
        if total_liabilities is None:
            current_liab = fields.get("current_liabilities")
            non_current_liab = fields.get("non_current_liabilities")
            if current_liab is not None and non_current_liab is not None:
                total_liabilities = current_liab + non_current_liab
            elif current_liab is not None:
                total_liabilities = current_liab
            else:
                return {
                    "name": "balance_sheet_identity",
                    "category": "critical",
                    "passed": False,
                    "detail": "Cannot check — total_liabilities missing and cannot be computed",
                    "affected_fields": affected,
                }

        # Check if "total_liabilities" is actually "skulder och eget kapital"
        # (i.e. total_liabilities == total_assets, meaning it's the BS total, not liabilities alone)
        if abs(total_liabilities - total_assets) < 1.0 and total_equity != 0:
            # Likely mapped "Summa skulder och eget kapital" as total_liabilities
            actual_liabilities = total_assets - total_equity - untaxed_reserves - provisions
            detail = (
                f"total_liabilities ({total_liabilities:,.0f}) equals total_assets — "
                f"likely 'Summa skulder och eget kapital'. "
                f"Actual liabilities ≈ {actual_liabilities:,.0f}"
            )
            return {
                "name": "balance_sheet_identity",
                "category": "critical",
                "passed": True,
                "detail": detail,
                "affected_fields": affected + ["untaxed_reserves", "provisions"],
            }

        # Tolerance: 1 SEK or 0.01% of total_assets, whichever is larger
        tolerance = max(1.0, abs(total_assets) * 0.0001)

        rhs = total_equity + untaxed_reserves + provisions + total_liabilities
        diff = abs(total_assets - rhs)

        if diff <= tolerance:
            return {
                "name": "balance_sheet_identity",
                "category": "critical",
                "passed": True,
                "detail": (
                    f"Assets ({total_assets:,.0f}) = "
                    f"Equity ({total_equity:,.0f}) + "
                    + (f"Untaxed reserves ({untaxed_reserves:,.0f}) + " if untaxed_reserves else "")
                    + (f"Provisions ({provisions:,.0f}) + " if provisions else "")
                    + f"Liabilities ({total_liabilities:,.0f})"
                ),
                "affected_fields": affected,
            }

        return {
            "name": "balance_sheet_identity",
            "category": "critical",
            "passed": False,
            "detail": (
                f"Assets ({total_assets:,.0f}) ≠ "
                f"Equity ({total_equity:,.0f}) + "
                + (f"Untaxed reserves ({untaxed_reserves:,.0f}) + " if untaxed_reserves else "")
                + (f"Provisions ({provisions:,.0f}) + " if provisions else "")
                + f"Liabilities ({total_liabilities:,.0f}). "
                + f"Difference: {diff:,.0f} SEK"
            ),
            "affected_fields": affected,
        }

    # ── Check 2: Income Statement Consistency (CRITICAL) ──────────────────────

    async def run_income_consistency(self, fields: dict) -> list[dict]:
        """Verify income statement flows correctly. Returns a list of sub-checks."""
        checks = []
        revenue = fields.get("revenue")

        # Tolerance: 1% of revenue, minimum 1 SEK
        tol = max(1.0, abs(revenue) * 0.01) if revenue else 1.0

        # Sub-check 2a: operating_income consistency
        operating_income = fields.get("operating_income")
        if operating_income is not None and revenue is not None:
            # Sum the components we have
            components = revenue
            for key in ("other_operating_income", "raw_materials", "personnel_costs",
                        "depreciation", "other_operating_expenses"):
                val = fields.get(key)
                if val is not None:
                    components += val

            diff = abs(operating_income - components)
            # Only check if we have at least one expense component
            has_expense = any(fields.get(k) is not None for k in
                             ("raw_materials", "personnel_costs", "depreciation",
                              "other_operating_expenses"))
            if has_expense:
                passed = diff <= tol
                checks.append({
                    "name": "income_consistency_operating",
                    "category": "critical",
                    "passed": passed,
                    "detail": (
                        f"Operating income ({operating_income:,.0f}) vs "
                        f"sum of components ({components:,.0f}), diff = {diff:,.0f}"
                        if not passed else
                        f"Operating income ({operating_income:,.0f}) consistent with components"
                    ),
                    "affected_fields": ["operating_income", "revenue"],
                })

        # Sub-check 2b: income_before_tax consistency
        income_before_tax = fields.get("income_before_tax")
        if income_before_tax is not None and operating_income is not None:
            components = operating_income
            for key in ("financial_income", "financial_expenses", "appropriations"):
                val = fields.get(key)
                if val is not None:
                    components += val

            diff = abs(income_before_tax - components)
            has_financial = any(fields.get(k) is not None for k in
                               ("financial_income", "financial_expenses", "appropriations"))
            if has_financial:
                passed = diff <= tol
                checks.append({
                    "name": "income_consistency_pretax",
                    "category": "critical",
                    "passed": passed,
                    "detail": (
                        f"Income before tax ({income_before_tax:,.0f}) vs "
                        f"operating + financial ({components:,.0f}), diff = {diff:,.0f}"
                        if not passed else
                        f"Income before tax ({income_before_tax:,.0f}) consistent with components"
                    ),
                    "affected_fields": ["income_before_tax", "operating_income"],
                })

        # Sub-check 2c: net_income = income_before_tax + tax
        net_income = fields.get("net_income")
        tax = fields.get("tax")
        if net_income is not None and income_before_tax is not None and tax is not None:
            expected = income_before_tax + tax
            diff = abs(net_income - expected)
            passed = diff <= tol
            checks.append({
                "name": "income_consistency_net",
                "category": "critical",
                "passed": passed,
                "detail": (
                    f"Net income ({net_income:,.0f}) vs "
                    f"income_before_tax ({income_before_tax:,.0f}) + tax ({tax:,.0f}) = {expected:,.0f}, "
                    f"diff = {diff:,.0f}"
                    if not passed else
                    f"Net income ({net_income:,.0f}) = income_before_tax + tax"
                ),
                "affected_fields": ["net_income", "income_before_tax", "tax"],
            })

        # If no sub-checks could run, add one noting that
        if not checks:
            checks.append({
                "name": "income_consistency",
                "category": "critical",
                "passed": True,
                "detail": "Insufficient fields to check income statement consistency (skipped)",
                "affected_fields": [],
            })

        return checks

    # ── Check 3: Net Income Cross-Reference (CRITICAL) ────────────────────────

    async def run_net_income_crosscheck(self, fields: dict) -> dict:
        """'Årets resultat' should match between IS and BS."""
        net_income = fields.get("net_income")
        net_income_equity = fields.get("net_income_equity")

        if net_income is None or net_income_equity is None:
            return {
                "name": "net_income_crosscheck",
                "category": "critical",
                "passed": True,
                "detail": "Skipped — only one of net_income / net_income_equity is present",
                "affected_fields": ["net_income", "net_income_equity"],
            }

        diff = abs(net_income - net_income_equity)
        passed = diff < 1.0
        return {
            "name": "net_income_crosscheck",
            "category": "critical",
            "passed": passed,
            "detail": (
                f"IS net_income ({net_income:,.0f}) matches BS net_income_equity ({net_income_equity:,.0f})"
                if passed else
                f"IS net_income ({net_income:,.0f}) ≠ BS net_income_equity ({net_income_equity:,.0f}), diff = {diff:,.0f}"
            ),
            "affected_fields": ["net_income", "net_income_equity"],
        }

    # ── Check 4: Required Fields (CRITICAL) ───────────────────────────────────

    async def run_required_fields_check(self, fields: dict) -> dict:
        """Check that all DuPont-required fields are present (value of 0 counts)."""
        missing = sorted(REQUIRED_FIELDS - set(fields.keys()))

        return {
            "name": "required_fields",
            "category": "critical",
            "passed": len(missing) == 0,
            "detail": (
                f"All {len(REQUIRED_FIELDS)} required fields present"
                if not missing else
                f"Missing {len(missing)} required fields: {', '.join(missing)}"
            ),
            "affected_fields": missing,
        }

    # ── Check 5: Sign Convention (WARNING) ────────────────────────────────────

    async def run_sign_convention_check(self, fields: dict) -> dict:
        """Verify values have expected signs."""
        violations: list[str] = []
        affected: list[str] = []

        # (field_key, expected, description)
        sign_rules: list[tuple[str, str, str]] = [
            ("revenue", "non_negative", "Revenue should be ≥ 0"),
            ("total_assets", "positive", "Total assets should be > 0"),
            ("personnel_costs", "non_positive", "Personnel costs should be ≤ 0"),
            ("depreciation", "non_positive", "Depreciation should be ≤ 0"),
            ("other_operating_expenses", "non_positive", "Other operating expenses should be ≤ 0"),
            ("financial_expenses", "non_positive", "Financial expenses should be ≤ 0"),
            ("current_liabilities", "non_negative", "Current liabilities should be ≥ 0"),
            ("non_current_liabilities", "non_negative", "Non-current liabilities should be ≥ 0"),
        ]

        for field_key, expected, desc in sign_rules:
            val = fields.get(field_key)
            if val is None:
                continue
            if expected == "positive" and val <= 0:
                violations.append(f"{field_key} = {val:,.0f} ({desc})")
                affected.append(field_key)
            elif expected == "non_negative" and val < 0:
                violations.append(f"{field_key} = {val:,.0f} ({desc})")
                affected.append(field_key)
            elif expected == "non_positive" and val > 0:
                violations.append(f"{field_key} = {val:,.0f} ({desc})")
                affected.append(field_key)

        # Tax is special: usually negative but can be positive (tax benefit)
        tax = fields.get("tax")
        if tax is not None and tax > 0:
            violations.append(f"tax = {tax:,.0f} (usually negative — could be a tax benefit or sign error)")
            affected.append("tax")

        # Negative equity is just a warning note
        total_equity = fields.get("total_equity")
        if total_equity is not None and total_equity < 0:
            violations.append(f"total_equity = {total_equity:,.0f} (negative equity — common for startups)")

        return {
            "name": "sign_convention",
            "category": "warning",
            "passed": len([a for a in affected]) == 0,  # only hard violations
            "detail": "; ".join(violations) if violations else "All signs correct",
            "affected_fields": affected,
        }

    # ── Check 6: Reasonable Ranges (WARNING) ──────────────────────────────────

    async def run_range_checks(self, fields: dict) -> list[dict]:
        """Flag extreme values likely indicating extraction errors."""
        checks: list[dict] = []
        revenue = fields.get("revenue")
        total_assets = fields.get("total_assets")
        total_equity = fields.get("total_equity")
        operating_income = fields.get("operating_income")

        # Operating margin
        if operating_income is not None and revenue and revenue != 0:
            margin = operating_income / revenue
            if margin < -5.0 or margin > 1.0:
                checks.append({
                    "name": "range_operating_margin",
                    "category": "warning",
                    "passed": False,
                    "detail": f"Operating margin = {margin:.1%} (outside [-500%, +100%])",
                    "affected_fields": ["operating_income", "revenue"],
                })

        # Asset turnover
        if revenue is not None and total_assets and total_assets != 0:
            turnover = revenue / total_assets
            if turnover < 0 or turnover > 50:
                checks.append({
                    "name": "range_asset_turnover",
                    "category": "warning",
                    "passed": False,
                    "detail": f"Asset turnover = {turnover:.1f} (outside [0, 50])",
                    "affected_fields": ["revenue", "total_assets"],
                })

        # Equity ratio
        if total_equity is not None and total_assets and total_assets != 0:
            equity_ratio = total_equity / total_assets
            if equity_ratio < -2.0 or equity_ratio > 1.0:
                checks.append({
                    "name": "range_equity_ratio",
                    "category": "warning",
                    "passed": False,
                    "detail": f"Equity ratio = {equity_ratio:.1%} (outside [-200%, +100%])",
                    "affected_fields": ["total_equity", "total_assets"],
                })

        # Absolute value > 100 billion SEK
        for key, val in fields.items():
            if val is not None and abs(val) > 100_000_000_000:
                checks.append({
                    "name": "range_extreme_value",
                    "category": "warning",
                    "passed": False,
                    "detail": f"{key} = {val:,.0f} exceeds 100 billion SEK (likely unit error)",
                    "affected_fields": [key],
                })

        # If no range issues found, add a passing check
        if not checks:
            checks.append({
                "name": "range_checks",
                "category": "warning",
                "passed": True,
                "detail": "All values within reasonable ranges",
                "affected_fields": [],
            })

        return checks

    # ── Check 7: Year-over-Year Sanity (WARNING) ─────────────────────────────

    async def run_yoy_sanity_check(
        self, fields: dict, company_id: str, fiscal_year: int
    ) -> dict:
        """Compare against previous year's passed data for the same company."""
        db = await get_db()

        # Find previous year's data from a passed PDF
        cursor = await db.execute(
            """SELECT ed.field_key, ed.field_value
               FROM extracted_data ed
               JOIN pdfs p ON ed.pdf_id = p.id
               WHERE p.company_id = ? AND p.fiscal_year = ? AND p.status = 'passed'
               LIMIT 100""",
            (company_id, fiscal_year - 1),
        )
        prev_rows = await cursor.fetchall()

        if not prev_rows:
            return {
                "name": "yoy_sanity",
                "category": "warning",
                "passed": True,
                "detail": f"No passed data for fiscal year {fiscal_year - 1} — skipped",
                "affected_fields": [],
            }

        prev_fields = {r["field_key"]: r["field_value"] for r in prev_rows}
        issues: list[str] = []
        affected: list[str] = []

        yoy_rules = [
            ("revenue", 5.0),
            ("total_assets", 5.0),
            ("total_equity", 10.0),
        ]

        for key, max_change in yoy_rules:
            curr = fields.get(key)
            prev = prev_fields.get(key)
            if curr is None or prev is None or prev == 0:
                continue
            change = abs(curr - prev) / abs(prev)
            if change > max_change:
                issues.append(
                    f"{key}: {prev:,.0f} → {curr:,.0f} ({change:.0%} change, threshold {max_change:.0%})"
                )
                affected.append(key)

        # Sign flips (except net_income which commonly flips)
        for key in ("revenue", "total_assets", "total_equity", "operating_income"):
            curr = fields.get(key)
            prev = prev_fields.get(key)
            if curr is not None and prev is not None and curr != 0 and prev != 0:
                if (curr > 0) != (prev > 0):
                    issues.append(f"{key}: sign flipped ({prev:,.0f} → {curr:,.0f})")
                    if key not in affected:
                        affected.append(key)

        return {
            "name": "yoy_sanity",
            "category": "warning",
            "passed": len(issues) == 0,
            "detail": "; ".join(issues) if issues else f"YoY comparison with {fiscal_year - 1} looks reasonable",
            "affected_fields": affected,
        }

    # ── Check 8: Subtotal Consistency (WARNING) ───────────────────────────────

    async def run_subtotal_consistency(self, fields: dict) -> list[dict]:
        """Check that sub-items add up to their totals."""
        checks: list[dict] = []

        # Current assets + non-current assets ≈ total assets
        current_assets = fields.get("current_assets")
        non_current_assets = fields.get("non_current_assets")
        total_assets = fields.get("total_assets")
        if current_assets is not None and non_current_assets is not None and total_assets is not None:
            expected = current_assets + non_current_assets
            tolerance = max(1.0, abs(total_assets) * 0.05)
            diff = abs(total_assets - expected)
            passed = diff <= tolerance
            checks.append({
                "name": "subtotal_assets",
                "category": "warning",
                "passed": passed,
                "detail": (
                    f"current_assets ({current_assets:,.0f}) + non_current_assets ({non_current_assets:,.0f}) "
                    f"= {expected:,.0f} vs total_assets ({total_assets:,.0f}), diff = {diff:,.0f}"
                    if not passed else
                    f"Asset subtotals consistent (diff = {diff:,.0f})"
                ),
                "affected_fields": ["current_assets", "non_current_assets", "total_assets"],
            })

        # Current liabilities + non-current liabilities ≈ total liabilities
        current_liab = fields.get("current_liabilities")
        non_current_liab = fields.get("non_current_liabilities")
        total_liab = fields.get("total_liabilities")
        if current_liab is not None and non_current_liab is not None and total_liab is not None:
            expected = current_liab + non_current_liab
            tolerance = max(1.0, abs(total_liab) * 0.05) if total_liab else 1.0
            diff = abs(total_liab - expected)
            passed = diff <= tolerance
            checks.append({
                "name": "subtotal_liabilities",
                "category": "warning",
                "passed": passed,
                "detail": (
                    f"current ({current_liab:,.0f}) + non_current ({non_current_liab:,.0f}) "
                    f"= {expected:,.0f} vs total_liabilities ({total_liab:,.0f}), diff = {diff:,.0f}"
                    if not passed else
                    f"Liability subtotals consistent (diff = {diff:,.0f})"
                ),
                "affected_fields": ["current_liabilities", "non_current_liabilities", "total_liabilities"],
            })

        # Equity components ≈ total_equity (approximate — may have other components)
        share_capital = fields.get("share_capital")
        retained_earnings = fields.get("retained_earnings")
        net_income_eq = fields.get("net_income_equity")
        total_equity = fields.get("total_equity")
        if total_equity is not None:
            eq_components = [v for v in (share_capital, retained_earnings, net_income_eq)
                            if v is not None]
            if len(eq_components) >= 2:
                expected = sum(eq_components)
                tolerance = max(1.0, abs(total_equity) * 0.05)
                diff = abs(total_equity - expected)
                passed = diff <= tolerance
                checks.append({
                    "name": "subtotal_equity",
                    "category": "warning",
                    "passed": passed,
                    "detail": (
                        f"Equity components sum to {expected:,.0f} vs total_equity ({total_equity:,.0f}), "
                        f"diff = {diff:,.0f} (may have other equity items)"
                        if not passed else
                        f"Equity subtotals approximately consistent (diff = {diff:,.0f})"
                    ),
                    "affected_fields": ["total_equity", "share_capital", "retained_earnings", "net_income_equity"],
                })

        if not checks:
            checks.append({
                "name": "subtotal_consistency",
                "category": "warning",
                "passed": True,
                "detail": "Insufficient sub-components to check subtotals (skipped)",
                "affected_fields": [],
            })

        return checks

    # ── Check 9: Extraction Confidence (INFO) ─────────────────────────────────

    async def run_confidence_check(self, field_rows: list[dict]) -> dict:
        """Report on overall extraction confidence."""
        if not field_rows:
            return {
                "name": "confidence",
                "category": "info",
                "passed": True,
                "detail": "No fields extracted",
                "affected_fields": [],
            }

        # Get confidence threshold from settings
        db = await get_db()
        cursor = await db.execute("SELECT value FROM settings WHERE key = 'confidence_threshold'")
        row = await cursor.fetchone()
        threshold = int(row["value"]) if row else 70

        confidences = [f["confidence"] for f in field_rows if f["confidence"] is not None]
        if not confidences:
            return {
                "name": "confidence",
                "category": "info",
                "passed": True,
                "detail": "No confidence scores available",
                "affected_fields": [],
            }

        avg_conf = sum(confidences) / len(confidences)
        below_threshold = [f for f in field_rows
                          if f["confidence"] is not None and f["confidence"] < threshold]
        very_low = [f for f in field_rows
                    if f["confidence"] is not None and f["confidence"] < 60]

        details = [f"Average confidence: {avg_conf:.0f}%"]
        if below_threshold:
            details.append(f"{len(below_threshold)} fields below threshold ({threshold}%)")
        if very_low:
            low_names = ", ".join(f["field_key"] for f in very_low)
            details.append(f"Very low confidence (<60%): {low_names}")

        return {
            "name": "confidence",
            "category": "info",
            "passed": True,  # info checks never fail
            "detail": "; ".join(details),
            "affected_fields": [f["field_key"] for f in very_low],
        }

    # ── Quality Score ─────────────────────────────────────────────────────────

    async def calculate_quality_score(
        self, checks: list[dict], field_rows: list[dict]
    ) -> int:
        """Calculate 0-100 quality score."""
        score = 100

        for check in checks:
            if not check["passed"]:
                if check["category"] == "critical":
                    score -= 25
                elif check["category"] == "warning":
                    score -= 10

        # Confidence penalty
        if field_rows:
            confidences = [f["confidence"] for f in field_rows if f["confidence"] is not None]
            if confidences:
                avg_conf = sum(confidences) / len(confidences)
                if avg_conf < 80:
                    score -= 10

        # Missing required fields penalty
        field_keys = {f["field_key"] for f in field_rows}
        missing_required = REQUIRED_FIELDS - field_keys
        score -= 5 * len(missing_required)

        # Bonus: all critical pass + high confidence
        critical_all_pass = all(c["passed"] for c in checks if c["category"] == "critical")
        if critical_all_pass and field_rows:
            confidences = [f["confidence"] for f in field_rows if f["confidence"] is not None]
            if confidences and sum(confidences) / len(confidences) > 90:
                score = max(score, 90)

        return max(0, min(100, score))

    # ── Save Results ──────────────────────────────────────────────────────────

    async def save_validation_results(self, pdf_id: str, validation_result: dict) -> None:
        """Save all check results to the database and update quality_score on the PDF."""
        db = await get_db()

        # Clear previous validation results
        await db.execute("DELETE FROM validation_results WHERE pdf_id = ?", (pdf_id,))

        for check in validation_result["checks"]:
            await db.execute(
                """INSERT INTO validation_results (id, pdf_id, check_name, passed, detail)
                   VALUES (?, ?, ?, ?, ?)""",
                (
                    f"val_{uuid.uuid4().hex[:8]}",
                    pdf_id,
                    check["name"],
                    check["passed"],
                    check["detail"],
                ),
            )

        # Write quality_score to the pdfs table
        score = validation_result.get("score", 0)
        await db.execute(
            "UPDATE pdfs SET quality_score = ? WHERE id = ?",
            (score, pdf_id),
        )

        await db.commit()
