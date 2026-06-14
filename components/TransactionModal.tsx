

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Transaction, StockData, ApiSettings } from '../types';
import { X, Plus, Trash2, Save, Download, Upload, Pencil, RotateCcw, Search, Loader2, TrendingUp, TrendingDown, Wallet } from 'lucide-react';
import * as XLSX from 'xlsx';
import { downloadCSV, downloadExcel } from '../utils/exporter';

interface TransactionModalProps {
  stock: StockData;
  onClose: () => void;
  onUpdate: (transactions: Transaction[]) => void;
  apiSettings: ApiSettings;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({ stock, onClose, onUpdate, apiSettings }) => {
  // LOCAL STATE MIRROR
  const [localTransactions, setLocalTransactions] = useState<Transaction[]>([]);
  
  // Default price (Live > Last > 0)
  const getDefaultPrice = () => {
    const val = stock.livePrice ?? stock.lastPrice ?? 0;
    return val > 0 ? val.toString() : '';
  };

  // SYNC: Update local state whenever the transactions prop changes.
  useEffect(() => {
    setLocalTransactions(stock.transactions || []);
  }, [stock.transactions]); 

  const commitChanges = (newTransactions: Transaction[]) => {
    setLocalTransactions(newTransactions); // Optimistic update
    onUpdate(newTransactions); // Propagate to parent
  };
  
  const [showExportMenu, setShowExportMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  // FORM STATE
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<'BUY' | 'SELL'>('BUY');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]); 
  const [quantity, setQuantity] = useState<string>('');
  const [price, setPrice] = useState<string>(getDefaultPrice());
  const [fees, setFees] = useState<string>('0');
  const [feesPercentage, setFeesPercentage] = useState<string>('');
  const [notes, setNotes] = useState('');

  // DERIVED STATE
  const counterValue = (parseFloat(quantity) || 0) * (parseFloat(price) || 0);

  // LOADING STATE FOR PRICE FETCH
  const [isFetchingPrice, setIsFetchingPrice] = useState(false);

  // --- MEMOIZED ANALYTICS ---

