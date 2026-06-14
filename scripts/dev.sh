#!/usr/bin/env bash
set -e

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

cleanup() {
    echo ""
    echo "🛑 Fermo tutti i processi..."
    kill $BACKEND_PID $FRONTEND_PID 2>/dev/null || true
    wait $BACKEND_PID $FRONTEND_PID 2>/dev/null || true
    echo "✅ Fatto."
}

trap cleanup SIGINT SIGTERM EXIT

echo "🚀 Avvio Backend Flask (porta 5000)..."
uv run python server_yfinance.py &
BACKEND_PID=$!

echo "🚀 Avvio Frontend Vite (porta 3000)..."
npm run dev &
FRONTEND_PID=$!

echo ""
echo "═══════════════════════════════════════════"
echo "  📊 MarketAnalyst Pro"
echo "  🔌 Backend:  http://localhost:5000"
echo "  🌐 Frontend: http://localhost:3000"
echo "  ⏎  Ctrl+C per fermare tutto"
echo "═══════════════════════════════════════════"
echo ""

wait
