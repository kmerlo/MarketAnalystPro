

export interface Transaction {
  id: string;
  date: string;
  type: 'BUY' | 'SELL';
  quantity: number;
  price: number;
  fees: number;
  countervalue?: number;
  notes?: string;
}

export type IndicatorType = 'EMPTY' | 'RSI' | 'MACD' | 'BB' | 'STOCH' | 'CCI' | 'ROC' | 'ATR' | 'DMI';

export interface IndicatorConfig {
  slotId: number;
  type: IndicatorType;
  params: Record<string, number>;
}

export interface NotificationSettings {
  telegramToken: string;
  telegramChatId: string;
  enabled: boolean;
}

export interface ApiSettings {
  mode: 'LOCAL' | 'REMOTE';
  ip: string;
  port: string;
  path?: string;
  password?: string;
}

export interface BacktestSettings {
  defaultCloseLogic: boolean; // true = Close Only (EOD), false = Intraday (H/L)
}

export interface StockData {
  id: string;
  title: string;
  ticker?: string;
  tag?: string; 
  ratingDown: number;
  ratingUp: number;
  ytd: number;
  tacticalTrend: string; 
  tacticalPosition: 'Long' | 'Short' | 'Flat' | 'Neutral';
  tacticalAction: string;
  tacticalTrigger: number | null;
  triggerDistance: number | null;
  winRatio: number;
  lossRatio: number;
  forecaster: string;
  operationalTrend: string;
  lastPrice: number; 
  livePrice?: number; 
  liveChangePct?: number; 
  date: string;
  
  // SMAs (Calculated from DB)
  sma20?: number;
  sma20Delta?: number;
  sma50?: number;
  sma50Delta?: number;
  sma100?: number;
  sma100Delta?: number;
  sma200?: number;
  sma200Delta?: number;

  // Dynamic Indicators (Calculated from DB)
  // Maps slotId (0-4) to { value: number, delta: number }
  indicators?: Record<number, { value: number | null; delta: number } | null>;

  // Ledger System
  transactions: Transaction[]; 
  
  // Computed / Display Fields
  quantity?: number; 
  entryPrice?: number; 
  entryDate?: string; 
  exitPrice?: number; 
  exitDate?: string; 
  realizedPnL?: number; 

  originalRow: any;
}

export interface SheetInfo {
  name: string;
  index: number;
}

export interface CommissionSettings {
  type: 'FIXED' | 'PERCENTAGE';
  value: number;
  applyOnEntry: boolean;
  applyOnExit: boolean;
}

export enum AppState {
  IDLE = 'IDLE',
  CHOOSING_SHEET = 'CHOOSING_SHEET',
  ANALYZING = 'ANALYZING',
  DASHBOARD = 'DASHBOARD'
}

// --- NEW TYPES FOR PERSISTENCE ---

export type FilterOp = 'all' | 'gt' | 'lt' | 'between';

export interface ColumnFilterState {
    op: FilterOp;
    val1: string;
    val2: string;
}

export interface StockTableState {
  searchTerm: string;
  filterOpTrend: string;
  filterPos: string;
  filterAction: string;
  filterTag: string;
  filterWinLoss: string;
  filterRatingDn: string;
  filterRatingUp: string;
  
  distFilterOp: FilterOp;
  distVal1: string;
  distVal2: string;

  triggerAlertFilter: 'all' | 'any' | 'bullish' | 'bearish';
  showChangesOnly: boolean;

  smaFilters: Record<string, ColumnFilterState>;
  indicatorFilters: Record<number, ColumnFilterState>;

  sortField: string;
  sortDirection: 'asc' | 'desc';

  expandedGroups: {
    portfolio: boolean;
    ratings: boolean;
    triggers: boolean;
  };
}

// --- BACKTEST TYPES ---

export interface BacktestTrade {
    entryDate: string;
    entryPrice: number;
    exitDate: string;
    exitPrice: number;
    type: 'Long' | 'Short';
    resultPct: number;
    exitReason: string;
}

export interface SignalPerformanceResult {
    ticker: string;
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    winRate: number;
    totalPnL: number;
    avgTradePct: number;
    trades: BacktestTrade[];
}