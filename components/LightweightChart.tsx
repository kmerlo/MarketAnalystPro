
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { 
    createChart, 
    ColorType, 
    IChartApi, 
    ISeriesApi, 
    LineStyle, 
    CrosshairMode, 
    MouseEventParams,
    CandlestickSeries,
    LineSeries,
    HistogramSeries,
    LineWidth,
    SeriesMarker,
    Time
} from 'lightweight-charts';
import { StockData, IndicatorConfig, ApiSettings } from '../types';
import { RefreshCw, AlertTriangle, MousePointer2 } from 'lucide-react';

interface LightweightChartProps {
  stock: StockData;
  indicatorConfigs?: IndicatorConfig[];
  apiSettings: ApiSettings;
}

// Helper for safe JSON parsing (handles NaN)
const safeJsonParse = (text: string) => {
    const clean = text.replace(/:\s*NaN/g, ': null')
                      .replace(/:\s*Infinity/g, ': null')
                      .replace(/:\s*-Infinity/g, ': null');
    return JSON.parse(clean);
};

export const LightweightChart: React.FC<LightweightChartProps> = ({ stock, indicatorConfigs = [], apiSettings }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  
  // Keep track of chart instances and their main series for sync
  const chartRefs = useRef<{ chart: IChartApi; mainSeries: ISeriesApi<any> | null }[]>([]);
  const isSyncing = useRef(false);
  
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noData, setNoData] = useState(false);
  
  // Tooltip State - DEFAULT VISIBLE (TRUE)
  const [isTooltipEnabled, setIsTooltipEnabled] = useState(true);
  const [tooltipData, setTooltipData] = useState<{
      x: number;
      y: number;
      dateStr: string;
      ohlc?: { open: number; high: number; low: number; close: number };
      indicators: { label: string; value: string; color?: string }[];
      transactions?: { type: string; quantity: number; price: number }[];
  } | null>(null);

  // Store full dataset ref for synchronous tooltip access without re-renders
  const fullDataRef = useRef<any>(null);

  useEffect(() => {
    if (!stock.ticker) {
        setNoData(true);
        return;
    }

    let isMounted = true;

    const fetchHistory = async () => {
        setIsLoading(true);
        setError(null);
        setNoData(false);

        try {
            const apiUrl = `http://${apiSettings.ip}:${apiSettings.port}${apiSettings.path || ''}`;
            const headers: HeadersInit = { 'Content-Type': 'application/json' };
            if (apiSettings.password && apiSettings.password.trim() !== '') {
                headers['X-Auth-Token'] = apiSettings.password.trim();
            }

            // Include configs to calculate indicators on backend
            const response = await fetch(`${apiUrl}/get_historical_series`, {
                method: 'POST',
                headers: headers,
                body: JSON.stringify({ 
                    ticker: stock.ticker,
                    configs: indicatorConfigs 
                }),
            });

            if (response.status === 404) {
                if (isMounted) {
                    setNoData(true);
                    setIsLoading(false);
                }
                return;
            }

            if (!response.ok) throw new Error("Backend Error");
            
            // FIX: Use Safe Parse
            const text = await response.text();
            const data = safeJsonParse(text);
            
            if (isMounted) {
                fullDataRef.current = data;
                renderCharts(data);
                setIsLoading(false);
            }

        } catch (err: any) {
            console.error(err);
            if (isMounted) {
                setError("Failed to load historical data. Is DB updated?");
                setIsLoading(false);
            }
        }
    };

    fetchHistory();

    return () => {
        isMounted = false;
        cleanupCharts();
    };
  }, [stock.ticker, indicatorConfigs, stock.transactions, apiSettings]); 

  const cleanupCharts = () => {
      chartRefs.current.forEach(item => {
          try {
            item.chart.remove();
          } catch(e) {}
      });
      chartRefs.current = [];
      if (containerRef.current) containerRef.current.innerHTML = '';
  };

  const renderCharts = (data: any) => {
      cleanupCharts();
      if (!containerRef.current) return;

      const panelsToRender: any[] = [];
      
      // 1. MAIN PANEL (Candles, SMA, Bollinger)
      panelsToRender.push({ type: 'MAIN', height: 400, data });
      
      // 2. INDICATOR PANELS
      const indicators = data.indicators || {};
      
      indicatorConfigs.forEach(cfg => {
          if (cfg.type === 'EMPTY') return;
          
          const indData = indicators[cfg.slotId];
          if (!indData) return;

          // Overlay indicators go to main chart, Oscillators get their own panel
          if (cfg.type === 'BB') {
              panelsToRender[0].bbData = indData;
          } else {
              panelsToRender.push({ 
                  type: cfg.type, 
                  height: 150, 
                  data: indData, 
                  config: cfg 
              });
          }
      });

      // RENDER LOOP
      panelsToRender.forEach((panel, index) => {
          const div = document.createElement('div');
          div.style.width = '100%';
          div.style.height = `${panel.height}px`;
          // Tiny border between charts
          div.style.borderBottom = index < panelsToRender.length - 1 ? '1px solid #334155' : 'none';
          div.style.position = 'relative'; 
          containerRef.current!.appendChild(div);

          const chart = createChart(div, {
              layout: {
                  background: { type: ColorType.Solid, color: '#0f172a' },
                  textColor: '#94a3b8',
              },
              grid: {
                  vertLines: { color: '#1e293b' },
                  horzLines: { color: '#1e293b' },
              },
              width: containerRef.current!.clientWidth,
              height: panel.height,
              timeScale: {
                  borderColor: '#334155',
                  timeVisible: true,
                  visible: index === 0 || index === panelsToRender.length - 1, 
                  rightOffset: 5, 
                  barSpacing: 6,
                  minBarSpacing: 0.5,
                  fixLeftEdge: false,
                  fixRightEdge: false, 
                  borderVisible: false,
              },
              rightPriceScale: {
                  borderColor: '#334155',
                  visible: true,
                  minimumWidth: 80,
                  autoScale: true,
                  scaleMargins: {
                      top: 0.1,
                      bottom: 0.1,
                  },
                  borderVisible: false,
              },
              crosshair: {
                  mode: CrosshairMode.Normal,
                  vertLine: {
                      width: 1,
                      color: '#94a3b8',
                      style: LineStyle.Dashed,
                      labelVisible: index === 0 || index === panelsToRender.length - 1, 
                  },
                  horzLine: {
                      visible: true,
                      labelVisible: true,
                  }
              },
              handleScale: {
                  axisPressedMouseMove: true,
              },
              handleScroll: {
                  vertTouchDrag: false,
              }
          });

          let mainSeries: ISeriesApi<any> | null = null;

          if (panel.type === 'MAIN') {
              mainSeries = renderMainChart(chart, panel.data);
              if (panel.bbData) renderBB(chart, panel.bbData);
          } else {
              mainSeries = renderIndicatorChart(chart, panel.type, panel.data, panel.config);
          }

          chartRefs.current.push({ chart, mainSeries });
      });

      // --- SYNCHRONIZATION & TOOLTIP LOGIC ---
      const refs = chartRefs.current;
      
      // 1. INITIAL FIT & SYNC (Default to 1 Year)
      if (refs.length > 0) {
          let fromStr: string | null = null;
          let toStr: string | null = null;

          // Attempt to calculate 1 year range
          if (data.candles && data.candles.length > 0) {
              const lastCandle = data.candles[data.candles.length - 1];
              const lastTime = lastCandle.time as string;
              
              // Verify format YYYY-MM-DD
              if (typeof lastTime === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lastTime)) {
                  const date = new Date(lastTime);
                  date.setFullYear(date.getFullYear() - 1);
                  fromStr = date.toISOString().split('T')[0];
                  toStr = lastTime;
              }
          }

          refs.forEach(ref => {
              if (fromStr && toStr) {
                  try {
                    ref.chart.timeScale().setVisibleRange({ from: fromStr, to: toStr });
                  } catch (e) {
                    ref.chart.timeScale().fitContent();
                  }
              } else {
                  ref.chart.timeScale().fitContent();
              }
          });
      }

      // 2. SYNC VISIBLE RANGE
      refs.forEach(ref => {
          ref.chart.timeScale().subscribeVisibleLogicalRangeChange(range => {
              if (isSyncing.current || !range) return;
              isSyncing.current = true;
              refs.forEach(other => {
                  if (other !== ref) {
                      other.chart.timeScale().setVisibleLogicalRange(range);
                  }
              });
              isSyncing.current = false;
          });
      });

      // 3. SYNC CROSSHAIR & TOOLTIP
      refs.forEach((source, sourceIndex) => {
          source.chart.subscribeCrosshairMove((param: MouseEventParams) => {
              const time = param.time;
              const point = param.point;
              
              // Sync other charts
              refs.forEach(target => {
                  if (target !== source) {
                      if (time && point && target.mainSeries) {
                           target.chart.setCrosshairPosition(0, time, target.mainSeries);
                      } else {
                           target.chart.clearCrosshairPosition();
                      }
                  }
              });

              // Tooltip Logic
              if (!containerRef.current || !isTooltipEnabled) {
                  return; 
              }

              if (time && point) {
                  // Ensure we don't calculate position if mouse is outside bounds
                  if (point.x < 0 || point.x > containerRef.current.clientWidth || point.y < 0) {
                       setTooltipData(null);
                       return;
                  }

                  // Calculate absolute Y position relative to the main container
                  let topOffset = 0;
                  for(let i = 0; i < sourceIndex; i++) {
                      topOffset += panelsToRender[i].height; 
                  }
                  
                  // Extract Data for this time
                  const currentData = extractDataAtTime(time, data);

                  setTooltipData({
                      x: point.x,
                      y: topOffset + point.y,
                      dateStr: typeof time === 'string' ? time : '',
                      ohlc: currentData.ohlc,
                      indicators: currentData.indicators,
                      transactions: currentData.transactions
                  });
              } 
              // Note: No else here to avoid flickering, handled by onMouseLeave
          });
      });
  };

  const extractDataAtTime = (time: Time, allData: any) => {
      // Helper to find item in array with matching time
      const find = (arr: any[]) => arr?.find((item: any) => item.time === time);

      const candle = find(allData.candles);
      const ohlc = candle ? { open: candle.open, high: candle.high, low: candle.low, close: candle.close } : undefined;

      // Extract Transactions for this time
      // Assuming 'time' is YYYY-MM-DD string as per standard chart data
      const timeStr = typeof time === 'string' ? time : '';
      const transactions = stock.transactions?.filter(tx => tx.date.startsWith(timeStr)).map(tx => ({
          type: tx.type,
          quantity: tx.quantity,
          price: tx.price
      })) || [];

      const indicators: { label: string; value: string; color?: string }[] = [];
      
      // SMAs
      ['sma20', 'sma50', 'sma100', 'sma200'].forEach(key => {
          const val = find(allData[key]);
          if (val) {
              let color = '#fff';
              if (key === 'sma20') color = '#eab308';
              if (key === 'sma50') color = '#f97316';
              if (key === 'sma100') color = '#3b82f6';
              if (key === 'sma200') color = '#a855f7';
              indicators.push({ label: key.toUpperCase(), value: val.value.toFixed(2), color });
          }
      });

      // Custom Indicators
      const inds = allData.indicators || {};
      indicatorConfigs.forEach(cfg => {
          if (cfg.type === 'EMPTY') return;
          const slotData = inds[cfg.slotId];
          if (!slotData) return;
          
          if (cfg.type === 'BB') {
             const u = find(slotData.upper);
             const l = find(slotData.lower);
             if (u) indicators.push({ label: 'BB Upper', value: u.value.toFixed(2), color: '#3b82f6' });
             if (l) indicators.push({ label: 'BB Lower', value: l.value.toFixed(2), color: '#3b82f6' });
          } else if (cfg.type === 'MACD') {
             const m = find(slotData.main);
             const s = find(slotData.signal);
             const h = find(slotData.hist);
             if (m) indicators.push({ label: 'MACD', value: m.value.toFixed(2), color: '#3b82f6' });
             if (s) indicators.push({ label: 'Sig', value: s.value.toFixed(2), color: '#f97316' });
             if (h) indicators.push({ label: 'Hist', value: h.value.toFixed(2), color: h.value >= 0 ? '#10b981' : '#f43f5e' });
          } else if (cfg.type === 'STOCH') {
              const k = find(slotData.main);
              const d = find(slotData.signal);
              if (k) indicators.push({ label: '%K', value: k.value.toFixed(2), color: '#3b82f6' });
              if (d) indicators.push({ label: '%D', value: d.value.toFixed(2), color: '#f97316' });
          } else {
              // Generic (RSI, ROC, ATR, CCI)
              const val = find(slotData.main);
              if (val) indicators.push({ label: cfg.type, value: val.value.toFixed(2), color: '#f472b6' });
          }
      });

      return { ohlc, indicators, transactions };
  };

  const renderMainChart = (chart: IChartApi, data: any) => {
      // Candles
      const candleSeries = chart.addSeries(CandlestickSeries, {
          upColor: '#10b981', downColor: '#f43f5e', borderVisible: false, wickUpColor: '#10b981', wickDownColor: '#f43f5e',
      });
      if (data.candles) candleSeries.setData(data.candles);

      // SMAs
      const smaColors = { 200: '#a855f7', 100: '#3b82f6', 50: '#f97316', 20: '#eab308' };
      [200, 100, 50, 20].forEach(per => {
         const k = `sma${per}`;
         if (data[k] && data[k].length > 0) {
             const line = chart.addSeries(LineSeries, { 
                 color: (smaColors as any)[per], 
                 lineWidth: 2, 
                 title: `SMA${per}`,
                 priceLineVisible: false,
                 lastValueVisible: false,
                 crosshairMarkerVisible: false 
             });
             line.setData(data[k]);
         }
      });

      // Trigger Line
      if (stock.tacticalTrigger) {
          const priceLine = {
             price: stock.tacticalTrigger, 
             color: '#3b82f6', 
             lineWidth: 2 as LineWidth, 
             lineStyle: LineStyle.Dashed, 
             axisLabelVisible: true, 
             title: 'TRIGGER',
          };
          candleSeries.createPriceLine(priceLine);
      }

      // Transactions Markers on Chart
      if (stock.transactions && stock.transactions.length > 0) {
          const markers: SeriesMarker<Time>[] = [];
          stock.transactions.forEach(tx => {
              const dateStr = tx.date.split('T')[0];
              markers.push({
                  time: dateStr as Time,
                  position: tx.type === 'BUY' ? 'belowBar' : 'aboveBar',
                  color: tx.type === 'BUY' ? '#10b981' : '#f43f5e',
                  shape: tx.type === 'BUY' ? 'arrowUp' : 'arrowDown',
                  text: `${tx.type} ${tx.quantity}`
              });
          });
          // Markers must be sorted by time
          markers.sort((a,b) => new Date(a.time as string).getTime() - new Date(b.time as string).getTime());
          
          try {
             (candleSeries as any).setMarkers(markers);
          } catch(e) {
             console.error("Error setting markers", e);
          }
      }
      
      return candleSeries;
  };

  const renderBB = (chart: IChartApi, data: any) => {
      if (data.upper) {
          const u = chart.addSeries(LineSeries, { color: 'rgba(59, 130, 246, 0.5)', lineWidth: 1, title: 'BB Upper', priceLineVisible: false, lastValueVisible: false });
          u.setData(data.upper);
      }
      if (data.lower) {
          const l = chart.addSeries(LineSeries, { color: 'rgba(59, 130, 246, 0.5)', lineWidth: 1, title: 'BB Lower', priceLineVisible: false, lastValueVisible: false });
          l.setData(data.lower);
      }
  };

  const renderIndicatorChart = (chart: IChartApi, type: string, data: any, config: IndicatorConfig) => {
      let mainSeries: ISeriesApi<any> | null = null;
      
      if (type === 'RSI') {
          const line = chart.addSeries(LineSeries, { color: '#f472b6', lineWidth: 2, title: `RSI(${config.params.period})` });
          if (data.main) line.setData(data.main);
          line.createPriceLine({ price: 70, color: '#f43f5e', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          line.createPriceLine({ price: 30, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          mainSeries = line;
      } 
      else if (type === 'MACD') {
           const hist = chart.addSeries(HistogramSeries, { color: '#26a69a', title: 'Hist' });
           if (data.hist) {
               const colorData = data.hist.map((d: any) => ({
                   ...d,
                   color: d.value >= 0 ? '#10b981' : '#f43f5e'
               }));
               hist.setData(colorData);
           }
           const macd = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 1, title: 'MACD' });
           if (data.main) macd.setData(data.main);
           const sig = chart.addSeries(LineSeries, { color: '#f97316', lineWidth: 1, title: 'Signal' });
           if (data.signal) sig.setData(data.signal);
           mainSeries = macd;
      }
      else if (type === 'STOCH') {
           const k = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 2, title: '%K' });
           if (data.main) k.setData(data.main);
           const d = chart.addSeries(LineSeries, { color: '#f97316', lineWidth: 1, title: '%D' });
           if (data.signal) d.setData(data.signal);
           k.createPriceLine({ price: 80, color: '#f43f5e', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
           k.createPriceLine({ price: 20, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
           mainSeries = k;
      }
      else if (type === 'ATR') {
           const line = chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, title: `ATR` });
           if (data.main) line.setData(data.main);
           mainSeries = line;
      }
      else if (type === 'CCI') {
           const line = chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 2, title: `CCI` });
           if (data.main) line.setData(data.main);
           line.createPriceLine({ price: 100, color: '#f43f5e', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
           line.createPriceLine({ price: -100, color: '#10b981', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
           mainSeries = line;
      }
      else {
           // Fallback (ROC, DMI, etc)
           const line = chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 2, title: type });
           if (data.main) line.setData(data.main);
           mainSeries = line;
      }
      
      return mainSeries;
  };

  useEffect(() => {
     const handleResize = () => {
         if (containerRef.current && chartRefs.current.length > 0) {
             const w = containerRef.current.clientWidth;
             chartRefs.current.forEach(ref => ref.chart.applyOptions({ width: w }));
         }
     };
     window.addEventListener('resize', handleResize);
     return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className="bg-slate-900 rounded-xl border border-slate-800 p-4 shadow-sm relative overflow-visible">
       <div className="flex justify-between items-center mb-4">
           <h3 className="text-white font-bold flex items-center gap-2">
               Historical Analysis (DB)
               {stock.ticker && <span className="text-xs bg-slate-800 px-2 py-1 rounded text-slate-400 font-mono">{stock.ticker}</span>}
           </h3>
           
           <div className="flex items-center gap-2">
               {/* TOGGLE TOOLTIP BUTTON */}
               <button 
                  onClick={() => {
                      setIsTooltipEnabled(!isTooltipEnabled);
                      // If disabling, clear immediately
                      if (isTooltipEnabled) setTooltipData(null); 
                  }}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-2 transition-colors ${
                      isTooltipEnabled 
                        ? 'bg-blue-600 border-blue-500 text-white' 
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white hover:border-slate-600'
                  }`}
                  title={isTooltipEnabled ? "Hide Tooltip" : "Show Tooltip"}
               >
                   <MousePointer2 className="w-3 h-3" />
                   {isTooltipEnabled ? 'Hide Info' : 'Show Info'}
               </button>
           </div>
       </div>

       {/* Wrapper for Chart + Tooltip. OnMouseLeave clears tooltip. */}
       <div className="relative" onMouseLeave={() => setTooltipData(null)}>
           {isLoading && (
               <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 z-20 h-[400px]">
                   <RefreshCw className="w-8 h-8 text-blue-500 animate-spin mb-2" />
                   <p className="text-slate-400">Loading Historical Data...</p>
               </div>
           )}
           
           {error && (
               <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 z-20 h-[400px]">
                   <AlertTriangle className="w-8 h-8 text-red-500 mb-2" />
                   <p className="text-red-400 font-bold">Error Loading Chart</p>
                   <p className="text-slate-500 text-sm mt-1">{error}</p>
               </div>
           )}
           
           {noData && !isLoading && !error && (
               <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/80 z-20 h-[400px]">
                   <p className="text-slate-400 font-bold mb-2">No Historical Data Available</p>
                   <p className="text-slate-600 text-sm text-center max-w-xs">
                       Please run "Update DB" from the dashboard to download history for this ticker.
                   </p>
               </div>
           )}

           <div ref={containerRef} className="w-full cursor-crosshair"></div>
           
           {/* FLOATING TOOLTIP */}
           {isTooltipEnabled && tooltipData && (
               <div 
                  className="absolute z-[999] bg-slate-950/95 border border-slate-700 p-3 rounded-lg shadow-xl pointer-events-none text-xs w-48 backdrop-blur-sm"
                  style={{ 
                      left: tooltipData.x + 10, 
                      top: tooltipData.y + 10,
                      transform: tooltipData.x > (containerRef.current?.clientWidth || 800) - 200 ? 'translateX(-110%)' : 'none'
                  }}
               >
                   <div className="text-slate-400 border-b border-slate-800 pb-1 mb-2 font-mono">{tooltipData.dateStr}</div>
                   
                   {/* TRANSACTION DETAILS IN TOOLTIP */}
                   {tooltipData.transactions && tooltipData.transactions.length > 0 && (
                       <div className="space-y-1 border-b border-slate-800 pb-2 mb-2">
                           <div className="text-[10px] text-slate-500 uppercase font-bold">Transaction</div>
                           {tooltipData.transactions.map((tx, idx) => (
                               <div key={idx} className="flex justify-between items-center">
                                   <span className={`font-bold ${tx.type === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}`}>
                                       {tx.type}
                                   </span>
                                   <span className="text-white font-mono">
                                       {tx.quantity} @ {tx.price.toFixed(2)}
                                   </span>
                               </div>
                           ))}
                       </div>
                   )}

                   {tooltipData.ohlc && (
                       <div className="grid grid-cols-2 gap-x-2 gap-y-1 mb-2">
                           <div className="flex justify-between"><span className="text-slate-500 font-bold">O</span> <span className="text-white font-mono">{tooltipData.ohlc.open.toFixed(2)}</span></div>
                           <div className="flex justify-between"><span className="text-slate-500 font-bold">H</span> <span className="text-white font-mono">{tooltipData.ohlc.high.toFixed(2)}</span></div>
                           <div className="flex justify-between"><span className="text-slate-500 font-bold">L</span> <span className="text-white font-mono">{tooltipData.ohlc.low.toFixed(2)}</span></div>
                           <div className="flex justify-between"><span className="text-slate-500 font-bold">C</span> <span className="text-white font-mono">{tooltipData.ohlc.close.toFixed(2)}</span></div>
                       </div>
                   )}
                   
                   {tooltipData.indicators.length > 0 && (
                       <div className="space-y-1 border-t border-slate-800 pt-2">
                           {tooltipData.indicators.map((ind, idx) => (
                               <div key={idx} className="flex justify-between items-center">
                                   <span className="text-slate-500 font-bold" style={{ color: ind.color }}>{ind.label}</span>
                                   <span className="text-white font-mono">{ind.value}</span>
                               </div>
                           ))}
                       </div>
                   )}
               </div>
           )}
       </div>
    </div>
  );
};
