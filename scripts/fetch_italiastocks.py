#!/usr/bin/env python3
"""
fetch_italiastocks.py

Automatic fetch of ItalyStocks weekly data from
https://www.italiastocks.com/wp-content/uploads/forecaster/ops_ita_mib.html

Logic:
1. Calculate target_date = last Friday before today
2. Check if dati_segnali.db already has data for target_date
3. If yes → exit (already loaded)
4. If no → fetch HTML table, parse, update Excel, upload to Flask backend
"""

import sys
import os
import re
import sqlite3
import requests
from datetime import datetime, timedelta

# ── Config ──────────────────────────────────────────────────────────────────
PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCEL_PATH = os.path.join(PROJECT_DIR, "ItalianStocks-web_Segnali_template.xlsx")
DB_PATH = os.path.join(PROJECT_DIR, "dati_segnali.db")
FLASK_URL = "http://127.0.0.1:5000"
DATA_URL = "https://www.italiastocks.com/wp-content/uploads/forecaster/ops_ita_mib.html"
# ─────────────────────────────────────────────────────────────────────────────

# Column mapping: HTML table index → Excel column letter (0-based)
# HTML cols: 0=Titolo, 1=Flag, 2=RatingDN, 3=RatingUP, 4=YtD%,
#            5=TrendTattico, 6=WinLoss, 7=Forecaster, 8=TrendOperatività,
#            9=Last, 10=Data
COL_MAP = {
    0: "C",   # Titolo
    2: "E",   # Rating DN
    3: "F",   # Rating UP
    4: "G",   # YtD%
    5: "H",   # Trend Tattico
    6: "I",   # Win/Loss
    8: "K",   # Trend e operatività
    9: "L",   # Last
    10: "M",  # Data
}


def log(msg):
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def last_friday():
    """Return the most recent Friday before or on today."""
    today = datetime.now()
    # weekday(): Monday=0, Tuesday=1, ..., Friday=4, Saturday=5, Sunday=6
    days_since_friday = (today.weekday() - 4) % 7
    lf = today - timedelta(days=days_since_friday)
    return lf.strftime("%Y-%m-%d")


def already_in_db(target_date):
    """Check if data for target_date already exists in DB."""
    try:
        conn = sqlite3.connect(DB_PATH)
        cursor = conn.cursor()
        # DataSheet is stored as "YYYY-MM-DD 00:00:00" string
        cursor.execute(
            'SELECT COUNT(*) FROM segnali_storici WHERE "DataSheet" LIKE ?',
            (f"{target_date}%",),
        )
        count = cursor.fetchone()[0]
        conn.close()
        return count > 0
    except (sqlite3.OperationalError, sqlite3.DatabaseError):
        return False


def build_ticker_mapping():
    """Read Titolo→Ticker mapping from Excel info sheet."""
    try:
        import openpyxl
    except ImportError:
        log("ERROR: openpyxl not installed. Run: uv pip install openpyxl")
        sys.exit(1)

    wb = openpyxl.load_workbook(EXCEL_PATH)
    if "info" not in wb.sheetnames:
        log("ERROR: 'info' sheet not found in Excel template")
        sys.exit(1)

    ws = wb["info"]
    mapping = {}
    for r in range(3, ws.max_row + 1):
        titolo = ws.cell(r, 1).value
        ticker = ws.cell(r, 2).value
        if titolo and ticker:
            mapping[titolo.strip()] = ticker.strip()
    wb.close()
    log(f"Loaded {len(mapping)} ticker mappings from info sheet")
    return mapping


def fetch_html():
    """Fetch the ops_ita_mib.html with a random cache-buster."""
    cache_buster = datetime.now().timestamp()
    url = f"{DATA_URL}?r={int(cache_buster)}"
    resp = requests.get(url, timeout=30)
    resp.encoding = "utf-8"
    resp.raise_for_status()
    return resp.text


def parse_table(html):
    """Parse HTML table into list of dicts."""
    import html as html_mod

    rows_data = []

    # Extract all table rows (skip thead)
    row_pattern = re.compile(r"<tr[^>]*>(.*?)</tr>", re.DOTALL | re.IGNORECASE)
    cell_pattern = re.compile(r"<td[^>]*>(.*?)</td>", re.DOTALL | re.IGNORECASE)

    all_rows = row_pattern.findall(html)

    for row_html in all_rows[1:]:  # skip header (first <tr> is thead)
        cells = cell_pattern.findall(row_html)
        if len(cells) < 11:
            continue

        raw = []
        for c in cells:
            # Strip HTML tags, decode entities
            clean = re.sub(r"<[^>]*>", "", c)
            clean = html_mod.unescape(clean).strip()
            raw.append(clean)

        if not raw[0]:  # skip empty rows
            continue

        rows_data.append(raw)

    log(f"Parsed {len(rows_data)} rows from HTML table")
    return rows_data


