
import React, { useRef, useState, useEffect } from 'react';
import { Upload, FileSpreadsheet, AlertCircle, Server, ExternalLink, ShieldCheck, Database, History, Calendar, RefreshCw } from 'lucide-react';
import { ApiSettings } from '../types';

interface FileUploadProps {
  onFileSelect: (file: File, shouldUpload: boolean) => void;
  onLoadFromDb: (date?: string) => void;
  isProcessing: boolean;
  apiSettings: ApiSettings;
}

export const FileUpload: React.FC<FileUploadProps> = ({ onFileSelect, onLoadFromDb, isProcessing, apiSettings }) => {
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadToServer, setUploadToServer] = useState(true);
  
  // Date Selection State
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [isLoadingDates, setIsLoadingDates] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // Construct Auth URL and Base API URL
  const authUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}`;
  const apiUrl = `http://${apiSettings.ip.trim()}:${apiSettings.port.trim()}${apiSettings.path?.trim() || ''}`;

  // Fetch Dates on Mount
  useEffect(() => {
      fetchDates();
  }, [apiUrl, apiSettings.password]);

  const fetchDates = async () => {
      setIsLoadingDates(true);
      try {
          const headers: HeadersInit = { 'Content-Type': 'application/json' };
          if (apiSettings.password && apiSettings.password.trim() !== '') {
              headers['X-Auth-Token'] = apiSettings.password.trim();
          }

          const response = await fetch(`${apiUrl}/get_available_dates`, {
              method: 'GET',
              headers: headers
          });
          
          if (response.ok) {
              const data = await response.json();
              if (data.dates && Array.isArray(data.dates)) {
                  // Sort descending (newest first)
                  const sorted = data.dates.sort((a: string, b: string) => b.localeCompare(a));
                  setAvailableDates(sorted);
                  if (sorted.length > 0) {
                      setSelectedDate(sorted[0]);
                  }
              }
          }
      } catch (e) {
          console.error("Error fetching dates:", e);
      } finally {
          setIsLoadingDates(false);
      }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const validateAndProcess = (file: File) => {
    setError(null);
    const validTypes = [
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/csv'
    ];
    const isExcelOrCsv = validTypes.includes(file.type) || 
                         file.name.endsWith('.csv') || 
                         file.name.endsWith('.xlsx') || 
                         file.name.endsWith('.xls');

    if (isExcelOrCsv) {
      onFileSelect(file, uploadToServer);
    } else {
      setError("Please upload a valid Excel (.xlsx, .xls) or CSV file.");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndProcess(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      validateAndProcess(e.target.files[0]);
    }
  };

  const onButtonClick = () => {
    inputRef.current?.click();
  };

  return (
    <div className="w-full max-w-xl mx-auto flex flex-col gap-6">
      <div
        className={`relative flex flex-col items-center justify-center w-full h-64 rounded-2xl border-2 border-dashed transition-all duration-300 ease-in-out cursor-pointer shadow-xl
          ${dragActive ? 'border-blue-500 bg-blue-900/20' : 'border-slate-700 bg-slate-900 hover:bg-slate-800 hover:border-slate-600'}
          ${isProcessing ? 'opacity-50 pointer-events-none' : ''}
        `}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={onButtonClick}
      >
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          accept=".csv,.xlsx,.xls"
          onChange={handleChange}
        />
        
        <div className="flex flex-col items-center justify-center pt-5 pb-6 text-center px-4">
          {isProcessing ? (
            <>
               <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4"></div>
               <p className="text-lg font-medium text-slate-300">Processing File...</p>
            </>
          ) : (
            <>
              <div className="bg-blue-900/30 p-4 rounded-full mb-4 ring-1 ring-blue-500/20">
                <FileSpreadsheet className="w-8 h-8 text-blue-400" />
              </div>
              <p className="mb-2 text-lg font-medium text-slate-200">
                Click or drag file to upload
              </p>
              <p className="text-sm text-slate-500">
                Supports .XLSX, .XLS, or .CSV
              </p>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
          {/* DATABASE LOAD SECTION */}
          <div className="bg-indigo-900/10 border border-indigo-500/30 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                  <h3 className="text-white font-bold flex items-center gap-2 text-sm">
                      <Database className="w-4 h-4 text-indigo-400" /> Load from Database
                  </h3>
                  <button onClick={fetchDates} className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800" title="Refresh Dates">
                      <RefreshCw className={`w-3 h-3 ${isLoadingDates ? 'animate-spin' : ''}`} />
                  </button>
              </div>
              
              <div className="flex gap-2">
                  <div className="relative flex-1">
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                          <Calendar className="h-4 w-4 text-indigo-300" />
                      </div>
                      <select 
                          className="bg-slate-900 border border-indigo-500/50 text-white text-sm rounded-lg focus:ring-indigo-500 focus:border-indigo-500 block w-full pl-9 p-2.5 outline-none appearance-none cursor-pointer hover:bg-slate-800 transition-colors"
                          value={selectedDate}
                          onChange={(e) => setSelectedDate(e.target.value)}
                          disabled={isProcessing || availableDates.length === 0}
                      >
                          {availableDates.length === 0 ? (
                              <option value="" disabled>No dates found (Check Connection)</option>
                          ) : (
                              availableDates.map(date => (
                                  <option key={date} value={date}>{date}</option>
                              ))
                          )}
                      </select>
                  </div>
                  
                  <button 
                    onClick={() => onLoadFromDb(selectedDate)}
                    disabled={isProcessing || !selectedDate}
                    className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold py-2 px-6 rounded-lg shadow-lg shadow-indigo-900/20 flex items-center justify-center gap-2 transition-all border border-indigo-500 hover:border-indigo-400 whitespace-nowrap"
                  >
                     {isProcessing ? 'Loading...' : 'Load'}
                  </button>
              </div>
              {availableDates.length > 0 && (
                  <p className="text-[10px] text-slate-500 text-center">
                      Latest available: <span className="text-indigo-300">{availableDates[0]}</span>
                  </p>
              )}
          </div>

          <div className="bg-slate-900 rounded-xl border border-slate-800 p-4 flex flex-col gap-4 shadow-lg">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                        type="checkbox" 
                        checked={uploadToServer}
                        onChange={(e) => setUploadToServer(e.target.checked)}
                        className="w-5 h-5 rounded border-slate-600 bg-slate-800 text-blue-600 focus:ring-blue-600 ring-offset-slate-900 focus:ring-2"
                    />
                    <span className="text-sm font-medium text-slate-300 flex items-center gap-2">
                        <Server className="w-4 h-4 text-blue-400" />
                        Save to Server DB
                    </span>
                </label>

                {uploadToServer && (
                    <div className="flex items-center gap-2">
                        <a 
                          href={authUrl} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white px-3 py-2 rounded-lg border border-slate-700 transition-colors flex items-center gap-2"
                          title="Click here if connection fails to accept certificate"
                        >
                            <ShieldCheck className="w-3 h-3 text-emerald-500" />
                            Authorize Connection
                            <ExternalLink className="w-3 h-3" />
                        </a>
                    </div>
                )}
              </div>
              
              {uploadToServer && (
                 <div className="text-[10px] text-slate-500 bg-slate-950/50 p-2 rounded border border-slate-800">
                     Target: <span className="font-mono text-slate-400">{authUrl}</span> <br/>
                     Note: If this is the first time, click "Authorize Connection" and accept the security exception in the new tab.
                 </div>
              )}
          </div>
      </div>
      
      {error && (
        <div className="flex items-center p-4 mb-4 text-sm text-red-200 rounded-lg bg-red-900/30 border border-red-800" role="alert">
          <AlertCircle className="flex-shrink-0 inline w-4 h-4 mr-3" />
          <span className="font-medium">Error:</span> {error}
        </div>
      )}
    </div>
  );
};
