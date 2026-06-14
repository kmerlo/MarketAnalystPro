
import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { FileUpload } from './components/FileUpload';
import { SheetSelector } from './components/SheetSelector';
import { Dashboard } from './components/Dashboard';
import { parseExcelFile, parseSheetData, mapRawRowToStockData } from './utils/parser';
import { recalculateStockPosition } from './utils/finance';
import { StockData, AppState, CommissionSettings, IndicatorConfig, NotificationSettings, ApiSettings, BacktestSettings } from './types';
import { BarChart3, Trash2, Database, AlertTriangle, X, Upload } from 'lucide-react';

const STORAGE_KEY = 'marketAnalystPro_data_v1';

const DEFAULT_COMMISSIONS: CommissionSettings = {
  type: 'FIXED',
  value: 0,
  applyOnEntry: false,
  applyOnExit: false
};

const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  telegramToken: '',
  telegramChatId: '',
  enabled: false
};

const DEFAULT_API_SETTINGS: ApiSettings = {
  mode: 'LOCAL',
  ip: '127.0.0.1',
  port: '5000',
  path: '',
  password: ''
};

const DEFAULT_BACKTEST_SETTINGS: BacktestSettings = {
  defaultCloseLogic: false // Default to Intraday (High/Low)
};

const DEFAULT_INDICATORS: IndicatorConfig[] = [
  { slotId: 0, type: 'EMPTY', params: {} },
  { slotId: 1, type: 'EMPTY', params: {} },
  { slotId: 2, type: 'EMPTY', params: {} },
  { slotId: 3, type: 'EMPTY', params: {} },
  { slotId: 4, type: 'EMPTY', params: {} },
];

// Slots 5-14 reserved for Detail View Custom Indicators
const DEFAULT_DETAIL_INDICATORS: IndicatorConfig[] = [
  // New Row 1 (5-9)
  { slotId: 5, type: 'EMPTY', params: {} },
  { slotId: 6, type: 'EMPTY', params: {} },
  { slotId: 7, type: 'EMPTY', params: {} },
  { slotId: 8, type: 'EMPTY', params: {} },
  { slotId: 9, type: 'EMPTY', params: {} },
  // Row 2 (10-14)
  { slotId: 10, type: 'EMPTY', params: {} },
  { slotId: 11, type: 'EMPTY', params: {} },
  { slotId: 12, type: 'EMPTY', params: {} },
  { slotId: 13, type: 'EMPTY', params: {} },
  { slotId: 14, type: 'EMPTY', params: {} },
];

// HELPER: Python json.dumps can output NaN/Infinity which is invalid JSON in JS.
// We clean it before parsing.
const safeJsonParse = (text: string) => {
    const clean = text.replace(/:\s*NaN/g, ': null')
                      .replace(/:\s*Infinity/g, ': null')
                      .replace(/:\s*-Infinity/g, ': null');
    return JSON.parse(clean);
};

