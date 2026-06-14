
import * as XLSX from 'xlsx';
import { StockData, Transaction } from '../types';
import { recalculateStockPosition } from './finance';

// Helper to count the squares in the rating strings (■)
const countRating = (val: any): number => {
  if (typeof val !== 'string') return 0;
  const matches = val.match(/■/g);
  return matches ? matches.length : 0;
};

// Helper to parse "40/60" into separate numbers
const parseWinLoss = (val: any): { win: number; loss: number } => {
  if (typeof val !== 'string') return { win: 0, loss: 0 };
  const parts = val.split('/');
  if (parts.length === 2) {
    return {
      win: parseFloat(parts[0]) || 0,
      loss: parseFloat(parts[1]) || 0,
    };
  }
  return { win: 0, loss: 0 };
};

// Helper to parse localized numbers (handles 1.000,00 vs 1,000.00)
const parseLocalizedNumber = (val: any): number => {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  
  let str = String(val).trim();
  
  // Check if it looks like US format (1,234.56) or EU format (1.234,56)
  if (str.includes(',') && str.includes('.')) {
    if (str.indexOf(',') < str.indexOf('.')) {
      // US Format: remove commas, keep dot
      str = str.replace(/,/g, '');
    } else {
      // EU Format: remove dots, replace comma with dot
      str = str.replace(/\./g, '').replace(',', '.');
    }
  } else if (str.includes(',')) {
    // Only commas? Assume decimal separator if string is short
    str = str.replace(',', '.');
  }
  
  return parseFloat(str.replace(/[^\d.-]/g, '')) || 0;
}

// Helper to parse the tactical trend string into components
const parseTacticalData = (raw: string, currentPrice: number) => {
  const result = {
    position: 'Neutral' as 'Long' | 'Short' | 'Flat' | 'Neutral',
    action: '-',
    trigger: null as number | null,
    distance: null as number | null
  };

  if (!raw || typeof raw !== 'string' || raw.trim() === '' || raw.includes('-----')) {
    return result;
  }

  const lowerRaw = raw.toLowerCase().trim();
  
  // Extract Trigger Value (supporting both comma and dot decimals)
  const numberMatch = raw.match(/[\d]+[.,][\d]+/);
  if (numberMatch) {
    result.trigger = parseFloat(numberMatch[0].replace(',', '.'));
    
    // Calculate Distance %: ((Trigger - Price) / Price) * 100
    if (currentPrice > 0 && !isNaN(result.trigger)) {
      result.distance = ((result.trigger - currentPrice) / currentPrice) * 100;
    }
  }

  // Extract Action Text
  let actionText = raw;
  if (numberMatch) {
    actionText = actionText.replace(numberMatch[0], '');
  }
  
  let cleanAction = actionText.replace(/[()]/g, '').trim();
  
  // Remove redundant "Long" or "Short" text
  cleanAction = cleanAction.replace(/long\s*-?\s*/gi, '').replace(/short\s*-?\s*/gi, '').trim();

  result.action = cleanAction;
  if (!result.action) result.action = '-';

  if (lowerRaw.startsWith('entry')) {
    result.position = 'Flat';
  } else if (lowerRaw.startsWith('short')) {
    result.position = 'Short';
  } else if (lowerRaw.startsWith('long')) {
    result.position = 'Long';
  }

  return result;
};

// Helper to format dates to standard ISO YYYY-MM-DD
const parseDateValue = (val: any): string => {
  if (!val) return '-';
  
  // If Excel serial date number
  if (typeof val === 'number') {
    const date = new Date(Math.round((val - 25569) * 86400 * 1000));
    return date.toISOString().split('T')[0];
  }
  
  const str = String(val).trim();
  
  // Handle DD/MM/YYYY
  const euMatch = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  if (euMatch) {
      const d = euMatch[1].padStart(2, '0');
      const m = euMatch[2].padStart(2, '0');
      const y = euMatch[3];
      return `${y}-${m}-${d}`;
  }
  
  // Handle YYYY-MM-DD (Direct return)
  if (str.match(/^\d{4}-\d{2}-\d{2}$/)) {
      return str;
  }
  
  return str;
};

// Explicit formatter for the Dashboard header date
const parseReportDate = (val: any): string => {
   const iso = parseDateValue(val);
   // Convert back to DD/MM/YYYY for the main header display if it is ISO
   if (iso.match(/^\d{4}-\d{2}-\d{2}$/)) {
       const parts = iso.split('-');
       return `${parts[2]}/${parts[1]}/${parts[0]}`;
   }
   return iso;
};

