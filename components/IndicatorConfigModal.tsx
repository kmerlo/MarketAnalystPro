
import React, { useState } from 'react';
import { IndicatorConfig, IndicatorType } from '../types';
import { X, Save, Settings } from 'lucide-react';

interface IndicatorConfigModalProps {
  slotId: number;
  currentConfig: IndicatorConfig | undefined;
  onSave: (config: IndicatorConfig) => void;
  onClose: () => void;
}

export const IndicatorConfigModal: React.FC<IndicatorConfigModalProps> = ({ slotId, currentConfig, onSave, onClose }) => {
  const [type, setType] = useState<IndicatorType>(currentConfig?.type || 'EMPTY');
  const [params, setParams] = useState<Record<string, number>>(currentConfig?.params || {});

  const handleTypeChange = (newType: IndicatorType) => {
    setType(newType);
    // Set default params based on type
    switch (newType) {
      case 'RSI': setParams({ period: 14 }); break;
      case 'MACD': setParams({ fast: 12, slow: 26, signal: 9 }); break;
      case 'BB': setParams({ period: 20, std: 2 }); break;
      case 'STOCH': setParams({ k: 14, d: 3 }); break;
      case 'CCI': setParams({ period: 20 }); break;
      case 'ROC': setParams({ period: 12 }); break;
      case 'ATR': setParams({ period: 14 }); break;
      case 'DMI': setParams({ period: 14 }); break;
      default: setParams({});
    }
  };

  const handleParamChange = (key: string, value: string) => {
    setParams(prev => ({ ...prev, [key]: parseFloat(value) || 0 }));
  };

  const save = () => {
    onSave({ slotId, type, params });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-slate-900 rounded-xl shadow-2xl w-full max-w-sm border border-slate-700 overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex justify-between items-center">
          <h3 className="text-white font-bold flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-500" /> Configure Slot {slotId + 1}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>
        
        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs text-slate-400 font-bold uppercase block mb-2">Indicator Type</label>
            <select 
              value={type} 
              onChange={(e) => handleTypeChange(e.target.value as IndicatorType)} 
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-500"
            >
              <option value="EMPTY">None (Empty)</option>
              <option value="RSI">RSI (Relative Strength Index)</option>
              <option value="MACD">MACD (Moving Avg Conv Div)</option>
              <option value="BB">Bollinger Bands (%B)</option>
              <option value="STOCH">Stochastic (%K)</option>
              <option value="CCI">CCI (Commodity Channel Index)</option>
              <option value="ROC">ROC (Rate of Change)</option>
              <option value="ATR">ATR (Average True Range)</option>
              <option value="DMI">DMI/ADX (Trend Strength)</option>
            </select>
          </div>

          {type !== 'EMPTY' && (
            <div className="bg-slate-800/50 p-3 rounded-lg border border-slate-700">
               <label className="text-xs text-slate-500 font-bold uppercase block mb-2">Parameters</label>
               <div className="grid grid-cols-2 gap-3">
                  {Object.keys(params).map(key => (
                    <div key={key}>
                       <label className="text-[10px] text-slate-400 uppercase block mb-1">{key}</label>
                       <input 
                         type="number" 
                         value={params[key]} 
                         onChange={(e) => handleParamChange(key, e.target.value)}
                         className="w-full bg-slate-900 border border-slate-600 rounded px-2 py-1 text-sm text-white"
                       />
                    </div>
                  ))}
               </div>
            </div>
          )}

          <button onClick={save} className="w-full bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 rounded-lg flex items-center justify-center gap-2 mt-2">
            <Save className="w-4 h-4" /> Save Configuration
          </button>
        </div>
      </div>
    </div>
  );
};