const App: React.FC = () => {
  const [appState, setAppState] = useState<AppState>(AppState.IDLE);
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  
  // Data States
  const [stockData, setStockData] = useState<StockData[]>([]);
  const [previousStockData, setPreviousStockData] = useState<StockData[]>([]);
  
  const [commissionSettings, setCommissionSettings] = useState<CommissionSettings>(DEFAULT_COMMISSIONS);
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(DEFAULT_NOTIFICATIONS);
  const [apiSettings, setApiSettings] = useState<ApiSettings>(DEFAULT_API_SETTINGS);
  const [backtestSettings, setBacktestSettings] = useState<BacktestSettings>(DEFAULT_BACKTEST_SETTINGS);
  
  // Indicator Configuration State (Lifted Up for Persistence)
  const [indicatorConfigs, setIndicatorConfigs] = useState<IndicatorConfig[]>(DEFAULT_INDICATORS);
  const [detailIndicatorConfigs, setDetailIndicatorConfigs] = useState<IndicatorConfig[]>(DEFAULT_DETAIL_INDICATORS);

  // Custom Confirmation Modal State
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  
  // Safety Lock to prevent auto-saving during a reset process
  const isResettingRef = useRef(false);
  
  // Flag to ensure we don't save over existing data before loading it
  const [isSessionLoaded, setIsSessionLoaded] = useState(false);
  const initialLoadAttemptedRef = useRef(false);

  useEffect(() => {
    let restored = false;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.stockData && parsed.stockData.length > 0) {
          setStockData(parsed.stockData);
          if (parsed.previousStockData) setPreviousStockData(parsed.previousStockData);
          setCurrentFileName(parsed.fileName || 'Restored Session');
          if (parsed.commissionSettings) setCommissionSettings(parsed.commissionSettings);
          if (parsed.notificationSettings) setNotificationSettings(parsed.notificationSettings);
          
          setAppState(AppState.DASHBOARD);
          restored = true;
        }
        
        // Restore Indicators
        if (parsed.indicatorConfigs && Array.isArray(parsed.indicatorConfigs)) {
            setIndicatorConfigs(parsed.indicatorConfigs);
        }
        
        // Restore Detail Indicators with Merge Logic
        if (parsed.detailIndicatorConfigs && Array.isArray(parsed.detailIndicatorConfigs)) {
            const savedDetails = parsed.detailIndicatorConfigs as IndicatorConfig[];
            const mergedDetails = DEFAULT_DETAIL_INDICATORS.map(def => {
                const saved = savedDetails.find(s => s.slotId === def.slotId);
                return saved || def;
            });
            setDetailIndicatorConfigs(mergedDetails);
        } else {
            setDetailIndicatorConfigs(DEFAULT_DETAIL_INDICATORS);
        }

        // Restore notification settings even if empty data
        if (parsed.notificationSettings) setNotificationSettings(parsed.notificationSettings);
        
        // Restore API Settings
        if (parsed.apiSettings) {
            setApiSettings({
                ...DEFAULT_API_SETTINGS,
                ...parsed.apiSettings
            });
        }

        // Restore Backtest Settings
        if (parsed.backtestSettings) {
            setBacktestSettings({
                ...DEFAULT_BACKTEST_SETTINGS,
                ...parsed.backtestSettings
            });
        }
      }
    } catch (e) {
      console.error("Failed to restore session", e);
      localStorage.removeItem(STORAGE_KEY);
    } finally {
        setIsSessionLoaded(true); // Mark as loaded so we can start saving updates
    }

    if (!restored) {
      setTimeout(() => {
        initialLoadAttemptedRef.current = true;
        handleLoadFromDb();
      }, 100);
    }
  }, []);

  useEffect(() => {
    // If we are resetting OR if we haven't finished loading yet, DO NOT SAVE.
    if (isResettingRef.current || !isSessionLoaded) return;

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        stockData,
        previousStockData,
        fileName: currentFileName,
        commissionSettings,
        notificationSettings,
        apiSettings,
        backtestSettings, // Persist Backtest Settings
        indicatorConfigs,
        detailIndicatorConfigs
      }));
    } catch (e) {
      console.error("Failed to save session", e);
    }
  }, [stockData, previousStockData, appState, currentFileName, commissionSettings, notificationSettings, apiSettings, backtestSettings, indicatorConfigs, detailIndicatorConfigs, isSessionLoaded]);

  const uploadFileToBackend = async (file: File) => {
        const formData = new FormData();
        formData.append('file', file);
        
        const apiUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}${apiSettings.path?.trim() || ''}/upload_excel`;
        
        const headers: HeadersInit = {};
        if (apiSettings.password && apiSettings.password.trim() !== '') {
            headers['X-Auth-Token'] = apiSettings.password.trim();
        }

        console.log("Initiating upload to server:", apiUrl);
        
        try {
            const response = await fetch(apiUrl, {
                method: 'POST',
                headers: headers,
                body: formData
            });

            if (!response.ok) {
                const txt = await response.text();
                throw new Error(`Server Upload Failed: ${response.status} ${txt}`);
            }
            
            const data = await response.json();
            console.log("Server Upload Success:", data);
            return { success: true, message: data.message };
        } catch (err: any) {
            console.error("Upload Error:", err);
            return { success: false, message: err.message };
        }
  };

  const handleManualUploadToServer = async (file: File) => {
      const result = await uploadFileToBackend(file);
      if (result.success) {
          alert(`Success: ${result.message}`);
      } else {
          alert(`Upload Failed: ${result.message}\n\nEnsure you have authorized the connection in the "Save to Server" options.`);
      }
  };

  const handleLoadFromDb = async (date?: string) => {
      console.log("Starting DB Load. Selected Date:", date);
      setAppState(AppState.ANALYZING);
      
      const baseUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}${apiSettings.path?.trim() || ''}`;
      
      // If date is provided, use the historical loader (POST), otherwise use initial loader (GET)
      const endpoint = date ? '/load_signals' : '/load_initial_signals';
      const method = date ? 'POST' : 'GET';
      const body = date ? JSON.stringify({ date }) : undefined;

      const headers: HeadersInit = { 'Content-Type': 'application/json' };
      if (apiSettings.password && apiSettings.password.trim() !== '') {
          headers['X-Auth-Token'] = apiSettings.password.trim();
      }

      console.log(`Fetching from: ${baseUrl}${endpoint} (${method})`);

      try {
          const response = await fetch(`${baseUrl}${endpoint}`, {
              method: method,
              headers: headers,
              body: body
          });

          if (!response.ok) {
              const errorText = await response.text();
              throw new Error(`DB Load Failed: ${response.status} - ${errorText || response.statusText}`);
          }

          // FIX: Handle NaN from Python using safeJsonParse
          const textBody = await response.text();
          let data;
          try {
             data = safeJsonParse(textBody);
          } catch (e) {
             console.error("JSON Parse Error. Raw text snippet:", textBody.substring(0, 200));
             throw new Error("Invalid JSON received from server (NaN handling failed).");
          }

          console.log("DB Response received. Signals count:", data.signals?.length);
          
          if (!data.signals || data.signals.length === 0) {
              alert(`No signal data found in the database ${date ? `for date ${date}` : ''}.`);
              setAppState(AppState.IDLE);
              return;
          }

          // Use date provided by selection or fallback to response date
          const reportDate = date || data.date || "Unknown Date";
          setCurrentFileName(`DB Load (${reportDate})`);

          // Transform raw DB rows to StockData using existing parser logic
          const newData = data.signals.map((row: any, idx: number) => {
              const mapped = mapRawRowToStockData(row, idx);
              
              // Force update date if not present in row but present in request
              if ((!mapped.date || mapped.date === '-') && date) {
                  // Format YYYY-MM-DD to DD/MM/YYYY if needed for display
                  const parts = date.split('-');
                  if (parts.length === 3) mapped.date = `${parts[2]}/${parts[1]}/${parts[0]}`;
                  else mapped.date = date;
              }
              return mapped;
          });
          
          if (newData.length === 0) {
              alert("Parsed data is empty. Please check the database response format.");
              setAppState(AppState.IDLE);
              return;
          }

          console.log("Setting stock data and switching to Dashboard...");
          setStockData(newData);
          
          // Ensure we transition to dashboard on next tick
          setTimeout(() => {
              setAppState(AppState.DASHBOARD);
          }, 50);

      } catch (err: any) {
          console.error("DB Load Error:", err);
          alert(`Failed to load from DB: ${err.message}\n\nEnsure server is running and connection is authorized.`);
          setAppState(AppState.IDLE);
      }
  };

  const handleFileSelect = async (file: File, shouldUpload: boolean) => {
    setCurrentFileName(file.name);
    setAppState(AppState.ANALYZING);

    // 1. Upload to Backend (Fire and Forget or Await)
    if (shouldUpload) {
        uploadFileToBackend(file).then(res => {
            if (!res.success) {
                alert(`Warning: Failed to save file to server DB.\n${res.message}\n\n(Local analysis will continue)`);
            }
        });
    }

    // 2. Local Parsing
    try {
      const wb = await parseExcelFile(file);
      setWorkbook(wb);
      if (wb.SheetNames.length > 1) {
        setAppState(AppState.CHOOSING_SHEET);
      } else if (wb.SheetNames.length === 1) {
        processSheet(wb, wb.SheetNames[0]);
      } else {
        alert("The file appears to be empty.");
        setAppState(AppState.IDLE);
      }
    } catch (error) {
      console.error("Error parsing file locally:", error);
      alert("Failed to parse the file locally. Please ensure it is a valid Excel or CSV file.");
      setAppState(AppState.IDLE);
    }
  };

  const processSheet = (wb: XLSX.WorkBook, sheetName: string) => {
    try {
      const newData = parseSheetData(wb, sheetName);
      
      const mergedData = newData.map(newStock => {
         const existingStock = stockData.find(s => 
             (s.ticker && newStock.ticker && s.ticker === newStock.ticker) || 
             s.title.toLowerCase().trim() === newStock.title.toLowerCase().trim()
         );

         if (existingStock && existingStock.transactions && existingStock.transactions.length > 0) {
             const calculated = recalculateStockPosition(existingStock.transactions);
             return {
                 ...newStock,
                 transactions: existingStock.transactions, 
                 quantity: calculated.quantity,
                 entryPrice: calculated.entryPrice,
                 entryDate: calculated.entryDate,
                 exitPrice: calculated.exitPrice,
                 exitDate: calculated.exitDate,
                 realizedPnL: calculated.realizedPnL,
             };
         }
         return newStock;
      });

      if (stockData.length > 0) {
          setPreviousStockData(stockData);
      }

      setStockData(mergedData);
      setAppState(AppState.DASHBOARD);
    } catch (error) {
      console.error("Error processing sheet:", error);
      alert("Error reading data from the selected sheet.");
    }
  };

  const handleSheetSelect = (sheetName: string) => {
    if (workbook) {
      processSheet(workbook, sheetName);
    }
  };

  const resetApp = () => {
    setAppState(AppState.IDLE);
    setWorkbook(null);
    setCurrentFileName('');
  };

  const triggerFullReset = () => {
    setShowResetConfirm(true);
  };

  const performFullReset = () => {
    isResettingRef.current = true;
    
    // 1. Unmount dashboard immediately to prevent reading wiped data
    setAppState(AppState.IDLE);
    
    // 2. Clear storage
    localStorage.clear();
    
    // 3. Reset State cleanly
    setTimeout(() => {
        setStockData([]);
        setPreviousStockData([]);
        setWorkbook(null);
        setCurrentFileName('');
        setCommissionSettings(DEFAULT_COMMISSIONS);
        setNotificationSettings(DEFAULT_NOTIFICATIONS);
        setApiSettings(DEFAULT_API_SETTINGS);
        setBacktestSettings(DEFAULT_BACKTEST_SETTINGS);
        setIndicatorConfigs(DEFAULT_INDICATORS);
        setDetailIndicatorConfigs(DEFAULT_DETAIL_INDICATORS);
        
        setShowResetConfirm(false);
        isResettingRef.current = false;
        setIsSessionLoaded(true); // Ready for new session
        console.log("App successfully reset.");
    }, 50);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-blue-500/30 relative">
      <nav className="bg-slate-900/50 backdrop-blur-md border-b border-slate-800 z-40">
        <div className="container mx-auto px-6 py-4 flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-lg shadow-lg shadow-blue-900/20">
            <BarChart3 className="w-6 h-6 text-white" />
          </div>
          <div className="flex-1">
            <h1 className="text-xl font-bold tracking-tight text-white">MarketAnalyst Pro</h1>
            <p className="text-xs text-slate-400 font-medium tracking-wider uppercase">Institutional Grade Analytics</p>
          </div>
          {appState === AppState.DASHBOARD && (
            <button
              onClick={resetApp}
              className="flex items-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 hover:border-slate-600 rounded-lg px-4 py-2 text-sm font-medium transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Carica / DB
            </button>
          )}
        </div>
      </nav>

      <main className="container mx-auto px-4 py-8 relative">
        
        {appState === AppState.IDLE && (
          <div className="flex flex-col items-center justify-center min-h-[60vh] animate-fade-in relative">
            <div className="text-center mb-10 max-w-2xl">
              <h2 className="text-3xl font-bold text-white mb-4">
                Upload Your Portfolio
              </h2>
              <p className="text-slate-400 text-lg">
                Import your Excel or CSV files to visualize performance, analyze technical trends, and get actionable insights instantly.
              </p>
              
              {stockData.length > 0 && (
                 <div className="mt-6 flex items-center justify-center gap-2 text-sm text-blue-400 bg-blue-900/10 py-2 px-4 rounded-full border border-blue-900/30">
                     <Database className="w-4 h-4" />
                     <span>Active Session: <strong>{stockData.length} stocks</strong> with history found.</span>
                 </div>
              )}
            </div>
            
            <div className="relative z-10 w-full">
                <FileUpload 
                  onFileSelect={handleFileSelect}
                  onLoadFromDb={handleLoadFromDb}
                  isProcessing={false}
                  apiSettings={apiSettings}
                />
            </div>

            {stockData.length > 0 && (
              <div className="fixed bottom-8 right-8 z-50">
                 <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerFullReset();
                    }}
                    className="bg-red-600 hover:bg-red-500 text-white shadow-2xl shadow-red-900/50 border border-red-400 rounded-xl px-6 py-4 flex items-center gap-3 font-bold transition-transform hover:scale-105 cursor-pointer"
                  >
                     <Trash2 className="w-5 h-5" /> 
                     <div className="text-left">
                        <div className="text-sm">Clear All Data</div>
                        <div className="text-[10px] opacity-80 font-normal">Delete history & start fresh</div>
                     </div>
                  </button>
              </div>
            )}
          </div>
        )}

        {appState === AppState.ANALYZING && (
           <div className="flex flex-col items-center justify-center min-h-[60vh]">
             <FileUpload 
              onFileSelect={() => {}} 
              onLoadFromDb={() => {}}
              isProcessing={true}
              apiSettings={apiSettings}
            />
           </div>
        )}

        {appState === AppState.CHOOSING_SHEET && workbook && (
          <SheetSelector 
            sheets={workbook.SheetNames} 
            onSelect={handleSheetSelect} 
          />
        )}

        {appState === AppState.DASHBOARD && (
          <Dashboard 
            data={stockData} 
            previousData={previousStockData}
            fileName={currentFileName}
            onReset={resetApp}
            onFullReset={triggerFullReset}
            onUpdateData={setStockData}
            onServerUpload={handleManualUploadToServer}
            
            commissionSettings={commissionSettings}
            onUpdateCommissions={setCommissionSettings}
            
            notificationSettings={notificationSettings}
            onUpdateNotificationSettings={setNotificationSettings}

            apiSettings={apiSettings}
            onUpdateApiSettings={setApiSettings}
            
            backtestSettings={backtestSettings}
            onUpdateBacktestSettings={setBacktestSettings}
            
            indicatorConfigs={indicatorConfigs}
            onUpdateIndicatorConfigs={setIndicatorConfigs}
            
            detailIndicatorConfigs={detailIndicatorConfigs}
            onUpdateDetailIndicatorConfigs={setDetailIndicatorConfigs}
          />
        )}
      </main>

      {showResetConfirm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in" onClick={() => setShowResetConfirm(false)}>
           <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden" onClick={e => e.stopPropagation()}>
              <div className="p-6 text-center">
                 <div className="w-16 h-16 bg-red-900/20 rounded-full flex items-center justify-center mx-auto mb-4">
                    <AlertTriangle className="w-8 h-8 text-red-500" />
                 </div>
                 <h3 className="text-xl font-bold text-white mb-2">Clear All Application Data?</h3>
                 <p className="text-slate-400 text-sm mb-6">
                   This action is irreversible. It will permanently delete all your imported stocks, transaction history, and custom settings.
                 </p>
                 
                 <div className="flex gap-3">
                    <button 
                      onClick={(e) => { e.stopPropagation(); setShowResetConfirm(false); }}
                      className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-medium transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); performFullReset(); }}
                      className="flex-1 py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl font-bold shadow-lg shadow-red-900/20 transition-colors"
                    >
                      Yes, Delete Everything
                    </button>
                 </div>
              </div>
           </div>
        </div>
      )}

      <footer className="bg-slate-900 border-t border-slate-800 mt-auto py-8">
        <div className="container mx-auto px-6 text-center text-slate-500 text-sm">
          <p>&copy; {new Date().getFullYear()} MarketAnalyst Pro. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
};

export default App;
