
import React, { useMemo, useRef, useState, useEffect, memo } from 'react';
import { StockData, CommissionSettings, Transaction, IndicatorConfig, NotificationSettings, ApiSettings, StockTableState, BacktestSettings } from '../types';
import { StockTable } from './StockTable';
import { StockDetailView } from './StockDetailView';
import { parseTickerMap, mapRawRowToStockData } from '../utils/parser';
import { recalculateStockPosition } from '../utils/finance';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  Cell, PieChart, Pie
} from 'recharts';
import { TrendingUp, Activity, Link as LinkIcon, RefreshCw, Server, ExternalLink, Download, Wallet, Settings, DollarSign, ChevronUp, ChevronDown, LayoutDashboard, LineChart, Trash2, FileSpreadsheet, List, Upload, Database, Calculator, Zap, Microscope, Bell, Send, Clock, Play, Pause, Calendar, CheckCircle2, Lock, FolderTree, Globe, Laptop, Table, CloudUpload, ShieldCheck, History } from 'lucide-react';
import * as XLSX from 'xlsx';
import { downloadCSV, downloadExcel } from '../utils/exporter';
import { TransactionModal } from './TransactionModal';
import { IndicatorConfigModal } from './IndicatorConfigModal';
import { TradingViewWidget } from './TradingViewWidget';
import { SignalPerformanceModal } from './SignalPerformanceModal';

interface DashboardProps {
  data: StockData[];
  previousData?: StockData[];
  fileName: string;
  onReset: () => void;
  onFullReset: () => void;
  onUpdateData: (newData: StockData[]) => void;
  onServerUpload: (file: File) => void;
  
  commissionSettings: CommissionSettings;
  onUpdateCommissions: (settings: CommissionSettings) => void;
  
  notificationSettings: NotificationSettings;
  onUpdateNotificationSettings: (settings: NotificationSettings) => void;

  apiSettings: ApiSettings;
  onUpdateApiSettings: (settings: ApiSettings) => void;
  
  backtestSettings: BacktestSettings;
  onUpdateBacktestSettings: (settings: BacktestSettings) => void;

  // Indicator Props (Main Dashboard)
  indicatorConfigs: IndicatorConfig[];
  onUpdateIndicatorConfigs: (configs: IndicatorConfig[]) => void;
  
  // Indicator Props (Detail View)
  detailIndicatorConfigs: IndicatorConfig[];
  onUpdateDetailIndicatorConfigs: (configs: IndicatorConfig[]) => void;
}

const formatNumberStrict = (num: number, decimals = 2) => {
  if (num === null || num === undefined || isNaN(num)) return '-';
  return num.toFixed(decimals);
};

const formatCurrency = (val: number) => {
  if (val === undefined || val === null || isNaN(val)) return '-';
  return '$' + val.toFixed(2);
};

const safeJsonParse = (text: string) => {
    const clean = text.replace(/:\s*NaN/g, ': null')
                      .replace(/:\s*Infinity/g, ': null')
                      .replace(/:\s*-Infinity/g, ': null');
    return JSON.parse(clean);
};

