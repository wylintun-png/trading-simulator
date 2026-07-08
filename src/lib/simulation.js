// Trading simulation engine: GBM Monte Carlo, dip-buy backtest, Kelly, risk metrics.

export const MARKETS = {
  BTC: { label: 'Bitcoin (BTC)', sigma: 0.032, startPrice: 60000 },
  GOLD: { label: 'Gold (XAU/USD)', sigma: 0.01, startPrice: 2300 },
  EURUSD: { label: 'Forex (EUR/USD)', sigma: 0.006, startPrice: 1.08 },
};

function randn() {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Geometric Brownian Motion price path (daily steps, drift mu = 0 by default).
export function gbmPath(startPrice, sigma, days, mu = 0) {
  const path = [startPrice];
  for (let t = 1; t <= days; t++) {
    const dW = randn();
    const next = path[t - 1] * Math.exp((mu - 0.5 * sigma * sigma) + sigma * dW);
    path.push(next);
  }
  return path;
}

// Backtest a single price path: buy after `threshold` dip from last reference,
// sell after `threshold` rise from entry. Risk `riskPerTrade` of equity per trade.
export function backtestPath(path, params) {
  const { capital, threshold, riskPerTrade } = params;
  let equity = capital;
  const equityCurve = [equity];
  const trades = [];
  let inPosition = false;
  let entryPrice = 0;
  let entryDay = 0;
  let refPrice = path[0];

  for (let t = 1; t < path.length; t++) {
    const price = path[t];
    if (!inPosition) {
      if (price <= refPrice * (1 - threshold)) {
        inPosition = true;
        entryPrice = price;
        entryDay = t;
      } else if (price > refPrice) {
        refPrice = price;
      }
    } else if (price >= entryPrice * (1 + threshold)) {
      const positionSize = (equity * riskPerTrade) / threshold;
      const ret = price / entryPrice - 1;
      const pnl = positionSize * ret;
      equity += pnl;
      trades.push({
        entryDay,
        exitDay: t,
        entryPrice,
        exitPrice: price,
        returnPct: ret,
        pnl,
        equityAfter: equity,
        result: pnl >= 0 ? 'WIN' : 'LOSS',
      });
      inPosition = false;
      refPrice = price;
    }
  }

  // Close any open position at the final price.
  if (inPosition) {
    const price = path[path.length - 1];
    const positionSize = (equity * riskPerTrade) / threshold;
    const ret = price / entryPrice - 1;
    const pnl = positionSize * ret;
    equity += pnl;
    trades.push({
      entryDay,
      exitDay: path.length - 1,
      entryPrice,
      exitPrice: price,
      returnPct: ret,
      pnl,
      equityAfter: equity,
      result: pnl >= 0 ? 'WIN' : 'LOSS',
    });
  }

  // Daily mark-to-market equity curve (approximate: equity changes on exits).
  let eq = capital;
  let tradeIdx = 0;
  for (let t = 1; t < path.length; t++) {
    while (tradeIdx < trades.length && trades[tradeIdx].exitDay === t) {
      eq = trades[tradeIdx].equityAfter;
      tradeIdx++;
    }
    equityCurve.push(eq);
  }

  return { equity, equityCurve, trades };
}

export function kellyCriterion(winRate, winLossRatio) {
  if (winLossRatio <= 0) return 0;
  return winRate - (1 - winRate) / winLossRatio;
}

export function maxDrawdown(curve) {
  let peak = curve[0];
  let maxDD = 0;
  for (const v of curve) {
    if (v > peak) peak = v;
    const dd = (peak - v) / peak;
    if (dd > maxDD) maxDD = dd;
  }
  return maxDD;
}

export function sharpeRatio(curve) {
  const rets = [];
  for (let i = 1; i < curve.length; i++) {
    rets.push(curve[i] / curve[i - 1] - 1);
  }
  const n = rets.length;
  if (n === 0) return 0;
  const mean = rets.reduce((a, b) => a + b, 0) / n;
  const variance = rets.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  if (std === 0) return 0;
  return (mean / std) * Math.sqrt(252);
}

// Risk of ruin (fixed fractional): probability of losing the ruin threshold
// given win rate p and risk per trade, estimated with the classic formula.
export function riskOfRuin(winRate, riskPerTrade, ruinThreshold = 0.5) {
  if (winRate >= 1) return 0;
  if (winRate <= 0) return 1;
  const edge = 2 * winRate - 1;
  if (edge <= 0) return 1;
  const units = Math.log(1 - ruinThreshold) / Math.log(1 - riskPerTrade);
  const ror = Math.pow((1 - edge) / (1 + edge), units);
  return Math.min(1, Math.max(0, ror));
}

export function runMonteCarlo(params) {
  const { market, paths: nPaths, days, capital } = params;
  const { sigma, startPrice } = MARKETS[market];
  const results = [];
  const pricePaths = [];
  const equityCurves = [];

  for (let i = 0; i < nPaths; i++) {
    const path = gbmPath(startPrice, sigma, days);
    const bt = backtestPath(path, params);
    results.push(bt);
    pricePaths.push(path);
    equityCurves.push(bt.equityCurve);
  }

  const finals = results.map((r) => r.equity);
  const returns = finals.map((f) => f / capital - 1);
  const allTrades = results.flatMap((r) => r.trades);
  const wins = allTrades.filter((t) => t.pnl >= 0).length;
  const winRate = allTrades.length > 0 ? wins / allTrades.length : 0;

  const avgWin =
    allTrades.filter((t) => t.pnl >= 0).reduce((a, t) => a + t.pnl, 0) /
      Math.max(1, wins) || 0;
  const losses = allTrades.length - wins;
  const avgLoss =
    Math.abs(
      allTrades.filter((t) => t.pnl < 0).reduce((a, t) => a + t.pnl, 0)
    ) / Math.max(1, losses) || 0;
  const winLossRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 3 : 1;

  const meanFinal = finals.reduce((a, b) => a + b, 0) / finals.length;
  const sorted = [...finals].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p5 = sorted[Math.floor(sorted.length * 0.05)];
  const p95 = sorted[Math.floor(sorted.length * 0.95)];

  const avgMaxDD =
    results.reduce((a, r) => a + maxDrawdown(r.equityCurve), 0) / results.length;
  const avgSharpe =
    results.reduce((a, r) => a + sharpeRatio(r.equityCurve), 0) / results.length;

  const probabilities = {
    profitPositive: returns.filter((r) => r > 0).length / returns.length,
    profitOver10: returns.filter((r) => r > 0.1).length / returns.length,
    profitOver25: returns.filter((r) => r > 0.25).length / returns.length,
    lossOver20: returns.filter((r) => r < -0.2).length / returns.length,
  };

  return {
    pricePaths,
    equityCurves,
    finals,
    returns,
    allTrades,
    stats: {
      winRate,
      avgWin,
      avgLoss,
      winLossRatio,
      meanFinal,
      median,
      p5,
      p95,
      avgMaxDD,
      avgSharpe,
      totalTrades: allTrades.length,
      avgTradesPerPath: allTrades.length / results.length,
    },
    probabilities,
  };
}

export function buildHistogram(finals, bins = 30) {
  const min = Math.min(...finals);
  const max = Math.max(...finals);
  const width = (max - min) / bins || 1;
  const hist = Array.from({ length: bins }, (_, i) => ({
    bin: min + i * width,
    binLabel: `$${Math.round(min + (i + 0.5) * width).toLocaleString()}`,
    count: 0,
  }));
  for (const f of finals) {
    let idx = Math.floor((f - min) / width);
    if (idx >= bins) idx = bins - 1;
    if (idx < 0) idx = 0;
    hist[idx].count++;
  }
  return hist;
}
