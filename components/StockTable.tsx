
import React, { useMemo } from 'react';
import { StockData, CommissionSettings, IndicatorConfig, StockTableState, FilterOp, ColumnFilterState } from '../types';
import { ArrowUp, ArrowDown, Minus, Search, X, LineChart, Zap, Calculator, Settings, RefreshCw, Eye, Microscope, List, Calendar, ChevronLeft, ChevronRight, History } from 'lucide-react';

interface StockTableProps {
  data: StockData[];
  previousData?: StockData[];
  onUpdateRow: (id: string, field: keyof StockData, value: any) => void;
  onManageTransactions: (stock: StockData) => void;
  commissionSettings: CommissionSettings;
  onShowChart: (symbol: string) => void;
  onCalculateSma: (ticker: string) => void;
  
  indicatorConfigs: IndicatorConfig[];
  onConfigureIndicator: (slotId: number) => void;
  onCalculateIndicatorsRow: (ticker: string) => void;
  onCalculateIndicatorColumn: (slotId: number) => void;
  
  onViewDetail: (id: string) => void;
  onShowPerformance?: (ticker: string) => void;
  deltaThreshold?: number; 
  
  // Persisted State Props
  tableState: StockTableState;
  onUpdateTableState: (newState: StockTableState) => void;
}

const formatCurrency = (val: number) => {
  if (val === undefined || val === null || isNaN(val)) return '-';
  return '$' + val.toFixed(2);
};

const formatDate = (isoDate: string | undefined) => {
    if (!isoDate) return '-';
    // Expecting YYYY-MM-DD
    const parts = isoDate.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoDate;
};

