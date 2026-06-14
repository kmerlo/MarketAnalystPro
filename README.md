# MarketAnalyst Pro

Strumento di analisi azionaria professionale per il mercato italiano. Importa portafogli da Excel/CSV, calcola indicatori tecnici e fornisce visualizzazioni interattive.

I dati settimanali dei segnali operativi vengono scaricati automaticamente da **italiastocks.com** tramite cron giornaliero.

## Requisiti

- Python >=3.12, <3.14
- [uv](https://docs.astral.sh/uv/) (gestore pacchetti Python)
- Node.js >=18

## Avvio rapido

```bash
./scripts/dev.sh
```

Questo comando avvia contemporaneamente:
- **Backend Flask** su `http://localhost:5000`
- **Frontend Vite** su `http://localhost:3000`

### Solo backend

```bash
uv run python server_yfinance.py
```

### Solo frontend

```bash
npm run dev
```

### Fetch automatico dati settimanali

```bash
uv run python scripts/fetch_italiastocks.py
```

Lo script è eseguito automaticamente ogni giorno alle 8:30 via crontab, ma può essere lanciato manualmente in qualsiasi momento. È idempotente — se il dato è già presente nel DB, non fa nulla.

## Installazione

### Python (backend)

```bash
uv sync
```

Crea automaticamente `.venv/` e installa tutte le dipendenze:
- Flask + CORS
- yfinance (dati di borsa Yahoo Finance)
- pandas_ta (indicatori tecnici: SMA, RSI, MACD, BB, STOCH, CCI, ROC, ATR, ADX)
- pandas, numpy
- openpyxl (import Excel, scrittura dati fetch)
- requests (fetch sito web, Telegram alerts)
- gspread (Google Sheets — opzionale)

### Node (frontend)

```bash
npm install
```

Dipendenze: react 19, xlsx, recharts, lightweight-charts, lucide-react.

## Architettura

```
├── server_yfinance.py          # Backend Flask monolitico (~1370 righe)
├── scripts/
│   ├── dev.sh                  # Script avvio unico
│   └── fetch_italiastocks.py   # Fetch automatico dati settimanali
├── logs/                       # Log dello script fetch (cron)
├── App.tsx                     # Entry React + state management
├── components/                 # 10 componenti React
├── utils/                      # parser, finance, exporter
├── ItalianStocks-web_Segnali_template.xlsx  # Template + storico dati
├── pyproject.toml              # Dipendenze Python (uv)
└── package.json                # Dipendenze Node
```

## Database SQLite

I database vengono creati automaticamente dal codice all'avvio o al primo utilizzo — non serve copiarli quando si sposta l'app su un altro PC.

| File | Contenuto | Ricreazione |
|---|---|---|
| `tickersDb.db` | Prezzi storici OHLCV (una tabella per ticker) | Struttura creata da `init_ticker_table()` in `server_yfinance.py:67`; dati scaricati da yfinance via `/update_database` |
| `dati_segnali.db` | Segnali importati da Excel o dallo script fetch | DB creato e tabella `segnali_storici` generata da pandas `to_sql` su `/upload_excel` (struttura dipende dal file Excel importato) |
| `options_data.db` | Cache catene opzioni (non usato dal frontend) | Struttura creata da `init_options_db()` in `server_yfinance.py:32` |

## Fetch automatico dati (scripts/fetch_italiastocks.py)

Ogni giorno alle 8:30 (via crontab), lo script:

1. Calcola l'ultimo venerdì — se il dato è già presente nel DB, esce (idempotente)
2. Scarica la tabella settimanale da `https://www.italiastocks.com/wp-content/uploads/forecaster/ops_ita_mib.html`
3. Parsifica 40 titoli + FTSEMIB40 con rating, YtD%, trend, win/loss, prezzo
4. Mappa ogni titolo al corrispondente ticker Yahoo usando lo sheet `info` del template Excel
5. Crea un nuovo sheet `YYYY-MM-DD` in `ItalianStocks-web_Segnali_template.xlsx`
6. Invia il file aggiornato al backend Flask locale via `POST /upload_excel`

Il log è salvato in `logs/fetch_italiastocks.log`.

## Uso

1. Avvia backend e frontend
2. I dati settimanali vengono caricati automaticamente dallo script fetch (o carica manualmente un file Excel con `/upload_excel`)
3. Nella dashboard: filtra, ordina, visualizza grafici e indicatori tecnici

## Note

- Per lo sviluppo locale, backend e frontend comunicano in HTTP su `localhost`
- I dati di sessione sono persistiti in `localStorage` (chiave: `marketAnalystPro_data_v1`)
- `lightweight-charts@5.0.0` è una pre-release
- Lo script fetch non richiede Selenium/Playwright — la tabella HTML è statica pubblica