const KPICard = ({ title, value, subtext, icon: Icon, colorClass, bgClass }: any) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  return (
    <div className="bg-slate-900 rounded-xl shadow-sm border border-slate-800 hover:shadow-md hover:border-slate-700 transition-all flex flex-col overflow-hidden">
      <div 
        className="p-3 flex items-center justify-between cursor-pointer select-none"
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${bgClass}`}>
            <Icon className={`w-3.5 h-3.5 ${colorClass}`} />
          </div>
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">{title}</p>
        </div>
        <button className="text-slate-500 hover:text-slate-300">
           {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>
      </div>
      {!isCollapsed && (
        <div className="px-3 pb-3 flex flex-col gap-0.5 animate-fade-in">
          <h3 className="text-lg font-bold text-white truncate">{value}</h3>
          <div className={`text-[10px] truncate ${colorClass}`}>{subtext}</div>
        </div>
      )}
    </div>
  );
};

const MarketIndexCard = ({ indexData, lastLiveUpdate }: { indexData: StockData, lastLiveUpdate: Date | null }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  return (
    <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-xl shadow-lg border border-slate-700 mb-6 relative overflow-hidden transition-all">
      <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none"></div>
      
      <div className="flex items-center justify-between p-4 relative z-10 border-b border-slate-700/50">
          <div className="flex items-center gap-3">
             <span className="bg-blue-500/20 text-blue-400 text-[10px] font-bold px-2 py-0.5 rounded border border-blue-500/30">MARKET INDEX</span>
             <h2 className="text-lg font-bold text-white leading-none">{indexData.title}</h2>
             {indexData.ticker && <span className="text-slate-500 text-xs font-mono">({indexData.ticker})</span>}
          </div>
          <button 
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-1.5 bg-slate-800/50 hover:bg-slate-700 rounded-lg text-slate-400 hover:text-white transition-colors border border-slate-700"
          >
             {isCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
      </div>

      {!isCollapsed && (
        <div className="p-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative z-10 animate-fade-in">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="text-slate-400 text-xs">{indexData.date}</span>
            </div>
            
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-4 text-sm">
                <span className="text-slate-300 font-mono text-lg">{formatNumberStrict(indexData.lastPrice, 3)}</span>
                <span className={`font-bold px-2 py-0.5 rounded ${indexData.ytd >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                    {indexData.ytd >= 0 ? '+' : ''}{indexData.ytd.toFixed(2)}% YTD
                </span>
              </div>
              {indexData.livePrice && (
                <div className="flex items-center gap-2 text-sm mt-1">
                  <span className="text-blue-400 font-mono font-bold text-lg">{formatNumberStrict(indexData.livePrice, 3)}</span>
                  <span className="text-slate-500 text-xs uppercase font-semibold">Live Price</span>
                  {indexData.liveChangePct !== undefined && (
                    <span className={`text-xs ${indexData.liveChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        ({indexData.liveChangePct > 0 ? '+' : ''}{indexData.liveChangePct.toFixed(2)}%)
                    </span>
                  )}
                  {lastLiveUpdate && (
                      <span className="text-[10px] text-slate-500 ml-2 bg-slate-950/50 px-1.5 py-0.5 rounded border border-slate-700 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5" />
                          {lastLiveUpdate.toLocaleTimeString()}
                      </span>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex gap-8">
            <div className="text-right">
                <p className="text-slate-500 text-xs uppercase font-semibold mb-1">Trend Tattico</p>
                <p className="text-white font-medium">{indexData.tacticalPosition} - {indexData.tacticalAction}</p>
                
                <div className="flex flex-col mt-2 gap-0.5">
                  {indexData.tacticalTrigger && (
                    <div className="text-xs text-slate-400">
                      Trigger: <span className="font-mono text-slate-200">{formatNumberStrict(indexData.tacticalTrigger, 3)}</span>
                    </div>
                  )}
                  {indexData.triggerDistance !== null && (
                    <div className={`text-xs font-bold ${indexData.triggerDistance > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      Dist: {indexData.triggerDistance > 0 ? '+' : ''}{indexData.triggerDistance.toFixed(2)}%
                    </div>
                  )}
                </div>

                <p className="text-slate-500 text-left sm:text-right text-[10px] mt-2 uppercase tracking-wide">{indexData.operationalTrend}</p>
            </div>
            <div className="text-right hidden sm:block">
                <p className="text-slate-500 text-xs uppercase font-semibold mb-1">Rating</p>
                <div className="flex gap-1 justify-end">
                    {indexData.ratingUp > 0 ? (
                      <div className="flex gap-0.5">
                        {[...Array(indexData.ratingUp)].map((_, i) => <div key={i} className="w-2 h-2 rounded-sm bg-emerald-500"></div>)}
                      </div>
                    ) : indexData.ratingDown > 0 ? (
                      <div className="flex gap-0.5">
                          {[...Array(indexData.ratingDown)].map((_, i) => <div key={i} className="w-2 h-2 rounded-sm bg-rose-500"></div>)}
                      </div>
                    ) : <span className="text-slate-500">-</span>}
                </div>
                <p className="text-slate-400 text-xs mt-1">Win/Loss: {indexData.winRatio}/{indexData.lossRatio}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

const ROC_CONFIGS: IndicatorConfig[] = [
    { slotId: 20, type: 'ROC', params: { period: 200 } },
    { slotId: 21, type: 'ROC', params: { period: 100 } },
    { slotId: 22, type: 'ROC', params: { period: 50 } },
    { slotId: 23, type: 'ROC', params: { period: 20 } },
    { slotId: 24, type: 'ROC', params: { period: 5 } },
];

const API_PRESETS = {
    LOCAL: { ip: '127.0.0.1', port: '5000', path: '' },
    REMOTE: { ip: '130.61.168.254', port: '443', path: '/yfinance' }
};

const DEFAULT_TABLE_STATE: StockTableState = {
    searchTerm: '',
    filterOpTrend: '',
    filterPos: '',
    filterAction: '',
    filterTag: '',
    filterWinLoss: '',
    filterRatingDn: '',
    filterRatingUp: '',
    distFilterOp: 'all',
    distVal1: '',
    distVal2: '',
    triggerAlertFilter: 'all',
    showChangesOnly: false,
    smaFilters: {
        sma20: { op: 'all', val1: '', val2: '' },
        sma50: { op: 'all', val1: '', val2: '' },
        sma100: { op: 'all', val1: '', val2: '' },
        sma200: { op: 'all', val1: '', val2: '' },
    },
    indicatorFilters: {
        0: { op: 'all', val1: '', val2: '' },
        1: { op: 'all', val1: '', val2: '' },
        2: { op: 'all', val1: '', val2: '' },
        3: { op: 'all', val1: '', val2: '' },
        4: { op: 'all', val1: '', val2: '' },
    },
    sortField: 'title',
    sortDirection: 'asc',
    expandedGroups: {
        portfolio: false,
        ratings: false,
        triggers: false,
    }
};

export const Dashboard: React.FC<DashboardProps> = ({ 
  data, 
  previousData,
  fileName, 
  onReset, 
  onFullReset,
  onUpdateData,
  onServerUpload, 
  commissionSettings, 
  onUpdateCommissions,
  notificationSettings,
  onUpdateNotificationSettings,
  apiSettings,
  onUpdateApiSettings,
  backtestSettings,
  onUpdateBacktestSettings,
  indicatorConfigs,
  onUpdateIndicatorConfigs,
  detailIndicatorConfigs,
  onUpdateDetailIndicatorConfigs
}) => {
  const [isFetching, setIsFetching] = useState(false);
  const [lastLiveUpdate, setLastLiveUpdate] = useState<Date | null>(null);
  const [isDbSyncing, setIsDbSyncing] = useState(false);
  const [isCalculatingSma, setIsCalculatingSma] = useState(false);
  const [isCalculatingIndicators, setIsCalculatingIndicators] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [showCertLink, setShowCertLink] = useState(false);
  const [showWidgets, setShowWidgets] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'chart' | 'detail'>('overview');
  const [chartSymbol, setChartSymbol] = useState<string>('');
  
  const [showExportDropdown, setShowExportDropdown] = useState(false);
  const [selectedStockId, setSelectedStockId] = useState<string | null>(null);
  
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [refreshInterval, setRefreshInterval] = useState(5); 
  
  const [deltaThreshold, setDeltaThreshold] = useState(1.0); 

  const [selectedDetailStockId, setSelectedDetailStockId] = useState<string | null>(null);
  const [configSlotId, setConfigSlotId] = useState<number | null>(null);
  
  const [performanceStockTicker, setPerformanceStockTicker] = useState<string | null>(null);
  
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  
  const [tableState, setTableState] = useState<StockTableState>(DEFAULT_TABLE_STATE);

  const [updateDays, setUpdateDays] = useState<string>('0'); 

  const alertedStocksRef = useRef<Set<string>>(new Set());

  // Collapse states for Dashboard sections
  const [isSettingsCollapsed, setIsSettingsCollapsed] = useState(false);
  const [isChartsCollapsed, setIsChartsCollapsed] = useState(false);
  const [isTableCollapsed, setIsTableCollapsed] = useState(false);
const apiUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}${apiSettings.path?.trim() || ''}`;

  const authUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}`;
  
  const getHeaders = () => {
    const headers: HeadersInit = { 'Content-Type': 'application/json' };
    if (apiSettings.password && apiSettings.password.trim() !== '') {
        headers['X-Auth-Token'] = apiSettings.password.trim();
    }
    return headers;
  };

  const selectedStockForTransactions = useMemo(() => {
    return data.find(s => s.id === selectedStockId) || null;
  }, [data, selectedStockId]);

  const selectedStockForDetail = useMemo(() => {
    return data.find(s => s.id === selectedDetailStockId) || null;
  }, [data, selectedDetailStockId]);

  const mapInputRef = useRef<HTMLInputElement>(null);
  const txImportRef = useRef<HTMLInputElement>(null);
  const serverUploadInputRef = useRef<HTMLInputElement>(null);
  const indicatorConfigImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (data.length > 0 && !chartSymbol) {
      const idx = data.find(d => d.tag?.toLowerCase() === 'indice') || data[0];
      setChartSymbol(idx.ticker || idx.title);
    }
  }, [data]);
  
  useEffect(() => {
      if (activeTab === 'detail' && !selectedDetailStockId && data.length > 0) {
          const idx = data.find(d => d.tag?.toLowerCase() === 'indice') || data[0];
          setSelectedDetailStockId(idx.id);
      }
  }, [activeTab, selectedDetailStockId, data]);

  useEffect(() => {
      const fetchDates = async () => {
          try {
              const response = await fetch(`${apiUrl}/get_available_dates`, {
                  method: 'GET',
                  headers: getHeaders()
              });
              if (response.ok) {
                  const data = await response.json();
                  if (data.dates && Array.isArray(data.dates)) {
                      setAvailableDates(data.dates.sort((a: string, b: string) => b.localeCompare(a)));
                  }
              }
          } catch (e) {
              console.error("Error fetching dates:", e);
          }
      };
      if (apiSettings.ip) fetchDates();
  }, [apiUrl, apiSettings.password]);

  useEffect(() => {
      let intervalId: any;
      if (autoRefresh && refreshInterval > 0) {
          intervalId = setInterval(() => {
              if (!isFetching) {
                  fetchMarketData(data);
              }
          }, refreshInterval * 60 * 1000);
      }
      return () => {
          if (intervalId) clearInterval(intervalId);
      };
  }, [autoRefresh, refreshInterval, data, isFetching]);

  const handleMapUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      try {
        const map = await parseTickerMap(e.target.files[0]);
        const updatedData = data.map(item => ({
          ...item,
          ticker: map[item.title] || map[item.title.trim()] || undefined
        }));
        onUpdateData(updatedData);
        fetchMarketData(updatedData);
      } catch (err) {
        console.error("Error parsing map:", err);
        alert("Failed to parse mapping CSV. Ensure it has Title and Ticker columns.");
      }
    }
  };

  const handleServerUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (e.target.files && e.target.files[0]) {
          onServerUpload(e.target.files[0]);
          e.target.value = '';
      }
  };

  const handleDateSelect = async (e: React.ChangeEvent<HTMLSelectElement>) => {
      const date = e.target.value;
      if (!date) return;
      setSelectedDate(date);
      
      setIsFetching(true);
      try {
          setAutoRefresh(false); 
          setLastLiveUpdate(null);

          const response = await fetch(`${apiUrl}/load_signals`, {
              method: 'POST',
              headers: getHeaders(),
              body: JSON.stringify({ date })
          });
          
          if (!response.ok) throw new Error("Failed to load data for date: " + date);
          
          const result = await response.json();
          
          if (!result.signals || result.signals.length === 0) {
              alert(`No data found for date: ${date}`);
              setIsFetching(false);
              return;
          }

          if (Array.isArray(result.signals)) {
              const newData = result.signals.map((row: any, idx: number) => {
                  const mapped = mapRawRowToStockData(row, idx);
                  if (mapped.date === '-' && date) {
                      const parts = date.split('-');
                      if (parts.length === 3) mapped.date = `${parts[2]}/${parts[1]}/${parts[0]}`;
                      else mapped.date = date;
                  }
                  return mapped;
              });
              onUpdateData(newData);
              setSelectedStockId(null);
              setSelectedDetailStockId(null);
              if (newData.length > 0) {
                  const idx = newData.find(d => d.tag?.toLowerCase() === 'indice') || newData[0];
                  setChartSymbol(idx.ticker || idx.title);
              }
          }
      } catch (e: any) {
          console.error("Load Date Error:", e);
          alert(e.message);
      } finally {
          setIsFetching(false);
      }
  };

  const handleRowUpdate = (id: string, field: keyof StockData, value: any) => {
    const newData = data.map(stock => {
      if (stock.id === id) {
        return { ...stock, [field]: value };
      }
      return stock;
    });
    onUpdateData(newData);
  };

  const handleTransactionsUpdate = (transactions: Transaction[]) => {
      if (!selectedStockForTransactions) return;
      const updatedStockId = selectedStockForTransactions.id;
      const calculated = recalculateStockPosition(transactions);
      const newData = data.map(stock => {
          if (stock.id === updatedStockId) {
              return { ...stock, ...calculated, transactions: transactions };
          }
          return stock;
      });
      onUpdateData(newData);
  };

  const handleShowChart = (symbol: string) => {
    setChartSymbol(symbol);
    const stock = data.find(s => s.ticker === symbol || s.title === symbol);
    if (stock) setSelectedDetailStockId(stock.id);
    setActiveTab('chart');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  
  const handleViewDetail = (id: string) => {
      setSelectedDetailStockId(id);
      const stock = data.find(s => s.id === id);
      if (stock) setChartSymbol(stock.ticker || stock.title);
      setActiveTab('detail');
      window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const handleExportPortfolio = (format: 'csv' | 'xlsx') => {
    const exportData = data.map(s => {
      const invested = (s.quantity || 0) * (s.entryPrice || 0);
      const currentVal = (s.quantity || 0) * (s.livePrice || s.lastPrice);
      const gain = invested > 0 ? ((currentVal - invested) / invested) * 100 : 0;
      return {
        Tag: s.tag || '',
        Title: s.title,
        Ticker: s.ticker || '',
        Quantity: s.quantity || 0,
        'Entry Price': s.entryPrice || 0,
        'Live Price': s.livePrice || s.lastPrice,
        'Invested Value': invested.toFixed(2),
        'Market Value': currentVal.toFixed(2),
        'Gain %': gain.toFixed(2),
        'Realized P&L': s.realizedPnL || 0,
        ...s.originalRow
      };
    });
    if (format === 'csv') downloadCSV(JSON.stringify(exportData), 'portfolio_export.csv');
    else downloadExcel(exportData, 'portfolio_export.xlsx', 'Portfolio');
    setShowExportDropdown(false);
  };

  const handleExportAllTransactions = (format: 'csv' | 'xlsx') => {
      const allTx = data.flatMap(s => (s.transactions || []).map(t => ({
          Ticker: s.ticker || s.title,
          Date: t.date,
          Type: t.type,
          Qty: t.quantity,
          Price: t.price,
          Fees: t.fees,
          Total: ((t.quantity * t.price) + (t.type === 'BUY' ? t.fees : -t.fees)).toFixed(2),
          Notes: t.notes || ''
      })));
      if (allTx.length === 0) { alert("No transactions to export."); return; }
      if (format === 'csv') downloadCSV(JSON.stringify(allTx), 'all_transactions.csv');
      else downloadExcel(allTx, 'all_transactions.xlsx', 'Transactions');
      setShowExportDropdown(false);
  };

  const handleImportGlobalTransactions = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files || !e.target.files[0]) return;
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.onload = (evt) => {
          try {
              const bstr = evt.target?.result;
              const wb = XLSX.read(bstr, { type: 'binary' });
              const ws = wb.Sheets[wb.SheetNames[0]];
              const jsonData = XLSX.utils.sheet_to_json(ws);
              
              const newData = [...data];
              let importCount = 0;

              jsonData.forEach((row: any) => {
                  const ticker = row['Ticker'] || row['Symbol'];
                  if (!ticker) return;
                  const stockIndex = newData.findIndex(s => s.ticker === ticker || s.title === ticker);
                  if (stockIndex >= 0) {
                      const stock = newData[stockIndex];
                      const newTx: Transaction = {
                          id: `imp-glob-${Date.now()}-${Math.random()}`,
                          date: row['Date']?.split('T')[0] || new Date().toISOString().split('T')[0],
                          type: (row['Type'] || 'BUY').toUpperCase(),
                          quantity: parseFloat(row['Qty'] || 0),
                          price: parseFloat(row['Price'] || 0),
                          fees: parseFloat(row['Fees'] || 0),
                          notes: row['Notes']
                      };
                      const updatedTx = [...(stock.transactions || []), newTx];
                      const calc = recalculateStockPosition(updatedTx);
                      newData[stockIndex] = { ...stock, ...calc, transactions: updatedTx };
                      importCount++;
                  }
              });
              onUpdateData(newData);
              alert(`Imported ${importCount} transactions successfully.`);
          } catch(e) { console.error(e); alert("Error importing file."); }
      };
      reader.readAsBinaryString(file);
      if (txImportRef.current) txImportRef.current.value = '';
      setShowExportDropdown(false);
  };

  const handleExportConfiguration = () => {
    const exportConfig = {
        main: indicatorConfigs,
        detail: detailIndicatorConfigs,
        notifications: notificationSettings
    };
    const jsonString = JSON.stringify(exportConfig, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = "market_analyst_config.json";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportDropdown(false);
  };

  const handleImportConfiguration = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const json = JSON.parse(evt.target?.result as string);
        if (Array.isArray(json)) {
            onUpdateIndicatorConfigs(json);
        } else {
            if (json.main && Array.isArray(json.main)) onUpdateIndicatorConfigs(json.main);
            if (json.detail && Array.isArray(json.detail)) onUpdateDetailIndicatorConfigs(json.detail);
            if (json.notifications) onUpdateNotificationSettings(json.notifications);
        }
        alert("Configuration loaded successfully.");
      } catch (err) {
        console.error(err);
        alert("Error parsing JSON file.");
      }
    };
    reader.readAsText(file);
    if (indicatorConfigImportRef.current) indicatorConfigImportRef.current.value = '';
    setShowExportDropdown(false);
  };

  const sendTelegramAlert = async (message: string) => {
      if (!notificationSettings.enabled || !notificationSettings.telegramToken || !notificationSettings.telegramChatId) return;
      try {
          const response = await fetch(`${apiUrl}/send_telegram_alert`, {
              method: 'POST',
              headers: getHeaders(),
              body: JSON.stringify({ 
                  token: notificationSettings.telegramToken,
                  chat_id: notificationSettings.telegramChatId,
                  message: message 
              }),
          });
          const res = await response.json();
          if (res.error) console.error("Telegram Error:", res.error);
          else console.log("Telegram Sent:", message);
      } catch (e) {
          console.error("Failed to send Telegram alert", e);
      }
  };

  const handleTestNotification = () => {
      sendTelegramAlert("🧪 *MarketAnalyst Pro*: Test Notification.\nSystem is ready to alert.");
      alert("Test message sent. Check your Telegram.");
  };

  const syncDatabase = async () => {
     const tickers = data.map(d => d.ticker?.toUpperCase()).filter(t => t);
     if (tickers.length === 0) { alert("No tickers found to sync."); return; }
     setIsDbSyncing(true);
     setFetchError(null);
     try {
       const payload: any = { tickers };
       const daysVal = parseInt(updateDays);
       if (!isNaN(daysVal) && daysVal > 0) {
           payload.days = daysVal;
       }

       const response = await fetch(`${apiUrl}/update_database`, {
         method: 'POST', headers: getHeaders(), body: JSON.stringify(payload),
       });
       
       if (!response.ok) {
           if (response.status === 502) throw new Error("502 Bad Gateway: Python script is not running.");
           throw new Error(`Backend Error: ${response.statusText}`);
       }

       const result = await response.json();
       alert(result.message || "Database updated successfully.");
     } catch (err: any) {
       console.error("Sync Database Error:", err);
       if (err.message.includes("502")) {
           setFetchError("Server is ON but Python is OFF. Run the script on the server.");
           setShowCertLink(false); 
       } else {
           setFetchError("Connection blocked or Server Error.");
           setShowCertLink(true);
       }
     } finally {
       setIsDbSyncing(false);
     }
  };
  
  const calculateSmas = async (tickersToCalc: string[]) => {
      if (tickersToCalc.length === 0) return;
      setIsCalculatingSma(true);
      setFetchError(null);
      try {
          const response = await fetch(`${apiUrl}/calculate_smas`, {
             method: 'POST', headers: getHeaders(), body: JSON.stringify({ tickers: tickersToCalc }),
          });
          if (!response.ok) {
              if (response.status === 502) throw new Error("502 Bad Gateway");
              throw new Error(`Backend Error: ${response.statusText}`);
          }
          
          const text = await response.text();
          const results = safeJsonParse(text);

          const newData = data.map(stock => {
              const key = stock.ticker?.toUpperCase();
              if (key && results[key] && !results[key].error) {
                  return {
                      ...stock,
                      sma20: results[key].sma20,
                      sma20Delta: results[key].sma20_delta,
                      sma50: results[key].sma50,
                      sma50Delta: results[key].sma50_delta,
                      sma100: results[key].sma100,
                      sma100Delta: results[key].sma100_delta,
                      sma200: results[key].sma200,
                      sma200Delta: results[key].sma200_delta,
                  };
              }
              return stock;
          });
          onUpdateData(newData);
          if (tickersToCalc.length > 1) alert("SMA Calculation Complete!");
      } catch(err: any) {
           console.error("SMA Calculation Error:", err);
           setFetchError(err.message);
      } finally {
          setIsCalculatingSma(false);
      }
  };

  const runIndicatorCalculation = async (targetTickers: string[], targetConfigs: IndicatorConfig[]) => {
      if (targetConfigs.length === 0) { alert("No indicators configured in the selected scope."); return; }
      if (targetTickers.length === 0) return;
      setIsCalculatingIndicators(true);
      setFetchError(null);
      try {
          const response = await fetch(`${apiUrl}/calculate_indicators`, {
             method: 'POST', headers: getHeaders(), body: JSON.stringify({ tickers: targetTickers, configs: targetConfigs }),
          });
          if (!response.ok) {
              if (response.status === 502) throw new Error("502 Bad Gateway");
              throw new Error(`Backend Error: ${response.statusText}`);
          }
          
          const text = await response.text();
          const results = safeJsonParse(text);

          const newData = data.map(stock => {
              const key = stock.ticker?.toUpperCase();
              if (key && results[key] && !results[key].error) {
                  return { ...stock, indicators: { ...(stock.indicators || {}), ...results[key] } };
              }
              return stock;
          });
          onUpdateData(newData);
      } catch (err: any) {
          console.error("Indicator Calc Error:", err);
          setFetchError("Error calculating indicators.");
          setShowCertLink(true);
      } finally {
          setIsCalculatingIndicators(false);
      }
  };

  const calculateAllIndicators = () => {
      const activeConfigs = indicatorConfigs.filter(c => c.type !== 'EMPTY');
      const tickers = data.map(d => d.ticker?.toUpperCase()).filter(t => t);
      if (activeConfigs.length === 0) { alert("Please configure at least one indicator slot first."); return; }
      runIndicatorCalculation(tickers, activeConfigs);
  };
  
  const calculateIndicatorsForRow = (ticker: string) => {
      const activeConfigs = indicatorConfigs.filter(c => c.type !== 'EMPTY');
      if (activeConfigs.length === 0) { alert("No active indicators to calculate."); return; }
      runIndicatorCalculation([ticker.toUpperCase()], activeConfigs);
  };
  
  const calculateIndicatorColumn = (slotId: number) => {
      const config = indicatorConfigs.find(c => c.slotId === slotId);
      if (!config || config.type === 'EMPTY') return;
      const tickers = data.map(d => d.ticker?.toUpperCase()).filter(t => t);
      runIndicatorCalculation(tickers, [config]);
  };

  const handleIndicatorConfigSave = (newConfig: IndicatorConfig) => {
      if (newConfig.slotId >= 5 && newConfig.slotId <= 14) {
          onUpdateDetailIndicatorConfigs(detailIndicatorConfigs.map(c => c.slotId === newConfig.slotId ? newConfig : c));
      } else {
          onUpdateIndicatorConfigs(indicatorConfigs.map(c => c.slotId === newConfig.slotId ? newConfig : c));
      }
  };
  
  const handleCalcRoc = (tickers: string[]) => runIndicatorCalculation(tickers, ROC_CONFIGS);
  
  const handleCalcDetailCustom = (tickers: string[], slotId?: number) => {
      if (slotId !== undefined) {
          const config = detailIndicatorConfigs.find(c => c.slotId === slotId);
          if (config) runIndicatorCalculation(tickers, [config]);
      } else {
          const active = detailIndicatorConfigs.filter(c => c.type !== 'EMPTY');
          runIndicatorCalculation(tickers, active);
      }
  };

  const updateApiMode = (newMode: 'LOCAL' | 'REMOTE') => {
      const preset = API_PRESETS[newMode];
      onUpdateApiSettings({
          ...apiSettings,
          mode: newMode,
          ip: preset.ip,
          port: preset.port,
          path: preset.path
      });
  };

  const fetchMarketData = async (currentData: StockData[]) => {
    const rawTickers = currentData
        .filter(d => d.ticker && d.ticker.trim().length > 0)
        .map(d => d.ticker!.trim().toUpperCase());
    
    const tickers = [...new Set(rawTickers)];

    if (tickers.length === 0) { alert("No tickers found."); return; }
    
    setIsFetching(true);
    setFetchError(null);
    try {
      const response = await fetch(`${apiUrl}/get_market_data`, {
        method: 'POST', headers: getHeaders(), body: JSON.stringify({ tickers }),
      });
      
      if (!response.ok) {
          if (response.status === 502) throw new Error("502 Bad Gateway: Python script is not running.");
          throw new Error(`Backend Error: ${response.statusText}`);
      }
      
      const textBody = await response.text();
      const marketResults = safeJsonParse(textBody);
      
      const alertsToSend: string[] = [];
      const enrichedData = currentData.map(item => {
        const tickerKey = item.ticker ? item.ticker.toUpperCase() : null;
        
        if (tickerKey && marketResults[tickerKey] && !marketResults[tickerKey].error) {
          const livePrice = parseFloat(marketResults[tickerKey].price);
          const liveChangePct = parseFloat(marketResults[tickerKey].change_pct);
          
          let triggerDistance = item.triggerDistance;
          
          if (item.tacticalTrigger !== null && !isNaN(livePrice) && livePrice > 0) {
             triggerDistance = ((item.tacticalTrigger - livePrice) / livePrice) * 100;
             if (notificationSettings.enabled && !alertedStocksRef.current.has(item.id)) {
                 const trigger = item.tacticalTrigger;
                 const lastPrice = item.lastPrice; 
                 const action = (item.tacticalAction || '').toLowerCase();
                 let alertMsg = "";
                 
                 const header = `${item.ticker || ''} ${item.ticker ? '-' : ''} ${item.title}`;
                 const formattedPrice = livePrice.toFixed(2);
                 const formattedTrigger = trigger.toFixed(2);

                 if (action.includes('sopra') && lastPrice < trigger && livePrice >= trigger) {
                     alertMsg = `🚀 *BREAKOUT UP*: ${header}\nPrice: ${formattedPrice} crossed Trigger: ${formattedTrigger}`;
                 }
                 if (action.includes('sotto') && lastPrice > trigger && livePrice <= trigger) {
                     alertMsg = `🔻 *BREAKDOWN DN*: ${header}\nPrice: ${formattedPrice} crossed Trigger: ${formattedTrigger}`;
                 }
                 if (alertMsg) {
                     alertsToSend.push(alertMsg);
                     alertedStocksRef.current.add(item.id);
                 }
             }
          }
          return { ...item, livePrice, liveChangePct, triggerDistance };
        }
        return item;
      });
      alertsToSend.forEach(msg => sendTelegramAlert(msg));
      onUpdateData(enrichedData);
      setLastLiveUpdate(new Date());
    } catch (error: any) {
      console.error("Fetch Error:", error);
      if (error.name === 'SyntaxError') {
          setFetchError("Data Format Error (NaN received). Check console.");
          setShowCertLink(false);
      } else if (error.message.includes("502")) {
          setFetchError("Server is ON but Python is OFF. Run the script on the server.");
          setShowCertLink(false); 
      } else {
          setFetchError(`Connection blocked or Server Error. (${error.message})`);
          setShowCertLink(true);
      }
    } finally {
      setIsFetching(false);
    }
  };

  const { marketIndex, stocks, processingDate } = useMemo(() => {
    if (data.length === 0) return { marketIndex: null, stocks: [], processingDate: '-' };
    let index = data.find(d => d.tag?.toLowerCase() === 'indice');
    if (!index) index = data[0];
    return { marketIndex: index, stocks: data, processingDate: index.date };
  }, [data]);

  const watchlist = useMemo(() => {
     return stocks
        .filter(s => s.ticker)
        .map(s => {
            const clean = s.ticker!.trim().replace(/\.MI$/i, '');
            return `MIL:${clean}`;
        })
        .slice(0, 30); 
  }, [stocks]);

  const metrics = useMemo(() => {
      const activeStocks = stocks.filter(d => (d.quantity || 0) > 0);
    const totalAssets = activeStocks.length;
    const avgYtd = activeStocks.reduce((acc, curr) => acc + curr.ytd, 0) / (totalAssets || 1);
    const activeLongs = activeStocks.filter(d => d.tacticalPosition === 'Long').length;
    const activeShorts = activeStocks.filter(d => d.tacticalPosition === 'Short').length;
    const pendingEntries = activeStocks.filter(d => d.tacticalPosition === 'Flat').length;
    const buySignals = activeStocks.filter(d => d.tacticalAction.includes('Entry')).length;
    let portfolioInvested = 0;
    let portfolioMarketValue = 0;
    let totalPnL = 0;
    stocks.forEach(stock => {
      const qty = stock.quantity || 0;
      const invested = qty * (stock.entryPrice || 0);
      portfolioInvested += invested;
      totalPnL += (stock.realizedPnL || 0);
      if (qty > 0) {
        const currentPrice = stock.livePrice || stock.lastPrice || 0;
        portfolioMarketValue += (qty * currentPrice);
      }
    });
    const portfolioGain = portfolioMarketValue - portfolioInvested;
    const portfolioGainPct = portfolioInvested > 0 ? (portfolioGain / portfolioInvested) * 100 : 0;
    const totalNetResult = totalPnL + portfolioGain;

    return { totalAssets, avgYtd, activeLongs, activeShorts, pendingEntries, buySignals, portfolioInvested, portfolioMarketValue, portfolioGain, portfolioGainPct, totalPnL, totalNetResult };
  }, [stocks]); 

  const topMovers = useMemo(() => {
    return [...stocks.filter(s => (s.quantity || 0) > 0)].sort((a, b) => Math.abs(b.ytd) - Math.abs(a.ytd)).slice(0, 10);
  }, [stocks]);

  const signalDistribution = useMemo(() => {
    return [
      { name: 'Long', value: metrics.activeLongs, color: '#10b981' }, 
      { name: 'Short', value: metrics.activeShorts, color: '#f43f5e' }, 
      { name: 'Flat', value: metrics.pendingEntries, color: '#f59e0b' }, 
      { name: 'Neutral', value: metrics.totalAssets - (metrics.activeLongs + metrics.activeShorts + metrics.pendingEntries), color: '#64748b' }
    ].filter(i => i.value > 0);
  }, [metrics]);

  const positionPivot = useMemo(() => {
      const counts: Record<string, number> = {};
      let total = 0;
      stocks.forEach(s => {
          const pos = s.tacticalPosition || 'Neutral';
          counts[pos] = (counts[pos] || 0) + 1;
          total++;
      });
      return Object.entries(counts)
          .sort((a, b) => b[1] - a[1]) 
          .map(([pos, count]) => ({
              pos,
              count,
              pct: total > 0 ? (count / total) * 100 : 0
          }));
  }, [stocks]);

  if (!marketIndex) return null;

  return (
    <div className="space-y-6 animate-fade-in pb-10">
      
      {fetchError && (
        <div className="bg-red-900/20 border border-red-800 rounded-lg p-4 flex flex-col gap-3 shadow-lg">
          <div className="flex items-center gap-3">
             <div className="bg-red-900/40 p-2 rounded-full"><Server className="w-5 h-5 text-red-500" /></div>
             <div className="flex flex-col">
                <span className="font-bold text-sm text-red-200">{fetchError}</span>
                <span className="text-xs text-red-300/80">
                    Browser blocking local server.
                </span>
             </div>
          </div>
          {showCertLink && (
             <div className="bg-slate-900/50 rounded-lg p-3 border border-red-900/30 flex flex-col sm:flex-row items-center justify-between gap-3">
                 <div className="text-xs text-slate-400">
                    <p className="mb-1"><strong className="text-slate-300">Step 1:</strong> Click "Authorize".</p>
                    <p className="mb-1"><strong className="text-slate-300">Step 2:</strong> Click "Advanced" → "Proceed to {apiSettings.ip}".</p>
                    <p><strong className="text-slate-300">Step 3:</strong> You will see "Not Found". Close that tab.</p>
                 </div>
                 <div className="flex flex-col gap-2 min-w-[140px]">
                     <a href={authUrl} target="_blank" rel="noopener noreferrer" className="bg-red-600 hover:bg-red-500 text-white px-3 py-2 rounded text-xs font-bold flex items-center justify-center gap-2 shadow transition-all text-center">
                       <ExternalLink className="w-3 h-3" /> Authorize
                     </a>
                     <button onClick={() => fetchMarketData(data)} className="bg-slate-700 hover:bg-slate-600 text-white px-3 py-2 rounded text-xs font-bold flex items-center justify-center gap-2 transition-all">
                        <RefreshCw className="w-3 h-3" /> Retry "Live Prices"
                     </button>
                 </div>
             </div>
          )}
        </div>
      )}

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/50 p-4 rounded-xl border border-slate-800">
        <div>
          <h2 className="text-2xl font-bold text-white flex items-center gap-2">
            Dashboard 
            <span className="text-sm font-normal text-slate-500 bg-slate-800 px-2 py-0.5 rounded border border-slate-700">{fileName}</span>
          </h2>
          <div className="flex items-center gap-2 mt-1">
             <Calendar className="w-3 h-3 text-slate-400" /> 
             <span className="text-slate-400 text-sm">Report Date: <span className="text-white">{processingDate}</span></span>
             
             {availableDates.length > 0 && (
                <div className="flex items-center ml-2 bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5">
                   <select 
                      className="bg-transparent text-xs text-blue-400 font-bold outline-none cursor-pointer"
                      value={selectedDate}
                      onChange={handleDateSelect}
                   >
                       <option value="" disabled>Load History...</option>
                       {availableDates.map(d => (
                           <option key={d} value={d}>{d}</option>
                       ))}
                   </select>
                </div>
             )}
          </div>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" ref={mapInputRef} className="hidden" accept=".csv,.xlsx" onChange={handleMapUpload} />
          <input type="file" ref={txImportRef} className="hidden" accept=".csv,.xlsx" onChange={handleImportGlobalTransactions} />
          <input type="file" ref={indicatorConfigImportRef} className="hidden" accept=".json" onChange={handleImportConfiguration} />
          <input type="file" ref={serverUploadInputRef} className="hidden" accept=".csv,.xlsx,.xls" onChange={handleServerUploadFile} />

          <a 
             href={authUrl} 
             target="_blank" 
             rel="noopener noreferrer" 
             className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2 rounded-lg text-sm font-bold border border-slate-700 transition-colors flex items-center gap-2"
             title="Authorize Server Connection (HTTPS)"
          >
             <ShieldCheck className="w-4 h-4 text-emerald-500" /> <span className="hidden xl:inline">Auth</span>
          </a>

          <button onClick={() => serverUploadInputRef.current?.click()} className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-sm font-bold border border-indigo-700 transition-colors flex items-center gap-2 shadow-lg shadow-indigo-900/20">
             <CloudUpload className="w-4 h-4" /> Save to Server DB
          </button>

          <button onClick={() => onReset()} className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg text-sm font-bold border border-slate-700 transition-colors flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4" /> Import New File
          </button>
          
          <button onClick={() => mapInputRef.current?.click()} className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg text-sm font-bold border border-slate-700 transition-colors flex items-center gap-2">
            <LinkIcon className="w-4 h-4" /> Link Tickers
          </button>

          <div className="flex items-center shadow-lg shadow-indigo-900/20 rounded-lg overflow-hidden border border-indigo-600">
             <input 
                type="number" 
                placeholder="0" 
                value={updateDays} 
                onChange={(e) => setUpdateDays(e.target.value)}
                className="w-14 bg-indigo-900/40 text-white text-xs px-2 py-2 outline-none border-r border-indigo-600 placeholder-indigo-300/50 text-center"
                title="Override download days (Optional)"
             />
             <button onClick={syncDatabase} disabled={isDbSyncing} className={`bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2 text-sm font-bold transition-all flex items-center gap-2 ${isDbSyncing ? 'opacity-75 cursor-wait' : ''}`}>
               <Database className={`w-4 h-4 ${isDbSyncing ? 'animate-bounce' : ''}`} /> {isDbSyncing ? 'Syncing...' : 'Update DB'}
             </button>
          </div>

          <button onClick={() => calculateSmas(data.map(d => d.ticker || '').filter(t => t))} disabled={isCalculatingSma} className={`bg-orange-600 hover:bg-orange-500 text-white px-4 py-2 rounded-lg text-sm font-bold transition-all shadow-lg shadow-orange-900/20 flex items-center gap-2 ${isCalculatingSma ? 'opacity-75 cursor-wait' : ''}`}>
            <Calculator className={`w-4 h-4 ${isCalculatingSma ? 'animate-pulse' : ''}`} /> {isCalculatingSma ? 'Calc...' : 'Calculate SMAs'}
          </button>

          <button onClick={calculateAllIndicators} disabled={isCalculatingIndicators} className={`bg-teal-600 hover:bg-teal-500 text-white px-4 py-2 rounded-lg text-sm font-bold transition-all shadow-lg shadow-teal-900/20 flex items-center gap-2 ${isCalculatingIndicators ? 'opacity-75 cursor-wait' : ''}`}>
            <Zap className={`w-4 h-4 ${isCalculatingIndicators ? 'animate-pulse' : ''}`} /> {isCalculatingIndicators ? 'Calc...' : 'Calc Indicators'}
          </button>

          <div className="flex items-center bg-blue-900/20 border border-blue-800 rounded-lg p-1 gap-1">
              <button onClick={() => fetchMarketData(data)} disabled={isFetching} className={`bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-md text-sm font-bold transition-all flex items-center gap-2 ${isFetching ? 'opacity-75 cursor-wait' : ''}`}>
                <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} /> {isFetching ? 'Updating...' : 'Live Prices'}
              </button>
              <div className="flex items-center gap-1 border-l border-blue-800 pl-2">
                  <Clock className="w-3 h-3 text-blue-400" />
                  <input type="number" value={refreshInterval} onChange={e => setRefreshInterval(parseInt(e.target.value) || 0)} className="w-8 bg-transparent text-center text-xs text-white outline-none border-b border-blue-500/30 focus:border-blue-400" title="Interval (min)" />
                  <span className="text-[10px] text-blue-400">m</span>
                  <button onClick={() => setAutoRefresh(!autoRefresh)} className={`p-1.5 rounded-md transition-all ${autoRefresh ? 'bg-emerald-500 text-white shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'text-slate-400 hover:text-white hover:bg-slate-800'}`} title={autoRefresh ? 'Stop Auto-Refresh' : 'Start Auto-Refresh'}>
                      {autoRefresh ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  </button>
              </div>
          </div>

          <div className="relative">
             <button onClick={() => setShowExportDropdown(!showExportDropdown)} className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-2 rounded-lg text-sm font-bold border border-slate-700 flex items-center gap-2">
                <Settings className="w-4 h-4" /> Data Tools <ChevronDown className="w-3 h-3" />
             </button>
             {showExportDropdown && (
                <div className="absolute right-0 mt-2 w-48 bg-slate-800 border border-slate-700 rounded-xl shadow-2xl z-50 overflow-hidden py-1">
                   <div className="px-3 py-2 text-[10px] uppercase font-bold text-slate-500 tracking-wider">Export Data</div>
                   <button onClick={() => handleExportPortfolio('csv')} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" /> Portfolio CSV</button>
                   <button onClick={() => handleExportPortfolio('xlsx')} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" /> Portfolio Excel</button>
                   <button onClick={() => handleExportAllTransactions('xlsx')} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2"><List className="w-4 h-4" /> All Tx Excel</button>
                   
                   <div className="border-t border-slate-700 my-1"></div>
                   <div className="px-3 py-2 text-[10px] uppercase font-bold text-slate-500 tracking-wider">Configuration</div>
                   
                   <button onClick={handleExportConfiguration} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2">
                       <Download className="w-4 h-4" /> Export Config
                   </button>
                   <button onClick={() => indicatorConfigImportRef.current?.click()} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2">
                       <Upload className="w-4 h-4" /> Import Config
                   </button>
                   
                   <div className="border-t border-slate-700 my-1"></div>
                   <button onClick={() => txImportRef.current?.click()} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700 hover:text-white flex items-center gap-2"><Upload className="w-4 h-4" /> Import Transactions</button>
                </div>
             )}
          </div>

          <button onClick={onFullReset} className="bg-red-900/30 hover:bg-red-900/50 text-red-400 px-3 py-2 rounded-lg border border-red-900/50 transition-colors" title="Full Reset">
             <Trash2 className="w-4 h-4" />
          </button>

          <button onClick={() => setShowWidgets(!showWidgets)} className="bg-slate-800 p-2 rounded-lg text-slate-400 hover:text-white transition-colors">
             {showWidgets ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </header>
      
      <div className="flex gap-2 border-b border-slate-800">
        <button 
            onClick={() => setActiveTab('overview')} 
            className={`px-4 py-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${activeTab === 'overview' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
        >
            <LayoutDashboard className="w-4 h-4" /> Overview
        </button>
        <button 
            onClick={() => {
                if (selectedDetailStockId) {
                    const stock = data.find(s => s.id === selectedDetailStockId);
                    if (stock) setChartSymbol(stock.ticker || stock.title);
                }
                setActiveTab('chart');
            }} 
            className={`px-4 py-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${activeTab === 'chart' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
        >
            <LineChart className="w-4 h-4" /> Technical Chart
        </button>
        <button 
            onClick={() => {
                if (chartSymbol) {
                    const stock = data.find(s => s.ticker === chartSymbol || s.title === chartSymbol);
                    if (stock) setSelectedDetailStockId(stock.id);
                }
                setActiveTab('detail');
            }} 
            className={`px-4 py-2 text-sm font-bold flex items-center gap-2 border-b-2 transition-colors ${activeTab === 'detail' ? 'border-blue-500 text-blue-400' : 'border-transparent text-slate-400 hover:text-slate-200'}`}
        >
            <Microscope className="w-4 h-4" /> Stock Detail
        </button>
      </div>

      {activeTab === 'overview' && showWidgets && (
        <>
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-3 flex flex-col gap-4">
                <MarketIndexCard indexData={marketIndex} lastLiveUpdate={lastLiveUpdate} />
                
                <div className="bg-slate-900 rounded-xl shadow-sm border border-slate-800 flex flex-col overflow-hidden">
                  <div 
                    className="p-4 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between cursor-pointer select-none"
                    onClick={() => setIsSettingsCollapsed(!isSettingsCollapsed)}
                  >
                     <h3 className="text-white font-bold flex items-center gap-2 text-sm">
                        <Settings className="w-4 h-4 text-slate-400" /> Settings & Configuration
                     </h3>
                     <button className="text-slate-500 hover:text-white">
                        {isSettingsCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                     </button>
                  </div>

                  {!isSettingsCollapsed && (
                    <div className="p-4 flex flex-col gap-4 animate-fade-in">
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="flex items-center gap-2 bg-slate-950 rounded-lg p-1 border border-slate-800">
                            <button onClick={() => onUpdateCommissions({...commissionSettings, type: 'FIXED'})} className={`px-3 py-1 rounded text-xs font-bold transition-all ${commissionSettings.type === 'FIXED' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}>Fixed</button>
                            <button onClick={() => onUpdateCommissions({...commissionSettings, type: 'PERCENTAGE'})} className={`px-3 py-1 rounded text-xs font-bold transition-all ${commissionSettings.type === 'PERCENTAGE' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}>%</button>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-slate-400 text-xs font-bold uppercase">{commissionSettings.type === 'FIXED' ? 'Value ($)' : 'Rate (%)'}</span>
                            <input type="number" value={commissionSettings.value} onChange={(e) => onUpdateCommissions({...commissionSettings, value: parseFloat(e.target.value) || 0})} className="w-20 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-sm text-white focus:border-blue-500 focus:outline-none" />
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                            <input type="checkbox" checked={commissionSettings.applyOnEntry} onChange={(e) => onUpdateCommissions({...commissionSettings, applyOnEntry: e.target.checked})} className="rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-offset-slate-900" /> Entry
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                            <input type="checkbox" checked={commissionSettings.applyOnExit} onChange={(e) => onUpdateCommissions({...commissionSettings, applyOnExit: e.target.checked})} className="rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-offset-slate-900" /> Exit
                        </label>
                      </div>

                      <div className="border-t border-slate-800"></div>
                      
                      <div className="flex flex-wrap items-center gap-8">
                          <div className="flex items-center gap-4">
                              <h4 className="text-white font-bold text-xs">Delta Threshold (%)</h4>
                              <input 
                                type="number" 
                                value={deltaThreshold} 
                                onChange={(e) => setDeltaThreshold(parseFloat(e.target.value) || 0)} 
                                className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-sm text-white"
                              />
                          </div>
                          <div className="flex items-center gap-2">
                              <h4 className="text-white font-bold text-xs">Default Backtest:</h4>
                              <div className="flex bg-slate-950 rounded p-0.5 border border-slate-700">
                                  <button onClick={() => onUpdateBacktestSettings({ ...backtestSettings, defaultCloseLogic: false })} className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${!backtestSettings.defaultCloseLogic ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}>Intraday</button>
                                  <button onClick={() => onUpdateBacktestSettings({ ...backtestSettings, defaultCloseLogic: true })} className={`px-2 py-1 rounded text-[10px] font-bold transition-all ${backtestSettings.defaultCloseLogic ? 'bg-purple-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}>Close Only</button>
                              </div>
                          </div>
                      </div>

                      <div className="border-t border-slate-800"></div>

                      <div className="flex flex-col gap-2">
                          <div className="flex justify-between items-center">
                              <h3 className="text-white font-bold flex items-center gap-2 text-sm">
                                  <Bell className={`w-4 h-4 ${notificationSettings.enabled ? 'text-emerald-400' : 'text-slate-400'}`} /> Telegram Alerts
                              </h3>
                              <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                                  <input type="checkbox" checked={notificationSettings.enabled} onChange={(e) => onUpdateNotificationSettings({...notificationSettings, enabled: e.target.checked})} className="rounded border-slate-600 bg-slate-800 text-emerald-600 focus:ring-offset-slate-900" /> Enable
                              </label>
                          </div>
                          {notificationSettings.enabled && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 animate-fade-in">
                                  <input type="text" placeholder="Bot Token" value={notificationSettings.telegramToken} onChange={(e) => onUpdateNotificationSettings({...notificationSettings, telegramToken: e.target.value})} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-emerald-500 w-full" />
                                  <div className="flex gap-2">
                                      <input type="text" placeholder="Chat ID" value={notificationSettings.telegramChatId} onChange={(e) => onUpdateNotificationSettings({...notificationSettings, telegramChatId: e.target.value})} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-emerald-500 flex-1" />
                                      <button onClick={handleTestNotification} className="px-3 py-1 bg-emerald-900/30 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-900/50 rounded-lg text-xs font-bold flex items-center gap-1"><Send className="w-3 h-3" /> Test</button>
                                  </div>
                              </div>
                          )}
                      </div>
                      
                      <div className="border-t border-slate-800"></div>
                      
                      <div className="flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                              <h3 className="text-white font-bold flex items-center gap-2 text-sm">
                                  <Server className="w-4 h-4 text-slate-400" /> Server Connection
                              </h3>
                              <div className="flex items-center bg-slate-950 rounded-lg p-0.5 border border-slate-700">
                                  <button onClick={() => updateApiMode('LOCAL')} className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 transition-all ${apiSettings.mode === 'LOCAL' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}><Laptop className="w-3 h-3" /> Local</button>
                                  <button onClick={() => updateApiMode('REMOTE')} className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 transition-all ${apiSettings.mode === 'REMOTE' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}><Globe className="w-3 h-3" /> Remote</button>
                              </div>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                              <div className="flex gap-2 flex-1">
                                <div className="flex-1">
                                    <input type="text" value={apiSettings.ip} onChange={(e) => onUpdateApiSettings({...apiSettings, ip: e.target.value})} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-blue-500 w-full" placeholder="IP Address" />
                                </div>
                                <div className="w-20">
                                    <input type="text" value={apiSettings.port} onChange={(e) => onUpdateApiSettings({...apiSettings, port: e.target.value})} className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-blue-500 w-full" placeholder="Port" />
                                </div>
                              </div>
                              <div className="flex flex-1 gap-2">
                                <input type="text" value={apiSettings.path || ''} onChange={(e) => onUpdateApiSettings({...apiSettings, path: e.target.value})} placeholder="Path (e.g. /yfinance)" className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-blue-500 w-full" />
                                <input type="password" value={apiSettings.password || ''} onChange={(e) => onUpdateApiSettings({...apiSettings, password: e.target.value})} placeholder="Auth Token" className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:border-blue-500 w-full" />
                              </div>
                          </div>
                      </div>
                    </div>
                  )}
                </div>
            </div>

            <div className="lg:col-span-1 grid grid-cols-1 gap-3 h-full">
               <KPICard title="Total Assets" value={metrics.totalAssets} subtext="Active in portfolio" icon={Wallet} colorClass="text-blue-400" bgClass="bg-blue-900/20" />
               <KPICard title="Portfolio Value" value={formatCurrency(metrics.portfolioMarketValue)} subtext={<div className="flex gap-1"><span className="text-slate-400">Inv: {formatCurrency(metrics.portfolioInvested)}</span> <span className={`font-bold ${metrics.portfolioGain >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>{metrics.portfolioGain >= 0 ? '+' : ''}{formatCurrency(metrics.portfolioGain)}</span></div>} icon={DollarSign} colorClass="text-emerald-400" bgClass="bg-emerald-900/20" />
               <KPICard title="Realized P&L" value={formatCurrency(metrics.totalPnL)} subtext="Closed Positions" icon={TrendingUp} colorClass={metrics.totalPnL >= 0 ? "text-emerald-400" : "text-rose-400"} bgClass={metrics.totalPnL >= 0 ? "bg-emerald-900/20" : "bg-rose-900/20"} />
               <KPICard title="Avg Performance" value={`${metrics.avgYtd.toFixed(2)}%`} subtext={<div className="flex flex-col gap-0"><span className={`font-bold ${metrics.totalNetResult >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>Tot: {metrics.totalNetResult >= 0 ? '+' : ''}{formatCurrency(metrics.totalNetResult)}</span></div>} icon={Activity} colorClass={metrics.avgYtd >= 0 ? "text-indigo-400" : "text-rose-400"} bgClass="bg-indigo-900/20" />
            </div>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
             <div className="bg-slate-900 rounded-xl shadow-sm border border-slate-800 overflow-hidden">
                <div 
                  className="p-4 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between cursor-pointer select-none"
                  onClick={() => setIsChartsCollapsed(!isChartsCollapsed)}
                >
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">Signal Distribution</h3>
                  <button className="text-slate-500 hover:text-white">
                      {isChartsCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
                  </button>
                </div>
               {!isChartsCollapsed && (
                <div className="p-6 animate-fade-in">
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={signalDistribution} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                          {signalDistribution.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} stroke="none" />
                          ))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff' }} itemStyle={{ color: '#fff' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex justify-center gap-4 mt-2">
                    {signalDistribution.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs">
                        <span className="w-3 h-3 rounded-full" style={{ backgroundColor: item.color }}></span>
                        <span className="text-slate-300">{item.name} ({item.value})</span>
                      </div>
                    ))}
                  </div>
                </div>
               )}
             </div>

             <div className="bg-slate-900 rounded-xl shadow-sm border border-slate-800 overflow-hidden">
                <div 
                  className="p-4 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between cursor-pointer select-none"
                  onClick={() => setIsChartsCollapsed(!isChartsCollapsed)}
                >
                  <h3 className="text-lg font-bold text-white">Top Movers & Pivot</h3>
                   <button className="text-slate-500 hover:text-white">
                      {isChartsCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
                  </button>
                </div>
                {!isChartsCollapsed && (
                  <div className="p-0 animate-fade-in">
                    <div className="h-64 w-full p-6">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={topMovers} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#1e293b" />
                          <XAxis type="number" stroke="#475569" tick={{ fontSize: 10 }} />
                          <YAxis dataKey="ticker" type="category" stroke="#475569" tick={{ fontSize: 10 }} width={50} />
                          <Tooltip cursor={{fill: '#1e293b'}} contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#fff' }} itemStyle={{ color: '#fff' }} />
                          <Bar dataKey="ytd" radius={[0, 4, 4, 0]} barSize={15}>
                            {topMovers.map((entry, index) => (
                              <Cell key={`cell-${index}`} fill={entry.ytd >= 0 ? '#10b981' : '#f43f5e'} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="overflow-x-auto border-t border-slate-800">
                        <table className="w-full text-xs text-left">
                            <thead className="text-slate-500 uppercase bg-slate-950/50">
                                <tr><th className="px-4 py-2">Position</th><th className="px-4 py-2 text-right">Count</th><th className="px-4 py-2 text-right">%</th></tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800">
                                 {positionPivot.map((row) => (
                                     <tr key={row.pos} className="hover:bg-slate-800/30">
                                         <td className="px-4 py-2 font-medium text-white">{row.pos}</td>
                                         <td className="px-4 py-2 text-right text-slate-300">{row.count}</td>
                                         <td className="px-4 py-2 text-right text-slate-400">{row.pct.toFixed(1)}%</td>
                                     </tr>
                                 ))}
                            </tbody>
                        </table>
                    </div>
                  </div>
                )}
             </div>
          </div>
        </>
      )}

      {activeTab === 'overview' && (
        <div className="bg-slate-900 rounded-xl shadow-sm border border-slate-800 overflow-hidden flex flex-col">
          <div 
              className="p-4 border-b border-slate-800 bg-slate-950/50 flex items-center justify-between cursor-pointer select-none"
              onClick={() => setIsTableCollapsed(!isTableCollapsed)}
            >
              <h3 className="text-lg font-bold text-white flex items-center gap-2"><Table className="w-5 h-5 text-blue-500" /> Portfolio Table</h3>
              <button className="text-slate-500 hover:text-white">
                  {isTableCollapsed ? <ChevronDown className="w-5 h-5" /> : <ChevronUp className="w-5 h-5" />}
              </button>
            </div>
          {!isTableCollapsed && (
            <div className="p-4 animate-fade-in">
              <StockTable 
                data={data} 
                previousData={previousData}
                onUpdateRow={handleRowUpdate}
                onManageTransactions={(stock) => setSelectedStockId(stock.id)}
                commissionSettings={commissionSettings}
                onShowChart={handleShowChart}
                onCalculateSma={(ticker) => calculateSmas([ticker])}
                indicatorConfigs={indicatorConfigs}
                onConfigureIndicator={(slotId) => setConfigSlotId(slotId)}
                onCalculateIndicatorsRow={calculateIndicatorsForRow}
                onCalculateIndicatorColumn={calculateIndicatorColumn}
                onViewDetail={handleViewDetail}
                onShowPerformance={setPerformanceStockTicker}
                deltaThreshold={deltaThreshold}
                tableState={tableState}
                onUpdateTableState={setTableState}
              />
            </div>
          )}
        </div>
      )}

      {activeTab === 'chart' && (
        <div className="animate-fade-in">
           <div className="flex items-center gap-4 mb-4 bg-slate-900 p-4 rounded-xl border border-slate-800">
              <button onClick={() => setActiveTab('overview')} className="text-slate-400 hover:text-white flex items-center gap-1 text-sm font-medium"><LayoutDashboard className="w-4 h-4" /> Back to Overview</button>
              <div className="h-6 w-px bg-slate-700"></div>
              <h2 className="text-xl font-bold text-white flex items-center gap-2"><LineChart className="w-5 h-5 text-blue-500" /> Technical Chart</h2>
              <div className="ml-auto bg-slate-950 px-4 py-2 rounded-lg border border-slate-800 text-slate-300 font-mono font-bold text-lg">{chartSymbol}</div>
           </div>
           <TradingViewWidget symbol={chartSymbol} watchlist={watchlist} height={800} autosize={false} />
        </div>
      )}

      {activeTab === 'detail' && selectedStockForDetail && (
         <StockDetailView 
            stock={selectedStockForDetail}
            allStocks={stocks}
            onSelectStock={setSelectedDetailStockId}
            mainConfigs={indicatorConfigs}
            detailConfigs={detailIndicatorConfigs}
            onConfigureDetailIndicator={(slotId) => setConfigSlotId(slotId)}
            onCalcRoc={handleCalcRoc}
            onCalcDetailCustom={handleCalcDetailCustom}
            onShowChart={handleShowChart}
            lastLiveUpdate={lastLiveUpdate}
            apiSettings={apiSettings}
         />
      )}

      {selectedStockId && selectedStockForTransactions && (
        <TransactionModal 
          stock={selectedStockForTransactions} 
          onClose={() => setSelectedStockId(null)} 
          onUpdate={handleTransactionsUpdate}
          apiSettings={apiSettings}
        />
      )}

      {configSlotId !== null && (
          <IndicatorConfigModal 
              slotId={configSlotId}
              currentConfig={(configSlotId >= 10 && configSlotId <= 14) ? detailIndicatorConfigs.find(c => c.slotId === configSlotId) : indicatorConfigs.find(c => c.slotId === configSlotId)}
              onSave={handleIndicatorConfigSave}
              onClose={() => setConfigSlotId(null)}
          />
      )}

      {performanceStockTicker && (
          <SignalPerformanceModal 
              ticker={performanceStockTicker}
              apiSettings={apiSettings}
              initialUseCloseLogic={backtestSettings.defaultCloseLogic}
              onClose={() => setPerformanceStockTicker(null)}
          />
      )}
    </div>
  );
};