def build_excel_rows(parsed_rows, ticker_map, target_date):
    """Build Excel rows (list of 13-element lists for cols A-M)."""
    excel_rows = []
    # Headers (row 1 in Excel)
    headers = [
        "Ticker Yahoo", "Tag", "Titolo", "",
        "Rating DN", "Rating UP", "YtD%", "Trend Tattico",
        "Win/Loss", "Forecaster", "Trend e operatività",
        "Last", "Data",
    ]
    excel_rows.append(headers)

    for row in parsed_rows:
        titolo = row[0] if len(row) > 0 else ""
        rating_dn = row[2] if len(row) > 2 else ""
        rating_up = row[3] if len(row) > 3 else ""
        ytd = parse_number(row[4]) if len(row) > 4 else ""
        trend_tattico = row[5] if len(row) > 5 else ""
        win_loss = row[6] if len(row) > 6 else ""
        trend_op = row[8] if len(row) > 8 else ""
        last_price = parse_number(row[9]) if len(row) > 9 else ""

        # Parse date from table or use target_date
        raw_date = row[10] if len(row) > 10 else target_date
        data_col = parse_date(raw_date)

        # Lookup ticker
        ticker = ticker_map.get(titolo, "")

        # Tag: indice for FTSEMIB40
        tag = "indice" if titolo == "FTSEMIB40" else ""

        excel_row = [
            ticker,     # A: Ticker Yahoo
            tag,        # B: Tag
            titolo,     # C: Titolo
            "",         # D: (empty)
            rating_dn,  # E: Rating DN
            rating_up,  # F: Rating UP
            ytd,        # G: YtD% (float)
            trend_tattico,  # H: Trend Tattico
            win_loss,   # I: Win/Loss
            "",         # J: Forecaster (empty)
            trend_op,   # K: Trend e operatività
            last_price, # L: Last (float)
            data_col,   # M: Data (datetime)
        ]
        excel_rows.append(excel_row)

    return excel_rows


def parse_number(value):
    """Convert string to float, return empty string if not possible."""
    if not value or value == "-":
        return ""
    cleaned = value.replace("\u20ac", "").replace("€", "").replace(",", ".").strip()
    try:
        return float(cleaned)
    except (ValueError, TypeError):
        return ""


def parse_date(value):
    """Convert date string to datetime.date object."""
    from datetime import date

    if not value:
        return ""
    clean = value.strip()[:10]
    try:
        parts = clean.split("-")
        if len(parts) == 3:
            return date(int(parts[0]), int(parts[1]), int(parts[2]))
    except (ValueError, IndexError):
        pass
    return clean


def update_excel(excel_rows, target_date):
    """Append a new sheet to the Excel workbook with the scraped data."""
    import openpyxl

    wb = openpyxl.load_workbook(EXCEL_PATH)

    # Remove sheet if it already exists
    if target_date in wb.sheetnames:
        del wb[target_date]
        log(f"Removed existing sheet '{target_date}'")

    ws = wb.create_sheet(title=target_date)

    for r_idx, row_data in enumerate(excel_rows, start=1):
        for c_idx, value in enumerate(row_data, start=1):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.value = value

    wb.save(EXCEL_PATH)
    wb.close()
    log(f"Sheet '{target_date}' written to Excel ({len(excel_rows) - 1} data rows)")


def upload_to_flask():
    """Upload the Excel file to the Flask backend."""
    with open(EXCEL_PATH, "rb") as f:
        files = {"file": ("segnali.xlsx", f, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
        try:
            resp = requests.post(
                f"{FLASK_URL}/upload_excel",
                files=files,
                timeout=60,
            )
            if resp.status_code == 200:
                result = resp.json()
                log(f"Upload OK: {result.get('message', '')}")
                return True
            else:
                log(f"Upload FAILED: HTTP {resp.status_code} - {resp.text[:200]}")
                return False
        except requests.exceptions.ConnectionError:
            log("Upload FAILED: Flask server not running on port 5000")
            return False


def main():
    target_date = last_friday()
    log(f"Target date (last Friday): {target_date}")

    if already_in_db(target_date):
        log(f"Data for {target_date} already in DB. Nothing to do.")
        return

    log(f"Data for {target_date} NOT in DB. Fetching from ItalyStocks...")

    # 1. Build ticker mapping from Excel info sheet
    ticker_map = build_ticker_mapping()

    # 2. Fetch HTML
    log("Fetching HTML table...")
    try:
        html = fetch_html()
    except Exception as e:
        log(f"ERROR fetching HTML: {e}")
        sys.exit(1)

    # 3. Parse table
    parsed = parse_table(html)
    if not parsed:
        log("ERROR: No data parsed from HTML table")
        sys.exit(1)

    # Verify we have the expected stock (should be ~41 rows)
    log(f"First row: {parsed[0][0] if parsed else 'N/A'}")
    log(f"Date from table: {parsed[0][10] if len(parsed[0]) > 10 else 'N/A'}")

    # 4. Build Excel rows
    excel_rows = build_excel_rows(parsed, ticker_map, target_date)

    # 5. Update Excel file
    update_excel(excel_rows, target_date)

    # 6. Upload to Flask backend
    log("Uploading to Flask backend...")
    success = upload_to_flask()

    if success:
        log("DONE: All operations completed successfully.")
    else:
        log("WARNING: Excel updated but upload to Flask failed. Retry later.")
        sys.exit(1)


if __name__ == "__main__":
    main()
