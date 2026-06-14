
import React, { useEffect, useState } from 'react';
import { ApiSettings, SignalPerformanceResult, BacktestTrade } from '../types';
import { X, TrendingUp, TrendingDown, Target, History, AlertTriangle, Loader2, Download, Calendar } from 'lucide-react';
import { downloadCSV } from '../utils/exporter';

interface SignalPerformanceModalProps {
    ticker: string;
    apiSettings: ApiSettings;
    initialUseCloseLogic: boolean;
    onClose: () => void;
}

export const SignalPerformanceModal: React.FC<SignalPerformanceModalProps> = ({ ticker, apiSettings, initialUseCloseLogic, onClose }) => {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<SignalPerformanceResult | null>(null);
    
    // Toggle state initialized with prop
    const [useCloseLogic, setUseCloseLogic] = useState(initialUseCloseLogic);

    useEffect(() => {
        const fetchPerformance = async () => {
            setLoading(true);
            setError(null);
            setResult(null); // Clear previous result while loading
            
            const apiUrl = `http://${apiSettings.ip}:${apiSettings.port}${apiSettings.path || ''}`;
            const headers: HeadersInit = { 'Content-Type': 'application/json' };
            if (apiSettings.password && apiSettings.password.trim() !== '') {
                headers['X-Auth-Token'] = apiSettings.password.trim();
            }

            try {
                const response = await fetch(`${apiUrl}/calculate_signal_performance`, {
                    method: 'POST',
                    headers: headers,
                    body: JSON.stringify({ 
                        ticker: ticker,
                        use_close_logic: useCloseLogic 
                    })
                });

                let data;
                const contentType = response.headers.get("content-type");
                if (contentType && contentType.indexOf("application/json") !== -1) {
                    data = await response.json();
                }

                if (!response.ok) {
                    throw new Error(data?.error || `Server Error: ${response.status} ${response.statusText}`);
                }

                if (data.error) {
                    throw new Error(data.error);
                }

                setResult(data);
            } catch (err: any) {
                console.error("Backtest Error:", err);
                setError(err.message || "Failed to calculate performance.");
            } finally {
                setLoading(false);
            }
        };

        if (ticker) {
            fetchPerformance();
        }
    }, [ticker, apiSettings, useCloseLogic]);

    const handleExport = () => {
        if (!result || result.trades.length === 0) return;
        
        const exportData = result.trades.map(t => ({
            Ticker: ticker,
            'Entry Date': t.entryDate,
            'Entry Price': t.entryPrice,
            'Exit Date': t.exitDate,
            'Exit Price': t.exitPrice,
            'Type': t.type,
            'Result %': t.resultPct.toFixed(2),
            'Reason': t.exitReason
        }));

        const headers = Object.keys(exportData[0]).join(',');
        const rows = exportData.map(row => Object.values(row).join(','));
        const csvContent = [headers, ...rows].join('\n');
        
        downloadCSV(csvContent, `${ticker}_backtest_${useCloseLogic ? 'CLOSE' : 'INTRADAY'}.csv`);
    };

    const renderTradeRow = (trade: BacktestTrade, index: number) => {
        const isWin = trade.resultPct >= 0;
        const isOpen = trade.exitReason === 'Open (Run-to-End)';
        
        return (
            <tr key={index} className={`hover:bg-slate-800/50 border-b border-slate-800/50 last:border-0 ${isOpen ? 'bg-blue-900/10' : ''}`}>
                <td className="px-4 py-3 text-white font-mono text-xs">{trade.entryDate}</td>
                <td className="px-4 py-3 text-white font-mono text-xs">{trade.exitDate}</td>
                <td className="px-4 py-3">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${trade.type === 'Long' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>
                        {trade.type}
                    </span>
                </td>
                <td className="px-4 py-3 text-right text-slate-300 font-mono text-xs">{trade.entryPrice.toFixed(3)}</td>
                <td className="px-4 py-3 text-right text-slate-300 font-mono text-xs">{trade.exitPrice.toFixed(3)}</td>
                <td className="px-4 py-3 text-right">
                    <span className={`font-mono text-xs font-bold ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {isWin ? '+' : ''}{trade.resultPct.toFixed(2)}%
                    </span>
                </td>
                <td className="px-4 py-3 text-slate-500 text-xs italic text-right">
                    {isOpen ? <span className="text-blue-400 font-bold not-italic">Running</span> : trade.exitReason}
                </td>
            </tr>
        );
    };

    return (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in" onClick={onClose}>
            <div className="bg-slate-900 rounded-xl shadow-2xl w-full max-w-5xl overflow-hidden border border-slate-700 flex flex-col max-h-[90vh]" onClick={e => e.stopPropagation()}>
                
                {/* Header */}
                <div className="p-5 border-b border-slate-800 bg-slate-950 flex justify-between items-center flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                        <div className="bg-purple-900/20 p-2 rounded-lg border border-purple-500/30">
                            <History className="w-5 h-5 text-purple-400" />
                        </div>
                        <div>
                            <h2 className="text-xl font-bold text-white">Signal Performance</h2>
                            <p className="text-xs text-slate-400">Simulation based on historical signals for <span className="text-purple-300 font-mono font-bold">{ticker}</span></p>
                        </div>
                    </div>

                    <div className="flex items-center gap-4">
                        {/* MODE TOGGLE */}
                        <div className="flex bg-slate-900 rounded-lg p-1 border border-slate-800">
                             <button 
                                 onClick={() => setUseCloseLogic(false)}
                                 className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${!useCloseLogic ? 'bg-blue-600 text-white shadow' : 'text-slate-500 hover:text-white'}`}
                             >
                                 Intraday (H/L)
                             </button>
                             <button 
                                 onClick={() => setUseCloseLogic(true)}
                                 className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${useCloseLogic ? 'bg-purple-600 text-white shadow' : 'text-slate-500 hover:text-white'}`}
                             >
                                 Close Only (EOD)
                             </button>
                        </div>

                        <div className="w-px h-6 bg-slate-800 hidden sm:block"></div>

                        <div className="flex items-center gap-2">
                             {result && result.trades.length > 0 && (
                                <button onClick={handleExport} className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg flex items-center gap-2 text-xs font-bold transition-colors">
                                    <Download className="w-4 h-4" /> Export
                                </button>
                             )}
                            <button onClick={onClose} className="p-2 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex-1 overflow-auto p-6">
                    {loading ? (
                        <div className="flex flex-col items-center justify-center h-64">
                            <Loader2 className="w-8 h-8 text-blue-500 animate-spin mb-4" />
                            <p className="text-slate-400 animate-pulse">Running Backtest Simulation...</p>
                            <div className="text-xs text-slate-500 mt-2 bg-slate-900 px-3 py-1 rounded-full border border-slate-800">
                                Mode: <span className="text-blue-400 font-bold">{useCloseLogic ? 'Close Price (EOD)' : 'Intraday High/Low'}</span>
                            </div>
                        </div>
                    ) : error ? (
                        <div className="flex flex-col items-center justify-center h-64 bg-rose-900/10 rounded-xl border border-rose-900/30">
                            <AlertTriangle className="w-8 h-8 text-rose-500 mb-4" />
                            <p className="text-rose-400 font-bold mb-2">Analysis Failed</p>
                            <p className="text-slate-400 text-sm max-w-md text-center">{error}</p>
                        </div>
                    ) : result ? (
                        <div className="space-y-6">
                            {/* KPI CARDS */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Total P&L</p>
                                    <div className={`text-2xl font-bold font-mono ${result.totalPnL >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {result.totalPnL >= 0 ? '+' : ''}{result.totalPnL.toFixed(2)}%
                                    </div>
                                </div>
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Win Rate</p>
                                    <div className="flex items-baseline gap-2">
                                        <span className="text-2xl font-bold text-white font-mono">{result.winRate.toFixed(1)}%</span>
                                        <span className="text-xs text-slate-500">({result.winningTrades}/{result.totalTrades})</span>
                                    </div>
                                </div>
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Avg Trade</p>
                                    <div className={`text-2xl font-bold font-mono ${result.avgTradePct >= 0 ? 'text-blue-400' : 'text-orange-400'}`}>
                                        {result.avgTradePct >= 0 ? '+' : ''}{result.avgTradePct.toFixed(2)}%
                                    </div>
                                </div>
                                <div className="bg-slate-950 p-4 rounded-xl border border-slate-800">
                                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Total Trades</p>
                                    <div className="text-2xl font-bold text-white font-mono">
                                        {result.totalTrades}
                                    </div>
                                </div>
                            </div>

                            {/* TRADES TABLE */}
                            <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
                                <div className="p-3 bg-slate-900 border-b border-slate-800 flex justify-between items-center">
                                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                                        <Target className="w-4 h-4 text-slate-400" /> Trade Log
                                    </h3>
                                    <div className="text-[10px] text-slate-500 font-mono bg-slate-800 px-2 py-0.5 rounded">
                                        {useCloseLogic ? 'CLOSE EXECUTION' : 'INTRADAY EXECUTION'}
                                    </div>
                                </div>
                                <div className="max-h-[300px] overflow-y-auto custom-scrollbar">
                                    <table className="w-full text-left border-collapse">
                                        <thead className="bg-slate-900 sticky top-0 z-10 text-xs font-bold text-slate-500 uppercase">
                                            <tr>
                                                <th className="px-4 py-2 border-b border-slate-800">Entry Date</th>
                                                <th className="px-4 py-2 border-b border-slate-800">Exit Date</th>
                                                <th className="px-4 py-2 border-b border-slate-800">Type</th>
                                                <th className="px-4 py-2 border-b border-slate-800 text-right">Entry</th>
                                                <th className="px-4 py-2 border-b border-slate-800 text-right">Exit</th>
                                                <th className="px-4 py-2 border-b border-slate-800 text-right">Result</th>
                                                <th className="px-4 py-2 border-b border-slate-800 text-right">Reason</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {result.trades.length > 0 ? (
                                                result.trades.map(renderTradeRow)
                                            ) : (
                                                <tr>
                                                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500 italic">No trades generated from historical signals.</td>
                                                </tr>
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                            
                            <div className="bg-blue-900/10 border border-blue-900/30 p-3 rounded-lg text-[10px] text-blue-300">
                                <strong>Logic ({useCloseLogic ? 'Close Price / EOD' : 'Intraday High/Low'}):</strong> 
                                <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-400">
                                    <li><strong>Signal Persist:</strong> Signals remain active on days without new reports until changed.</li>
                                    {useCloseLogic ? (
                                        <>
                                            <li><strong>Entry:</strong> Trigger checked against <em>Close Price</em>. Execution Price = Close.</li>
                                            <li><strong>Exit:</strong> Stop Trigger checked against <em>Close Price</em>. Execution Price = Close.</li>
                                        </>
                                    ) : (
                                        <>
                                            <li><strong>Entry:</strong> Trigger checked against daily <em>High/Low</em>. Execution Price = Trigger Level.</li>
                                            <li><strong>Exit:</strong> Stop Trigger checked against daily <em>High/Low</em>. Execution Price = Trigger Level.</li>
                                        </>
                                    )}
                                    <li><strong>Running Trades:</strong> Open positions at the end of data are marked to market (last close price).</li>
                                </ul>
                            </div>
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
};