  // 1. Get transactions sorted chronologically for logic calculations
  const sortedTransactions = useMemo(() => {
      return [...localTransactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [localTransactions]);

  // 2. Calculate Realized P&L and Net Result
  const analytics = useMemo(() => {
      let currentQty = 0;
      let totalCost = 0;
      let realizedPnL = 0;
      let totalFees = 0;

      sortedTransactions.forEach(tx => {
          totalFees += (tx.fees || 0);
          
          if (tx.type === 'BUY') {
              totalCost += (tx.quantity * tx.price);
              currentQty += tx.quantity;
          } else if (tx.type === 'SELL') {
              // Calculate Average Buy Price at moment of sale
              const avgBuyPrice = currentQty > 0 ? totalCost / currentQty : 0;
              // Profit on this specific chunk
              const profit = (tx.price - avgBuyPrice) * tx.quantity;
              
              // Reduce cost basis
              totalCost -= (avgBuyPrice * tx.quantity);
              currentQty -= tx.quantity;

              realizedPnL += profit;
          }
      });
      
      // Net P&L = Gross Realized P&L - Total Fees
      const netResult = realizedPnL - totalFees;
      
      return { netResult, currentQty, totalFees };
  }, [sortedTransactions]);

  // --- AUTO-FILL LOGIC ---
  const handleTypeChange = (newType: string) => {
      const selectedType = newType as 'BUY' | 'SELL';
      setType(selectedType);

      // Auto-fill Quantity based on last transaction if creating new (not editing)
      if (!editingId && sortedTransactions.length > 0) {
          const lastTx = sortedTransactions[sortedTransactions.length - 1];
          
          // Logic: If Last was BUY and now SELL -> suggest selling same amount (closing)
          if (lastTx.type === 'BUY' && selectedType === 'SELL') {
              setQuantity(String(lastTx.quantity));
          }
          // Logic: If Last was SELL and now BUY -> suggest buying back same amount (re-entry)
          else if (lastTx.type === 'SELL' && selectedType === 'BUY') {
              setQuantity(String(lastTx.quantity));
          }
      }
  };

  // DATE FORMATTER (DD/MM/YYYY)
  const renderDisplayDate = (isoString: string): string => {
    if (!isoString) return '-';
    // Handle standard ISO YYYY-MM-DD
    const parts = isoString.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return isoString;
  };

  // CALCULATIONS
  const calculateFeesFromPct = (q: string, p: string, pct: string) => {
    const qtyVal = parseFloat(q);
    const priceVal = parseFloat(p);
    const pctVal = parseFloat(pct);

    if (!isNaN(qtyVal) && !isNaN(priceVal) && !isNaN(pctVal)) {
      const calculated = (qtyVal * priceVal * pctVal) / 100;
      setFees(calculated.toFixed(2));
    }
  };

  const handleQuantityChange = (val: string) => {
    setQuantity(val);
    if (feesPercentage) calculateFeesFromPct(val, price, feesPercentage);
  };

  const handlePriceChange = (val: string) => {
    setPrice(val);
    if (feesPercentage) calculateFeesFromPct(quantity, val, feesPercentage);
  };

  const handleFeesPctChange = (val: string) => {
    setFeesPercentage(val);
    calculateFeesFromPct(quantity, price, val);
  };

  const handleFeesAbsChange = (val: string) => {
    setFees(val);
    setFeesPercentage('');
  };

  // FETCH PRICE ACTION
  const handleFetchHistoricalPrice = async () => {
      if (!stock.ticker) {
          alert("No ticker symbol available for this stock.");
          return;
      }
      if (!date) {
          alert("Please select a date first.");
          return;
      }

      setIsFetchingPrice(true);
      try {
          const apiUrl = `http://${apiSettings.ip}:${apiSettings.port}${apiSettings.path || ''}`;
          const headers: HeadersInit = { 'Content-Type': 'application/json' };
          if (apiSettings.password && apiSettings.password.trim() !== '') {
            headers['X-Auth-Token'] = apiSettings.password.trim();
          }

          // Reusing the existing historical series endpoint
          const response = await fetch(`${apiUrl}/get_historical_series`, {
              method: 'POST',
              headers: headers,
              body: JSON.stringify({ ticker: stock.ticker }),
          });

          if (!response.ok) throw new Error("Failed to fetch market data");

          const text = await response.text();
          const clean = text.replace(/:\s*NaN/g, ': null'); 
          const data = JSON.parse(clean);

          // Find the candle matching the selected date (YYYY-MM-DD)
          // Data structure assumed: { candles: [{ time: '2023-01-01', close: 123 }, ...] }
          const candle = data.candles?.find((c: any) => c.time === date);

          if (candle && candle.close) {
              const newPrice = String(candle.close);
              setPrice(newPrice);
              // Recalculate fees if pct is active
              if (feesPercentage) calculateFeesFromPct(quantity, newPrice, feesPercentage);
          } else {
              alert(`No closing price found for ${date}. The market might have been closed.`);
          }
      } catch (error) {
          console.error("Error fetching price:", error);
          alert("Error fetching historical data. Ensure the local server is running.");
      } finally {
          setIsFetchingPrice(false);
      }
  };

  // ACTIONS

  const resetForm = () => {
    setEditingId(null);
    setQuantity('');
    setPrice(getDefaultPrice());
    setFees('0');
    setFeesPercentage('');
    setNotes('');
    setDate(new Date().toISOString().split('T')[0]);
    setType('BUY');
  };

  const handleEdit = (tx: Transaction) => {
    setEditingId(tx.id);
    setType(tx.type);
    setDate(tx.date);
    setQuantity(String(tx.quantity));
    setPrice(String(tx.price));
    setFees(String(tx.fees));
    setNotes(tx.notes || '');

    const val = tx.quantity * tx.price;
    if (val > 0 && tx.fees > 0) {
        setFeesPercentage(((tx.fees / val) * 100).toFixed(2));
    } else {
        setFeesPercentage('');
    }
  };

  const handleSave = () => {
    if (!quantity || !price) return;
    
    let updatedList = [...localTransactions];

    const txData = {
        type,
        date,
        quantity: parseFloat(quantity),
        price: parseFloat(price),
        fees: parseFloat(fees) || 0,
        countervalue: counterValue, // Persist calculated countervalue
        notes
    };

    if (editingId) {
        updatedList = updatedList.map(t => {
            if (t.id === editingId) {
                return { ...t, ...txData };
            }
            return t;
        });
    } else {
        const newTx: Transaction = {
            id: `tx-${Date.now()}-${Math.floor(Math.random()*10000)}`,
            ...txData
        };
        updatedList.push(newTx);
    }
    
    commitChanges(updatedList);
    resetForm();
  };

  // DELETE INSTANTLY (NO CONFIRMATION) TO FIX UI ISSUES
  const handleDelete = (idToDelete: string) => {
      console.log("Deleting transaction:", idToDelete);
      const updatedList = localTransactions.filter(t => t.id !== idToDelete);
      commitChanges(updatedList);
      if (editingId === idToDelete) resetForm();
  };

  // EXPORT / IMPORT
  const handleExport = (format: 'csv' | 'xlsx') => {
    const exportData = localTransactions.map(t => ({
      Date: renderDisplayDate(t.date),
      Type: t.type,
      Quantity: t.quantity,
      Price: t.price,
      Fees: t.fees,
      Total: ((t.quantity * t.price) + (t.type === 'BUY' ? t.fees : -t.fees)).toFixed(2),
      Notes: t.notes || ''
    }));
    
    const filename = `${stock.ticker || stock.title}_transactions.${format}`;
    if (format === 'csv') {
      const headers = Object.keys(exportData[0]).join(',');
      const csvContent = [headers, ...exportData.map(row => Object.values(row).join(','))].join('\n');
      downloadCSV(csvContent, filename);
    } else {
      downloadExcel(exportData, filename, 'Transactions');
    }
    setShowExportMenu(false);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !e.target.files[0]) return;
    const file = e.target.files[0];
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const jsonData = XLSX.utils.sheet_to_json(ws);
        
        const newTransactions: Transaction[] = jsonData.map((row: any, idx) => {
             const find = (keys: string[]) => {
               const foundKey = Object.keys(row).find(k => keys.some(search => k.toLowerCase() === search.toLowerCase()));
               return foundKey ? row[foundKey] : undefined;
             };

             let rawDate = find(['Date', 'Data']);
             let isoDate = new Date().toISOString().split('T')[0];
             
             if (typeof rawDate === 'number') {
                 const dateObj = new Date(Math.round((rawDate - 25569) * 86400 * 1000));
                 isoDate = dateObj.toISOString().split('T')[0];
             } else if (typeof rawDate === 'string') {
                 const parts = rawDate.trim().split(/[\/\-\.]/);
                 // Try to convert DD/MM/YYYY to ISO YYYY-MM-DD
                 if (parts.length === 3) {
                     if (parts[2].length === 4) {
                         isoDate = `${parts[2]}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}`;
                     } else if (parts[0].length === 4) {
                         isoDate = rawDate.trim();
                     }
                 }
             }

             const q = parseFloat(find(['Quantity', 'Qty', 'Quantità']) || '0');
             const p = parseFloat(find(['Price', 'Prezzo']) || '0');

             return {
                 id: `import-${Date.now()}-${idx}`,
                 date: isoDate,
                 type: (find(['Type', 'Tipo']) || 'BUY').toString().toUpperCase() as 'BUY' | 'SELL',
                 quantity: q,
                 price: p,
                 fees: parseFloat(find(['Fees', 'Commissioni']) || '0'),
                 countervalue: q * p,
                 notes: find(['Notes', 'Note']) || 'Imported'
             };
        }).filter(t => t.quantity > 0 && t.price > 0);

        if (newTransactions.length > 0) {
            commitChanges([...localTransactions, ...newTransactions]);
            alert(`Imported ${newTransactions.length} transactions.`);
        }
      } catch (err) {
        console.error(err);
        alert("Error parsing file.");
      }
    };
    reader.readAsBinaryString(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-fade-in" onClick={(e) => e.stopPropagation()}>
      <div className="bg-slate-900 rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-700 flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        
        {/* Header */}
        <div className="p-6 border-b border-slate-800 bg-slate-950 flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
               <h2 className="text-xl font-bold text-white">Transaction History</h2>
               <span className="bg-blue-900/30 text-blue-400 text-xs px-2 py-1 rounded border border-blue-800 font-mono">{stock.ticker || stock.title}</span>
            </div>
            <p className="text-slate-400 text-sm mt-1">Manage Ledger</p>
          </div>
          
          <div className="flex items-center gap-2">
             <input type="file" ref={fileInputRef} onChange={handleImportFile} accept=".csv,.xlsx,.xls" className="hidden" />
             <button onClick={() => fileInputRef.current?.click()} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors" title="Import Transactions"><Upload className="w-4 h-4" /></button>
             
             <div className="relative">
                <button onClick={() => setShowExportMenu(!showExportMenu)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-300 transition-colors" title="Export Transactions"><Download className="w-4 h-4" /></button>
                {showExportMenu && (
                  <div className="absolute right-0 mt-2 w-32 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-50 overflow-hidden">
                    <button onClick={() => handleExport('csv')} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700">CSV</button>
                    <button onClick={() => handleExport('xlsx')} className="w-full text-left px-4 py-2 text-sm text-slate-300 hover:bg-slate-700">Excel</button>
                  </div>
                )}
             </div>
             
             <div className="w-px h-6 bg-slate-800 mx-2"></div>
             <button onClick={onClose} className="p-2 hover:bg-red-900/30 rounded-lg text-slate-400 hover:text-red-400 transition-colors"><X className="w-5 h-5" /></button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto p-6 flex flex-col gap-4">

          {/* SUMMARY ANALYTICS PANEL */}
          <div className="flex items-center gap-4 bg-slate-950/80 p-3 rounded-lg border border-slate-800 shadow-inner">
               <div className="flex items-center gap-3 flex-1">
                   <div className={`p-2 rounded-full ${analytics.netResult >= 0 ? 'bg-emerald-900/20 text-emerald-500' : 'bg-rose-900/20 text-rose-500'}`}>
                       <Wallet className="w-5 h-5" />
                   </div>
                   <div>
                       <p className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Net Realized P&L</p>
                       <div className={`text-lg font-mono font-bold ${analytics.netResult >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                           {analytics.netResult > 0 ? '+' : ''}{analytics.netResult.toFixed(2)}
                       </div>
                   </div>
               </div>
               
               <div className="w-px h-8 bg-slate-800"></div>

               <div className="flex flex-col items-end">
                   <span className="text-[10px] text-slate-500 uppercase font-bold">Total Fees Paid</span>
                   <span className="text-white font-mono text-sm">{analytics.totalFees.toFixed(2)}</span>
               </div>
               
               <div className="w-px h-8 bg-slate-800"></div>

               <div className="flex flex-col items-end">
                   <span className="text-[10px] text-slate-500 uppercase font-bold">Current Qty</span>
                   <span className="text-blue-300 font-mono text-sm font-bold">{analytics.currentQty}</span>
               </div>
          </div>
          
          {/* List */}
          <div className="space-y-3">
             {localTransactions.length === 0 ? (
                <div className="text-center p-8 bg-slate-950/50 rounded-lg border border-slate-800 border-dashed text-slate-500">No transactions recorded.</div>
             ) : (
                <div className="bg-slate-950 rounded-lg border border-slate-800 overflow-hidden">
                   <table className="w-full text-sm text-left">
                     <thead className="bg-slate-900 text-slate-500 font-medium">
                       <tr>
                         <th className="px-4 py-2">Date (DD/MM/YYYY)</th>
                         <th className="px-4 py-2">Type</th>
                         <th className="px-4 py-2 text-right">Qty</th>
                         <th className="px-4 py-2 text-right">Price</th>
                         <th className="px-4 py-2 text-right">Fees</th>
                         <th className="px-4 py-2 text-right">Total</th>
                         <th className="px-4 py-2 w-24 text-right">Actions</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-slate-800">
                        {/* Sorted by Date descending for display */}
                        {[...localTransactions].sort((a,b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map(tx => (
                          <tr key={tx.id} className={`hover:bg-slate-900/50 group ${editingId === tx.id ? 'bg-blue-900/20' : ''}`}>
                            <td className="px-4 py-2 font-mono text-slate-300">{renderDisplayDate(tx.date)}</td>
                            <td className="px-4 py-2"><span className={`px-2 py-0.5 rounded text-xs font-bold ${tx.type === 'BUY' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-rose-500/10 text-rose-400'}`}>{tx.type}</span></td>
                            <td className="px-4 py-2 text-right font-mono text-white">{tx.quantity}</td>
                            <td className="px-4 py-2 text-right font-mono text-slate-300">{tx.price.toFixed(2)}</td>
                            <td className="px-4 py-2 text-right font-mono text-slate-500">{tx.fees.toFixed(2)}</td>
                            <td className="px-4 py-2 text-right font-mono font-medium text-white">{((tx.quantity * tx.price) + (tx.type === 'BUY' ? tx.fees : -tx.fees)).toFixed(2)}</td>
                            <td className="px-4 py-2 text-right">
                               <div className="flex justify-end gap-1">
                                   <button 
                                     onClick={(e) => { e.stopPropagation(); handleEdit(tx); }} 
                                     className="text-blue-400 hover:text-blue-300 p-2 hover:bg-slate-800 rounded transition-colors"
                                     title="Edit"
                                   >
                                     <Pencil className="w-4 h-4" />
                                   </button>
                                   
                                   <button 
                                    onClick={(e) => { e.stopPropagation(); handleDelete(tx.id); }} 
                                    className="text-slate-500 hover:text-red-400 p-2 hover:bg-slate-800 rounded transition-colors"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                               </div>
                            </td>
                          </tr>
                        ))}
                     </tbody>
                   </table>
                </div>
             )}
          </div>

          {/* Edit/Add Form */}
          <div className={`rounded-xl p-5 border transition-colors ${editingId ? 'bg-blue-900/10 border-blue-800' : 'bg-slate-800/50 border-slate-700'}`}>
             <div className="flex items-center justify-between mb-4">
                 <h3 className={`text-sm font-bold flex items-center gap-2 ${editingId ? 'text-blue-400' : 'text-white'}`}>
                    {editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4 text-blue-500" />} 
                    {editingId ? 'Edit Transaction' : 'New Transaction'}
                 </h3>
                 {editingId && (
                     <button onClick={resetForm} className="text-xs text-slate-400 hover:text-white flex items-center gap-1">
                         <RotateCcw className="w-3 h-3" /> Cancel
                     </button>
                 )}
             </div>
             
             <div className="grid grid-cols-2 sm:grid-cols-6 gap-4 mb-4">
                <div className="col-span-1">
                   <label className="text-xs text-slate-400 block mb-1">Type</label>
                   <select value={type} onChange={(e) => handleTypeChange(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500">
                     <option value="BUY">BUY</option>
                     <option value="SELL">SELL</option>
                   </select>
                </div>
                <div className="col-span-2 sm:col-span-2">
                   <label className="text-xs text-slate-400 block mb-1">Date</label>
                   <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500" />
                </div>
                <div className="col-span-1">
                   <label className="text-xs text-slate-400 block mb-1">Qty</label>
                   <input type="number" placeholder="0" value={quantity} onChange={(e) => handleQuantityChange(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500" />
                </div>
                 <div className="col-span-2">
                   <label className="text-xs text-slate-400 block mb-1">Price</label>
                   <div className="flex w-full relative">
                      <input 
                        type="number" 
                        placeholder="0.00" 
                        value={price} 
                        onChange={(e) => handlePriceChange(e.target.value)} 
                        className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-l-lg px-3 py-2 text-white outline-none focus:border-blue-500 z-0 focus:z-10" 
                      />
                      <button 
                         type="button"
                         onClick={handleFetchHistoricalPrice}
                         disabled={isFetchingPrice}
                         className="flex-none w-10 bg-slate-800 hover:bg-blue-600 border border-l-0 border-slate-700 rounded-r-lg text-slate-400 hover:text-white transition-colors flex items-center justify-center"
                         title="Fetch closing price for selected date"
                      >
                         {isFetchingPrice ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                      </button>
                   </div>
                </div>

                 {/* ROW 2 */}
                 <div className="col-span-2">
                    <label className="text-xs text-slate-400 block mb-1">Controvalore</label>
                    <div className="relative">
                        <input type="text" readOnly value={counterValue.toFixed(2)} className="w-full bg-slate-950/50 border border-slate-700 rounded-lg px-3 py-2 text-slate-400 outline-none cursor-default font-mono flex-1" />
                        <div className="absolute right-0 top-0 h-full w-10 flex items-center justify-center border-l border-slate-700 pointer-events-none bg-slate-900/30 rounded-r-lg text-slate-500 text-xs">$</div>
                    </div>
                 </div>
                 
                 <div className="col-span-1">
                   <label className="text-xs text-slate-400 block mb-1">Fees %</label>
                   <input type="number" placeholder="%" value={feesPercentage} onChange={(e) => handleFeesPctChange(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500" />
                </div>
                 <div className="col-span-1">
                   <label className="text-xs text-slate-400 block mb-1">Fees ($)</label>
                   <input type="number" placeholder="0.00" value={fees} onChange={(e) => handleFeesAbsChange(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500" />
                </div>
                 <div className="col-span-2 flex items-end">
                    <button 
                      onClick={handleSave}
                      disabled={!quantity || !price}
                      className={`w-full text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center justify-center gap-2 transition-colors ${editingId ? 'bg-blue-500 hover:bg-blue-400' : 'bg-blue-600 hover:bg-blue-500'}`}
                    >
                      <Save className="w-4 h-4" /> {editingId ? 'Update' : 'Add'}
                    </button>
                 </div>
             </div>
          </div>
        </div>

      </div>
    </div>
  );
};