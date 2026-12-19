import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BellRing,
  Brain,
  Cloud,
  FileCheck2,
  GitBranch,
  LayoutDashboard,
  ListFilter,
  Network,
  Pause,
  Play,
  Plus,
  Search,
  Shield,
  ShieldAlert,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  api,
  actionBadgeClass,
  formatChannel,
  formatUSD,
  riskBarBg,
  riskColor,
} from './api';
import type { OverviewData, ProcessedTransaction, ScenarioType } from './types';
import { TraceDrawer } from './components/TraceDrawer';
import { CustomTxModal } from './components/CustomTxModal';
import { GraphExplorer } from './components/GraphExplorer';
import { RLPolicyView } from './components/RLPolicyView';
import { ComplianceView } from './components/ComplianceView';
import { ArchitectureView } from './components/ArchitectureView';

type Tab = 'overview' | 'transactions' | 'graph' | 'rl' | 'compliance' | 'cloud';

const ATTACK_BUTTONS: { id: ScenarioType; label: string; desc: string }[] = [
  { id: 'mule_ring', label: 'Mule Ring', desc: 'Shared device/IP cycle' },
  { id: 'account_takeover', label: 'Account Takeover', desc: 'Dormant drain + high-risk geo' },
  { id: 'structuring', label: 'Structuring', desc: 'Smurfing just under $10K' },
  { id: 'crypto_surge', label: 'Crypto Surge', desc: 'Market spike + sanctioned rail' },
  { id: 'card_testing', label: 'Card Botnet', desc: 'Micro-auth velocity burst' },
];

const AGENT_ICONS = [Activity, GitBranch, Brain, BellRing, FileCheck2];

