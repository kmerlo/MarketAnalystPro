# MarketAnalyst Pro — AGENTS.md

Questo file fornisce il contesto ad agenti AI che lavorano su questo progetto.

## Panoramica

App full-stack di analisi azionaria (mercato italiano):
- **Frontend**: React 19 + TypeScript + Vite (porta 3000)
- **Backend**: Flask + yfinance + pandas_ta (porta 5000)

## Per iniziare

```bash
# Avviare tutto (backend + frontend)
./scripts/dev.sh

# Solo backend
uv run python server_yfinance.py

# Solo frontend
npm run dev

# Fetch automatico dati settimanali da italistocks.com
uv run python scripts/fetch_italiastocks.py
```

## Stack

**Backend** (`server_yfinance.py` — ~1370 righe, 1 file monolitico):
- Flask con CORS
- yfinance per dati di borsa
- pandas_ta per indicatori tecnici (SMA, RSI, MACD, BB, STOCH, CCI, ROC, ATR, ADX)
- SQLite3: `tickersDb.db` (prezzi OHLCV), `dati_segnali.db` (segnali), `options_data.db` (opzioni)

**Frontend** (`App.tsx` + 10 componenti in `components/`):
- React 19 + TypeScript
- Vite + @vitejs/plugin-react
- librerie: xlsx, recharts, lightweight-charts, lucide-react
- Tailwind CSS via CDN (index.html)
- localStorage per persistenza sessione

## Endpoint API principali

| Endpoint | Metodo | Descrizione |
|---|---|---|
| `/update_database` | POST | Scarica storico yfinance per lista ticker |
| `/get_market_data` | POST | Prezzi correnti + aggiornamento proattivo |
| `/calculate_smas` | POST | SMA 20/50/100/200 con delta |
| `/calculate_indicators` | POST | Indicatori configurabili slot-based |
| `/get_historical_series` | POST | Serie storica completa + indicatori per Lightweight Charts |
| `/calculate_signal_performance` | POST | Backtest segnali (intraday o EOD) |
| `/load_initial_signals` | GET | Carica segnali più recenti |
| `/load_signals` | POST | Carica segnali per data specifica |
| `/upload_excel` | POST | Importa file Excel nel DB segnali |
| `/get_options` | GET | Catena opzioni (con cache DB) |
| `/send_telegram_alert` | POST | Notifica Telegram |

## Indicatori tecnici (pandas_ta)

Tutti nel file `server_yfinance.py`. La conversione da TA-Lib a pandas_ta è stata completata.

## Avvio e ambiente

- Python: 3.12 (pinnato in `pyproject.toml`: `>=3.12, <3.14`)
- Gestore: uv (`.venv/` nella root)
- Node: npm (node_modules/)
- I DB SQLite (`tickersDb.db`, `dati_segnali.db`, `options_data.db`) sono nella root

## Struttura file

```
.
├── server_yfinance.py       # Backend Flask (~1370 righe)
├── App.tsx                  # Entry React + state management
├── index.tsx                # Mount React
├── index.html               # HTML + Tailwind CDN
├── types.ts                 # Tutti i tipi TypeScript
├── components/              # 10 componenti React
│   ├── Dashboard.tsx        # Hub principale
│   ├── StockTable.tsx       # Tabella filtraggio/ordinamento
│   ├── StockDetailView.tsx  # Dettaglio stock + grafici
│   ├── LightweightChart.tsx # Grafico candlestick
│   ├── TransactionModal.tsx # Gestione transazioni
│   ├── SignalPerformanceModal.tsx # Backtest UI
│   ├── IndicatorConfigModal.tsx   # Config indicatori
│   └── ...
├── scripts/
│   ├── dev.sh               # Script avvio unico
│   └── fetch_italiastocks.py # Fetch automatico dati settimanali
├── logs/                    # Log dello script fetch (cron)
├── utils/
│   ├── parser.ts            # Parsing Excel
│   ├── finance.ts           # Calcoli posizioni
│   └── exporter.ts          # Export dati
├── ItalianStocks-web_Segnali_template.xlsx  # Template + storico dati
├── pyproject.toml            # Dipendenze Python (uv)
├── package.json              # Dipendenze Node
├── AGENTS.md                # Contesto per agenti AI
└── opencode.json             # Config opencode
```

## Database

I database sono creati automaticamente dal codice (non serve copiarli su un nuovo PC).

