
import React, { useState } from 'react';
import { StockData, IndicatorConfig, ApiSettings } from '../types';
import { Settings, RefreshCw, Zap, ArrowLeft, LineChart, Microscope, Clock, Activity, BarChart2, ChevronUp, ChevronDown } from 'lucide-react';
import { LightweightChart } from './LightweightChart';
import { TradingViewWidget } from './TradingViewWidget';

interface StockDetailViewProps {
  stock: StockData;
  allStocks: StockData[];
  onSelectStock: (id: string) => void;
  mainConfigs: IndicatorConfig[];
  detailConfigs: IndicatorConfig[];
  onConfigureDetailIndicator: (slotId: number) => void;
  onCalcRoc: (tickers: string[]) => void;
  onCalcDetailCustom: (tickers: string[], slotId?: number) => void;
  onShowChart: (symbol: string) => void;
  lastLiveUpdate?: Date | null;
  apiSettings: ApiSettings;
}

const ROC_SLOTS = [
    { id: 20, period: 200 },
    { id: 21, period: 100 },
    { id: 22, period: 50 },
    { id: 23, period: 20 },
    { id: 24, period: 5 },
];

export const StockDetailView: React.FC<StockDetailViewProps> = ({
    stock, allStocks, onSelectStock,
    mainConfigs, detailConfigs, onConfigureDetailIndicator,
    onCalcRoc, onCalcDetailCustom, onShowChart,
    lastLiveUpdate, apiSettings
}) => {
    
    const [chartMode, setChartMode] = useState<'local' | 'tv'>('local');

    // Section collapse states
    const [isHeaderCollapsed, setIsHeaderCollapsed] = useState(false);
    const [isRocCollapsed, setIsRocCollapsed] = useState(false);
    const [isMainIndCollapsed, setIsMainIndCollapsed] = useState(false);
    const [isCustomIndCollapsed, setIsCustomIndCollapsed] = useState(false);

    const detailConfigsRow1 = detailConfigs.filter(c => c.slotId >= 5 && c.slotId <= 9);
    const detailConfigsRow2 = detailConfigs.filter(c => c.slotId >= 10 && c.slotId <= 14);

    const renderIndicatorCell = (data: { value: number | null, delta: number } | null | undefined, type: string) => {
        if (!data || data.value === null || data.value === undefined) return <span className="text-slate-600">-</span>;
        
        const val = data.value;
        const delta = data.delta;

        let colorClass = "text-slate-300";
        if (type === 'RSI' || type === 'STOCH' || type === 'CCI') {
             if (val >= 70) colorClass = "text-rose-400 font-bold";
             else if (val <= 30) colorClass = "text-emerald-400 font-bold";
        } else if (type === 'MACD' || type === 'ROC') {
             colorClass = val >= 0 ? "text-emerald-400" : "text-rose-400";
        } else if (type === 'BB') { 
             if (val > 1) colorClass = "text-rose-400 font-bold";
             else if (val < 0) colorClass = "text-emerald-400 font-bold";
        }

        return (
            <div className="flex flex-col items-end">
                <span className={`font-mono ${colorClass}`}>{val.toFixed(2)}</span>
                {delta !== 0 && (
                    <span className={`text-[9px] font-mono ${delta > 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                        {delta > 0 ? '▲' : '▼'}{Math.abs(delta).toFixed(1)}%
                    </span>
                )}
            </div>
        );
    };

    const getIndicatorLabel = (cfg: IndicatorConfig) => {
      if (cfg.type === 'EMPTY') return `Slot ${cfg.slotId}`;
      let p = '';
      if (cfg.type === 'RSI' || cfg.type === 'CCI' || cfg.type === 'ROC' || cfg.type === 'ATR' || cfg.type === 'DMI') p = String(cfg.params.period);
      if (cfg.type === 'BB') p = `${cfg.params.period},${cfg.params.std}`;
      if (cfg.type === 'MACD') p = `${cfg.params.fast},${cfg.params.slow},${cfg.params.signal}`;
      if (cfg.type === 'STOCH') p = `${cfg.params.k},${cfg.params.d}`;
      return `${cfg.type}(${p})`;
    };

    const renderCustomRow = (configs: IndicatorConfig[]) => (
        <table className="w-full text-sm text-left">
            <thead className="text-xs text-slate-500 uppercase bg-slate-950">
                <tr>
                    {configs.map(cfg => (
                        <th key={cfg.slotId} className="px-4 py-3 text-right min-w-[120px]">
                            <div className="flex flex-col gap-1 items-end w-full">
                                    <button onClick={() => onConfigureDetailIndicator(cfg.slotId)} className="flex items-center justify-end gap-1 w-full hover:text-blue-400" title="Configure Indicator">{getIndicatorLabel(cfg)} <Settings className="w-3 h-3" /></button>
                                    {cfg.type !== 'EMPTY' && (<button onClick={() => stock.ticker && onCalcDetailCustom([stock.ticker.toUpperCase()], cfg.slotId)} className="text-[10px] flex items-center gap-1 text-teal-500 hover:text-teal-300 bg-teal-900/20 px-1.5 py-0.5 rounded border border-teal-900/50 transition-colors" title="Calc This"><RefreshCw className="w-3 h-3" /> Calc</button>)}
                                </div>
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
                    <tr className="bg-slate-900">
                        {configs.map(cfg => (<td key={cfg.slotId} className="px-4 py-6 text-right border-l border-slate-800/50">{renderIndicatorCell(stock.indicators?.[cfg.slotId], cfg.type)}</td>))}
                    </tr>
            </tbody>
        </table>
    );

    return (
        <div className="space-y-6 animate-fade-in">
            {/* RICH HEADER CARD */}
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-xl shadow-lg border border-slate-700 relative overflow-hidden transition-all">
                 <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500/5 rounded-full blur-3xl -mr-16 -mt-16 pointer-events-none"></div>

                 <div className="relative z-10 flex flex-col">
                    <div 
                      className="p-4 border-b border-slate-700/50 flex justify-between items-center cursor-pointer"
                      onClick={() => setIsHeaderCollapsed(!isHeaderCollapsed)}
                    >
                      <div className="flex items-center gap-3">
                          <div className="bg-blue-600/20 p-1.5 rounded-lg border border-blue-500/30">
                              <h2 className="text-lg font-bold text-blue-400 font-mono">{stock.ticker || stock.title}</h2>
                          </div>
                          <h3 className="text-lg font-bold text-white">{stock.title}</h3>
                      </div>
                      <button className="p-1.5 bg-slate-800/50 hover:bg-slate-700 rounded-lg text-slate-400">
                          {isHeaderCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                      </button>
                    </div>

                    {!isHeaderCollapsed && (
                      <div className="p-6 flex flex-col gap-6 animate-fade-in">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div>
                                <p className="text-xs text-slate-400">Data Report: {stock.date}</p>
                            </div>

                            <div className="flex items-center gap-3 w-full md:w-auto">
                                <button onClick={() => onShowChart(stock.ticker || stock.title)} className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-lg flex items-center gap-2 transition-colors border border-slate-700 text-xs font-bold">
                                    <LineChart className="w-3.5 h-3.5" /> Full Chart
                                </button>
                                <select 
                                    className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white outline-none focus:border-blue-500 text-sm max-w-[180px]" 
                                    value={stock.id} 
                                    onChange={(e) => onSelectStock(e.target.value)}
                                >
                                    {allStocks.map(s => (<option key={s.id} value={s.id}>{s.ticker || s.title}</option>))}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                            <div className="space-y-1">
                                <p className="text-slate-500 text-xs uppercase font-semibold">Last Price</p>
                                <div className="flex items-baseline gap-2">
                                    <span className="text-2xl font-bold text-white font-mono">{(stock.lastPrice || 0).toFixed(3)}</span>
                                    <span className={`text-sm font-bold px-1.5 rounded ${stock.ytd >= 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                                        {stock.ytd >= 0 ? '+' : ''}{stock.ytd.toFixed(2)}% YTD
                                    </span>
                                </div>
                                {stock.livePrice && (
                                    <div className="flex items-center gap-2 text-sm mt-1">
                                        <span className="text-blue-400 font-mono font-bold text-lg">{(stock.livePrice || 0).toFixed(3)}</span>
                                        <span className="text-slate-500 text-[10px] uppercase font-bold">Live</span>
                                        {stock.liveChangePct !== undefined && (
                                            <span className={`text-xs ${stock.liveChangePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                                ({stock.liveChangePct > 0 ? '+' : ''}{stock.liveChangePct.toFixed(2)}%)
                                            </span>
                                        )}
                                        {lastLiveUpdate && (
                                            <span className="text-[10px] text-slate-500 ml-auto bg-slate-950/50 px-1 py-0.5 rounded border border-slate-700 flex items-center gap-1">
                                                <Clock className="w-2.5 h-2.5" /> {lastLiveUpdate.toLocaleTimeString()}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-1 text-right lg:text-left">
                                <p className="text-slate-500 text-xs uppercase font-semibold">Trend Tattico</p>
                                <div className="flex flex-col">
                                    <span className="text-white font-medium">{stock.tacticalPosition}</span>
                                    <span className="text-slate-300 text-sm">{stock.tacticalAction}</span>
                                </div>
                                <div className="flex flex-col mt-1 gap-0.5">
                                    {stock.tacticalTrigger && (
                                        <div className="text-xs text-slate-400">
                                            Trigger: <span className="font-mono text-slate-200">{(stock.tacticalTrigger || 0).toFixed(3)}</span>
                                        </div>
                                    )}
                                    {stock.triggerDistance !== null && (
                                        <div className={`text-xs font-bold ${stock.triggerDistance > 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                            Dist: {stock.triggerDistance > 0 ? '+' : ''}{stock.triggerDistance.toFixed(2)}%
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="space-y-1 text-right">
                                <p className="text-slate-500 text-xs uppercase font-semibold">Ratings</p>
                                <div className="flex flex-col items-end gap-1">
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] text-slate-400 uppercase">Up</span>
                                        {stock.ratingUp > 0 ? (
                                            <div className="flex gap-0.5">
                                                {[...Array(stock.ratingUp)].map((_, i) => <div key={i} className="w-2 h-2 rounded-sm bg-emerald-500"></div>)}
                                            </div>
                                        ) : <span className="text-slate-600 text-xs">-</span>}
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-[10px] text-slate-400 uppercase">Down</span>
                                        {stock.ratingDown > 0 ? (
                                            <div className="flex gap-0.5">
                                                {[...Array(stock.ratingDown)].map((_, i) => <div key={i} className="w-2 h-2 rounded-sm bg-rose-500"></div>)}
                                            </div>
                                        ) : <span className="text-slate-600 text-xs">-</span>}
                                    </div>
                                    <div className="mt-1 text-xs text-slate-400">
                                        W/L: <span className="text-slate-200 font-mono">{stock.winRatio}/{stock.lossRatio}</span>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-1 text-right">
                                <p className="text-slate-500 text-xs uppercase font-semibold">Operational</p>
                                <div className="text-white font-medium text-sm lg:text-base">{stock.operationalTrend || '-'}</div>
                                <div className="text-slate-400 text-xs italic">{stock.forecaster}</div>
                                {stock.tag && <div className="mt-2 inline-block bg-slate-800 text-slate-300 text-[10px] px-2 py-0.5 rounded border border-slate-700">{stock.tag}</div>}
                            </div>
                        </div>
                      </div>
                    )}
                 </div>
            </div>
            
            <div className="flex items-center justify-between">
                <div className="flex bg-slate-900 p-1 rounded-lg border border-slate-700">
                    <button onClick={() => setChartMode('local')} className={`px-4 py-1.5 rounded-md text-xs font-bold flex items-center gap-2 transition-all ${chartMode === 'local' ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-white'}`}><Activity className="w-3 h-3" /> Internal Analysis</button>
                    <button onClick={() => setChartMode('tv')} className={`px-4 py-1.5 rounded-md text-xs font-bold flex items-center gap-2 transition-all ${chartMode === 'tv' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}><BarChart2 className="w-3 h-3" /> Live Market (TV)</button>
                </div>
            </div>

            {chartMode === 'local' ? (
                <LightweightChart stock={stock} indicatorConfigs={mainConfigs} apiSettings={apiSettings} />
            ) : (
                <div className="h-[500px] w-full bg-slate-900 rounded-xl border border-slate-800 overflow-hidden shadow-lg">
                    {stock.ticker ? (
                        <TradingViewWidget 
                            symbol={stock.ticker} 
                            containerIdPrefix="detail_view_chart"
                            height={500}
                            autosize={false}
                        />
                    ) : (
                        <div className="flex items-center justify-center h-full text-slate-500 flex-col gap-2">
                            <BarChart2 className="w-8 h-8 opacity-50" />
                            <p>No Ticker available for live chart.</p>
                        </div>
                    )}
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden flex flex-col">
                    <div 
                      className="p-4 border-b border-slate-800 bg-slate-950/50 flex justify-between items-center cursor-pointer select-none"
                      onClick={() => setIsRocCollapsed(!isRocCollapsed)}
                    >
                        <h3 className="font-bold text-white flex items-center gap-2"><Zap className="w-4 h-4 text-amber-500" /> ROC Analysis</h3>
                        <div className="flex items-center gap-2">
                            <button onClick={(e) => { e.stopPropagation(); stock.ticker && onCalcRoc([stock.ticker.toUpperCase()]); }} className="text-xs flex items-center gap-1 bg-amber-900/20 text-amber-400 px-2 py-1 rounded border border-amber-500/30 hover:bg-amber-900/40"><RefreshCw className="w-3 h-3" /> Recalc</button>
                            <button className="text-slate-500 hover:text-white ml-2">
                                {isRocCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                            </button>
                        </div>
                    </div>
                    {!isRocCollapsed && (
                      <div className="p-0 overflow-x-auto animate-fade-in">
                          <table className="w-full text-sm text-left">
                              <thead className="text-xs text-slate-500 uppercase bg-slate-950">
                                  <tr>{ROC_SLOTS.map(roc => (<th key={roc.id} className="px-4 py-3 text-right">ROC ({roc.period})</th>))}</tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800">
                                  <tr className="bg-slate-900">{ROC_SLOTS.map(roc => (<td key={roc.id} className="px-4 py-4 text-right">{renderIndicatorCell(stock.indicators?.[roc.id], 'ROC')}</td>))}</tr>
                              </tbody>
                          </table>
                      </div>
                    )}
                </div>

                <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden flex flex-col">
                    <div 
                      className="p-4 border-b border-slate-800 bg-slate-950/50 flex justify-between items-center cursor-pointer select-none"
                      onClick={() => setIsMainIndCollapsed(!isMainIndCollapsed)}
                    >
                        <h3 className="font-bold text-white flex items-center gap-2"><Settings className="w-4 h-4 text-blue-500" /> Main Indicators</h3>
                        <button className="text-slate-500 hover:text-white">
                            {isMainIndCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                        </button>
                    </div>
                    {!isMainIndCollapsed && (
                      <div className="p-0 overflow-x-auto animate-fade-in">
                          <table className="w-full text-sm text-left">
                              <thead className="text-xs text-slate-500 uppercase bg-slate-950">
                                  <tr>
                                      <th className="px-2 py-3 text-right text-purple-500">SMA200</th>
                                      <th className="px-2 py-3 text-right text-blue-500">SMA100</th>
                                      <th className="px-2 py-3 text-right text-orange-500">SMA50</th>
                                      <th className="px-2 py-3 text-right text-yellow-500">SMA20</th>
                                      {mainConfigs.map(cfg => (<th key={cfg.slotId} className="px-2 py-3 text-right text-slate-400">{getIndicatorLabel(cfg)}</th>))}
                                  </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800">
                                  <tr className="bg-slate-900">
                                       <td className="px-2 py-4 text-right font-mono text-purple-300">{stock.sma200?.toFixed(2) || '-'}</td>
                                       <td className="px-2 py-4 text-right font-mono text-blue-300">{stock.sma100?.toFixed(2) || '-'}</td>
                                       <td className="px-2 py-4 text-right font-mono text-orange-300">{stock.sma50?.toFixed(2) || '-'}</td>
                                       <td className="px-2 py-4 text-right font-mono text-yellow-300">{stock.sma20?.toFixed(2) || '-'}</td>
                                       {mainConfigs.map(cfg => (<td key={cfg.slotId} className="px-2 py-4 text-right">{renderIndicatorCell(stock.indicators?.[cfg.slotId], cfg.type)}</td>))}
                                  </tr>
                              </tbody>
                          </table>
                      </div>
                    )}
                </div>
            </div>

            <div className="bg-slate-900 rounded-xl border border-slate-800 overflow-hidden flex flex-col">
                <div 
                  className="p-4 border-b border-slate-800 bg-slate-950/50 flex justify-between items-center cursor-pointer select-none"
                  onClick={() => setIsCustomIndCollapsed(!isCustomIndCollapsed)}
                >
                    <h3 className="font-bold text-white flex items-center gap-2"><Microscope className="w-4 h-4 text-teal-500" /> Custom Detail Indicators</h3>
                    <div className="flex items-center gap-2">
                        <button onClick={(e) => { e.stopPropagation(); stock.ticker && onCalcDetailCustom([stock.ticker.toUpperCase()]); }} className="text-xs flex items-center gap-1 bg-teal-900/20 text-teal-400 px-3 py-1.5 rounded border border-teal-500/30 hover:bg-teal-900/40"><Zap className="w-3 h-3" /> Calc All Custom</button>
                        <button className="text-slate-500 hover:text-white ml-2">
                            {isCustomIndCollapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                        </button>
                    </div>
                </div>
                {!isCustomIndCollapsed && (
                  <div className="p-0 overflow-x-auto flex flex-col animate-fade-in">
                      {renderCustomRow(detailConfigsRow1)}
                      <div className="h-1 bg-slate-800 w-full"></div>
                      {renderCustomRow(detailConfigsRow2)}
                  </div>
                )}
            </div>
        </div>
    );
};
