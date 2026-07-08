import { useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import {
  MARKETS,
  runMonteCarlo,
  buildHistogram,
  kellyCriterion,
  riskOfRuin,
} from './lib/simulation';

const PATHS_SHOWN = 60;

const fmtUsd = (v) =>
  '$' + Number(v).toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmtPct = (v, d = 1) => (v * 100).toFixed(d) + '%';

function Stat({ label, value, sub, tone }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className={`stat-value ${tone || ''}`}>{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

function Param({ label, value, onChange, min, max, step, suffix }) {
  return (
    <label className="param">
      <span className="param-label">
        {label}: <b>{value}{suffix}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export default function App() {
  const [market, setMarket] = useState('BTC');
  const [capital, setCapital] = useState(3000);
  const [thresholdPct, setThresholdPct] = useState(1.5);
  const [assumedWinRate, setAssumedWinRate] = useState(60);
  const [riskPct, setRiskPct] = useState(2);
  const [days, setDays] = useState(30);
  const [nPaths, setNPaths] = useState(500);
  const [runId, setRunId] = useState(0);

  const sim = useMemo(() => {
    void runId;
    return runMonteCarlo({
      market,
      capital,
      threshold: thresholdPct / 100,
      riskPerTrade: riskPct / 100,
      days,
      paths: nPaths,
    });
  }, [market, capital, thresholdPct, riskPct, days, nPaths, runId]);

  const pathChartData = useMemo(() => {
    const data = [];
    for (let t = 0; t <= days; t++) {
      const row = { day: t };
      for (let i = 0; i < Math.min(PATHS_SHOWN, sim.equityCurves.length); i++) {
        row[`p${i}`] = sim.equityCurves[i][t];
      }
      data.push(row);
    }
    return data;
  }, [sim, days]);

  const meanEquityCurve = useMemo(() => {
    const data = [];
    for (let t = 0; t <= days; t++) {
      let sum = 0;
      let lo = Infinity;
      let hi = -Infinity;
      for (const c of sim.equityCurves) {
        sum += c[t];
        if (c[t] < lo) lo = c[t];
        if (c[t] > hi) hi = c[t];
      }
      data.push({
        day: t,
        mean: sum / sim.equityCurves.length,
        min: lo,
        max: hi,
      });
    }
    return data;
  }, [sim, days]);

  const histogram = useMemo(() => buildHistogram(sim.finals, 30), [sim]);

  const kellyEmpirical = kellyCriterion(sim.stats.winRate, sim.stats.winLossRatio);
  const kellyAssumed = kellyCriterion(assumedWinRate / 100, 1); // 1:1 payoff at symmetric threshold
  const ror = riskOfRuin(sim.stats.winRate, riskPct / 100);

  const sampleTrades = sim.allTrades.slice(0, 25);

  return (
    <div className="app">
      <header>
        <h1>Automated Trading Simulator</h1>
        <p className="subtitle">
          Monte Carlo (GBM) &middot; Dip-Buy Backtesting &middot; Kelly Criterion &middot; Risk Analytics
        </p>
      </header>

      <section className="panel controls">
        <h2>Parameters</h2>
        <div className="controls-grid">
          <label className="param">
            <span className="param-label">Market</span>
            <select value={market} onChange={(e) => setMarket(e.target.value)}>
              {Object.entries(MARKETS).map(([k, m]) => (
                <option key={k} value={k}>
                  {m.label} (σ={fmtPct(m.sigma)})
                </option>
              ))}
            </select>
          </label>
          <Param label="Capital" value={capital} onChange={setCapital} min={500} max={100000} step={500} suffix=" USD" />
          <Param label="Dip/Rise Threshold" value={thresholdPct} onChange={setThresholdPct} min={0.5} max={10} step={0.1} suffix="%" />
          <Param label="Assumed Win Rate" value={assumedWinRate} onChange={setAssumedWinRate} min={30} max={90} step={1} suffix="%" />
          <Param label="Risk per Trade" value={riskPct} onChange={setRiskPct} min={0.5} max={10} step={0.5} suffix="%" />
          <Param label="Days" value={days} onChange={setDays} min={10} max={365} step={5} suffix="" />
          <Param label="Simulation Paths" value={nPaths} onChange={setNPaths} min={100} max={2000} step={100} suffix="" />
          <button className="run-btn" onClick={() => setRunId((r) => r + 1)}>
            Re-run Simulation
          </button>
        </div>
      </section>

      <section className="stats-grid">
        <Stat label="Win Rate (simulated)" value={fmtPct(sim.stats.winRate)} sub={`${sim.stats.totalTrades} trades across ${nPaths} paths`} tone={sim.stats.winRate >= 0.5 ? 'good' : 'bad'} />
        <Stat label="Avg Max Drawdown" value={fmtPct(sim.stats.avgMaxDD)} tone="bad" />
        <Stat label="Avg Sharpe Ratio" value={sim.stats.avgSharpe.toFixed(2)} tone={sim.stats.avgSharpe >= 1 ? 'good' : ''} />
        <Stat label="Risk of Ruin (50% loss)" value={fmtPct(ror, 2)} tone={ror > 0.05 ? 'bad' : 'good'} />
        <Stat label="Mean Final Equity" value={fmtUsd(sim.stats.meanFinal)} sub={`Median ${fmtUsd(sim.stats.median)}`} />
        <Stat label="5% – 95% Range" value={`${fmtUsd(sim.stats.p5)} – ${fmtUsd(sim.stats.p95)}`} />
      </section>

      <section className="panel">
        <h2>Kelly Criterion</h2>
        <div className="kelly-grid">
          <Stat label="Kelly (assumed inputs)" value={fmtPct(kellyAssumed)} sub={`Win rate ${assumedWinRate}%, 1:1 payoff at ±${thresholdPct}% threshold`} tone={kellyAssumed > 0 ? 'good' : 'bad'} />
          <Stat label="Kelly (empirical, from simulation)" value={fmtPct(kellyEmpirical)} sub={`Win rate ${fmtPct(sim.stats.winRate)}, W/L ratio ${sim.stats.winLossRatio.toFixed(2)}`} tone={kellyEmpirical > 0 ? 'good' : 'bad'} />
          <Stat label="Half-Kelly (recommended)" value={fmtPct(Math.max(0, kellyEmpirical / 2))} sub="Conservative sizing to reduce variance" />
          <Stat label="Your Risk per Trade" value={fmtPct(riskPct / 100)} sub={kellyEmpirical > 0 && riskPct / 100 > kellyEmpirical ? '⚠ Above full Kelly — overbetting' : 'Within Kelly bounds'} tone={kellyEmpirical > 0 && riskPct / 100 > kellyEmpirical ? 'bad' : 'good'} />
        </div>
      </section>

      <section className="panel">
        <h2>Monte Carlo Equity Paths ({Math.min(PATHS_SHOWN, nPaths)} of {nPaths} shown)</h2>
        <ResponsiveContainer width="100%" height={340}>
          <LineChart data={pathChartData}>
            <CartesianGrid stroke="#26293a" strokeDasharray="3 3" />
            <XAxis dataKey="day" stroke="#8b90a8" label={{ value: 'Day', position: 'insideBottom', offset: -2, fill: '#8b90a8' }} />
            <YAxis stroke="#8b90a8" tickFormatter={fmtUsd} width={80} />
            <Tooltip contentStyle={{ background: '#171a26', border: '1px solid #2e3247' }} formatter={(v) => fmtUsd(v)} labelFormatter={(l) => `Day ${l}`} />
            <ReferenceLine y={capital} stroke="#f5b942" strokeDasharray="5 5" />
            {Array.from({ length: Math.min(PATHS_SHOWN, nPaths) }, (_, i) => (
              <Line key={i} dataKey={`p${i}`} dot={false} strokeWidth={1} stroke={`hsl(${200 + (i * 7) % 120}, 70%, ${45 + (i % 4) * 8}%)`} strokeOpacity={0.5} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </section>

      <div className="two-col">
        <section className="panel">
          <h2>Final Equity Distribution</h2>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={histogram}>
              <CartesianGrid stroke="#26293a" strokeDasharray="3 3" />
              <XAxis dataKey="binLabel" stroke="#8b90a8" tick={{ fontSize: 10 }} interval={4} />
              <YAxis stroke="#8b90a8" />
              <Tooltip contentStyle={{ background: '#171a26', border: '1px solid #2e3247' }} />
              <Bar dataKey="count" fill="#5b8def" isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </section>

        <section className="panel">
          <h2>Mean Equity Curve (with min/max envelope)</h2>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={meanEquityCurve}>
              <CartesianGrid stroke="#26293a" strokeDasharray="3 3" />
              <XAxis dataKey="day" stroke="#8b90a8" />
              <YAxis stroke="#8b90a8" tickFormatter={fmtUsd} width={80} domain={['auto', 'auto']} />
              <Tooltip contentStyle={{ background: '#171a26', border: '1px solid #2e3247' }} formatter={(v) => fmtUsd(v)} labelFormatter={(l) => `Day ${l}`} />
              <ReferenceLine y={capital} stroke="#f5b942" strokeDasharray="5 5" />
              <Line dataKey="max" stroke="#3ecf8e" dot={false} strokeDasharray="4 4" isAnimationActive={false} />
              <Line dataKey="mean" stroke="#5b8def" dot={false} strokeWidth={2.5} isAnimationActive={false} />
              <Line dataKey="min" stroke="#f0616d" dot={false} strokeDasharray="4 4" isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </section>
      </div>

      <div className="two-col">
        <section className="panel">
          <h2>Probability Table</h2>
          <table className="data-table">
            <thead>
              <tr><th>Outcome</th><th>Probability</th></tr>
            </thead>
            <tbody>
              <tr><td>P(profit &gt; 0)</td><td className={sim.probabilities.profitPositive >= 0.5 ? 'good' : 'bad'}>{fmtPct(sim.probabilities.profitPositive)}</td></tr>
              <tr><td>P(profit &gt; 10%)</td><td>{fmtPct(sim.probabilities.profitOver10)}</td></tr>
              <tr><td>P(profit &gt; 25%)</td><td>{fmtPct(sim.probabilities.profitOver25)}</td></tr>
              <tr><td>P(loss &gt; 20%)</td><td className={sim.probabilities.lossOver20 > 0.1 ? 'bad' : 'good'}>{fmtPct(sim.probabilities.lossOver20)}</td></tr>
            </tbody>
          </table>
          <p className="note">
            Strategy: buy after a {thresholdPct}% dip, sell after a {thresholdPct}% rise, over {days} days.
            Market volatility — BTC σ=3.2%, Gold σ=1.0%, EUR/USD σ=0.6% (daily).
          </p>
        </section>

        <section className="panel">
          <h2>Trade Log (first {sampleTrades.length} trades)</h2>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th><th>Entry Day</th><th>Exit Day</th><th>Entry</th><th>Exit</th><th>Return</th><th>P&amp;L</th><th>Equity</th><th>Result</th>
                </tr>
              </thead>
              <tbody>
                {sampleTrades.map((t, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{t.entryDay}</td>
                    <td>{t.exitDay}</td>
                    <td>{t.entryPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                    <td>{t.exitPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })}</td>
                    <td className={t.returnPct >= 0 ? 'good' : 'bad'}>{fmtPct(t.returnPct, 2)}</td>
                    <td className={t.pnl >= 0 ? 'good' : 'bad'}>{fmtUsd(t.pnl)}</td>
                    <td>{fmtUsd(t.equityAfter)}</td>
                    <td className={t.result === 'WIN' ? 'good' : 'bad'}>{t.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <footer>
        Simulated results only — geometric Brownian motion with zero drift. Not financial advice.
      </footer>
    </div>
  );
}
