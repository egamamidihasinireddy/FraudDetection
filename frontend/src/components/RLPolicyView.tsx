import React, { useEffect, useState } from 'react';
import { Brain, Play, RefreshCw } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, actionBadgeClass, formatUSD } from '../api';
import type { RLStatus } from '../types';

export const RLPolicyView: React.FC = () => {
  const [data, setData] = useState<RLStatus | null>(null);
  const [training, setTraining] = useState(false);

  const load = async () => {
    setData(await api.getRLStatus());
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, []);

  const runEpoch = async () => {
    setTraining(true);
    try {
      const res = await api.runRLEpoch();
      setData(res.status);
    } finally {
      setTraining(false);
    }
  };

  if (!data) {
    return <div className="p-8 text-center text-xs text-slate-400">Loading Reinforcement Learning Policy…</div>;
  }

  const actionDist = Object.entries(data.action_counts).map(([action, count]) => ({ action, count }));

  const qCellBg = (val: number, isBest: boolean) => {
    if (isBest) return 'bg-cyan-500/25 border-cyan-400/50 text-cyan-100 font-semibold';
    if (val >= 3) return 'bg-emerald-500/15 border-emerald-500/25 text-emerald-300';
    if (val >= 0) return 'bg-slate-800/60 border-borderdim text-slate-300';
    if (val <= -5) return 'bg-rose-500/20 border-rose-500/30 text-rose-300';
    return 'bg-amber-500/10 border-amber-500/20 text-amber-200';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Brain className="h-4 w-4 text-cyan-400" />
            Reinforcement Learning Decision Policy (Contextual Q-Learning)
          </h2>
          <p className="text-xs text-slate-400">
            Online Q-table balancing fraud loss prevention against customer friction cost across 18 multi-agent risk states
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderdim bg-surface px-3 py-1.5 text-xs text-slate-300 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            onClick={runEpoch}
            disabled={training}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {training ? 'Training 24 Episodes…' : 'Run RL Training Epoch'}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: 'Cumulative Reward', value: data.cumulative_reward.toFixed(1), cls: 'text-cyan-300' },
          { label: 'Loss Prevented', value: formatUSD(data.loss_prevented_usd), cls: 'text-emerald-300' },
          { label: 'Fraud Slipped', value: formatUSD(data.fraud_slipped_usd), cls: 'text-rose-300' },
          { label: 'Friction Cost (FP)', value: formatUSD(data.false_positive_cost_usd), cls: 'text-amber-300' },
          { label: 'Policy Updates / ε', value: `${data.updates_count} / ${data.epsilon.toFixed(3)}`, cls: 'text-white' },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-borderdim bg-surface p-3.5">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">{k.label}</div>
            <div className={`mt-1 font-mono text-xl font-bold tabular-nums ${k.cls}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-borderdim bg-surface p-4 lg:col-span-2">
          <div className="mb-3 text-xs font-semibold text-slate-200">Cumulative RL Reward Trajectory</div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.reward_history}>
                <defs>
                  <linearGradient id="rlGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="step" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0e1524', borderColor: '#1f2c44', fontSize: 11, borderRadius: 8 }}
                />
                <Area type="monotone" dataKey="cumulative_reward" stroke="#22d3ee" fill="url(#rlGrad)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl border border-borderdim bg-surface p-4">
          <div className="mb-3 text-xs font-semibold text-slate-200">Policy Action Distribution</div>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={actionDist} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                <XAxis type="number" stroke="#64748b" tick={{ fontSize: 10 }} />
                <YAxis type="category" dataKey="action" stroke="#94a3b8" tick={{ fontSize: 9 }} width={95} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0e1524', borderColor: '#1f2c44', fontSize: 11, borderRadius: 8 }}
                />
                <Bar dataKey="count" fill="#38bdf8" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Q-Table Matrix */}
      <div className="rounded-2xl border border-borderdim bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Q-Value Policy Heatmap (TX=Monitor Risk | GR=Graph Risk | MK=Market Regime)
          </h3>
          <span className="font-mono text-[10px] text-slate-400">learning rate α = {data.alpha}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-borderdim text-[10px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">State</th>
                <th className="px-2 py-2 text-center">APPROVE</th>
                <th className="px-2 py-2 text-center">CHALLENGE_MFA</th>
                <th className="px-2 py-2 text-center">FLAG_HOLD</th>
                <th className="px-2 py-2 text-center">BLOCK_FREEZE</th>
                <th className="py-2 pl-3">Optimal Policy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderdim/40 font-mono text-[11px]">
              {data.q_matrix.map((row) => (
                <tr key={row.state} className="hover:bg-panel/40">
                  <td className="py-1.5 pr-3 text-slate-200">{row.state}</td>
                  {(['APPROVE', 'CHALLENGE_MFA', 'FLAG_HOLD', 'BLOCK_FREEZE'] as const).map((act) => {
                    const v = row.q_values[act];
                    return (
                      <td key={act} className="px-1 py-1 text-center">
                        <span className={`inline-block w-full rounded border px-2 py-0.5 tabular-nums ${qCellBg(v, row.best_action === act)}`}>
                          {v >= 0 ? '+' : ''}{v.toFixed(2)}
                        </span>
                      </td>
                    );
                  })}
                  <td className="py-1.5 pl-3">
                    <span className={`rounded border px-2 py-0.5 font-sans text-[10px] font-semibold ${actionBadgeClass(row.best_action)}`}>
                      {row.best_action}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Analyst Feedback Log */}
      {data.feedback_log.length > 0 && (
        <div className="rounded-2xl border border-borderdim bg-surface p-4">
          <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
            Human-in-the-Loop Feedback Updates
          </h3>
          <div className="space-y-2 text-xs">
            {data.feedback_log.slice(0, 8).map((f, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-borderdim bg-panel/60 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-white">{f.tx_id}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${f.label === 'fraud' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                    {f.label.toUpperCase()}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400">{f.state} → {f.action}</span>
                </div>
                <div className="font-mono text-[11px] text-cyan-300">
                  Q: {f.q_before.toFixed(2)} → {f.q_after.toFixed(2)} (r={f.reward >= 0 ? '+' : ''}{f.reward.toFixed(2)})
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
