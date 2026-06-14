# MarketAnalyst Pro

Strumento di analisi azionaria professionale per il mercato italiano. Importa portafogli da Excel/CSV, calcola indicatori tecnici e fornisce visualizzazioni interattive.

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
- openpyxl (import Excel)
- requests (Telegram alerts)
- gspread (Google Sheets — opzionale)

### Node (frontend)

```bash
npm install
```

Dipendenze: react 19, xlsx, recharts, lightweight-charts, lucide-react.

## Architettura

```
├── server_yfinance.py       # Backend Flask monolitico (~1370 righe)
├── App.tsx                  # Entry React + state management
├── components/              # 10 componenti React
├── utils/                   # parser, finance, exporter
├── scripts/dev.sh           # Script avvio unico
├── pyproject.toml           # Dipendenze Python (uv)
└── package.json             # Dipendenze Node
```

## Database SQLite

| File | Contenuto |
|---|---|
| `tickersDb.db` | Prezzi storici OHLCV (una tabella per ticker) |
| `dati_segnali.db` | Segnali importati da Excel |
| `options_data.db` | Cache catene opzioni (auto-generato) |

## Uso

1. Avvia backend e frontend
2. Carica un file Excel (template: `ItalianStocks-web_Segnali_template.xlsx`) oppure carica i segnali direttamente dal DB
3. Nella dashboard: filtra, ordina, visualizza grafici e indicatori tecnici

## Note

- Per lo sviluppo locale, backend e frontend comunicano in HTTP su `localhost`
- I dati di sessione sono persistiti in `localStorage` (chiave: `marketAnalystPro_data_v1`)
- `lightweight-charts@5.0.0` è una pre-release
