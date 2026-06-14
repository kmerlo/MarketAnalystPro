
import { StockData, Transaction } from '../types';

/**
 * Recalculates the stock's summary fields (quantity, avg price, P&L) 
 * based on its transaction history.
 */
export const recalculateStockPosition = (transactions: Transaction[]): Partial<StockData> => {
  if (!transactions || transactions.length === 0) {
    return {
      quantity: 0,
      entryPrice: 0,
      entryDate: undefined,
      exitPrice: undefined,
      exitDate: undefined,
      realizedPnL: 0
    };
  }

  // Sort by date ascending
  const sortedTx = [...transactions].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let currentQty = 0;
  let totalCost = 0; // Total invested in current shares
  let realizedPnL = 0;
  let firstEntryDate: string | undefined = undefined;
  let lastExitDate: string | undefined = undefined;
  let weightedExitPriceSum = 0; // To track avg exit price for display if needed
  let totalSoldQty = 0;

  for (const tx of sortedTx) {
    if (tx.type === 'BUY') {
      if (currentQty === 0) {
        firstEntryDate = tx.date;
      }
      // Update Weighted Average Cost
      // Formula: NewAvg = ((OldQty * OldAvg) + (NewQty * NewPrice)) / (OldQty + NewQty)
      // We track totalCost directly: TotalCost += (Qty * Price) + Fees (if we capitalized fees, but usually fees are separate expenses)
      // For pure avg price, we usually exclude fees, but let's stick to raw price for avg calculation
      
      totalCost += (tx.quantity * tx.price);
      currentQty += tx.quantity;
      
      // If we were short (negative qty), this buy covers. Logic omitted for simplicity (assuming Long only for now)

    } else if (tx.type === 'SELL') {
      // FIFO or Weighted Avg? 
      // Standard simplified P&L: (Sell Price - Avg Buy Price) * Qty
      const avgBuyPrice = currentQty > 0 ? totalCost / currentQty : 0;
      const profit = (tx.price - avgBuyPrice) * tx.quantity;
      
      // Reduce Cost Basis proportionally
      totalCost -= (avgBuyPrice * tx.quantity);
      currentQty -= tx.quantity;
      
      // Accumulate Realized P&L (minus fees for this transaction would be better, but let's keep P&L raw price diff here)
      // We will subtract fees in the Dashboard global view if needed, but for row P&L let's track net
      realizedPnL += (profit - tx.fees);
      
      lastExitDate = tx.date;
      weightedExitPriceSum += (tx.price * tx.quantity);
      totalSoldQty += tx.quantity;
    }
  }

  const avgEntryPrice = currentQty > 0 ? totalCost / currentQty : 0;
  
  // Avg Exit Price (Only really meaningful if fully closed or for reporting)
  const avgExitPrice = totalSoldQty > 0 ? weightedExitPriceSum / totalSoldQty : undefined;

  return {
    quantity: currentQty,
    entryPrice: avgEntryPrice,
    entryDate: currentQty > 0 ? firstEntryDate : undefined,
    // If we have 0 quantity now, show the last exit info. If we still have quantity, exit info is partial history.
    exitPrice: currentQty === 0 ? avgExitPrice : undefined, 
    exitDate: currentQty === 0 ? lastExitDate : undefined,
    realizedPnL: realizedPnL,
    transactions: sortedTx // Return sorted
  };
};
