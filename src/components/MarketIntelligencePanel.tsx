import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  ExternalLink,
  Globe,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { computePortfolioSummary } from '../engine/marketEngine';
import { GroundingSource, PaperPortfolioState, PermissionSettings } from '../engine/types';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MarketIntelligencePanelProps {
  permissions: PermissionSettings;
  paperPortfolio: PaperPortfolioState;
  onRefreshState: () => Promise<void>;
}

interface IndicatorResult {
  latestClose: number;
  sma5: number | null;
  sma20: number | null;
  ema12: number | null;
  rsi14: number | null;
  maxDrawdownPct: number;
  annualizedVolatilityPct: number;
}

const formatInr = (value: number) =>
  `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function MarketIntelligencePanel({
  permissions,
  paperPortfolio,
  onRefreshState,
}: MarketIntelligencePanelProps) {
  const [researchQuery, setResearchQuery] = useState('');
  const [researching, setResearching] = useState(false);
  const [researchReport, setResearchReport] = useState<{
    query: string;
    timestamp: string;
    report: string;
    sources: GroundingSource[];
    grounded: boolean;
  } | null>(null);

  // Indicators
  const [priceSeriesInput, setPriceSeriesInput] = useState(
    '3890, 3912, 3905, 3940, 3955, 3930, 3965, 3988, 4010, 3992, 4025, 4040, 4015, 4052, 4070'
  );
  const [indicators, setIndicators] = useState<IndicatorResult | null>(null);

  // Paper Trading Form
  const [symbol, setSymbol] = useState('TCS');
  const [exchange, setExchange] = useState<'NSE' | 'BSE'>('NSE');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [quantity, setQuantity] = useState(5);
  const [priceInr, setPriceInr] = useState(4000);
  const [orderNote, setOrderNote] = useState('Simulated strategy practice');
  const [newWatchSymbol, setNewWatchSymbol] = useState('');
  const [error, setError] = useState<string | null>(null);

  const summary = useMemo(() => computePortfolioSummary(paperPortfolio), [paperPortfolio]);

  const handleResearch = async (q: string) => {
    if (!q.trim() || researching) return;
    setResearching(true);
    setError(null);
    try {
      const res = await fetch('/api/market/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Market research failed.');
      setResearchReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Market research failed.');
    } finally {
      setResearching(false);
    }
  };

  const handleComputeIndicators = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const prices = priceSeriesInput
      .split(/[,\s]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n > 0);
    const res = await fetch('/api/market/indicators', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prices }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Failed to compute indicators.');
      return;
    }
    setIndicators(data);
  };

  const handlePlacePaperOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/market/paper-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        symbol: symbol.trim().toUpperCase(),
        exchange,
        side,
        quantity: Number(quantity),
        priceInr: Number(priceInr),
        note: orderNote.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Simulated order rejected.');
      return;
    }
    await onRefreshState();
  };

  const handleResetPortfolio = async () => {
    await fetch('/api/market/paper-reset', { method: 'POST' });
    await onRefreshState();
  };

  const handleAddWatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWatchSymbol.trim()) return;
    await fetch('/api/market/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol: newWatchSymbol.trim().toUpperCase() }),
    });
    setNewWatchSymbol('');
    await onRefreshState();
  };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h2 className="font-display text-xl font-semibold text-white">
            Live Market Research &amp; NSE/BSE Trading Intelligence Suite
          </h2>
          <p className="mt-1 text-sm text-white/60">
            Real-time market insights, NSE/BSE data analysis, company fundamentals, technical chart analysis, and simulated ₹10 Lakh paper trading practice.
          </p>
        </div>

        <div className="rounded-2xl border border-amber-400/30 bg-amber-950/30 px-4 py-3 text-xs text-amber-100">
          <strong>Educational Research &amp; Simulated Paper Trading Only:</strong> No real money or live brokerage orders are placed. OMEGAX does not provide guaranteed returns or SEBI-registered investment advice.
        </div>

        {error && (
          <div className="rounded-2xl border border-red-400/35 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {/* Watchlist & Quick Capabilities Strip */}
        <section className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold text-white/60">
              Watchlist:
            </span>
            {paperPortfolio.watchlist.map((sym) => (
              <button
                key={sym}
                type="button"
                onClick={() => {
                  setSymbol(sym);
                  setResearchQuery(`${sym} NSE India latest fundamentals, quarterly earnings, P/E ratio and growth outlook`);
                }}
                className="rounded-xl border border-white/[0.12] bg-white/[0.04] px-2.5 py-1 font-mono text-xs text-white/85 hover:border-emerald-400/40 hover:bg-white/[0.08]"
              >
                {sym}
              </button>
            ))}
          </div>
          <form onSubmit={handleAddWatch} className="flex items-center gap-2">
            <input
              type="text"
              value={newWatchSymbol}
              onChange={(e) => setNewWatchSymbol(e.target.value)}
              placeholder="Add symbol (e.g. RELIANCE)"
              aria-label="Add watchlist symbol"
              className="w-36 rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 text-xs uppercase text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl border border-white/[0.12] bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-300" />
              <span>Watch</span>
            </button>
          </form>
        </section>

        {/* 6 Core Capabilities Quick Selector */}
        <section className="glass-card rounded-2xl p-4 space-y-3">
          <div className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
            Quick Market Intelligence &amp; Analysis Presets
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            <button
              type="button"
              onClick={() => {
                setResearchQuery('Live NIFTY 50 and Sensex market trend, FII/DII activity and sectoral outlook');
                void handleResearch('Live NIFTY 50 and Sensex market trend, FII/DII activity and sectoral outlook');
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <Globe className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-medium text-white">Live Market Research</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResearchQuery('Detailed NSE and BSE market data analysis, volume leaders and indices performance');
                void handleResearch('Detailed NSE and BSE market data analysis, volume leaders and indices performance');
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-medium text-white">NSE/BSE Analysis</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResearchQuery('Reliance Industries latest business verticals, growth drivers and market share');
                void handleResearch('Reliance Industries latest business verticals, growth drivers and market share');
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <Building2 className="h-4 w-4 text-amber-400" />
              <span className="text-xs font-medium text-white">Company Research</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResearchQuery('Technical chart analysis of NIFTY 50 support resistance, moving averages and RSI indicator signals');
                void handleResearch('Technical chart analysis of NIFTY 50 support resistance, moving averages and RSI indicator signals');
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <TrendingUp className="h-4 w-4 text-blue-400" />
              <span className="text-xs font-medium text-white">Technical Charts</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setResearchQuery('TCS fundamental analysis: P/E ratio, ROE, dividend yield, debt to equity and net profit margin');
                void handleResearch('TCS fundamental analysis: P/E ratio, ROE, dividend yield, debt to equity and net profit margin');
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <BookOpen className="h-4 w-4 text-purple-400" />
              <span className="text-xs font-medium text-white">Fundamental Analysis</span>
            </button>
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 800, behavior: 'smooth' });
              }}
              className="flex flex-col items-start gap-1 rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 text-left hover:border-emerald-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <Wallet className="h-4 w-4 text-emerald-300" />
              <span className="text-xs font-medium text-white">Paper Trading ₹10L</span>
            </button>
          </div>
        </section>

        {/* Grounded Market Research + Technical Indicator Calculator */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="glass-card space-y-4 rounded-2xl p-5 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-300" />
                <h3 className="font-display text-sm font-semibold text-white">
                  Grounded NSE / BSE Research &amp; Intelligence
                </h3>
              </div>
              <span className="text-xs text-emerald-200/70">
                {permissions.webSearchGrounding ? 'Search Grounded' : 'Offline Mode'}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleResearch(researchQuery);
              }}
              className="flex flex-col gap-2 sm:flex-row"
            >
              <input
                type="text"
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Ask about NIFTY 50, BANKNIFTY, SENSEX, or any NSE/BSE company..."
                aria-label="Market research query"
                className="min-w-0 flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-sm text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!researchQuery.trim() || researching}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{researching ? 'Analyzing...' : 'Run Analysis'}</span>
              </button>
            </form>

            {researchReport && (
              <div className="space-y-3 border-t border-white/[0.08] pt-4">
                <div className="text-xs text-white/55 tabular-nums">
                  Timestamp: {new Date(researchReport.timestamp).toLocaleString()} ·{' '}
                  {researchReport.grounded ? 'Google Search Grounded' : 'Model Context'}
                </div>
                <MarkdownRenderer content={researchReport.report} />
                {researchReport.sources.length > 0 && (
                  <div className="space-y-1 border-t border-white/[0.08] pt-3">
                    <div className="text-xs font-semibold text-white/80">Verified Sources</div>
                    {researchReport.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-1 text-xs text-emerald-300 hover:underline"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className="glass-card space-y-4 rounded-2xl p-5 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-amber-300" />
              <h3 className="font-display text-sm font-semibold text-white">
                Technical Chart &amp; Indicator Calculator
              </h3>
            </div>
            <form onSubmit={handleComputeIndicators} className="space-y-2.5">
              <label htmlFor="price-series" className="block text-xs text-white/60">
                Closing Prices (comma-separated chronological order)
              </label>
              <textarea
                id="price-series"
                rows={3}
                value={priceSeriesInput}
                onChange={(e) => setPriceSeriesInput(e.target.value)}
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] p-2.5 font-mono text-xs text-white focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
              >
                Compute SMA, EMA, RSI &amp; Volatility
              </button>
            </form>

            {indicators && (
              <div className="grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-3 text-xs">
                <div>
                  <div className="text-white/55">Latest Close</div>
                  <div className="font-mono font-semibold text-white tabular-nums">{formatInr(indicators.latestClose)}</div>
                </div>
                <div>
                  <div className="text-white/55">RSI (14)</div>
                  <div className="font-mono font-semibold text-emerald-300 tabular-nums">{indicators.rsi14 ?? 'N/A'}</div>
                </div>
                <div>
                  <div className="text-white/55">SMA (5) / EMA (12)</div>
                  <div className="font-mono font-semibold text-white tabular-nums">
                    {indicators.sma5 ?? 'N/A'} / {indicators.ema12 ?? 'N/A'}
                  </div>
                </div>
                <div>
                  <div className="text-white/55">Max Drawdown</div>
                  <div className="font-mono font-semibold text-amber-300 tabular-nums">{indicators.maxDrawdownPct}%</div>
                </div>
                <div>
                  <div className="text-white/55">Annualized Volatility</div>
                  <div className="font-mono font-semibold text-white tabular-nums">{indicators.annualizedVolatilityPct}%</div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Simulated Paper Trading Portfolio */}
        <section className="glass-card space-y-5 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Simulated INR Paper Trading Simulator (₹10,00,000 Virtual Capital)
              </h3>
              <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-white/60 tabular-nums">
                <span>
                  Available Cash:{' '}
                  <strong className="font-mono text-white">
                    {formatInr(paperPortfolio.cashBalanceInr)}
                  </strong>
                </span>
                <span>
                  Holdings Value:{' '}
                  <strong className="font-mono text-white">
                    {formatInr(summary.currentValueInr)}
                  </strong>
                </span>
                <span>
                  Total Equity:{' '}
                  <strong className="font-mono text-white">
                    {formatInr(summary.totalEquityInr)}
                  </strong>
                </span>
                <span>
                  Unrealized P&amp;L:{' '}
                  <strong
                    className={`font-mono ${
                      summary.unrealizedPnlInr >= 0
                        ? 'text-emerald-400'
                        : 'text-red-400'
                    }`}
                  >
                    {formatInr(summary.unrealizedPnlInr)} ({summary.totalReturnPct}%)
                  </strong>
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleResetPortfolio}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-white/85 hover:border-emerald-400/40 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reset Virtual ₹10,00,000</span>
            </button>
          </div>

          <form onSubmit={handlePlacePaperOrder} className="grid grid-cols-2 gap-3 sm:grid-cols-6">
            <div>
              <label htmlFor="paper-symbol" className="block text-[11px] font-medium text-white/60">
                Symbol
              </label>
              <input
                id="paper-symbol"
                type="text"
                required
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 font-mono text-xs uppercase text-white focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="paper-exchange" className="block text-[11px] font-medium text-white/60">
                Exchange
              </label>
              <select
                id="paper-exchange"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as 'NSE' | 'BSE')}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-2.5 py-1.5 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
              >
                <option value="NSE">NSE</option>
                <option value="BSE">BSE</option>
              </select>
            </div>
            <div>
              <label htmlFor="paper-side" className="block text-[11px] font-medium text-white/60">
                Side
              </label>
              <select
                id="paper-side"
                value={side}
                onChange={(e) => setSide(e.target.value as 'BUY' | 'SELL')}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-[#07110E] px-2.5 py-1.5 text-xs text-white focus:border-emerald-400/60 focus:outline-none"
              >
                <option value="BUY">BUY (Simulated)</option>
                <option value="SELL">SELL (Simulated)</option>
              </select>
            </div>
            <div>
              <label htmlFor="paper-qty" className="block text-[11px] font-medium text-white/60">
                Quantity
              </label>
              <input
                id="paper-qty"
                type="number"
                min={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 font-mono text-xs text-white tabular-nums focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="paper-price" className="block text-[11px] font-medium text-white/60">
                Price (₹ INR)
              </label>
              <input
                id="paper-price"
                type="number"
                min={0.05}
                step="0.05"
                required
                value={priceInr}
                onChange={(e) => setPriceInr(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 font-mono text-xs text-white tabular-nums focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
              >
                Place Paper Order
              </button>
            </div>
            <div className="col-span-2 sm:col-span-6">
              <input
                type="text"
                value={orderNote}
                onChange={(e) => setOrderNote(e.target.value)}
                placeholder="Trade rationale note..."
                aria-label="Trade note"
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-1.5 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
            </div>
          </form>

          {/* Positions & Order History */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h4 className="mb-2 text-xs font-semibold text-white/80">
                Open Simulated Positions ({paperPortfolio.positions.length})
              </h4>
              {paperPortfolio.positions.length === 0 ? (
                <p className="text-xs text-white/50">No simulated positions held.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-white/[0.02]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-white/[0.04] text-white/60">
                      <tr>
                        <th className="px-3 py-2">Symbol</th>
                        <th className="px-3 py-2 text-right">Qty</th>
                        <th className="px-3 py-2 text-right">Avg Price</th>
                        <th className="px-3 py-2 text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {paperPortfolio.positions.map((pos) => (
                        <tr key={`${pos.exchange}-${pos.symbol}`}>
                          <td className="px-3 py-2 font-mono font-medium text-white">
                            {pos.symbol} ({pos.exchange})
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-white/85 tabular-nums">{pos.quantity}</td>
                          <td className="px-3 py-2 text-right font-mono text-white/85 tabular-nums">
                            {formatInr(pos.avgPriceInr)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-emerald-300 tabular-nums">
                            {formatInr(pos.quantity * pos.lastReferencePriceInr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h4 className="mb-2 text-xs font-semibold text-white/80">
                Simulated Order Ledger ({paperPortfolio.orders.length})
              </h4>
              {paperPortfolio.orders.length === 0 ? (
                <p className="text-xs text-white/50">No simulated orders recorded yet.</p>
              ) : (
                <div className="max-h-52 overflow-y-auto rounded-xl border border-white/[0.08] bg-white/[0.02]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-white/[0.04] text-white/60">
                      <tr>
                        <th className="px-3 py-2">Order</th>
                        <th className="px-3 py-2 text-right">Price</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {paperPortfolio.orders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="px-3 py-2">
                            <span
                              className={`font-semibold ${
                                ord.side === 'BUY'
                                  ? 'text-emerald-400'
                                  : 'text-red-400'
                              }`}
                            >
                              {ord.side}
                            </span>{' '}
                            <span className="font-mono text-white/85">
                              {ord.quantity} {ord.symbol}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-white/85 tabular-nums">
                            {formatInr(ord.priceInr)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-white/85 tabular-nums">
                            {formatInr(ord.totalInr)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