export const StockTable: React.FC<StockTableProps> = ({ 
    data, previousData, onUpdateRow, onManageTransactions, commissionSettings, 
    onShowChart, onCalculateSma, indicatorConfigs, onConfigureIndicator,
    onCalculateIndicatorsRow, onCalculateIndicatorColumn, onViewDetail, onShowPerformance,
    deltaThreshold = 1.0, tableState, onUpdateTableState
}) => {
  // Destructure for easier usage
  const {
      searchTerm, filterOpTrend, filterPos, filterAction, filterTag, filterWinLoss,
      filterRatingDn, filterRatingUp, distFilterOp, distVal1, distVal2,
      triggerAlertFilter, showChangesOnly, smaFilters, indicatorFilters,
      sortField, sortDirection, expandedGroups
  } = tableState;

  const toggleGroup = (group: 'portfolio' | 'ratings' | 'triggers') => {
    onUpdateTableState({
        ...tableState,
        expandedGroups: { ...expandedGroups, [group]: !expandedGroups[group] }
    });
  };

  const findPrevStock = (current: StockData): StockData | undefined => {
    if (!previousData || previousData.length === 0) return undefined;
    if (current.ticker) {
      const match = previousData.find(p => p.ticker === current.ticker);
      if (match) return match;
    }
    return previousData.find(p => p.title.toLowerCase().trim() === current.title.toLowerCase().trim());
  };

  const calcFinancials = (qty: number, price: number, isEntry: boolean) => {
    if (!qty || !price) return { val: qty * price || 0 };
    const rawValue = qty * price;
    let comm = 0;
    const shouldApply = isEntry ? commissionSettings.applyOnEntry : commissionSettings.applyOnExit;
    if (shouldApply) {
      if (commissionSettings.type === 'FIXED') comm = commissionSettings.value;
      else comm = rawValue * (commissionSettings.value / 100);
    }
    return { val: isEntry ? rawValue + comm : rawValue - comm };
  };

  const getTriggerStatus = (stock: StockData): 'bullish' | 'bearish' | null => {
    if (!stock.livePrice || !stock.tacticalTrigger || !stock.lastPrice) return null;
    const action = (stock.tacticalAction || '').toLowerCase();
    const trigger = stock.tacticalTrigger;
    const lastPrice = stock.lastPrice;
    const livePrice = stock.livePrice;
    if (action.includes('sopra')) {
        if (lastPrice < trigger && livePrice >= trigger) return 'bullish';
    }
    if (action.includes('sotto')) {
        if (lastPrice > trigger && livePrice <= trigger) return 'bearish';
    }
    return null;
  };

  const options = useMemo(() => {
    return {
      opTrend: Array.from(new Set(data.map(d => d.operationalTrend || '-').filter(Boolean))).sort(),
      pos: Array.from(new Set(data.map(d => d.tacticalPosition).filter(Boolean))).sort(),
      action: Array.from(new Set(data.map(d => d.tacticalAction || '-').filter(Boolean))).sort(),
      winLoss: Array.from(new Set(data.map(d => `${d.winRatio}/${d.lossRatio}`).filter(Boolean))).sort(),
      ratingDn: Array.from(new Set(data.map(d => d.ratingDown))).sort((a: number, b: number) => a - b),
      ratingUp: Array.from(new Set(data.map(d => d.ratingUp))).sort((a: number, b: number) => a - b),
      tags: Array.from(new Set(data.map(d => d.tag || '-').filter(Boolean))).sort()
    };
  }, [data]);

  const handleSort = (field: string) => {
    if (sortField === field) {
      onUpdateTableState({ ...tableState, sortDirection: sortDirection === 'asc' ? 'desc' : 'asc' });
    } else {
      let newDirection: 'asc' | 'desc' = 'asc';
      if (['positionValue', 'performancePct', 'realizedPct', 'quantity', 'ytd', 'triggerDistance', 'tacticalTrigger', 'entryPrice', 'exitPrice', 'lastPrice', 'livePrice', 'winRatio', 'ratingUp', 'ratingDown', 'sma20', 'sma50', 'sma100', 'sma200'].includes(field) || field.startsWith('ind_')) {
        newDirection = 'desc';
      }
      onUpdateTableState({ ...tableState, sortField: field, sortDirection: newDirection });
    }
  };

  const checkValueFilter = (value: number | null | undefined, filter: ColumnFilterState) => {
      if (filter.op === 'all') return true;
      if (value === null || value === undefined) return false;
      const v1 = parseFloat(filter.val1);
      if (isNaN(v1)) return true;
      if (filter.op === 'gt') return value > v1;
      if (filter.op === 'lt') return value < v1;
      const v2 = parseFloat(filter.val2);
      if (filter.op === 'between' && !isNaN(v2)) return value >= v1 && value <= v2;
      return true;
    };

  const filteredData = useMemo(() => {
    return data.filter(stock => {
      if (showChangesOnly) {
        const prev = findPrevStock(stock);
        if (!prev) return false; 
        if (stock.ratingDown === prev.ratingDown && stock.ratingUp === prev.ratingUp && stock.winRatio === prev.winRatio && stock.tacticalPosition === prev.tacticalPosition && stock.tacticalTrigger === prev.tacticalTrigger && stock.tacticalAction === prev.tacticalAction) return false;
      }
      if (triggerAlertFilter !== 'all') {
          const status = getTriggerStatus(stock);
          if (triggerAlertFilter === 'any' && !status) return false;
          if (triggerAlertFilter === 'bullish' && status !== 'bullish') return false;
          if (triggerAlertFilter === 'bearish' && status !== 'bearish') return false;
      }
      const matchesSearch = stock.title.toLowerCase().includes(searchTerm.toLowerCase()) || (stock.ticker || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesMeta = (!filterOpTrend || (stock.operationalTrend || '-') === filterOpTrend) &&
                          (!filterPos || stock.tacticalPosition === filterPos) &&
                          (!filterAction || (stock.tacticalAction || '-') === filterAction) &&
                          (!filterWinLoss || `${stock.winRatio}/${stock.lossRatio}` === filterWinLoss) &&
                          (!filterRatingDn || String(stock.ratingDown) === filterRatingDn) &&
                          (!filterRatingUp || String(stock.ratingUp) === filterRatingUp) &&
                          (!filterTag || (stock.tag || '-') === filterTag);
      const matchesDist = checkValueFilter(stock.triggerDistance, { op: distFilterOp, val1: distVal1, val2: distVal2 });
      
      const currentPrice = stock.livePrice || stock.lastPrice || 0;
      let matchesSma = true;
      if (currentPrice > 0) {
          const checkSma = (smaKey: 'sma20' | 'sma50' | 'sma100' | 'sma200') => {
              const smaVal = stock[smaKey];
              if (smaFilters[smaKey].op === 'all') return true;
              if (!smaVal) return false;
              const pctDiff = ((currentPrice - smaVal) / smaVal) * 100;
              return checkValueFilter(pctDiff, smaFilters[smaKey]);
          };
          matchesSma = checkSma('sma20') && checkSma('sma50') && checkSma('sma100') && checkSma('sma200');
      }

      let matchesInd = true;
      for (let i = 0; i < 5; i++) {
          if (indicatorFilters[i].op !== 'all') {
              const val = stock.indicators?.[i]?.value; 
              if (!checkValueFilter(val, indicatorFilters[i])) {
                  matchesInd = false;
                  break;
              }
          }
      }
      return matchesSearch && matchesMeta && matchesDist && matchesSma && matchesInd;
    });
  }, [data, searchTerm, filterOpTrend, filterPos, filterAction, filterWinLoss, filterRatingDn, filterRatingUp, filterTag, distFilterOp, distVal1, distVal2, showChangesOnly, previousData, triggerAlertFilter, smaFilters, indicatorFilters]);

  const sortedData = useMemo(() => {
    return [...filteredData].sort((a, b) => {
      let aValue: any;
      let bValue: any;

      if (sortField === 'positionValue') {
        aValue = calcFinancials(a.quantity || 0, a.entryPrice || 0, true).val;
        bValue = calcFinancials(b.quantity || 0, b.entryPrice || 0, true).val;
      } else if (sortField === 'performancePct') {
        const isClosedA = a.exitPrice && a.exitPrice > 0;
        const costA = calcFinancials(a.quantity || 0, a.entryPrice || 0, true).val;
        const currA = calcFinancials(a.quantity || 0, a.livePrice || a.lastPrice || 0, false).val;
        aValue = (!isClosedA && costA > 0) ? (currA - costA) / costA : -9999;
        const isClosedB = b.exitPrice && b.exitPrice > 0;
        const costB = calcFinancials(b.quantity || 0, b.entryPrice || 0, true).val;
        const currB = calcFinancials(b.quantity || 0, b.livePrice || b.lastPrice || 0, false).val;
        bValue = (!isClosedB && costB > 0) ? (currB - costB) / costB : -9999;
      } else if (sortField === 'realizedPct') {
        aValue = a.realizedPnL || 0;
        bValue = b.realizedPnL || 0;
      } else if (sortField.startsWith('ind_')) {
          const slotIndex = parseInt(sortField.split('_')[1]);
          aValue = a.indicators?.[slotIndex]?.value ?? -999999; 
          bValue = b.indicators?.[slotIndex]?.value ?? -999999;
      } else {
        aValue = a[sortField as keyof StockData];
        bValue = b[sortField as keyof StockData];
      }
      
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortDirection === 'asc' ? aValue - bValue : bValue - aValue;
      }
      return sortDirection === 'asc' 
        ? String(aValue).localeCompare(String(bValue)) 
        : String(bValue).localeCompare(String(aValue));
    });
  }, [filteredData, sortField, sortDirection, commissionSettings]);

  const renderRating = (count: number, colorClass: string, sizeClass = "w-2 h-2") => (
    <div className="flex gap-0.5 justify-center">
      {[...Array(5)].map((_, i) => (
        <div key={i} className={`${sizeClass} rounded-sm ${i < count ? colorClass : 'bg-slate-700/50'}`} />
      ))}
    </div>
  );
  
  const renderDelta = (delta: number | undefined) => {
      if (delta === undefined || delta === null) return null;
      let colorClass = 'text-slate-500';
      if (delta > deltaThreshold) colorClass = 'text-emerald-400';
      else if (delta < -deltaThreshold) colorClass = 'text-rose-400';
      
      return (
          <span className={`text-[10px] font-mono ml-1 ${colorClass}`}>
              {delta > 0 ? '▲' : delta < 0 ? '▼' : ''}{Math.abs(delta).toFixed(1)}%
          </span>
      );
  };

  const getIndicatorLabel = (cfg: IndicatorConfig) => {
      if (cfg.type === 'EMPTY') return `Slot ${cfg.slotId + 1}`;
      let p = '';
      switch (cfg.type) {
          case 'RSI':
          case 'CCI':
          case 'ROC':
          case 'ATR':
          case 'DMI':
              p = String(cfg.params.period || '');
              break;
          case 'BB':
              p = `${cfg.params.period};${cfg.params.std}`;
              break;
          case 'MACD':
              p = `${cfg.params.fast};${cfg.params.slow};${cfg.params.signal}`;
              break;
          case 'STOCH':
              p = `${cfg.params.k};${cfg.params.d}`;
              break;
          default:
              return cfg.type;
      }
      return `${cfg.type}(${p})`;
  };

  const SmaHeader: React.FC<{ label: string, field: keyof typeof smaFilters, color: string }> = ({ label, field, color }) => (
      <th className="sticky top-0 z-30 bg-slate-950 px-1 py-1 border-r border-slate-800 min-w-[55px] align-top font-normal">
          <div className="text-[10px] uppercase font-bold mb-1 truncate" style={{ color }}>{label}</div>
          <div className="flex gap-1 mb-1">
              <select 
                  value={smaFilters[field].op}
                  onChange={(e) => onUpdateTableState({ 
                      ...tableState, 
                      smaFilters: { ...smaFilters, [field]: { ...smaFilters[field], op: e.target.value as FilterOp } } 
                  })}
                  className="bg-slate-800 text-[9px] rounded text-white border-none w-full px-0.5"
              >
                  <option value="all">All</option>
                  <option value="gt">&gt;</option>
                  <option value="lt">&lt;</option>
                  <option value="between">Rng</option>
              </select>
          </div>
          {smaFilters[field].op !== 'all' && (
              <div className="flex gap-1">
                  <input type="number" placeholder="Val" value={smaFilters[field].val1} onChange={(e) => onUpdateTableState({ ...tableState, smaFilters: { ...smaFilters, [field]: { ...smaFilters[field], val1: e.target.value } } })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />
                  {smaFilters[field].op === 'between' && <input type="number" placeholder="V2" value={smaFilters[field].val2} onChange={(e) => onUpdateTableState({ ...tableState, smaFilters: { ...smaFilters, [field]: { ...smaFilters[field], val2: e.target.value } } })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />}
              </div>
          )}
      </th>
  );

  const IndicatorHeader: React.FC<{ index: number }> = ({ index }) => {
      const config = indicatorConfigs[index];
      const label = getIndicatorLabel(config);
      const fieldName = `ind_${index}`;
      const isCurrentSort = sortField === fieldName;
      
      return (
          <th className="sticky top-0 z-30 bg-slate-950 px-1 py-1 border-r border-slate-800 min-w-[65px] align-top font-normal">
              <div className="flex justify-between items-center mb-1">
                  <span 
                    className={`text-[10px] uppercase font-bold cursor-pointer hover:text-white truncate flex items-center gap-1 ${isCurrentSort ? 'text-white' : 'text-indigo-400'}`} 
                    title="Click to Sort" 
                    onClick={() => handleSort(fieldName)}
                  >
                    {label}
                    {isCurrentSort && (sortDirection === 'asc' ? <ArrowUp className="w-2.5 h-2.5"/> : <ArrowDown className="w-2.5 h-2.5"/>)}
                  </span>
                  <div className="flex gap-0.5">
                      {config.type !== 'EMPTY' && (
                          <button onClick={() => onCalculateIndicatorColumn(index)} className="text-[9px] bg-slate-800 hover:bg-slate-700 text-slate-400 px-0.5 rounded" title="Calc Column"><Calculator className="w-2.5 h-2.5"/></button>
                      )}
                      <button onClick={() => onConfigureIndicator(index)} className="text-[9px] bg-slate-800 hover:bg-slate-700 text-slate-400 px-0.5 rounded" title="Configure Slot"><Settings className="w-2.5 h-2.5"/></button>
                  </div>
              </div>
              <div className="flex gap-1 mb-1">
                  <select 
                      value={indicatorFilters[index].op}
                      onChange={(e) => onUpdateTableState({ 
                          ...tableState, 
                          indicatorFilters: { ...indicatorFilters, [index]: { ...indicatorFilters[index], op: e.target.value as FilterOp } } 
                      })}
                      className="bg-slate-800 text-[9px] rounded text-white border-none w-full px-0.5"
                  >
                      <option value="all">All</option>
                      <option value="gt">&gt;</option>
                      <option value="lt">&lt;</option>
                      <option value="between">Rng</option>
                  </select>
              </div>
              {indicatorFilters[index].op !== 'all' && (
                  <div className="flex gap-1">
                      <input type="number" placeholder="Val" value={indicatorFilters[index].val1} onChange={(e) => onUpdateTableState({ ...tableState, indicatorFilters: { ...indicatorFilters, [index]: { ...indicatorFilters[index], val1: e.target.value } } })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />
                      {indicatorFilters[index].op === 'between' && <input type="number" placeholder="V2" value={indicatorFilters[index].val2} onChange={(e) => onUpdateTableState({ ...tableState, indicatorFilters: { ...indicatorFilters, [index]: { ...indicatorFilters[index], val2: e.target.value } } })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />}
                  </div>
              )}
          </th>
      );
  };

  return (
    <div className="space-y-4">
      {/* FILTER BAR */}
      <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 space-y-4 shadow-sm">
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-500 w-4 h-4" />
            <input 
              type="text" 
              placeholder="Search ticker or company..." 
              value={searchTerm}
              onChange={(e) => onUpdateTableState({ ...tableState, searchTerm: e.target.value })}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-4 py-2 text-sm text-white focus:ring-1 focus:ring-blue-500 outline-none"
            />
            {searchTerm && <button onClick={() => onUpdateTableState({ ...tableState, searchTerm: '' })} className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-500 hover:text-white"><X className="w-3 h-3" /></button>}
          </div>
          
          {/* TRIGGER ALERT FILTER */}
          <div className="flex items-center bg-slate-950 rounded-lg p-1 border border-slate-800">
              <button 
                  onClick={() => onUpdateTableState({ ...tableState, triggerAlertFilter: 'all' })}
                  className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${triggerAlertFilter === 'all' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                  All
              </button>
              <button 
                  onClick={() => onUpdateTableState({ ...tableState, triggerAlertFilter: 'any' })}
                  className={`px-3 py-1.5 rounded text-xs font-bold transition-colors flex items-gap-1 ${triggerAlertFilter === 'any' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                  <Zap className="w-3 h-3" /> Alerts
              </button>
              <button 
                  onClick={() => onUpdateTableState({ ...tableState, triggerAlertFilter: 'bullish' })}
                  className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${triggerAlertFilter === 'bullish' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                  Bull
              </button>
              <button 
                  onClick={() => onUpdateTableState({ ...tableState, triggerAlertFilter: 'bearish' })}
                  className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${triggerAlertFilter === 'bearish' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                  Bear
              </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-400 cursor-pointer bg-slate-950 px-3 py-2 rounded-lg border border-slate-800 hover:border-slate-600 transition-colors">
             <input type="checkbox" checked={showChangesOnly} onChange={(e) => onUpdateTableState({ ...tableState, showChangesOnly: e.target.checked })} className="rounded border-slate-700 bg-slate-800" />
             Show Changes Only
          </label>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterOpTrend} onChange={(e) => onUpdateTableState({ ...tableState, filterOpTrend: e.target.value })}>
             <option value="">Op Trend (All)</option>
             {options.opTrend.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterPos} onChange={(e) => onUpdateTableState({ ...tableState, filterPos: e.target.value })}>
             <option value="">Position (All)</option>
             {options.pos.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterAction} onChange={(e) => onUpdateTableState({ ...tableState, filterAction: e.target.value })}>
             <option value="">Action (All)</option>
             {options.action.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterTag} onChange={(e) => onUpdateTableState({ ...tableState, filterTag: e.target.value })}>
             <option value="">Tag (All)</option>
             {options.tags.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterWinLoss} onChange={(e) => onUpdateTableState({ ...tableState, filterWinLoss: e.target.value })}>
             <option value="">Win/Loss (All)</option>
             {options.winLoss.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterRatingDn} onChange={(e) => onUpdateTableState({ ...tableState, filterRatingDn: e.target.value })}>
             <option value="">Rating DN (All)</option>
             {options.ratingDn.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
           <select className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-xs text-slate-300 outline-none" value={filterRatingUp} onChange={(e) => onUpdateTableState({ ...tableState, filterRatingUp: e.target.value })}>
             <option value="">Rating UP (All)</option>
             {options.ratingUp.map(o => <option key={o} value={o}>{o}</option>)}
           </select>
        </div>
      </div>

      {/* DATA TABLE */}
      <div className="bg-slate-900 rounded-xl border border-slate-800 shadow-xl overflow-hidden flex flex-col max-h-[500px]">
        <div className="overflow-y-auto overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse whitespace-nowrap">
            <thead>
              <tr className="bg-slate-950 border-b border-slate-800">
                <th className="sticky left-0 top-0 z-40 bg-slate-950 p-2 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400">Tools</th>
                <th onClick={() => handleSort('title')} className="sticky left-[50px] top-0 z-40 bg-slate-950 p-2 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400 cursor-pointer min-w-[150px]">Identity</th>
                
                <th onClick={() => handleSort('tacticalPosition')} className="sticky top-0 z-30 bg-slate-950 p-2 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400 cursor-pointer text-center">Pos</th>
                <th onClick={() => handleSort('tacticalAction')} className="sticky top-0 z-30 bg-slate-950 p-2 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400 cursor-pointer">Azione</th>
                
                {/* Expandable Group: Distance % + Trigger */}
                <th className={`sticky top-0 z-30 bg-slate-950 p-0 border-r border-slate-800 transition-all duration-300 ${expandedGroups.triggers ? 'min-w-[160px]' : 'w-20'}`}>
                    <div className="flex items-center justify-between px-2 py-2 bg-slate-950 border-b border-slate-800">
                        <span onClick={() => handleSort('triggerDistance')} className="text-xs font-bold text-slate-400 uppercase tracking-wider truncate cursor-pointer hover:text-white">Dist %</span>
                        <button onClick={() => toggleGroup('triggers')} className="text-slate-500 hover:text-white">
                            {expandedGroups.triggers ? <ChevronLeft className="w-4 h-4"/> : <ChevronRight className="w-4 h-4"/>}
                        </button>
                    </div>

                    {/* Filter / Subheaders Row */}
                    <div className="flex bg-slate-900/50">
                         {/* Distance Filter (Always Visible) */}
                         <div className="flex-1 px-1 py-1 min-w-[70px]">
                            <div className="flex gap-1 mb-1">
                                <select value={distFilterOp} onChange={(e) => onUpdateTableState({ ...tableState, distFilterOp: e.target.value as FilterOp })} className="bg-slate-800 text-[9px] rounded text-white border-none w-full px-0.5">
                                    <option value="all">All</option>
                                    <option value="gt">&gt;</option>
                                    <option value="lt">&lt;</option>
                                    <option value="between">Rng</option>
                                </select>
                            </div>
                            {distFilterOp !== 'all' && (
                                <div className="flex gap-1">
                                    <input type="number" placeholder="Val" value={distVal1} onChange={(e) => onUpdateTableState({ ...tableState, distVal1: e.target.value })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />
                                    {distFilterOp === 'between' && <input type="number" placeholder="V2" value={distVal2} onChange={(e) => onUpdateTableState({ ...tableState, distVal2: e.target.value })} className="w-full bg-slate-950 text-[10px] rounded px-0.5 text-white border border-slate-700" />}
                                </div>
                            )}
                         </div>

                         {/* Trigger Sort Label (Visible only if expanded) */}
                         {expandedGroups.triggers && (
                             <div className="flex-1 px-1 py-1 border-l border-slate-800 min-w-[80px] flex items-center justify-end">
                                 <div onClick={() => handleSort('tacticalTrigger')} className="text-[10px] font-bold text-slate-500 hover:text-white cursor-pointer uppercase text-right w-full">Trig</div>
                             </div>
                         )}
                    </div>
                </th>
                
                {/* PORTFOLIO GROUP */}
                <th className={`sticky top-0 z-30 bg-slate-950 p-0 border-r border-slate-800 transition-all duration-300 ${expandedGroups.portfolio ? 'min-w-[320px]' : 'w-20'}`}>
                   <div className="flex items-center justify-between px-2 py-2 bg-slate-950">
                      <span className="text-xs font-bold text-blue-400 uppercase tracking-wider truncate">Portf</span>
                      <button onClick={() => toggleGroup('portfolio')} className="text-slate-500 hover:text-white">
                          {expandedGroups.portfolio ? <ChevronLeft className="w-4 h-4"/> : <ChevronRight className="w-4 h-4"/>}
                      </button>
                   </div>
                   {expandedGroups.portfolio && (
                       <div className="flex bg-slate-900/50 border-t border-slate-800">
                           <div onClick={() => handleSort('quantity')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">Qty</div>
                           <div onClick={() => handleSort('entryDate')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">In</div>
                           <div onClick={() => handleSort('entryPrice')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">PxIn</div>
                           <div onClick={() => handleSort('exitDate')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">Out</div>
                           <div onClick={() => handleSort('exitPrice')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">PxOut</div>
                           <div onClick={() => handleSort('performancePct')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right border-r border-slate-800/50">P&L%</div>
                           <div onClick={() => handleSort('realizedPct')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-right">Real</div>
                       </div>
                   )}
                </th>

                {/* RATINGS GROUP */}
                <th className={`sticky top-0 z-30 bg-slate-950 p-0 border-r border-slate-800 transition-all duration-300 ${expandedGroups.ratings ? 'min-w-[140px]' : 'w-16'}`}>
                   <div className="flex items-center justify-between px-2 py-2 bg-slate-950">
                      <span className="text-xs font-bold text-purple-400 uppercase tracking-wider truncate">Rtng</span>
                      <button onClick={() => toggleGroup('ratings')} className="text-slate-500 hover:text-white">
                          {expandedGroups.ratings ? <ChevronLeft className="w-4 h-4"/> : <ChevronRight className="w-4 h-4"/>}
                      </button>
                   </div>
                   {expandedGroups.ratings && (
                       <div className="flex bg-slate-900/50 border-t border-slate-800">
                           <div onClick={() => handleSort('ratingUp')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-center">Up</div>
                           <div onClick={() => handleSort('ratingDown')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-center">Dn</div>
                           <div onClick={() => handleSort('winRatio')} className="flex-1 p-1 text-[10px] text-slate-400 cursor-pointer hover:text-white text-center">W/L</div>
                       </div>
                   )}
                </th>

                <th onClick={() => handleSort('lastPrice')} className="sticky top-0 z-30 bg-slate-950 px-1 py-1 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400 cursor-pointer text-right">Last</th>
                <th onClick={() => handleSort('livePrice')} className="sticky top-0 z-30 bg-slate-950 px-1 py-1 border-r border-slate-800 text-[10px] uppercase font-bold text-blue-400 cursor-pointer text-right">Live</th>
                <th onClick={() => handleSort('ytd')} className="sticky top-0 z-30 bg-slate-950 px-1 py-1 border-r border-slate-800 text-[10px] uppercase font-bold text-slate-400 cursor-pointer text-right">YTD</th>
                
                {/* SMAs Reordered: 200, 100, 50, 20 */}
                <SmaHeader label="SMA 200" field="sma200" color="#a855f7" />
                <SmaHeader label="SMA 100" field="sma100" color="#3b82f6" />
                <SmaHeader label="SMA 50" field="sma50" color="#f97316" />
                <SmaHeader label="SMA 20" field="sma20" color="#fbbf24" />

                {/* Indicators */}
                {[0, 1, 2, 3, 4].map(idx => <IndicatorHeader key={idx} index={idx} />)}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 bg-slate-900">
              {sortedData.map((stock) => {
                const triggerStatus = getTriggerStatus(stock);
                
                // Financials
                const costBasis = calcFinancials(stock.quantity || 0, stock.entryPrice || 0, true).val;
                const currentValue = calcFinancials(stock.quantity || 0, stock.livePrice || stock.lastPrice || 0, false).val;
                const unrealizedPnL = currentValue - costBasis;
                const unrealizedPct = costBasis > 0 ? (unrealizedPnL / costBasis) * 100 : 0;
                
                return (
                  <tr key={stock.id} className={`hover:bg-slate-800/50 transition-colors group ${triggerStatus === 'bullish' ? 'bg-emerald-900/10' : triggerStatus === 'bearish' ? 'bg-rose-900/10' : ''}`}>
                    
                    {/* TOOLS */}
                    <td className="sticky left-0 z-10 bg-slate-900 group-hover:bg-slate-800 p-2 border-r border-slate-800 text-center">
                       <div className="flex gap-1 justify-center">
                          {stock.ticker && (
                              <>
                                <button onClick={() => onCalculateSma(stock.ticker!)} className="p-1 rounded bg-slate-800 text-orange-400 hover:text-white hover:bg-orange-600" title="Calc SMA for this stock">
                                    <Calculator className="w-3 h-3" />
                                </button>
                                <button onClick={() => onCalculateIndicatorsRow(stock.ticker!)} className="p-1 rounded bg-slate-800 text-teal-400 hover:text-white hover:bg-teal-600" title="Calc Indicators for this stock">
                                    <Zap className="w-3 h-3" />
                                </button>
                                <button onClick={() => onShowPerformance && onShowPerformance(stock.ticker!)} className="p-1 rounded bg-slate-800 text-purple-400 hover:text-white hover:bg-purple-600" title="Signal Performance Backtest">
                                    <History className="w-3 h-3" />
                                </button>
                              </>
                          )}
                       </div>
                    </td>

                    {/* IDENTITY */}
                    <td className="sticky left-[50px] z-10 bg-slate-900 group-hover:bg-slate-800 p-2 border-r border-slate-800 align-middle">
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-col">
                                <span className="font-bold text-white text-xs truncate max-w-[120px]" title={stock.title}>{stock.title}</span>
                                <div className="flex items-center gap-1 mt-0.5">
                                    <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-1 rounded">{stock.ticker || 'N/A'}</span>
                                    {stock.tag && <span className="text-[9px] bg-blue-900/30 text-blue-400 px-1 rounded">{stock.tag}</span>}
                                </div>
                            </div>
                            <div className="flex gap-1">
                                <button onClick={() => onViewDetail && onViewDetail(stock.id)} className="text-slate-500 hover:text-blue-400 p-1 rounded hover:bg-slate-700" title="View Detail"><Microscope className="w-3 h-3" /></button>
                                <button onClick={() => onShowChart && onShowChart(stock.ticker || stock.title)} className="text-slate-500 hover:text-blue-400 p-1 rounded hover:bg-slate-700" title="Chart"><LineChart className="w-3 h-3" /></button>
                                <button onClick={() => onManageTransactions && onManageTransactions(stock)} className="text-slate-500 hover:text-blue-400 p-1 rounded hover:bg-slate-700" title="Tx"><List className="w-3 h-3" /></button>
                            </div>
                        </div>
                    </td>

                    {/* POS */}
                    <td className="p-2 border-r border-slate-800 text-center">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            stock.tacticalPosition === 'Long' ? 'bg-emerald-500/20 text-emerald-400' : 
                            stock.tacticalPosition === 'Short' ? 'bg-rose-500/20 text-rose-400' : 
                            stock.tacticalPosition === 'Flat' ? 'bg-amber-500/20 text-amber-400' : 'text-slate-500'
                        }`}>
                            {stock.tacticalPosition.charAt(0)}
                        </span>
                    </td>

                    {/* AZIONE */}
                    <td className="p-2 border-r border-slate-800">
                        <span className="text-[10px] text-white truncate max-w-[100px] block" title={stock.tacticalAction}>{stock.tacticalAction}</span>
                    </td>

                    {/* TRIGGER / DISTANCE GROUP */}
                    <td className={`p-0 border-r border-slate-800 align-top transition-all ${expandedGroups.triggers ? '' : 'w-20 overflow-hidden'}`}>
                         <div className="flex h-full items-center">
                            {/* Dist Value */}
                            <div className="flex-1 px-1 py-1 text-right min-w-[70px]">
                                {stock.triggerDistance !== null ? (
                                    <span className={`text-xs font-bold font-mono ${stock.triggerDistance > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {stock.triggerDistance > 0 ? '+' : ''}{stock.triggerDistance.toFixed(2)}%
                                    </span>
                                ) : <span className="text-slate-600 text-xs">-</span>}
                            </div>
                            
                            {/* Trigger Value (Only if expanded) */}
                            {expandedGroups.triggers && (
                                <div className="flex-1 px-1 py-1 text-right font-mono text-xs text-slate-300 border-l border-slate-800/50 min-w-[80px]">
                                    {stock.tacticalTrigger !== null ? stock.tacticalTrigger.toFixed(2) : '-'}
                                </div>
                            )}
                         </div>
                    </td>

                    {/* PORTFOLIO ACCORDION */}
                    <td className={`p-0 border-r border-slate-800 align-top transition-all ${expandedGroups.portfolio ? '' : 'w-20 overflow-hidden'}`}>
                        {expandedGroups.portfolio ? (
                            <div className="flex h-full items-center">
                                <div className="flex-1 px-1 py-2 text-right text-xs font-mono text-white border-r border-slate-800/50">
                                    {stock.quantity || '-'}
                                </div>
                                <div className="flex-1 px-1 py-2 text-right text-[10px] font-mono text-slate-400 border-r border-slate-800/50">
                                    {formatDate(stock.entryDate)}
                                </div>
                                <div className="flex-1 px-1 py-2 text-right text-xs font-mono text-slate-300 border-r border-slate-800/50">
                                    {stock.entryPrice ? stock.entryPrice.toFixed(2) : '-'}
                                </div>
                                <div className="flex-1 px-1 py-2 text-right text-[10px] font-mono text-slate-400 border-r border-slate-800/50">
                                    {formatDate(stock.exitDate)}
                                </div>
                                <div className="flex-1 px-1 py-2 text-right text-xs font-mono text-slate-300 border-r border-slate-800/50">
                                    {stock.exitPrice ? stock.exitPrice.toFixed(2) : '-'}
                                </div>
                                <div className={`flex-1 px-1 py-2 text-right text-xs font-mono font-bold border-r border-slate-800/50 ${unrealizedPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {stock.quantity ? (
                                        <>
                                            <div>{formatCurrency(unrealizedPnL)}</div>
                                            <div className="text-[9px] opacity-80">{unrealizedPct.toFixed(2)}%</div>
                                        </>
                                    ) : '-'}
                                </div>
                                <div className={`flex-1 px-1 py-2 text-right text-xs font-mono font-bold ${stock.realizedPnL && stock.realizedPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                    {stock.realizedPnL ? formatCurrency(stock.realizedPnL) : '-'}
                                </div>
                            </div>
                        ) : (
                            <div className="px-1 py-2 text-center">
                                <div className={`text-xs font-bold truncate ${stock.quantity ? 'text-blue-400' : 'text-slate-600'}`}>
                                    {stock.quantity ? 'Own' : '-'}
                                </div>
                                {stock.quantity ? (
                                    <div className={`text-[10px] mt-1 ${unrealizedPnL >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {unrealizedPct > 0 ? '+' : ''}{unrealizedPct.toFixed(1)}%
                                    </div>
                                ) : null}
                            </div>
                        )}
                    </td>

                    {/* RATINGS ACCORDION */}
                    <td className={`p-0 border-r border-slate-800 align-top transition-all ${expandedGroups.ratings ? '' : 'w-16 overflow-hidden'}`}>
                       {expandedGroups.ratings ? (
                           <div className="flex h-full items-center">
                               <div className="flex-1 p-1 text-center">{renderRating(stock.ratingUp, 'bg-emerald-500')}</div>
                               <div className="flex-1 p-1 text-center">{renderRating(stock.ratingDown, 'bg-rose-500')}</div>
                               <div className="flex-1 p-1 text-center text-[10px] font-mono text-slate-300">{stock.winRatio}/{stock.lossRatio}</div>
                           </div>
                       ) : (
                           <div className="px-1 py-2 flex flex-col gap-1 items-center">
                               {renderRating(stock.ratingUp, 'bg-emerald-500', 'w-1.5 h-1.5')}
                               {renderRating(stock.ratingDown, 'bg-rose-500', 'w-1.5 h-1.5')}
                           </div>
                       )}
                    </td>

                    {/* LAST */}
                    <td className="px-1 py-1 border-r border-slate-800 text-right font-mono text-xs text-slate-300">
                        {stock.lastPrice.toFixed(3)}
                    </td>

                    {/* LIVE */}
                    <td className="px-1 py-1 border-r border-slate-800 text-right font-mono text-xs font-bold text-white">
                        {stock.livePrice ? (
                            <div>
                                <span className="text-blue-400">{stock.livePrice.toFixed(2)}</span>
                                {stock.liveChangePct !== undefined && (
                                    <div className={`text-[9px] ${stock.liveChangePct >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                                        {stock.liveChangePct > 0 ? '+' : ''}{stock.liveChangePct.toFixed(2)}%
                                    </div>
                                )}
                            </div>
                        ) : <span className="text-slate-600">-</span>}
                    </td>

                    {/* YTD */}
                    <td className={`px-1 py-1 border-r border-slate-800 text-right font-mono text-xs font-bold ${stock.ytd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {stock.ytd > 0 ? '+' : ''}{stock.ytd.toFixed(1)}%
                    </td>

                    {/* SMAs Reordered: 200, 100, 50, 20 */}
                    {['sma200', 'sma100', 'sma50', 'sma20'].map(k => {
                        const val = stock[k as keyof StockData] as number | undefined;
                        const currentPrice = stock.livePrice || stock.lastPrice || 0;
                        
                        // NEW LOGIC: Calculate Price-to-SMA Distance
                        const priceSmaDistance = (val && currentPrice > 0) ? ((currentPrice - val) / val) * 100 : undefined;
                        
                        let bgClass = "";
                        let textClass = "text-slate-300";

                        if (val && currentPrice > 0) {
                            if (currentPrice > val) {
                                // Price > SMA (Bullish) -> Green
                                bgClass = "bg-emerald-500/10"; 
                                textClass = "text-emerald-400";
                            } else {
                                // Price < SMA (Bearish) -> Red
                                bgClass = "bg-rose-500/10";
                                textClass = "text-rose-400";
                            }
                        }

                        return (
                            <td key={k} className={`px-1 py-1 border-r border-slate-800 text-right ${bgClass}`}>
                                <div className={`font-mono text-xs ${textClass}`}>{val ? val.toFixed(2) : '-'}</div>
                                {renderDelta(priceSmaDistance)}
                            </td>
                        );
                    })}

                    {/* INDICATORS */}
                    {[0, 1, 2, 3, 4].map(idx => {
                        const ind = stock.indicators?.[idx];
                        return (
                            <td key={idx} className="px-1 py-1 border-r border-slate-800 text-right">
                                {ind ? (
                                    <>
                                        <div className="font-mono text-xs font-bold text-white">{ind.value !== null ? ind.value.toFixed(2) : '-'}</div>
                                        {renderDelta(ind.delta)}
                                    </>
                                ) : <span className="text-slate-700">-</span>}
                            </td>
                        );
                    })}
                  </tr>
                );
              })}
              
              {sortedData.length === 0 && (
                  <tr>
                      <td colSpan={25} className="p-8 text-center text-slate-500 italic">
                          No stocks match the current filters.
                      </td>
                  </tr>
              )}
            </tbody>
          </table>
        </div>
        
        {/* Footer Info */}
        <div className="bg-slate-950 p-3 border-t border-slate-800 text-xs text-slate-500 flex justify-between items-center">
            <div>Showing {sortedData.length} of {data.length} stocks</div>
            {data.length > sortedData.length && <div className="text-orange-400">Filters Active</div>}
        </div>
      </div>
    </div>
  );
};
