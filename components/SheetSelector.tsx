import React from 'react';
import { Layers } from 'lucide-react';

interface SheetSelectorProps {
  sheets: string[];
  onSelect: (sheetName: string) => void;
}

export const SheetSelector: React.FC<SheetSelectorProps> = ({ sheets, onSelect }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 rounded-xl shadow-2xl w-full max-w-md overflow-hidden animate-fade-in-up border border-slate-800">
        <div className="bg-slate-950 p-6 flex items-center gap-3 border-b border-slate-800">
          <Layers className="text-blue-500 w-6 h-6" />
          <h2 className="text-xl font-bold text-white">Select Worksheet</h2>
        </div>
        
        <div className="p-6">
          <p className="text-slate-400 mb-4">
            Multiple sheets were detected in your file. Please select the one containing the stock data.
          </p>
          
          <div className="space-y-2 max-h-60 overflow-y-auto custom-scrollbar pr-2">
            {sheets.map((sheet) => (
              <button
                key={sheet}
                onClick={() => onSelect(sheet)}
                className="w-full text-left px-4 py-3 rounded-lg border border-slate-700 bg-slate-800/50 hover:border-blue-500 hover:bg-blue-900/20 hover:text-blue-400 transition-all duration-200 font-medium text-slate-300 flex items-center justify-between group"
              >
                <span>{sheet}</span>
                <span className="text-slate-600 group-hover:text-blue-500">→</span>
              </button>
            ))}
          </div>
        </div>
        
        <div className="bg-slate-950 px-6 py-3 border-t border-slate-800 text-xs text-slate-500 text-center">
          Showing {sheets.length} available sheets
        </div>
      </div>
    </div>
  );
};