export const mapRawRowToStockData = (row: any, index: number): StockData => {
  // IMPROVED MATCHING LOGIC
  // 1. Prioritize Exact Match (Case Insensitive)
  // 2. Fallback to Partial Match
  // 3. Normalize keys (remove underscores)
  const rowKeys = Object.keys(row);
  
  const normalize = (s: string) => s.toLowerCase().replace(/_/g, '').replace(/\s/g, '');

  const findKey = (keywords: string[]) => {
      // 1. Exact loop (normalized)
      for (const kw of keywords) {
          const normKw = normalize(kw);
          const exact = rowKeys.find(k => normalize(k) === normKw);
          if (exact) return exact;
      }
      // 2. Partial loop
      for (const kw of keywords) {
          const normKw = normalize(kw);
          const partial = rowKeys.find(k => normalize(k).includes(normKw));
          if (partial) return partial;
      }
      return undefined;
  };

  // EXTENDED KEYWORD LISTS to handle DB column names (underscores, specific mappings)
  const titleKey = findKey(['Titolo', 'Title', 'Name']) || 'Titolo';
  const tickerKey = findKey(['Ticker Yahoo', 'Ticker', 'Symbol', 'Code']) || 'Ticker Yahoo';
  const tagKey = findKey(['Tag', 'Etichetta', 'Tags', 'Label']) || 'Tag';
  
  const ratingDnKey = findKey(['Rating DN', 'Rating_DN', 'RatingDN', 'RatingDown']) || 'Rating DN';
  const ratingUpKey = findKey(['Rating UP', 'Rating_UP', 'RatingUP', 'RatingUp']) || 'Rating UP';
  const ytdKey = findKey(['YtD%', 'YtD', 'YtD_Pct', 'YearToDate']) || 'YtD%';
  const tacticalKey = findKey(['Trend Tattico', 'Tactical', 'Trend_Tattico', 'TacticalTrend']) || 'Trend Tattico';
  
  // Explicit DB columns
  const posKey = findKey(['Posizione', 'Position', 'Pos']);
  const actionKey = findKey(['Azione', 'Action', 'Act']);
  const triggerKey = findKey(['Trigger', 'Trig']);

  const winLossKey = findKey(['Win/Loss', 'WinLoss', 'Win_Loss', 'WinRatio']) || 'Win/Loss';
  const forecasterKey = findKey(['Forecaster']) || 'Forecaster';
  const opTrendKey = findKey(['Trend e operatività', 'Trend e op', 'Trend_e_operatività', 'Trend_e_op', 'OperationalTrend', 'OpTrend']) || 'Trend e operatività';
  
  // Price and Date are critical for history
  const lastKey = findKey(['Last', 'Ultimo', 'Prezzo', 'Close', 'Price', 'LastPrice']) || 'Last';
  const dateKey = findKey(['Data Report', 'Data Analisi', 'Report Date', 'DataSheet', 'Data_Sheet', 'Data', 'Date']) || 'Data';
  
  const qtyKey = findKey(['Qty', 'Quantità', 'Quantity', 'Shares', 'Pezzi']) || 'Qty';
  const entryPriceKey = findKey(['Prezzo Carico', 'Prezzo Medio', 'Entry Price', 'Buy Price', 'Cost Basis']) || 'Entry Price';
  const entryDateKey = findKey(['Data Acq', 'Data Carico', 'Entry Date', 'Purchase Date']) || 'Entry Date';
  
  const exitPriceKey = findKey(['Exit Price', 'Prezzo Vendita', 'Sell Price', 'Prezzo Uscita']) || 'Exit Price';
  const exitDateKey = findKey(['Exit Date', 'Data Vendita', 'Sell Date', 'Data Uscita']) || 'Exit Date';

  const winLoss = parseWinLoss(row[winLossKey]);
  
  const lastPrice = parseLocalizedNumber(row[lastKey]);
  
  // Raw imports
  const quantity = parseLocalizedNumber(row[qtyKey]);
  const entryPrice = parseLocalizedNumber(row[entryPriceKey]);
  const entryDate = parseDateValue(row[entryDateKey]); // Stores as ISO

  // 1. Try parsing from the combined string "Trend Tattico" (Excel style)
  const tacticalRaw = row[tacticalKey] || '';
  const tacticalData = parseTacticalData(tacticalRaw, lastPrice);
  
  // 2. Override with explicit DB columns if they exist (Posizione, Azione, Trigger)
  // Check for undefined AND null explicitly
  if (posKey && row[posKey] != null) {
      const p = String(row[posKey]).trim().toLowerCase();
      if (p.includes('long')) tacticalData.position = 'Long';
      else if (p.includes('short')) tacticalData.position = 'Short';
      else if (p.includes('flat') || p.includes('entry')) tacticalData.position = 'Flat';
      else if (p.includes('neutral')) tacticalData.position = 'Neutral';
  }

  if (actionKey && row[actionKey] != null) {
      tacticalData.action = String(row[actionKey]).trim();
  }

  if (triggerKey && row[triggerKey] != null && String(row[triggerKey]).trim() !== '') {
      const t = parseLocalizedNumber(row[triggerKey]);
      if (!isNaN(t)) {
          tacticalData.trigger = t;
          // Recalculate distance using the explicit trigger and last price
          if (lastPrice > 0) {
              tacticalData.distance = ((t - lastPrice) / lastPrice) * 100;
          } else {
              tacticalData.distance = null;
          }
      }
  }

  // Parse main date
  let reportDate = parseReportDate(row[dateKey]);
  
  // GENERATE INITIAL TRANSACTION if quantity exists in Excel
  const transactions: Transaction[] = [];
  
  if (quantity > 0) {
    transactions.push({
      id: `init-${index}-${Date.now()}`,
      date: entryDate !== '-' ? entryDate : new Date().toISOString().split('T')[0],
      type: 'BUY',
      quantity: quantity,
      price: entryPrice > 0 ? entryPrice : lastPrice, 
      fees: 0,
      notes: 'Initial Import from File'
    });
  }

  // Initial calculation
  const calculated = recalculateStockPosition(transactions);

  return {
    id: `stock-${index}-${Date.now()}`,
    title: row[titleKey] || 'Unknown',
    ticker: row[tickerKey] ? String(row[tickerKey]).trim() : undefined,
    tag: row[tagKey] ? String(row[tagKey]).trim() : undefined,
    
    ratingDown: countRating(row[ratingDnKey]),
    ratingUp: countRating(row[ratingUpKey]),
    ytd: typeof row[ytdKey] === 'number' 
      ? row[ytdKey] 
      : parseFloat(String(row[ytdKey]).replace('%', '').replace(/[^\d.-]/g, '')) || 0,
    
    tacticalTrend: tacticalRaw, 
    tacticalPosition: tacticalData.position,
    tacticalAction: tacticalData.action,
    tacticalTrigger: tacticalData.trigger,
    triggerDistance: tacticalData.distance,

    winRatio: winLoss.win,
    lossRatio: winLoss.loss,
    forecaster: row[forecasterKey] || '',
    operationalTrend: row[opTrendKey] || '',
    lastPrice: lastPrice,
    date: reportDate,
    
    // Initialize indicators empty
    indicators: {},
    
    transactions: transactions,
    quantity: calculated.quantity,
    entryPrice: calculated.entryPrice,
    entryDate: calculated.entryDate,
    exitPrice: calculated.exitPrice,
    exitDate: calculated.exitDate,
    realizedPnL: calculated.realizedPnL,

    originalRow: row
  };
};

export const parseExcelFile = (file: File): Promise<XLSX.WorkBook> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'array' });
        resolve(workbook);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsArrayBuffer(file);
  });
};

export const parseSheetData = (workbook: XLSX.WorkBook, sheetName: string): StockData[] => {
  const worksheet = workbook.Sheets[sheetName];
  const jsonData = XLSX.utils.sheet_to_json(worksheet);
  return jsonData.map((row: any, idx: number) => mapRawRowToStockData(row, idx));
};

export const parseTickerMap = (file: File): Promise<Record<string, string>> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = e.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet);
        
        const map: Record<string, string> = {};
        
        jsonData.forEach((row: any) => {
          const titleKey = Object.keys(row).find(k => k.toLowerCase().includes('title') || k.toLowerCase().includes('titolo'));
          const tickerKey = Object.keys(row).find(k => k.toLowerCase().includes('ticker') || k.toLowerCase().includes('symbol'));
          
          if (titleKey && tickerKey && row[titleKey] && row[tickerKey]) {
            map[row[titleKey].trim()] = row[tickerKey].trim();
          }
        });
        
        resolve(map);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsBinaryString(file);
  });
}
