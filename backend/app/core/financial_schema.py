"""
Target financial schema for Swedish annual report extraction.

Each field definition contains:
- swedish_terms: list of Swedish labels to match against table rows
- description: English description of the field
- required: whether extraction should warn if this field is missing
- typical_sign: expected sign of the value ("positive", "negative", or "any")
"""

INCOME_STATEMENT_FIELDS = {
    "revenue": {
        "swedish_terms": [
            "Nettoomsättning",
            "Nettomsättning",  # common typo in PDFs
            "Nettoomsattning",
            "Net revenue",
            "Intäkter",  # sometimes used instead
        ],
        "description": "Net revenue / sales",
        "required": True,
        "typical_sign": "positive",
    },
    "other_operating_income": {
        "swedish_terms": [
            "Övriga rörelseintäkter",
            "Övr. rörelseintäkter",
            "Övriga intäkter",
        ],
        "description": "Other operating income",
        "required": False,
        "typical_sign": "positive",
    },
    "total_operating_income": {
        "swedish_terms": [
            "Summa rörelseintäkter",
            "Rörelseintäkter",
            "Summa intäkter",
        ],
        "description": "Total operating income",
        "required": False,
        "typical_sign": "positive",
    },
    "raw_materials": {
        "swedish_terms": [
            "Råvaror och förnödenheter",
            "Handelsvaror",
            "Kostnad sålda varor",
            "Kostnad för sålda varor",
        ],
        "description": "Raw materials and consumables / COGS",
        "required": False,
        "typical_sign": "negative",
    },
    "personnel_costs": {
        "swedish_terms": [
            "Personalkostnader",
            "Löner och ersättningar",
        ],
        "description": "Personnel costs",
        "required": False,
        "typical_sign": "negative",
    },
    "depreciation": {
        "swedish_terms": [
            "Avskrivningar",
            "Av- och nedskrivningar",
            "Avskrivningar av materiella och immateriella anläggningstillgångar",
        ],
        "description": "Depreciation and amortization",
        "required": False,
        "typical_sign": "negative",
    },
    "other_operating_expenses": {
        "swedish_terms": [
            "Övriga rörelsekostnader",
            "Övriga externa kostnader",
        ],
        "description": "Other operating expenses",
        "required": False,
        "typical_sign": "negative",
    },
    "operating_income": {
        "swedish_terms": [
            "Rörelseresultat",
            "Summa rörelseresultat",
        ],
        "description": "Operating income (EBIT)",
        "required": True,
        "typical_sign": "any",
    },
    "financial_income": {
        "swedish_terms": [
            "Finansiella intäkter",
            "Ränteintäkter och liknande",
            "Ränteintäkter",
            "Resultat från finansiella poster",
        ],
        "description": "Financial income",
        "required": False,
        "typical_sign": "positive",
    },
    "financial_expenses": {
        "swedish_terms": [
            "Finansiella kostnader",
            "Räntekostnader och liknande",
            "Räntekostnader",
        ],
        "description": "Financial expenses / interest expense",
        "required": False,
        "typical_sign": "negative",
    },
    "income_before_tax": {
        "swedish_terms": [
            "Resultat efter finansiella poster",
            "Resultat före skatt",
        ],
        "description": "Income before tax (EBT)",
        "required": True,
        "typical_sign": "any",
    },
    "appropriations": {
        "swedish_terms": [
            "Bokslutsdispositioner",
        ],
        "description": "Appropriations (tax-related adjustments)",
        "required": False,
        "typical_sign": "any",
    },
    "tax": {
        "swedish_terms": [
            "Skatt på årets resultat",
            "Skatt",
            "Inkomstskatt",
        ],
        "description": "Income tax",
        "required": True,
        "typical_sign": "negative",
    },
    "net_income": {
        "swedish_terms": [
            "Årets resultat",
            "Periodens resultat",
            "Nettoresultat",
        ],
        "description": "Net income",
        "required": True,
        "typical_sign": "any",
    },
}