**`tickersDb.db`**: Una tabella per ticker con colonne (Date, Open, High, Low, Close, Adj Close, Volume). Chiave primaria Date. Struttura creata da `init_ticker_table()` (`server_yfinance.py:67`). Dati scaricati da yfinance via `/update_database`.

**`dati_segnali.db`**: Tabella `segnali_storici` creata da pandas `to_sql` su `/upload_excel`. La struttura (colonne) dipende dal file Excel importato. I segnali vengono importati da Excel tramite `/upload_excel`.

**`options_data.db`**: Tabella `options_chains` creata da `init_options_db()` (`server_yfinance.py:32`). Non usato dal frontend (dead code).

## Fetch automatico dati settimanali (`scripts/fetch_italiastocks.py`)

Lo script automatizza il caricamento dei dati della tabella settimanale dal sito **italiastocks.com**:

**Sorgente dati**: `https://www.italiastocks.com/wp-content/uploads/forecaster/ops_ita_mib.html`
— file HTML statico pubblico (nessun JavaScript/login richiesto).

**Cosa fa**:
1. Calcola l'ultimo venerdì (data target)
2. Controlla se i dati per quella data esistono già in `dati_segnali.db`
3. Se già presenti → esce immediatamente (idempotente)
4. Se non presenti → scarica la tabella, la parsifica, aggiorna il file Excel (`ItalianStocks-web_Segnali_template.xlsx`) creando un nuovo sheet `YYYY-MM-DD`, e fa upload al backend Flask via `POST /upload_excel`

**Mapping colonne** (HTML → Excel):
| HTML (indice) | Excel | Note |
|---|---|---|
| 0 Titolo | C Titolo | Nome azione |
| 2 Rating DN | E Rating DN | Quadratini neri (rischio) |
| 3 Rating UP | F Rating UP | Quadratini neri (opportunità) |
| 4 YtD% | G YtD% | Float |
| 5 Trend Tattico | H Trend Tattico | Segnale operativo |
| 6 Win/Loss | I Win/Loss | Formato "69/31" |
| 8 Trend e operatività | K Trend e operatività | Fase di mercato |
| 9 Last | L Last | Float |
| 10 Data | M Data | Datetime |

**Colonne A/B generate**: A (Ticker Yahoo) ricavato dallo sheet `info` del template Excel (mapping Titolo→Ticker). B (Tag) = `"indice"` per `FTSEMIB40`, altrimenti vuoto.

**Crontab** (già configurato):
```
30 8 * * * cd /home/roberto/Documents/progetti/ItalianStocks && uv run python3 scripts/fetch_italiastocks.py >> logs/fetch_italiastocks.log 2>&1
```
Eseguito ogni giorno alle 8:30. Ricontrolla ogni giorno finché il dato del venerdì non viene trovato. Log in `logs/fetch_italiastocks.log`.

**Dipendenze**: `openpyxl`, `requests` (già presenti nelle dipendenze del progetto).

## API Settings (frontend)

Il frontend usa `apiSettings` (tipo `ApiSettings`) per connettersi al backend con `mode`, `ip`, `port`, `path`, `password`. Default: `127.0.0.1:5000` in HTTP.

## Scoring (slash command /trade)

Non usato nel frontend — fa parte del sistema di slash command di Claude Code (skills).

## Convenzioni cartella test

Tutti i file creati per eseguire test, risolvere bug, o testare parti di una soluzione (script temporanei, notebook, esperimenti, prove) vanno inseriti nella cartella `test/` alla radice del progetto. Questo mantiene la cartella principale ordinata e separa il codice di produzione dal codice di testing/sperimentazione.

## Note per agenti

- Il backend è **monolitico** (1 file). Eventuali refactor futuri potrebbero separare routes/indicators/db.
- Il frontend usa `localStorage` per persistenza. La chiave è `marketAnalystPro_data_v1`.
- Tutte le `https://` nelle API calls frontend sono state convertite a `http://` per sviluppo locale.
- `app.py` e `server.py` sono stati rimossi (erano artefatti di AI Studio).
- `lightweight-charts@5.0.0` è una pre-release — da monitorare aggiornamenti.
- Il file Excel `ItalianStocks-web_Segnali_template.xlsx` è il template di importazione. Lo sheet `info` contiene il mapping Titolo→Ticker Yahoo.
- Lo script `scripts/fetch_italiastocks.py` non richiede Selenium/Playwright — i dati vengono da un HTML statico pubblico.
- Il crontab è già impostato con `crontab -e` per esecuzione giornaliera alle 8:30.
