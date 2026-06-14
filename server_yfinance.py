from flask import Flask, request, jsonify, Response
from flask_cors import CORS
import yfinance as yf
import pandas as pd
import sqlite3
import numpy as np
import os
import pandas_ta
from datetime import datetime, timedelta
import requests
import re
import traceback

app = Flask(__name__)
CORS(app)

DB_NAME = 'tickersDb.db'
SIGNALS_DB_NAME = 'dati_segnali.db'

def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

OPTIONS_DB_NAME = 'options_data.db'

def get_options_db_connection():
    conn = sqlite3.connect(OPTIONS_DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

def init_options_db():
    conn = get_options_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
    CREATE TABLE IF NOT EXISTS options_chains (
        ticker TEXT,
        expiration_date TEXT,
        last_updated DATETIME,
        underlying_json TEXT,
        calls_json TEXT,
        puts_json TEXT,
        PRIMARY KEY (ticker, expiration_date)
    )
    ''')
    conn.commit()
    conn.close()

# Inizializza il database delle opzioni all'avvio
init_options_db()

def save_options_to_db(ticker, date, underlying_json, calls_json, puts_json):
    try:
        conn = get_options_db_connection()
        cursor = conn.cursor()
        cursor.execute('''
            INSERT OR REPLACE INTO options_chains 
            (ticker, expiration_date, last_updated, underlying_json, calls_json, puts_json)
            VALUES (?, ?, ?, ?, ?, ?)
        ''', (ticker.upper(), date, datetime.now().strftime('%Y-%m-%d %H:%M:%S'), underlying_json, calls_json, puts_json))
        conn.commit()
        conn.close()
        print(f"DEBUG: Saved/Updated options for {ticker} {date} in database.")
    except Exception as e:
        print(f"ERROR saving to options DB: {e}")

def init_ticker_table(cursor, ticker):
    query = f'''
    CREATE TABLE IF NOT EXISTS "{ticker}" (
        "Date" DATETIME,
        "Open" FLOAT,
        "High" FLOAT,
        "Low" FLOAT,
        "Close" FLOAT,
        "Adj Close" FLOAT,
        "Volume" BIGINT,
        PRIMARY KEY("Date")
    ) WITHOUT ROWID;
    '''
    cursor.execute(query)

@app.route("/gsheet/data", methods=['GET'])
def get_gsheet_data():
    spreadsheet_name = request.args.get('spreadsheet_name', 'opzioni_quotazioni')
    try:
        import gspread
        creds_path = os.path.join(os.path.dirname(__file__), "python-to-gsheet-374817-ea2cd7bca11f.json")
        gc = gspread.service_account(filename=creds_path)
        spreadsheet = gc.open(spreadsheet_name)
        worksheet_list = spreadsheet.worksheets()
        result = {}
        for ws in worksheet_list:
            all_values = ws.get_all_values()
            if not all_values:
                result[ws.title] = []
                continue
            result[ws.title] = all_values
        return jsonify(result)
    except Exception as e:
        print(f"Error reading Google Sheet '{spreadsheet_name}': {e}")
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# --- INIZIO NUOVE FUNZIONI PER IMPORTAZIONE EXCEL ---

def parse_signal_logic(signal):
    """Logica di parsing della cella segnale"""
    if pd.isna(signal) or not isinstance(signal, str):
        return 'Neutral', None, None

    signal = signal.strip()

    if signal == '-----':
        return 'Neutral', None, None
    
    # Cerca un numero (intero o decimale) alla fine della stringa
    match = re.search(r'([\d\.]+)$', signal)
    if not match:
        return 'Neutral', signal, None # Nessun numero trovato

    trigger = float(match.group(1))
    azione  = signal[:match.start()].strip()

    if signal.lower().startswith('entry'):
        return 'Flat', azione, trigger
    else:
        posizione = azione.split(' ')[0] if ' ' in azione else azione
        if posizione == 'Long' and azione.startswith(f"{posizione} - "):
            azione = azione.replace(f"{posizione} - ", '', 1)
        elif posizione == 'Short' and azione.startswith(f"{posizione} - "):
            azione = azione.replace(f"{posizione} - ", '', 1)
        return posizione, azione, trigger

def process_excel_upload(file_storage):
    """Processa il file caricato e salva nel DB"""
    try:
        # Legge il file direttamente dalla memoria (file_storage)
        xls = pd.ExcelFile(file_storage)
        nomi_fogli = xls.sheet_names
        
        # Filtra i fogli YYYY-MM-DD
        regex_data = re.compile(r'^\d{4}-\d{2}-\d{2}$')
        fogli_validi = [nome for nome in nomi_fogli if regex_data.match(nome)]

        if not fogli_validi:
            return False, "Nessun foglio con data valida (YYYY-MM-DD) trovato."

        # Ordina fogli
        fogli_validi.sort(key=lambda date: datetime.strptime(date, "%Y-%m-%d"))

        lista_df = []
        for nome_foglio in fogli_validi:
            df_foglio = pd.read_excel(xls, sheet_name=nome_foglio)
            df_foglio['DataSheet'] = pd.to_datetime(nome_foglio)
            lista_df.append(df_foglio)

        if not lista_df:
            return False, "Nessun dato estratto."

        df_completo = pd.concat(lista_df, ignore_index=True)

        # Trova la colonna giusta (Trend Tattico o H)
        col_target = 'Trend Tattico'
        if col_target not in df_completo.columns:
            # Fallback se il nome è diverso, prova a cercare colonne simili
            possibili = [c for c in df_completo.columns if 'Trend' in c or 'tattico' in c.lower()]
            if possibili:
                col_target = possibili[0]
            else:
                # Fallback estremo: prova la colonna H (indice 7 se esiste)
                if len(df_completo.columns) > 7:
                    col_target = df_completo.columns[7] # Rischioso, meglio il nome

        if col_target in df_completo.columns:
            # Applica logica parsing
            df_completo[['Posizione', 'Azione', 'Trigger']] = df_completo[col_target].apply(
                lambda x: pd.Series(parse_signal_logic(x))
            )
            # Rimuovi vecchia colonna per pulizia (opzionale, ma da script originale la toglievi)
            df_completo.drop(columns=[col_target], inplace=True)
        
        # Rimuovi colonne vuote
        df_completo.dropna(axis=1, how='all', inplace=True)

        # Salvataggio su SQLite dedicato
        conn_segnali = sqlite3.connect(SIGNALS_DB_NAME)
        df_completo.to_sql('segnali_storici', conn_segnali, if_exists='replace', index=False)
        
        # Count righe
        cursor = conn_segnali.cursor()
        cursor.execute("SELECT COUNT(*) FROM segnali_storici")
        count = cursor.fetchone()[0]
        conn_segnali.close()

        return True, f"Importati {count} record da {len(fogli_validi)} fogli."

    except Exception as e:
        print(f"Errore importazione Excel: {str(e)}")
        return False, str(e)
    
# --- ENDPOINT 1: AGGIORNAMENTO DATABASE STORICO ---
@app.route('/update_database', methods=['POST'])
def update_database():
    try:
        data = request.get_json()
        print(data)
        tickers = data.get('tickers', [])
        
        days = data.get('days', None)
        if days is not None:
            try:
                days = int(days)
                if days <= 0:
                    days = None
            except (ValueError, TypeError):
                days = None
        
        print(f'days={days}\n')

        #clean_tickers = list(set([t.strip().upper() for t in tickers if t]))
        
        seen = set()
        clean_tickers = []
        for ticker in tickers:
            ticker_clean = ticker.strip().upper()
            if ticker_clean not in seen:
                seen.add(ticker_clean)
                clean_tickers.append(ticker_clean)

        print(f'clean_tickers={clean_tickers}\n')

        if not clean_tickers:
            return jsonify({"message": "Nessun ticker valido fornito."}), 400

        conn   = get_db_connection()
        cursor = conn.cursor()
        
        updated_count = 0
        errors        = []
        
        print(f"\n{'='*60}")
        print(f"AVVIO AGGIORNAMENTO DB: {len(clean_tickers)} Tickers")
        if days:
            print(f"MODALITÀ FORZATA: Re-importo ultimi {days} giorni.")
        print(f"{'='*60}")

        for ticker in clean_tickers:
            try:
                # 1. Assicura che la tabella esista
                init_ticker_table(cursor, ticker)
                
                start_date = None
                mode = ""

                # --- MODIFICA: Logica per il forzamento ---
                if days:
                    # Se 'days' è impostato, calcola la data di inizio da oggi
                    start_date = (datetime.now() - timedelta(days=days)).strftime('%Y-%m-%d')
                    mode       = f"FORZATO (Re-importo ultimi {days} giorni)"
                    print(f'se day>0 start_date={start_date}')
                else:
                    # Logica standard (incrementale o di inizializzazione)
                    # 2. Controlla l'ultima data presente
                    cursor.execute(f'SELECT MAX(Date) FROM "{ticker}"')
                    result        = cursor.fetchone()
                    last_date_str = result[0] if result else None
                    print(f'se day=0 start_date={start_date}')

                    if last_date_str:
                        # Abbiamo dati precedenti. Calcoliamo il giorno successivo.
                        print(f'max data trovata nel DB : last_date_str = {last_date_str}')
                        last_date_dt  = datetime.strptime(last_date_str.split(' ')[0], '%Y-%m-%d')
                        start_date_dt = last_date_dt + timedelta(days=1)
                        start_date    = start_date_dt.strftime('%Y-%m-%d')
                        
                        today_str = datetime.now().strftime('%Y-%m-%d')

                        # Se l'ultima data è oggi, forziamo l'aggiornamento odierno
                        if last_date_dt.strftime('%Y-%m-%d') == today_str:
                            start_date = today_str
                            mode       = f"AGGIORNAMENTO ODIERNO"
                        # Se la data di inizio è maggiore di oggi, siamo già aggiornati
                        elif start_date > today_str:
                            print(f"[{ticker}] \tSKIP   | DB aggiornato al {last_date_str.split(' ')[0]}. Nessun dato nuovo.")
                            continue
                        else:
                            mode = f"INCREMENTALE (Dal {start_date})"
                    else:
                        # Tabella vuota o nessun dato
                        mode = "INIZIALIZZAZIONE (Ultimi 10 Anni)"
                        start_date = (datetime.now() - timedelta(days=365*10)).strftime('%Y-%m-%d')

                
                # 3. Scarica dati
                print(f"[{ticker}] \tREQ    | {mode}...", end=" ", flush=True)
                
                df = yf.download(ticker, start=start_date, progress=False, auto_adjust=False)
                
                if df.empty:
                    print(f"-> NESSUN DATO TROVATO su YFinance.")
                    continue

                # Pulizia DataFrame
                df = df.reset_index()
                if isinstance(df.columns, pd.MultiIndex):
                    df.columns = df.columns.get_level_values(0)
                
                # Formattazione Data per SQLite
                df['Date'] = df['Date'].dt.strftime('%Y-%m-%d %H:%M:%S')

                rows_to_insert = []
                for _, row in df.iterrows():
                    adj_close = row['Adj Close'] if 'Adj Close' in row else row['Close']
                    rows_to_insert.append((
                        row['Date'], row['Open'], row['High'], row['Low'], row['Close'], adj_close, row['Volume']
                    ))

                if rows_to_insert:
                    # Usiamo INSERT OR REPLACE per sovrascrivere i dati esistenti
                    cursor.executemany(f'''
                        INSERT OR REPLACE INTO "{ticker}" 
                        ("Date", "Open", "High", "Low", "Close", "Adj Close", "Volume")
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''', rows_to_insert)
                    conn.commit()
                    updated_count += 1
                    print(f"-> OK | Importate/Sostituite {len(rows_to_insert)} righe.")
                else:
                    print(f"-> 0 righe da inserire.")

            except Exception as e:
                print(f"\n[{ticker}] \tERRORE | {str(e)}")
                errors.append(f"{ticker}: {str(e)}")

        conn.close()
        print(f"{'='*60}\nAGGIORNAMENTO COMPLETATO. Aggiornati: {updated_count}/{len(clean_tickers)}\n{'='*60}")
        
        response_msg = f"Aggiornati {updated_count} ticker su {len(clean_tickers)}."
        if errors:
            response_msg += f" Errori: {', '.join(errors)}"
            print(f'response_msg = {response_msg}')

        return jsonify({"message": response_msg, "updated": updated_count, "errors": errors})

    except Exception as e:
        print(f"Critical DB Error: {e}")
        return jsonify({"error": str(e)}), 500

       
@app.route('/get_market_data', methods=['POST'])
def get_market_data():
    try:
        data = request.get_json()
        print(data)
        tickers = data.get('tickers', [])
        print(f'tickers= {tickers}\n')
        
        # Pulizia dei ticker
        seen = set()
        clean_tickers = []
        for ticker in tickers:
            ticker_clean = ticker.strip().upper()
            if ticker_clean not in seen:
                seen.add(ticker_clean)
                clean_tickers.append(ticker_clean)
        print(f'clean_tickers= {clean_tickers}\n')
        
        if not clean_tickers: 
            return jsonify({"error": "Nessun ticker valido"}), 400
        
        # --- FASE 1: AGGIORNAMENTO PROATTIVO DEI DATI ODIERNI ---
        print(f"--> AGGIORNAMENTO DATI ODIERNI PER: {clean_tickers}\n") 
        
        conn           = get_db_connection()
        cursor         = conn.cursor()
        today_str      = datetime.now().strftime('%Y-%m-%d')
        start_days_str = (datetime.now()-timedelta(days=1)).strftime('%Y-%m-%d')

        print(f'today_str={today_str} , start_days_str={start_days_str}')
        for ticker in clean_tickers:
            try:
                # 1. Assicura che la tabella esista
                init_ticker_table(cursor, ticker)
                
                # 2. Scarica i dati di oggi per il ticker
                print(f"[{ticker}] Aggiornamento dati odierno...", end=" ", flush=True)
                #df_today = yf.download(ticker, start=today_str,  progress=False, auto_adjust=False) #end=today_str,
                df_today = yf.download(ticker, start=start_days_str,  progress=False, auto_adjust=False) #end=today_str,
                print(df_today)

                if df_today.empty:
                    print("-> Nessun dato odierno trovato (mercato chiuso o nessuna variazione).")
                    continue

                # Pulizia e formattazione DataFrame (identico a update_database)
                df_today = df_today.reset_index()
                if isinstance(df_today.columns, pd.MultiIndex):
                    df_today.columns = df_today.columns.get_level_values(0)
                
                df_today['Date'] = df_today['Date'].dt.strftime('%Y-%m-%d %H:%M:%S')

                rows_to_insert = []
                for _, row in df_today.iterrows():
                    adj_close = row['Adj Close'] if 'Adj Close' in row else row['Close']
                    rows_to_insert.append((
                        row['Date'], row['Open'], row['High'], row['Low'], row['Close'], adj_close, row['Volume']
                    ))

                if rows_to_insert:
                    # Usiamo INSERT OR REPLACE per aggiornare i dati di oggi se già presenti
                    cursor.executemany(f'''
                        INSERT OR REPLACE INTO "{ticker}" 
                        ("Date", "Open", "High", "Low", "Close", "Adj Close", "Volume")
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''', rows_to_insert)
                    conn.commit()
                    print(f"-> OK Dati odierni aggiornati.")
                else:
                    print("-> 0 righe da inserire.")

            except Exception as e:
                print(f"-> ERRORE nell'aggiornamento per {ticker}: {e}")
                # L'errore non blocca l'intera operazione, proseguiamo con gli altri ticker

        # --- FASE 2: RECUPERO DATI DAL DB (LOGICA PRECEDENTE) ---
        print(f"\n--> RECUPERO DATI DA DB PER: {clean_tickers}\n") 
        
        results = {}
        five_days_ago = (datetime.now() - timedelta(days=7)).strftime('%Y-%m-%d') # Aumentato a 7 per essere sicuri di prendere 5 giorni di borsa
        
        for ticker in clean_tickers:
            try:
                # Query per recuperare gli ultimi 5 giorni di dati per il ticker corrente
                cursor.execute(f'''
                    SELECT Date, Close FROM "{ticker}" 
                    WHERE Date >= ? 
                    ORDER BY Date DESC 
                    LIMIT 5
                ''', (five_days_ago,))
                
                rows = cursor.fetchall()
                
                if not rows:
                    results[ticker] = {"error": "No data"}
                    continue
                
                # Estraiamo i prezzi di chiusura
                close_prices = [float(row[1]) for row in rows]
                
                # Il prezzo corrente è il primo (più recente)
                current_price = close_prices[0]
                
                # Il prezzo di chiusura precedente è il secondo se esiste, altrimenti usa il prezzo corrente
                prev_close = close_prices[1] if len(close_prices) > 1 else current_price
                
                # Calcoliamo la variazione percentuale
                change_pct = ((current_price - prev_close) / prev_close) * 100
                
                print(ticker, current_price, prev_close, change_pct)
                results[ticker] = {"price": current_price, "change_pct": change_pct}
                
            except Exception as e:
                print(f"Errore nel recupero per {ticker}: {str(e)}")
                results[ticker] = {"error": str(e)}
        
        # Chiudiamo la connessione al database
        conn.close()
        
        print(f"DEBUG RISULTATI: {results}\n")
        return jsonify(results)

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- ENDPOINT: CALCOLO SMA ---
@app.route('/calculate_smas', methods=['POST'])
def calculate_smas():
    try:
        data = request.get_json()
        tickers = data.get('tickers', [])
        clean_tickers = list(set([t.strip().upper() for t in tickers if t]))
        
        conn = get_db_connection()
        cursor = conn.cursor()
        results = {}
        
        print(f"--> CALCOLO SMA + DELTA PER: {len(clean_tickers)} tickers")

        for ticker in clean_tickers:
            try:
                cursor.execute(f'SELECT "Close" FROM "{ticker}" ORDER BY Date ASC')
                rows = cursor.fetchall()
                closes = np.array([row[0] for row in rows], dtype=float)
                
                if len(closes) < 20:
                    results[ticker] = {"error": "Not enough data"}
                    continue
                
                closes_s = pd.Series(closes)
                res = {}

                for period in [20, 50, 100, 200]:
                    if len(closes) >= period + 1:
                        sma_s = pandas_ta.sma(closes_s, length=period)
                        curr = sma_s.iloc[-1]
                        prev = sma_s.iloc[-2]

                        if pd.isna(curr):
                            res[f'sma{period}'] = None
                            res[f'sma{period}_delta'] = None
                        else:
                            res[f'sma{period}'] = float(curr)
                            if not pd.isna(prev) and prev != 0:
                                delta = ((curr - prev) / abs(prev)) * 100
                                res[f'sma{period}_delta'] = float(delta)
                            else:
                                res[f'sma{period}_delta'] = 0.0
                    else:
                        res[f'sma{period}'] = None
                        res[f'sma{period}_delta'] = None

                results[ticker] = res

            except Exception as e:
                results[ticker] = {"error": "No History"}
        
        conn.close()
        return jsonify(results)

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- ENDPOINT: CALCOLO INDICATORI DINAMICI ---
@app.route('/calculate_indicators', methods=['POST'])
def calculate_indicators():
    try:
        data = request.get_json()
        tickers = data.get('tickers', [])
        configs = data.get('configs', []) 
        
        clean_tickers = list(set([t.strip().upper() for t in tickers if t]))
        if not clean_tickers or not configs: return jsonify({"error": "Dati insufficienti"}), 400

        conn = get_db_connection()
        results = {}
        
        print(f"--> CALCOLO INDICATORI + DELTA PER {len(clean_tickers)} TICKERS")

        for ticker in clean_tickers:
            try:
                query = f'SELECT * FROM "{ticker}" ORDER BY Date ASC'
                df = pd.read_sql_query(query, conn)
                
                if df.empty:
                    results[ticker] = {"error": "No Data"}
                    continue
                
                close_s = df['Close'].astype(float)
                high_s = df['High'].astype(float)
                low_s = df['Low'].astype(float)

                ticker_results = {}

                for cfg in configs:
                    slot_id = cfg['slotId']
                    ind_type = cfg['type']
                    params = cfg.get('params', {})

                    val_curr = None
                    val_prev = None

                    try:
                        out = None

                        if ind_type == 'RSI':
                            p = int(params.get('period', 14))
                            out = pandas_ta.rsi(close_s, length=p)

                        elif ind_type == 'MACD':
                            f = int(params.get('fast', 12))
                            s = int(params.get('slow', 26))
                            sig = int(params.get('signal', 9))
                            macd_df = pandas_ta.macd(close_s, fast=f, slow=s, signal=sig)
                            out = macd_df[f'MACDh_{f}_{s}_{sig}']

                        elif ind_type == 'BB':
                            p = int(params.get('period', 20))
                            std = float(params.get('std', 2))
                            bbands_df = pandas_ta.bbands(close_s, length=p, std=std)
                            out = bbands_df[f'BBP_{p}_{std}']

                        elif ind_type == 'STOCH':
                            k_p = int(params.get('k', 14))
                            d_p = int(params.get('d', 3))
                            stoch_df = pandas_ta.stoch(high_s, low_s, close_s, k=k_p, d=d_p)
                            out = stoch_df[f'STOCHk_{k_p}_{d_p}_{d_p}']

                        elif ind_type == 'CCI':
                            p = int(params.get('period', 20))
                            out = pandas_ta.cci(high_s, low_s, close_s, length=p)

                        elif ind_type == 'ROC':
                            p = int(params.get('period', 12))
                            out = pandas_ta.roc(close_s, length=p)

                        elif ind_type == 'ATR':
                            p = int(params.get('period', 14))
                            out = pandas_ta.atr(high_s, low_s, close_s, length=p)

                        elif ind_type == 'DMI':
                            p = int(params.get('period', 14))
                            adx_df = pandas_ta.adx(high_s, low_s, close_s, length=p)
                            out = adx_df[f'ADX_{p}']

                        if out is not None:
                            out_a = out.to_numpy()
                            if len(out_a) > 1:
                                val_curr = out_a[-1]
                                val_prev = out_a[-2]

                    except Exception as ex:
                        val_curr = None

                    res_obj = {"value": None, "delta": 0.0}

                    if val_curr is not None and not np.isnan(val_curr) and not np.isinf(val_curr):
                        res_obj["value"] = float(val_curr)

                        if val_prev is not None and not np.isnan(val_prev) and not np.isinf(val_prev) and val_prev != 0:
                            delta = ((val_curr - val_prev) / abs(val_prev)) * 100
                            res_obj["delta"] = float(delta)
                    
                    ticker_results[slot_id] = res_obj

                results[ticker] = ticker_results

            except Exception as e:
                results[ticker] = {"error": "Calc Error"}
        
        conn.close()
        return jsonify(results)

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- ALTRI ENDPOINT ---
# --- ENDPOINT: RECUPERO OPZIONI (CON CACHE DB) ---
@app.route('/get_options', methods=['GET'])
def get_options():
    ticker_symbol = request.args.get('ticker')
    date          = request.args.get('date')
    force_refresh = request.args.get('refresh') == 'true'

    if not ticker_symbol or not date:
        return jsonify({"error": "Sono richiesti sia il ticker che la data"}), 400

    ticker_symbol = ticker_symbol.upper()

    try:
        if not force_refresh:
            # Tenta il recupero dal Database
            conn = get_options_db_connection()
            cursor = conn.cursor()
            cursor.execute('SELECT underlying_json, calls_json, puts_json FROM options_chains WHERE ticker = ? AND expiration_date = ?', (ticker_symbol, date))
            row = cursor.fetchone()
            conn.close()
            
            if row:
                print(f"Found options for {ticker_symbol} {date} in database.")
                response_json = f'''{{
                    "calls"     : {row['calls_json']},
                    "puts"      : {row['puts_json']},
                    "underlying": {row['underlying_json']}
                }}'''
                return Response(response_json, mimetype='application/json')

        # Se non presente o richiesto refresh, scarica da YFinance
        print(f"Fetching options for {ticker_symbol} {date} from YFinance...")
        dat = yf.Ticker(ticker_symbol)

        # Scarica le informazioni dettagliate del sottostante
        # underlying_info = dat.option_chain().underlying # Rimosso per usare info generica se possibile
        try:
            # Proviamo a prendere underlying info dalla catena specifica
            opt_chain = dat.option_chain(date)
            underlying_info = opt_chain.underlying
            calls_df = opt_chain.calls
            puts_df = opt_chain.puts
        except Exception as e:
             # Fallback se la data specifica fallisce nel recupero dell'underlying
             underlying_info = dat.info
             calls_df = pd.DataFrame()
             puts_df = pd.DataFrame()
        
        # Controlla se i dati del sottostante sono validi
        if not underlying_info:
             return jsonify({"error": f"Impossibile recuperare i dati per il ticker '{ticker_symbol}'. Potrebbe essere non valido."}), 404

        # Controlla se sono stati trovati dati per quella scadenza
        if calls_df.empty and puts_df.empty:
            available_dates = dat.options
            error_message   = f"Nessuna opzione trovata per {ticker_symbol} in data {date}."
            if available_dates:
                error_message += f" Le scadenze disponibili sono: {', '.join(available_dates)}"
            else:
                error_message += " Nessuna opzione trovata per questo ticker."
            print(error_message)
            # Procediamo lo stesso per restituire almeno i dati del sottostante

        calls_json = calls_df.to_json(orient='records')
        puts_json  = puts_df.to_json(orient='records')
        
        # Gestione robusta della serializzazione dell'underlying
        if isinstance(underlying_info, pd.Series):
            underlying_json = underlying_info.to_json()
        else:
            # Se è un dizionario, usiamo json.dumps che è più prevedibile per i tipi base
            import json
            # Sanatizzazione per evitare errori di serializzazione con tipi non standard
            serializable_info = {}
            for k, v in underlying_info.items():
                if isinstance(v, (int, float, str, bool)) or v is None:
                    serializable_info[k] = v
                else:
                    serializable_info[k] = str(v)
            underlying_json = json.dumps(serializable_info)
        
        # Salvataggio nel Database per utilizzi futuri
        save_options_to_db(ticker_symbol, date, underlying_json, calls_json, puts_json)

        # Costruisci la stringa JSON finale
        response_json = f'''{{
            "calls"     : {calls_json},
            "puts"      : {puts_json},
            "underlying": {underlying_json}
        }}'''

        return Response(response_json, mimetype='application/json')
    
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": f"Si è verificato un errore durante il recupero dei dati: {str(e)}"}), 500

# --- ENDPOINT: SALVATAGGIO MANUALE OPZIONI (da Import Frontend) ---
@app.route('/save_options', methods=['POST'])
def save_options_endpoint():
    try:
        data = request.get_json()
        ticker = data.get('ticker')
        date = data.get('date')
        calls = data.get('calls')
        puts = data.get('puts')
        underlying = data.get('underlying')

        if not ticker or not date:
            return jsonify({"error": "Ticker e data sono obbligatori"}), 400

        import json
        calls_json = json.dumps(calls)
        puts_json = json.dumps(puts)
        underlying_json = json.dumps(underlying)
        
        save_options_to_db(ticker.upper(), date, underlying_json, calls_json, puts_json)
        
        return jsonify({"status": "success", "message": f"Catena opzioni per {ticker} ({date}) salvata nel database."})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500

# --- ENDPOINT 5: SERIE STORICA COMPLETA (Candele + SMA + Indicatori Custom) ---
@app.route('/get_historical_series', methods=['POST'])
def get_historical_series():
    try:
        data = request.get_json()
        ticker = data.get('ticker', '').strip().upper()
        configs = data.get('configs', []) # Lista indicatori configurati
        
        if not ticker: return jsonify({"error": "No ticker"}), 400

        conn = get_db_connection()
        query = f'SELECT * FROM "{ticker}" ORDER BY Date ASC'
        try:
            df = pd.read_sql_query(query, conn)
        except Exception:
            return jsonify({"error": "Ticker not found in DB"}), 404
        conn.close()

        if df.empty: return jsonify({"error": "No Data"}), 404

        # Date formatting for Lightweight Charts (YYYY-MM-DD)
        df['DateStr'] = pd.to_datetime(df['Date']).dt.strftime('%Y-%m-%d')
        
        # Prepare Data for pandas_ta
        closes_s = df['Close'].astype(float)
        highs_s = df['High'].astype(float)
        lows_s = df['Low'].astype(float)
        
        # 1. Calculate SMAs
        smas = {}
        if len(closes_s) >= 20: smas['sma20'] = pandas_ta.sma(closes_s, length=20).to_numpy()
        if len(closes_s) >= 50: smas['sma50'] = pandas_ta.sma(closes_s, length=50).to_numpy()
        if len(closes_s) >= 100: smas['sma100'] = pandas_ta.sma(closes_s, length=100).to_numpy()
        if len(closes_s) >= 200: smas['sma200'] = pandas_ta.sma(closes_s, length=200).to_numpy()

        # 2. Calculate Custom Indicators History
        indicators_data = {} # { slotId: { type: 'RSI', series: [...] } }

        for cfg in configs:
            slot_id = cfg['slotId']
            ind_type = cfg['type']
            params = cfg.get('params', {})
            
            if ind_type == 'EMPTY': continue

            try:
                result = {}
                result['type'] = ind_type
                
                if ind_type == 'RSI':
                    p = int(params.get('period', 14))
                    result['main'] = pandas_ta.rsi(closes_s, length=p).to_numpy()

                elif ind_type == 'MACD':
                    f = int(params.get('fast', 12))
                    s = int(params.get('slow', 26))
                    sig = int(params.get('signal', 9))
                    macd_df = pandas_ta.macd(closes_s, fast=f, slow=s, signal=sig)
                    result['main'] = macd_df[f'MACD_{f}_{s}_{sig}'].to_numpy()
                    result['signal'] = macd_df[f'MACDs_{f}_{s}_{sig}'].to_numpy()
                    result['hist'] = macd_df[f'MACDh_{f}_{s}_{sig}'].to_numpy()

                elif ind_type == 'BB':
                    p = int(params.get('period', 20))
                    std = float(params.get('std', 2))
                    bbands_df = pandas_ta.bbands(closes_s, length=p, std=std)
                    result['upper'] = bbands_df[f'BBU_{p}_{std}'].to_numpy()
                    result['lower'] = bbands_df[f'BBL_{p}_{std}'].to_numpy()
                    result['middle'] = bbands_df[f'BBM_{p}_{std}'].to_numpy()

                elif ind_type == 'STOCH':
                    k_p = int(params.get('k', 14))
                    d_p = int(params.get('d', 3))
                    stoch_df = pandas_ta.stoch(highs_s, lows_s, closes_s, k=k_p, d=d_p)
                    result['main'] = stoch_df[f'STOCHk_{k_p}_{d_p}_{d_p}'].to_numpy()
                    result['signal'] = stoch_df[f'STOCHd_{k_p}_{d_p}_{d_p}'].to_numpy()

                elif ind_type == 'CCI':
                    p = int(params.get('period', 20))
                    result['main'] = pandas_ta.cci(highs_s, lows_s, closes_s, length=p).to_numpy()

                elif ind_type == 'ROC':
                    p = int(params.get('period', 12))
                    result['main'] = pandas_ta.roc(closes_s, length=p).to_numpy()

                elif ind_type == 'ATR':
                    p = int(params.get('period', 14))
                    result['main'] = pandas_ta.atr(highs_s, lows_s, closes_s, length=p).to_numpy()

                elif ind_type == 'DMI':
                    p = int(params.get('period', 14))
                    result['main'] = pandas_ta.adx(highs_s, lows_s, closes_s, length=p)[f'ADX_{p}'].to_numpy()

                # Convert numpy arrays to list of objects for frontend
                # We do this later in the loop to sync with dates
                indicators_data[slot_id] = result

            except Exception as e:
                print(f"Error calc historical indicator {ind_type}: {e}")

        # 3. Construct Final JSON Response
        candles = []
        sma_lines = {20: [], 50: [], 100: [], 200: []}
        ind_lines = { k: {} for k in indicators_data.keys() } # Prep structures

        for i in range(len(df)):
            d = df['DateStr'].iloc[i]
            
            # Candle
            candles.append({
                "time": d,
                "open": float(df['Open'].iloc[i]),
                "high": float(df['High'].iloc[i]),
                "low": float(df['Low'].iloc[i]),
                "close": float(df['Close'].iloc[i]),
            })
            
            # SMAs
            for per in [20, 50, 100, 200]:
                k = f'sma{per}'
                if k in smas and not np.isnan(smas[k][i]):
                    sma_lines[per].append({"time": d, "value": float(smas[k][i])})

            # Custom Indicators
            for slot_id, data_pkg in indicators_data.items():
                itype = data_pkg['type']
                
                # Helper to add point safely
                def add_pt(series_name, val):
                    if not np.isnan(val):
                        if series_name not in ind_lines[slot_id]: ind_lines[slot_id][series_name] = []
                        ind_lines[slot_id][series_name].append({"time": d, "value": float(val)})

                if itype == 'BB':
                    add_pt('upper', data_pkg['upper'][i])
                    add_pt('lower', data_pkg['lower'][i])
                    add_pt('middle', data_pkg['middle'][i])
                elif itype == 'MACD':
                    add_pt('main', data_pkg['main'][i])
                    add_pt('signal', data_pkg['signal'][i])
                    add_pt('hist', data_pkg['hist'][i])
                elif itype == 'STOCH':
                    add_pt('main', data_pkg['main'][i])
                    add_pt('signal', data_pkg['signal'][i])
                else:
                    # Single line indicators (RSI, CCI, etc)
                    add_pt('main', data_pkg['main'][i])

        return jsonify({
            "ticker": ticker,
            "candles": candles,
            "sma20": sma_lines[20],
            "sma50": sma_lines[50],
            "sma100": sma_lines[100],
            "sma200": sma_lines[200],
            "indicators": ind_lines, # { slotId: { main: [...], signal: [...] } }
            "configs": configs # Return configs to help frontend mapping
        })

    except Exception as e:
        return jsonify({"error": str(e)}), 500

# --- NUOVO ENDPOINT: NOTIFICHE TELEGRAM ---
@app.route('/send_telegram_alert', methods=['POST'])
def send_telegram_alert():
    try:
        data = request.get_json()
        token = data.get('token')
        chat_id = data.get('chat_id')
        message = data.get('message')

        if not token or not chat_id or not message:
            return jsonify({"error": "Missing token, chat_id or message"}), 400

        # Telegram API URL
        url = f"https://api.telegram.org/bot{token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": message,
            "parse_mode": "Markdown" # Permette grassetto e formattazione
        }

        # Invio richiesta a Telegram
        resp = requests.post(url, json=payload, timeout=10)
        
        if resp.status_code == 200:
            return jsonify({"status": "sent", "telegram_resp": resp.json()})
        else:
            return jsonify({"error": f"Telegram Error: {resp.text}"}), 500

    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route('/upload_excel', methods=['POST'])
def upload_excel():
    if 'file' not in request.files:
        return jsonify({'error': 'Nessun file inviato'}), 400
    
    file = request.files['file']
    
    if file.filename == '':
        return jsonify({'error': 'Nome file vuoto'}), 400

    if file:
        success, message = process_excel_upload(file)
        if success:
            return jsonify({'message': message}), 200
        else:
            return jsonify({'error': message}), 500

    return jsonify({'error': 'Errore sconosciuto'}), 500

# --- INIZIO NUOVA FUNZIONE BACKTEST ---
import sqlite3
import pandas as pd
def parse_tactical_text(text):
    """
    Analizza la stringa 'Trend Tattico' (es. 'Entry Long > 10.5' o 'Stop < 9.2')
    Restituisce: direction (Long/Short), mode (entry/stop), trigger (float)
    """
    if not isinstance(text, str):
        return None, None, None
        
    text = text.lower()
    trigger = None
    direction = None
    mode = None 
    
    # Estrae il numero (gestisce 1.234,56 e 1,234.56)
    match = re.search(r'(\d+[.,]\d+)', text)
    if match:
        val_str = match.group(1).replace(',', '.') # Normalizza a float python
        try:
            trigger = float(val_str)
        except:
            pass
            
    if 'entry' in text:
        mode = 'entry'
    elif 'stop' in text:
        mode = 'stop'
        
    if 'long' in text:
        direction = 'Long'
    elif 'short' in text:
        direction = 'Short'
        
    return direction, mode, trigger


# --- FUNZIONE BACKTEST ---

@app.route('/calculate_signal_performance', methods=['POST'])
def calculate_signal_performance():
    print("\n--- START SIGNAL BACKTEST ---")
    try:
        req = request.json
        ticker = req.get('ticker')
        use_close_logic = req.get('use_close_logic', False)  # Nuova logica EOD/Close

        if not ticker:
            return jsonify({'error': 'No ticker provided'}), 400
            
        print(f"DEBUG: Processing ticker: {ticker} | Mode: {'CLOSE PRICE (EOD)' if use_close_logic else 'INTRADAY (H/L)'}")

        # 1. RECUPERA PREZZI (OHLC)
        conn_prices = sqlite3.connect('tickersDb.db')
        query_prices = f'SELECT Date, Open, High, Low, Close FROM "{ticker}" ORDER BY Date ASC'
        try:
            df_prices = pd.read_sql_query(query_prices, conn_prices)
        except Exception as e:
            print(f"DEBUG ERROR: Table for {ticker} not found in tickersDb")
            return jsonify({'error': f'No price data found for {ticker} in tickersDb'}), 404
        finally:
            conn_prices.close()

        if df_prices.empty:
            return jsonify({'error': 'Price data is empty'}), 404
            
        df_prices['Date'] = pd.to_datetime(df_prices['Date']).dt.normalize()
        df_prices.set_index('Date', inplace=True)
        print(f"DEBUG: Prices found: {len(df_prices)} rows.")

        # 2. RECUPERA SEGNALI
        conn_signals = sqlite3.connect(SIGNALS_DB_NAME) 
        query_signals = '''
            SELECT * 
            FROM segnali_storici 
            WHERE "Ticker Yahoo" = ? OR "Titolo" = ? 
            ORDER BY "DataSheet" ASC
        '''
        df_signals = pd.read_sql_query(query_signals, conn_signals, params=(ticker, ticker))
        conn_signals.close()

        if df_signals.empty:
             return jsonify({'error': 'No signals found for this ticker'}), 200

        df_signals['DataSheet'] = pd.to_datetime(df_signals['DataSheet']).dt.normalize()
        df_signals = df_signals.drop_duplicates(subset=['DataSheet'], keep='last')
        df_signals.set_index('DataSheet', inplace=True)
        df_signals.columns = [c.lower() for c in df_signals.columns]

        # 3. MERGE & FORWARD FILL
        df_merged = df_prices.join(df_signals, how='left')
        
        col_pos = next((c for c in df_merged.columns if c in ['posizione', 'posione', 'position', 'tactical position']), None)
        col_act = next((c for c in df_merged.columns if c in ['azione', 'action', 'tactical action']), None)
        col_trig = next((c for c in df_merged.columns if c in ['trigger', 'tactical trigger']), None)
        col_trend = 'trend tattico' if 'trend tattico' in df_merged.columns else None
        
        cols_to_fill = [c for c in [col_pos, col_act, col_trig, col_trend] if c is not None]
        if cols_to_fill:
            df_merged[cols_to_fill] = df_merged[cols_to_fill].ffill()
        
        df_merged.dropna(subset=cols_to_fill, how='all', inplace=True)

        # 4. SIMULAZIONE
        trades = []
        position = None 
        
        def clean_trigger(val):
            if pd.isna(val) or val == '': return None
            try:
                s = str(val).replace(',', '.')
                return float(s)
            except:
                return None

        for date_idx, row in df_merged.iterrows():
            current_date_str = date_idx.strftime('%Y-%m-%d')
            high = row['High']
            low = row['Low']
            close_price = row['Close']
            
            direction = None
            mode = None
            trigger = None
            
            if col_pos or col_act:
                p_val = str(row[col_pos]).lower() if col_pos and pd.notna(row[col_pos]) else ''
                a_val = str(row[col_act]).lower() if col_act and pd.notna(row[col_act]) else ''
                t_raw = row[col_trig] if col_trig else None
                trigger = clean_trigger(t_raw)
                
                if 'long' in p_val: direction = 'Long'
                elif 'short' in p_val: direction = 'Short'
                
                if 'entry' in a_val: 
                    mode = 'entry'
                    if not direction:
                        if 'long' in a_val: direction = 'Long'
                        elif 'short' in a_val: direction = 'Short'
                elif 'stop' in a_val: 
                    mode = 'stop'
            
            if (not direction or not mode) and col_trend and pd.notna(row[col_trend]):
                d_txt, m_txt, t_txt = parse_tactical_text(str(row[col_trend]))
                if not direction: direction = d_txt
                if not mode: mode = m_txt
                if trigger is None: trigger = t_txt

            # --- GESTIONE ENTRATE ---
            if position is None:
                if mode == 'entry' and trigger is not None and direction:
                    entry_executed = False
                    entry_px = None

                    if use_close_logic:
                        # LOGICA CLOSE: Entra se CLOSE supera trigger, a prezzo CLOSE
                        if direction == 'Long' and close_price >= trigger:
                            entry_executed = True
                            entry_px = close_price
                        elif direction == 'Short' and close_price <= trigger:
                            entry_executed = True
                            entry_px = close_price
                    else:
                        # LOGICA INTRADAY: Entra se H/L toccano trigger, a prezzo TRIGGER
                        if direction == 'Long' and high >= trigger:
                            entry_executed = True
                            entry_px = trigger
                        elif direction == 'Short' and low <= trigger:
                            entry_executed = True
                            entry_px = trigger
                    
                    if entry_executed:
                        print(f"DEBUG [{current_date_str}] >>> OPEN {direction} @ {entry_px:.2f} (Trig: {trigger})")
                        position = { 'type': direction, 'entry_price': entry_px, 'date': current_date_str }
            
            # --- GESTIONE USCITE ---
            else:
                # 1. Stop Loss
                if mode == 'stop' and trigger is not None:
                     exit_price = None
                     stop_hit = False

                     if use_close_logic:
                         # LOGICA CLOSE: Esci se CLOSE viola trigger, a prezzo CLOSE
                         if position['type'] == 'Long' and close_price <= trigger:
                             exit_price = close_price
                             stop_hit = True
                         elif position['type'] == 'Short' and close_price >= trigger:
                             exit_price = close_price
                             stop_hit = True
                     else:
                         # LOGICA INTRADAY: Esci se H/L viola trigger, a prezzo TRIGGER
                         if position['type'] == 'Long' and low <= trigger:
                             exit_price = trigger
                             stop_hit = True
                         elif position['type'] == 'Short' and high >= trigger:
                             exit_price = trigger
                             stop_hit = True

                     if stop_hit and exit_price is not None:
                         print(f"DEBUG [{current_date_str}] <<< STOP LOSS @ {exit_price:.2f} (Trig: {trigger})")
                         pnl = ((exit_price - position['entry_price']) / position['entry_price']) * 100
                         if position['type'] == 'Short': pnl = -pnl
                         
                         trades.append({
                             'entryDate': position['date'],
                             'entryPrice': position['entry_price'],
                             'exitDate': current_date_str,
                             'exitPrice': exit_price,
                             'type': position['type'],
                             'resultPct': pnl,
                             'exitReason': 'Stop Loss'
                         })
                         position = None
                
                # 2. Inversione (Reversal) - Usa sempre Close
                elif mode == 'entry' and direction is not None and direction != position['type']:
                    exit_price = close_price 
                    print(f"DEBUG [{current_date_str}] <<< REVERSAL CLOSE {position['type']} @ {exit_price:.2f}")
                    pnl = ((exit_price - position['entry_price']) / position['entry_price']) * 100
                    if position['type'] == 'Short': pnl = -pnl
                    trades.append({
                         'entryDate': position['date'],
                         'entryPrice': position['entry_price'],
                         'exitDate': current_date_str,
                         'exitPrice': exit_price,
                         'type': position['type'],
                         'resultPct': pnl,
                         'exitReason': 'Reversal Signal'
                     })
                    position = None

        # --- GESTIONE POSIZIONI APERTE A FINE STORICO ---
        if position is not None:
            last_date = df_merged.index[-1].strftime('%Y-%m-%d')
            last_close = df_merged.iloc[-1]['Close']
            print(f"DEBUG: Force closing open position at end: {last_date} @ {last_close:.2f}")
            
            pnl = ((last_close - position['entry_price']) / position['entry_price']) * 100
            if position['type'] == 'Short': pnl = -pnl
            
            trades.append({
                'entryDate': position['date'],
                'entryPrice': position['entry_price'],
                'exitDate': last_date,
                'exitPrice': last_close,
                'type': position['type'],
                'resultPct': pnl,
                'exitReason': 'Open (Run-to-End)'
            })
        
        # Calcolo Statistiche
        total_trades = len(trades)
        wins = len([t for t in trades if t['resultPct'] > 0])
        losses = total_trades - wins
        win_rate = (wins / total_trades * 100) if total_trades > 0 else 0
        total_pnl = sum([t['resultPct'] for t in trades])
        avg_trade = total_pnl / total_trades if total_trades > 0 else 0

        print(f"DEBUG: Final Total Trades: {total_trades}")

        return jsonify({
            'ticker': ticker,
            'totalTrades': total_trades,
            'winningTrades': wins,
            'losingTrades': losses,
            'winRate': win_rate,
            'totalPnL': total_pnl,
            'avgTradePct': avg_trade,
            'trades': trades
        })

    except Exception as e:
        print(f"Error in calculation: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
    
# --- FINE NUOVA FUNZIONE ---

@app.route('/load_initial_signals', methods=['GET'])
def load_initial_signals():
    try:
        conn = sqlite3.connect(SIGNALS_DB_NAME)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        # MODIFICA: Cerca la data MASSIMA (più recente) invece che minima
        cursor.execute('SELECT MAX("DataSheet") as max_date FROM segnali_storici')
        res = cursor.fetchone()
        
        if not res or not res['max_date']:
            conn.close()
            return jsonify({'signals': [], 'date': None}), 200

        newest_date = res['max_date']

        # Recupera tutti i record per quella data
        # Nota: SELECT * prenderà automaticamente anche la colonna "Tag" se esiste nel DB
        query = 'SELECT * FROM segnali_storici WHERE "DataSheet" = ?'
        cursor.execute(query, (newest_date,))
        rows = cursor.fetchall()
        
        signals = [dict(row) for row in rows]
        conn.close()

        print(f"Loaded {len(signals)} signals for date {newest_date} (Newest)")

        return jsonify({
            'date': newest_date,
            'signals': signals
        })

    except Exception as e:
        print(f"Error loading initial signals: {e}")
        return jsonify({'error': str(e)}), 500
    
@app.route('/get_available_dates', methods=['GET'])
def get_available_dates():
    """Restituisce la lista di tutte le date uniche presenti nel DB Segnali."""
    try:
        conn = sqlite3.connect(SIGNALS_DB_NAME)
        cursor = conn.cursor()
        
        # Cerca la colonna della data (DataSheet o Data Report)
        # Assumiamo "DataSheet" come standard per l'ordinamento
        cursor.execute('SELECT DISTINCT "DataSheet" FROM segnali_storici ORDER BY "DataSheet" DESC')
        rows = cursor.fetchall()
        
        # Converti in lista di stringhe (es: YYYY-MM-DD)
        dates = []
        for row in rows:
            if row[0]:
                dates.append(row[0])
                
        conn.close()
        return jsonify({'dates': dates})
    except Exception as e:
        print(f"Error fetching dates: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/load_signals', methods=['POST'])
def load_signals():
    """Carica i segnali per una data specifica richiesta dal frontend."""
    try:
        req = request.json
        target_date = req.get('date') # Formato atteso: YYYY-MM-DD

        conn = sqlite3.connect(SIGNALS_DB_NAME)
        
        # Se c'è una data, filtra per quella, altrimenti prendi l'ultima
        if target_date:
            query = 'SELECT * FROM segnali_storici WHERE "DataSheet" = ?'
            params = (target_date,)
        else:
            # Fallback all'ultima data disponibile
            query = 'SELECT * FROM segnali_storici WHERE "DataSheet" = (SELECT MAX("DataSheet") FROM segnali_storici)'
            params = ()
            
        df = pd.read_sql_query(query, conn, params=params)
        conn.close()

        if df.empty:
            return jsonify({'signals': [], 'date': target_date, 'message': 'No data found for this date'})

        # Converti in JSON orientato ai record
        signals = df.to_dict(orient='records')
        
        # La data effettiva trovata nel DB (utile se target_date era None)
        actual_date = df.iloc[0]['DataSheet'] if not df.empty else target_date

        return jsonify({'signals': signals, 'date': actual_date})
    except Exception as e:
        print(f"Error loading signals: {e}")
        return jsonify({'error': str(e)}), 500

@app.route('/', methods=['GET'])
def saluti():
    return("<h1> Benvenuto </h1>")           

if __name__ == '__main__':
    app.run(debug=True, port=5000)