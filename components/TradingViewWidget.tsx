import React, { useEffect, useRef, memo } from 'react';

declare global {
  interface Window {
    TradingView: any;
  }
}

interface TradingViewWidgetProps {
  symbol: string;
  watchlist?: string[];
  theme?: 'light' | 'dark';
  autosize?: boolean;
  height?: number;
  containerIdPrefix?: string;
}

export const TradingViewWidget = memo(({ 
    symbol, 
    watchlist, 
    theme = 'dark', 
    autosize = true, 
    height = 600,
    containerIdPrefix = 'tv_widget'
}: TradingViewWidgetProps) => {
  const containerId = useRef(`${containerIdPrefix}_${Math.random().toString(36).substring(7)}`);
  const widgetRef = useRef<any>(null);

  // Normalize symbol for Italian market if needed
  let cleanSymbol = symbol.trim();
  cleanSymbol = cleanSymbol.replace(/\.MI$/i, '');
  const symbolWithExchange = cleanSymbol.includes(':') ? cleanSymbol : `MIL:${cleanSymbol}`;

  useEffect(() => {
    const containerIdValue = containerId.current;
    
    const createWidget = () => {
       if (widgetRef.current) {
           try {
            // Some versions of the widget library support remove()
            if (widgetRef.current.remove) widgetRef.current.remove();
          } catch(e) { console.warn(e); }
          widgetRef.current = null;
       }

       // Clear container manually just in case
       const containerEl = document.getElementById(containerIdValue);
       if (containerEl) containerEl.innerHTML = '';

       if (window.TradingView) {
          try {
             widgetRef.current = new window.TradingView.widget({
                "autosize": autosize,
                "height": autosize ? undefined : height,
                "width": autosize ? undefined : "100%",
                "symbol": symbolWithExchange,
                "interval": "D",
                "timezone": "Etc/UTC",
                "theme": theme,
                "style": "1",
                "locale": "it",
                "enable_publishing": false,
                "allow_symbol_change": true,
                "container_id": containerIdValue,
                "details": true,
                "hotlist": true,
                "calendar": true,
                "watchlist": watchlist,
                "hide_side_toolbar": false,
                "withdateranges": true,
                "studies": [
                  { "id": "MACD@tv-basicstudies", "inputs": { } },
                  { "id": "RSI@tv-basicstudies", "inputs": { "length": 14 } },
                  { "id": "MASimple@tv-basicstudies", "inputs": { "length": 50 } },
                  { "id": "MASimple@tv-basicstudies", "inputs": { "length": 200 } },
                  { "id": "BB@tv-basicstudies", "inputs": { "length": 20 } },
                  { "id": "Volume@tv-basicstudies", "inputs": {} }
                ],
             });
          } catch(e) { console.error("Error creating widget", e); }
       }
    };

    const scriptUrl = 'https://s3.tradingview.com/tv.js';
    const existingScript = document.querySelector(`script[src="${scriptUrl}"]`);

    if (!existingScript) {
       const script = document.createElement('script');
       script.src = scriptUrl;
       script.async = true;
       script.onload = createWidget;
       document.head.appendChild(script);
    } else if (typeof window.TradingView !== 'undefined') {
       createWidget();
    } else {
       existingScript.addEventListener('load', createWidget);
    }
    
    return () => {
        // Cleanup attempt
        if (widgetRef.current) {
            try {
                if (typeof widgetRef.current.remove === 'function') widgetRef.current.remove();
            } catch (e) { }
            widgetRef.current = null;
        }
        if (existingScript) existingScript.removeEventListener('load', createWidget);
    };

  }, [symbolWithExchange, watchlist, theme, autosize, height]);

  return (
    <div className={`w-full bg-slate-900 rounded-xl border border-slate-800 overflow-hidden relative shadow-lg ${autosize ? 'h-full' : ''}`} style={{ height: autosize ? '100%' : height }}>
      <div id={containerId.current} className="w-full h-full" />
    </div>
  );
});