export default function App() {
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [transactions, setTransactions] = useState<ProcessedTransaction[]>([]);
  const [selectedTx, setSelectedTx] = useState<ProcessedTransaction | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [injecting, setInjecting] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Filters for transaction tab
  const [actionFilter, setActionFilter] = useState('ALL');
  const [channelFilter, setChannelFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const wsRef = useRef<WebSocket | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Initial load
  useEffect(() => {
    api.getOverview().then(setOverview).catch(console.error);
    api.getTransactions({ limit: 80 }).then((r) => setTransactions(r.items)).catch(console.error);
  }, []);

  // Live WebSocket stream with automatic reconnect
  useEffect(() => {
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.overview) {
            setOverview(msg.overview);
          }
          if (msg.record) {
            setTransactions((prev) => {
              const filtered = prev.filter((p) => p.tx.tx_id !== msg.record.tx.tx_id);
              return [msg.record, ...filtered].slice(0, 120);
            });
          }
          if (msg.type === 'attack_injected') {
            showToast(`Injected ${msg.count} coordinated ${msg.scenario.replace('_', ' ')} events`);
            api.getTransactions({ limit: 80 }).then((r) => setTransactions(r.items)).catch(() => {});
          }
        } catch {
          // ignore malformed frame
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
      ws.onerror = () => ws.close();
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [showToast]);

  const togglePause = async () => {
    if (!overview) return;
    const res = await api.controlStream({ paused: !overview.paused });
    setOverview((prev) => (prev ? { ...prev, paused: res.paused } : prev));
    showToast(res.paused ? 'Live transaction stream paused' : 'Live transaction stream resumed');
  };

  const triggerAttack = async (scenario: ScenarioType) => {
    setInjecting(scenario);
    try {
      const res = await api.injectAttack(scenario, scenario === 'mule_ring' ? 4 : 3);
      if (res.transactions.length > 0) {
        setSelectedTx(res.transactions[res.transactions.length - 1]);
      }
      const ov = await api.getOverview();
      setOverview(ov);
    } finally {
      setInjecting(null);
    }
  };

  const filteredTx = useMemo(() => {
    return transactions.filter((t) => {
      if (actionFilter !== 'ALL' && t.rl_action !== actionFilter) return false;
      if (channelFilter !== 'ALL' && t.tx.channel !== channelFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          t.tx.tx_id.toLowerCase().includes(q) ||
          t.tx.account_id.toLowerCase().includes(q) ||
          t.tx.beneficiary_id.toLowerCase().includes(q) ||
          t.tx.country.toLowerCase().includes(q) ||
          t.tx.city.toLowerCase().includes(q) ||
          (t.ring_id && t.ring_id.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, actionFilter, channelFilter, searchQuery]);

  const navItems: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Command Center', icon: LayoutDashboard },
    { id: 'transactions', label: 'Transactions', icon: ListFilter },
    { id: 'graph', label: 'Fraud Graph', icon: Network },
    { id: 'rl', label: 'RL Policy', icon: Brain },
    { id: 'compliance', label: 'Compliance', icon: FileCheck2 },
    { id: 'cloud', label: 'Multi-Cloud', icon: Cloud },
  ];

  return (
    <div className="min-h-screen bg-obsidian text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-borderdim bg-[#080d18]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-500/40 bg-gradient-to-br from-cyan-500/20 to-emerald-500/15 text-cyan-300 shadow-lg shadow-cyan-950/50">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-white">AegisNet</h1>
                <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-cyan-300">
                  5-Agent Autonomous Mesh
                </span>
              </div>
              <p className="text-[11px] text-slate-400">Real-Time Fraud Detection, Graph Analytics &amp; Regulatory Response</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-medium ${
                wsConnected
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${wsConnected ? 'animate-pulse bg-emerald-400' : 'bg-amber-400'}`} />
              {wsConnected ? (overview?.paused ? 'STREAM PAUSED' : 'LIVE FEED') : 'RECONNECTING'}
            </span>

            <button
              onClick={togglePause}
              className="inline-flex items-center gap-1.5 rounded-lg border border-borderdim bg-surface px-2.5 py-1.5 text-xs text-slate-200 transition hover:border-cyan-500/40"
            >
              {overview?.paused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
              {overview?.paused ? 'Resume' : 'Pause'}
            </button>

            <button
              onClick={() => setCustomOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Test Transaction
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 pb-0 sm:px-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium transition ${
                  active
                    ? 'border-cyan-400 text-cyan-300'
                    : 'border-transparent text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {!overview ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-400">
            Connecting to AegisNet multi-agent orchestrator…
          </div>
        ) : (
          <>
            {tab === 'overview' && (
              <div className="space-y-5">
                {/* KPI Strip */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
                  {[
                    {
                      label: 'Transactions Monitored',
                      value: overview.total_processed.toLocaleString(),
                      sub: formatUSD(overview.total_volume_usd),
                      color: 'text-white',
                    },
                    {
                      label: 'Mitigated / Blocked',
                      value: `${overview.total_flagged} / ${overview.total_blocked}`,
                      sub: `${overview.frozen_accounts} accounts frozen`,
                      color: 'text-rose-300',
                    },
                    {
                      label: 'Loss Prevented',
                      value: formatUSD(overview.loss_prevented_usd),
                      sub: `Recall ${(overview.recall * 100).toFixed(0)}% • Prec ${(overview.precision * 100).toFixed(0)}%`,
                      color: 'text-emerald-300',
                    },
                    {
                      label: 'Avg Pipeline Latency',
                      value: `${overview.avg_latency_ms.toFixed(1)} ms`,
                      sub: 'End-to-end 5 agents',
                      color: 'text-cyan-300',
                    },
                    {
                      label: 'Fraud Rings Active',
                      value: String(overview.rings_detected),
                      sub: `${overview.sar_staged} SAR drafts staged`,
                      color: 'text-fuchsia-300',
                    },
                    {
                      label: 'RL Cumulative Reward',
                      value: overview.rl_cumulative_reward.toFixed(1),
                      sub: `Ledger: ${overview.ledger_entries} blocks`,
                      color: 'text-amber-300',
                    },
                  ].map((kpi) => (
                    <div key={kpi.label} className="rounded-2xl border border-borderdim bg-surface p-3.5">
                      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">{kpi.label}</div>
                      <div className={`mt-1 font-mono text-xl font-bold tabular-nums ${kpi.color}`}>{kpi.value}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{kpi.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Live 5-Agent Pipeline Visualizer */}
                <div className="rounded-2xl border border-borderdim bg-surface p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                      <Zap className="h-3.5 w-3.5 text-cyan-400" />
                      Autonomous 5-Agent Collaboration Pipeline
                    </div>
                    <span className="font-mono text-[10px] text-slate-400">
                      LLM Mode: <span className="text-cyan-300">{overview.llm_mode}</span> • Market Mult:{' '}
                      <span className={overview.market_context.risk_multiplier > 1.05 ? 'text-amber-300' : 'text-emerald-300'}>
                        {overview.market_context.risk_multiplier.toFixed(2)}×
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr_auto_1fr] lg:items-stretch">
                    {overview.agents.map((ag, idx) => {
                      const Icon = AGENT_ICONS[idx] || Shield;
                      return (
                        <React.Fragment key={ag.id}>
                          <div className="flex flex-col justify-between rounded-xl border border-borderdim bg-panel/70 p-3 transition hover:border-cyan-500/40">
                            <div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                                  <Icon className="h-3.5 w-3.5" />
                                </span>
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-emerald-300">
                                  Stage {ag.stage}
                                </span>
                              </div>
                              <div className="mt-2 text-xs font-semibold text-white">{ag.name}</div>
                              <div className="text-[10px] text-cyan-300/90">{ag.domain}</div>
                            </div>
                            <div className="mt-3 flex items-center justify-between border-t border-borderdim/70 pt-2 font-mono text-[10px] text-slate-400">
                              <span>{ag.processed} eval</span>
                              <span className="text-amber-300">{ag.flagged} flag</span>
                              <span>{ag.avg_latency_ms}ms</span>
                            </div>
                          </div>
                          {idx < overview.agents.length - 1 && (
                            <div className="hidden items-center justify-center lg:flex">
                              <ArrowRight className="animate-flow h-4 w-4 text-cyan-400/80" />
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>

                {/* Attack Scenario Injector + Market Context */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                  <div className="rounded-2xl border border-borderdim bg-surface p-4 lg:col-span-2">
                    <div className="mb-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Simulate Coordinated Attack Scenarios
                      </div>
                      <span className="text-[10px] text-slate-500">Click to inject live burst through all 5 agents</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                      {ATTACK_BUTTONS.map((btn) => (
                        <button
                          key={btn.id}
                          disabled={injecting !== null}
                          onClick={() => triggerAttack(btn.id)}
                          className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-2.5 text-left transition hover:border-rose-400/60 hover:bg-rose-500/15 disabled:opacity-50"
                        >
                          <div className="text-[11px] font-semibold text-rose-200">
                            {injecting === btn.id ? 'Injecting…' : btn.label}
                          </div>
                          <div className="mt-0.5 text-[10px] leading-tight text-slate-400">{btn.desc}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Market Trends Specialist */}
                  <div className="rounded-2xl border border-borderdim bg-surface p-4">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                        <TrendingUp className="h-3.5 w-3.5" />
                        Market Trends Feed
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {overview.market_context.risk_multiplier.toFixed(2)}× mult
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center font-mono">
                      <div className="rounded-lg bg-panel p-2">
                        <div className="text-[9px] text-slate-400">FX VOL</div>
                        <div className="text-sm font-semibold text-cyan-300">{(overview.market_context.fx_volatility_index * 100).toFixed(0)}%</div>
                      </div>
                      <div className="rounded-lg bg-panel p-2">
                        <div className="text-[9px] text-slate-400">CRYPTO</div>
                        <div className="text-sm font-semibold text-amber-300">{(overview.market_context.crypto_outflow_spike * 100).toFixed(0)}%</div>
                      </div>
                      <div className="rounded-lg bg-panel p-2">
                        <div className="text-[9px] text-slate-400">SURGE</div>
                        <div className="text-sm font-semibold text-rose-300">{(overview.market_context.global_fraud_surge_index * 100).toFixed(0)}%</div>
                      </div>
                    </div>
                    <p className="mt-2 truncate text-[11px] text-slate-400" title={overview.market_context.active_advisory}>
                      {overview.market_context.active_advisory}
                    </p>
                  </div>
                </div>

                {/* Live Chart + Recent Decisions */}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                  <div className="rounded-2xl border border-borderdim bg-surface p-4 lg:col-span-2">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-200">Real-Time Composite Risk Stream (%)</span>
                      <span className="font-mono text-[10px] text-slate-500">last {overview.timeline.length} tx</span>
                    </div>
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={overview.timeline}>
                          <defs>
                            <linearGradient id="riskFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                              <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="label" stroke="#64748b" tick={{ fontSize: 10 }} />
                          <YAxis domain={[0, 100]} stroke="#64748b" tick={{ fontSize: 10 }} />
                          <Tooltip
                            contentStyle={{ backgroundColor: '#0e1524', borderColor: '#1f2c44', fontSize: 11, borderRadius: 8 }}
                          />
                          <Area type="monotone" dataKey="risk" stroke="#fb7185" fill="url(#riskFill)" strokeWidth={2} isAnimationActive={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="overflow-hidden rounded-2xl border border-borderdim bg-surface lg:col-span-3">
                    <div className="flex items-center justify-between border-b border-borderdim px-4 py-3">
                      <span className="text-xs font-semibold text-slate-200">Live Autonomous Decisions</span>
                      <button onClick={() => setTab('transactions')} className="text-[11px] text-cyan-400 hover:underline">
                        View all →
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-borderdim/40">
                      {(transactions.length ? transactions : overview.recent_alerts).slice(0, 10).map((rec) => (
                        <button
                          key={rec.tx.tx_id}
                          onClick={() => setSelectedTx(rec)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition hover:bg-panel/60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-white">{rec.tx.tx_id}</span>
                              <span className="text-[11px] text-slate-400">{rec.tx.account_id} → {rec.tx.beneficiary_id}</span>
                              {rec.ring_id && (
                                <span className="hidden rounded bg-fuchsia-500/20 px-1.5 py-0.5 font-mono text-[9px] text-fuchsia-300 sm:inline">
                                  {rec.ring_id}
                                </span>
                              )}
                            </div>
                            <div className="truncate text-[11px] text-slate-400">
                              {formatChannel(rec.tx.channel)} • {rec.tx.city}, {rec.tx.country} • {rec.monitor_output.signals[0]}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-3">
                            <span className="font-mono text-xs font-semibold tabular-nums text-white">{formatUSD(rec.tx.amount)}</span>
                            <span className={`w-10 text-right font-mono text-xs font-bold tabular-nums ${riskColor(rec.composite_risk)}`}>
                              {Math.round(rec.composite_risk * 100)}%
                            </span>
                            <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${actionBadgeClass(rec.rl_action)}`}>
                              {rec.rl_action.split('_')[0]}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'transactions' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Transaction &amp; Multi-Agent Trace Explorer</h2>
                    <p className="text-xs text-slate-400">Click any row to open full 5-agent reasoning, RL Q-values, and SAR preview</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
                      <input
                        placeholder="Search TX, account, ring, city…"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-56 rounded-lg border border-borderdim bg-surface py-1.5 pl-8 pr-3 text-xs text-white focus:border-cyan-500 focus:outline-none"
                      />
                    </div>
                    <select
                      value={actionFilter}
                      onChange={(e) => setActionFilter(e.target.value)}
                      className="rounded-lg border border-borderdim bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="ALL">All Actions</option>
                      <option value="BLOCK_FREEZE">BLOCK_FREEZE</option>
                      <option value="FLAG_HOLD">FLAG_HOLD</option>
                      <option value="CHALLENGE_MFA">CHALLENGE_MFA</option>
                      <option value="APPROVE">APPROVE</option>
                    </select>
                    <select
                      value={channelFilter}
                      onChange={(e) => setChannelFilter(e.target.value)}
                      className="rounded-lg border border-borderdim bg-surface px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                    >
                      <option value="ALL">All Channels</option>
                      <option value="core_banking_wire">Wire Transfer</option>
                      <option value="ach_transfer">ACH Transfer</option>
                      <option value="instant_payment">Instant Rail</option>
                      <option value="crypto_onramp">Crypto Rail</option>
                      <option value="card_cnp">Card (CNP)</option>
                      <option value="card_pos">Card (POS)</option>
                    </select>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-borderdim bg-surface">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-borderdim bg-panel/60 text-[10px] uppercase tracking-wider text-slate-400">
                          <th className="px-3.5 py-2.5">TX ID</th>
                          <th className="px-3.5 py-2.5">Entities</th>
                          <th className="px-3.5 py-2.5">Channel / Geo</th>
                          <th className="px-3.5 py-2.5 text-right">Amount</th>
                          <th className="px-3.5 py-2.5">Tx / Graph</th>
                          <th className="px-3.5 py-2.5">Composite</th>
                          <th className="px-3.5 py-2.5">RL Action</th>
                          <th className="px-3.5 py-2.5 text-right">Latency</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-borderdim/40">
                        {filteredTx.map((rec) => (
                          <tr
                            key={rec.tx.tx_id}
                            onClick={() => setSelectedTx(rec)}
                            className="cursor-pointer transition hover:bg-panel/60"
                          >
                            <td className="px-3.5 py-2.5">
                              <div className="font-mono font-semibold text-white">{rec.tx.tx_id}</div>
                              <div className="text-[10px] text-slate-500">{rec.tx.timestamp.slice(11, 19)} UTC</div>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="font-mono text-[11px] text-slate-200">{rec.tx.account_id} → {rec.tx.beneficiary_id}</div>
                              {rec.ring_id && <div className="font-mono text-[10px] text-fuchsia-300">{rec.ring_id}</div>}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="text-slate-200">{formatChannel(rec.tx.channel)}</div>
                              <div className="text-[10px] text-slate-500">{rec.tx.city}, {rec.tx.country}</div>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono font-semibold tabular-nums text-white">
                              {formatUSD(rec.tx.amount)}
                            </td>
                            <td className="px-3.5 py-2.5 font-mono text-[11px]">
                              <span className={riskColor(rec.monitor_output.score)}>{Math.round(rec.monitor_output.score * 100)}%</span>
                              <span className="mx-1 text-slate-600">/</span>
                              <span className={riskColor(rec.pattern_output.score)}>{Math.round(rec.pattern_output.score * 100)}%</span>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
                                  <div className={`h-full ${riskBarBg(rec.composite_risk)}`} style={{ width: `${Math.min(100, rec.composite_risk * 100)}%` }} />
                                </div>
                                <span className={`font-mono font-bold tabular-nums ${riskColor(rec.composite_risk)}`}>
                                  {Math.round(rec.composite_risk * 100)}%
                                </span>
                              </div>
                            </td>
                            <td className="px-3.5 py-2.5">
                              <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${actionBadgeClass(rec.rl_action)}`}>
                                {rec.rl_action}
                              </span>
                            </td>
                            <td className="px-3.5 py-2.5 text-right font-mono text-[11px] text-slate-400">
                              {rec.total_latency_ms.toFixed(1)} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {tab === 'graph' && <GraphExplorer />}
            {tab === 'rl' && <RLPolicyView />}
            {tab === 'compliance' && <ComplianceView />}
            {tab === 'cloud' && <ArchitectureView overview={overview} />}
          </>
        )}
      </main>

      {/* Modals & Drawers */}
      <TraceDrawer
        record={selectedTx}
        onClose={() => setSelectedTx(null)}
        onFeedbackDone={(txId, label, reward) => {
          setTransactions((prev) =>
            prev.map((t) => (t.tx.tx_id === txId ? { ...t, feedback_status: label } : t))
          );
          showToast(`Feedback recorded for ${txId} (RL reward ${reward >= 0 ? '+' : ''}${reward.toFixed(2)})`);
        }}
      />

      <CustomTxModal
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        onResult={(rec) => {
          setTransactions((prev) => [rec, ...prev]);
          setSelectedTx(rec);
          api.getOverview().then(setOverview).catch(() => {});
          showToast(`Evaluated ${rec.tx.tx_id} → ${rec.rl_action}`);
        }}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-xl border border-cyan-500/40 bg-[#0d172a] px-4 py-2.5 text-xs font-medium text-cyan-200 shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