BALANCE_SHEET_FIELDS = {
    "intangible_assets": {
        "swedish_terms": [
            "Immateriella anläggningstillgångar",
            "Summa immateriella anläggningstillgångar",
        ],
        "description": "Intangible fixed assets",
        "required": False,
        "typical_sign": "positive",
    },
    "tangible_assets": {
        "swedish_terms": [
            "Materiella anläggningstillgångar",
            "Summa materiella anläggningstillgångar",
        ],
        "description": "Tangible fixed assets",
        "required": False,
        "typical_sign": "positive",
    },
    "financial_fixed_assets": {
        "swedish_terms": [
            "Finansiella anläggningstillgångar",
            "Summa finansiella anläggningstillgångar",
        ],
        "description": "Financial fixed assets",
        "required": False,
        "typical_sign": "positive",
    },
    "non_current_assets": {
        "swedish_terms": [
            "Summa anläggningstillgångar",
        ],
        "description": "Total non-current assets",
        "required": False,
        "typical_sign": "positive",
    },
    "inventories": {
        "swedish_terms": [
            "Varulager",
            "Varulager m.m.",
        ],
        "description": "Inventories",
        "required": False,
        "typical_sign": "positive",
    },
    "accounts_receivable": {
        "swedish_terms": [
            "Kundfordringar",
        ],
        "description": "Accounts receivable",
        "required": False,
        "typical_sign": "positive",
    },
    "other_receivables": {
        "swedish_terms": [
            "Övriga fordringar",
            "Övriga kortfristiga fordringar",
        ],
        "description": "Other receivables",
        "required": False,
        "typical_sign": "positive",
    },
    "prepaid_expenses": {
        "swedish_terms": [
            "Förutbetalda kostnader och upplupna intäkter",
            "Förutbetalda kostnader",
        ],
        "description": "Prepaid expenses and accrued income",
        "required": False,
        "typical_sign": "positive",
    },
    "cash": {
        "swedish_terms": [
            "Kassa och bank",
            "Likvida medel",
            "Kassa",
        ],
        "description": "Cash and bank balances",
        "required": False,
        "typical_sign": "positive",
    },
    "current_assets": {
        "swedish_terms": [
            "Summa omsättningstillgångar",
        ],
        "description": "Total current assets",
        "required": True,
        "typical_sign": "positive",
    },
    "total_assets": {
        "swedish_terms": [
            "Summa tillgångar",
            "Balansomslutning",
        ],
        "description": "Total assets",
        "required": True,
        "typical_sign": "positive",
    },
    "share_capital": {
        "swedish_terms": [
            "Aktiekapital",
        ],
        "description": "Share capital",
        "required": False,
        "typical_sign": "positive",
    },
    "retained_earnings": {
        "swedish_terms": [
            "Balanserat resultat",
            "Balanserad vinst eller förlust",
            "Överkursfond",
        ],
        "description": "Retained earnings",
        "required": False,
        "typical_sign": "any",
    },
    "net_income_equity": {
        "swedish_terms": [
            "Årets resultat",  # on the balance sheet side
        ],
        "description": "Net income (equity section)",
        "required": False,
        "typical_sign": "any",
    },
    "total_equity": {
        "swedish_terms": [
            "Summa eget kapital",
            "Eget kapital",
        ],
        "description": "Total equity",
        "required": True,
        "typical_sign": "any",  # can be negative for startups
    },
    "untaxed_reserves": {
        "swedish_terms": [
            "Obeskattade reserver",
        ],
        "description": "Untaxed reserves",
        "required": False,
        "typical_sign": "positive",
    },
    "provisions": {
        "swedish_terms": [
            "Avsättningar",
        ],
        "description": "Provisions",
        "required": False,
        "typical_sign": "positive",
    },
    "non_current_liabilities": {
        "swedish_terms": [
            "Långfristiga skulder",
            "Summa långfristiga skulder",
        ],
        "description": "Non-current liabilities",
        "required": False,
        "typical_sign": "positive",
    },
    "accounts_payable": {
        "swedish_terms": [
            "Leverantörsskulder",
        ],
        "description": "Accounts payable",
        "required": False,
        "typical_sign": "positive",
    },
    "other_current_liabilities": {
        "swedish_terms": [
            "Övriga kortfristiga skulder",
            "Övriga skulder",
        ],
        "description": "Other current liabilities",
        "required": False,
        "typical_sign": "positive",
    },
    "accrued_expenses": {
        "swedish_terms": [
            "Upplupna kostnader och förutbetalda intäkter",
            "Upplupna kostnader",
        ],
        "description": "Accrued expenses and deferred income",
        "required": False,
        "typical_sign": "positive",
    },
    "current_liabilities": {
        "swedish_terms": [
            "Summa kortfristiga skulder",
        ],
        "description": "Total current liabilities",
        "required": True,
        "typical_sign": "positive",
    },
    "total_liabilities": {
        "swedish_terms": [
            "Summa skulder",
            "Summa skulder och eget kapital",
        ],
        "description": "Total liabilities",
        "required": True,
        "typical_sign": "positive",
    },
}

# Combined lookup: build a flat map from normalized Swedish term → (field_key, category)
# Used for quick matching during extraction
def _build_term_index() -> dict[str, tuple[str, str]]:
    """Build a lowercase term → (field_key, category) lookup."""
    index: dict[str, tuple[str, str]] = {}
    for field_key, defn in INCOME_STATEMENT_FIELDS.items():
        for term in defn["swedish_terms"]:
            index[term.lower()] = (field_key, "income_statement")
    for field_key, defn in BALANCE_SHEET_FIELDS.items():
        for term in defn["swedish_terms"]:
            index[term.lower()] = (field_key, "balance_sheet")
    return index


TERM_INDEX = _build_term_index()
