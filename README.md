# Automated Trading Simulator

A professional automated trading simulator built with **React** and **Recharts**, featuring Monte Carlo simulation, strategy backtesting, Kelly Criterion position sizing, and full risk analytics — all in a dark, interactive UI.

**Live demo:** https://dist-bngbsepk.devinapps.com

## Features

### 1. Monte Carlo Simulation (GBM)
Simulates **500 random price paths** (configurable 100–2000) using **Geometric Brownian Motion** with zero drift:

```
S(t+1) = S(t) · exp((μ − σ²/2) + σ·Z),  Z ~ N(0, 1)
```

Daily volatilities per market:
| Market | Daily σ |
|---|---|
| Bitcoin (BTC) | 3.2% |
| Gold (XAU/USD) | 1.0% |
| Forex (EUR/USD) | 0.6% |

Random normals are generated with the Box–Muller transform.

### 2. Backtesting Strategy (Dip-Buy / Rise-Sell)
For each simulated path over 30 days (configurable):
- **Buy** when price dips **1.5%** below the running reference high.
- **Sell** when price rises **1.5%** above the entry price.
- Any open position is closed at the final price.
- Position size = `equity × risk_per_trade / threshold`, so a full adverse move at the threshold risks exactly the configured fraction of equity (2% by default).

### 3. Kelly Criterion
Optimal bet fraction: `f* = p − (1 − p) / b`, where `p` is win rate and `b` is the win/loss payoff ratio. Shown three ways:
- **Assumed**: from the user's assumed win rate (60%) at a 1:1 payoff.
- **Empirical**: from the simulated win rate and average win/loss ratio.
- **Half-Kelly**: conservative recommendation, with an overbetting warning when the configured risk per trade exceeds full Kelly.

### 4. Risk Metrics
- **Win Rate** — winning trades / total trades across all paths.
- **Max Drawdown** — average of per-path peak-to-trough equity declines.
- **Sharpe Ratio** — annualized (√252) mean/σ of daily equity returns.
- **Risk of Ruin** — classic formula `((1 − edge)/(1 + edge))^U`, where U is the number of losing risk-units to a 50% capital loss.

### 5. Interactive Recharts Visualizations
- **Monte Carlo equity paths** (60 sampled paths with starting-capital reference line)
- **Final equity distribution histogram** (30 bins)
- **Mean equity curve** with min/max envelope

### 6. Adjustable Parameters
Capital ($3,000), dip/rise threshold (1.5%), assumed win rate (60%), risk per trade (2%), days (30), and simulation path count (500) — all live-updating sliders, plus a Re-run button for fresh random draws.

### 7. Probability Table
Estimated from the simulated final-equity distribution:
- P(profit > 0)
- P(profit > 10%)
- P(profit > 25%)
- P(loss > 20%)

### 8. Trade Log
Per-trade record: entry/exit day and price, return %, P&L, running equity, and WIN/LOSS result.

## Tech Stack
- React 19 + Vite
- Recharts
- Pure-JS simulation engine (`src/lib/simulation.js`) — no backend required

## Development

```bash
npm install
npm run dev      # local dev server
npm run build    # production build to dist/
npm run lint
```

## Deployment
Static build (`dist/`) deployable to any static host (Vercel, Netlify, devinapps, etc.).

## Disclaimer
Simulated results only — geometric Brownian motion with zero drift. Not financial advice.
