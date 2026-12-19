import React, { useState } from 'react';
import {
  CheckCircle2,
  FileWarning,
  ShieldAlert,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
  Lock,
  GitBranch,
  Activity,
  Brain,
  BellRing,
  FileCheck2,
} from 'lucide-react';
import { api, actionBadgeClass, formatChannel, formatUSD, riskBarBg, riskColor } from '../api';
import type { ProcessedTransaction, SARDraft } from '../types';

interface TraceDrawerProps {
  record: ProcessedTransaction | null;
  onClose: () => void;
  onFeedbackDone: (txId: string, label: string, reward: number) => void;
}

const STAGE_ICONS = [Activity, GitBranch, Brain, BellRing, FileCheck2];

export const TraceDrawer: React.FC<TraceDrawerProps> = ({ record, onClose, onFeedbackDone }) => {
  const [submitting, setSubmitting] = useState(false);
  const [sar, setSar] = useState<SARDraft | null>(null);
  const [sarLoading, setSarLoading] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  if (!record) return null;

  const stages = [
    record.monitor_output,
    record.pattern_output,
    record.risk_output,
    record.action_output,
    record.compliance_output,
  ];

  const handleFeedback = async (label: 'confirm_fraud' | 'false_positive') => {
    setSubmitting(true);
    setFeedbackMsg(null);
    try {
      const res = await api.submitFeedback(record.tx.tx_id, label, 'Reviewed via AegisNet Console');
      setFeedbackMsg(`RL updated (reward ${res.reward >= 0 ? '+' : ''}${res.reward.toFixed(2)}) & logged to SHA-256 ledger`);
      onFeedbackDone(record.tx.tx_id, res.feedback_status, res.reward);
    } catch (err) {
      setFeedbackMsg(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const openSAR = async () => {
    if (sar) {
      setSar(null);
      return;
    }
    setSarLoading(true);
    try {
      const draft = await api.getSAR(record.tx.tx_id);
      setSar(draft);
    } finally {
      setSarLoading(false);
    }
  };

  const qEntries = Object.entries(record.rl_q_values);
  const maxAbsQ = Math.max(1, ...qEntries.map(([, v]) => Math.abs(v)));

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-borderdim bg-[#0b1120] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-borderdim px-6 py-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-base font-semibold text-white">{record.tx.tx_id}</span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${actionBadgeClass(record.rl_action)}`}>
                {record.rl_action.replace('_', ' ')}
              </span>
              {record.ring_id && (
                <span className="rounded-full border border-fuchsia-500/40 bg-fuchsia-500/15 px-2 py-0.5 font-mono text-[10px] text-fuchsia-300">
                  {record.ring_id}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {formatUSD(record.tx.amount)} via {formatChannel(record.tx.channel)} • {record.tx.account_id} → {record.tx.beneficiary_id} • {record.tx.city}, {record.tx.country}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-borderdim p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Risk summary bar */}
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-borderdim bg-surface p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Composite Risk</div>
              <div className={`mt-1 font-mono text-2xl font-bold tabular-nums ${riskColor(record.composite_risk)}`}>
                {(record.composite_risk * 100).toFixed(1)}%
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div className={`h-full ${riskBarBg(record.composite_risk)}`} style={{ width: `${Math.min(100, record.composite_risk * 100)}%` }} />
              </div>
            </div>
            <div className="rounded-xl border border-borderdim bg-surface p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Pipeline Latency</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-cyan-300">
                {record.total_latency_ms.toFixed(1)}<span className="ml-0.5 text-xs font-normal text-slate-400">ms</span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">5 agents coordinated</div>
            </div>
            <div className="rounded-xl border border-borderdim bg-surface p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Ledger Proof</div>
              <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-emerald-300">
                <Lock className="h-3.5 w-3.5" />
                {record.audit_hash.slice(0, 12)}…
              </div>
              <div className="mt-2 text-[11px] text-slate-400">
                {record.sar_required ? 'SAR filing staged' : 'Standard audit tag'}
              </div>
            </div>
          </div>

          {/* LLM Forensic Consensus Narrative */}
          <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-4">
            <div className="mb-1.5 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                <Sparkles className="h-3.5 w-3.5" />
                LLM Consensus Explanation
              </div>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 font-mono text-[10px] text-cyan-200">
                {record.llm_mode}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-200">{record.llm_narrative}</p>
          </div>

          {/* RL Q-Values Comparison */}
          <div className="rounded-xl border border-borderdim bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200">Reinforcement Learning Q-Values</div>
              <span className="font-mono text-[10px] text-slate-400">state: {record.rl_state}</span>
            </div>
            <div className="space-y-2.5">
              {qEntries.map(([action, qVal]) => {
                const chosen = action === record.rl_action;
                const pct = Math.min(100, (Math.abs(qVal) / maxAbsQ) * 100);
                return (
                  <div key={action} className="grid grid-cols-[120px_1fr_56px] items-center gap-3 text-xs">
                    <span className={`font-mono text-[11px] ${chosen ? 'font-semibold text-white' : 'text-slate-400'}`}>
                      {action} {chosen ? '★' : ''}
                    </span>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-800/80">
                      <div
                        className={`h-full rounded-full ${qVal >= 0 ? (chosen ? 'bg-cyan-400' : 'bg-emerald-500/70') : 'bg-rose-500/70'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={`text-right font-mono text-[11px] tabular-nums ${qVal >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {qVal >= 0 ? '+' : ''}{qVal.toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 5-Agent Execution Trace */}
          <div>
            <h3 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              5-Agent Collaborative Trace
            </h3>
            <div className="space-y-2.5">
              {stages.map((st, idx) => {
                const Icon = STAGE_ICONS[idx];
                const badgeColor =
                  st.status === 'critical'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    : st.status === 'alert'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      : st.status === 'warn'
                        ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                        : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300';
                return (
                  <div key={st.agent_name} className="rounded-xl border border-borderdim bg-surface/90 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-borderdim bg-panel text-cyan-300">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <div>
                          <div className="text-xs font-semibold text-white">
                            {idx + 1}. {st.agent_name}
                          </div>
                          <div className="text-[11px] text-slate-400">{st.domain}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[10px] text-slate-400">{st.latency_ms.toFixed(1)} ms</span>
                        <span className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${badgeColor}`}>
                          {Math.round(st.score * 100)}%
                        </span>
                      </div>
                    </div>
                    <ul className="mt-2.5 space-y-1 border-t border-borderdim/60 pt-2">
                      {st.signals.map((sig, i) => (
                        <li key={i} className="flex items-start gap-2 text-[11px] text-slate-300">
                          <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan-400" />
                          <span>{sig}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Transaction Metadata */}
          <div className="rounded-xl border border-borderdim bg-surface p-3.5 text-[11px]">
            <div className="grid grid-cols-2 gap-y-2 text-slate-300">
              <div><span className="text-slate-500">Device:</span> <span className="font-mono">{record.tx.device_id}</span></div>
              <div><span className="text-slate-500">IP:</span> <span className="font-mono">{record.tx.ip_address}</span></div>
              <div><span className="text-slate-500">Data Source:</span> <span className="font-mono">{record.tx.data_source}</span></div>
              <div><span className="text-slate-500">BIN:</span> <span className="font-mono">{record.tx.card_bin || 'N/A'}</span></div>
            </div>
          </div>

          {/* Inline SAR Draft */}
          {sar && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-4 text-xs">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-semibold text-amber-300">
                  <FileWarning className="h-4 w-4" />
                  {sar.report_type} — {sar.filing_id}
                </span>
                <span className="font-mono text-[10px] text-amber-200">{sar.status}</span>
              </div>
              <pre className="max-h-56 overflow-auto rounded-lg border border-borderdim bg-obsidian p-3 font-mono text-[10px] leading-relaxed text-slate-300">
                {JSON.stringify(sar, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {/* Footer Actions: Analyst RL Feedback & SAR */}
        <div className="border-t border-borderdim bg-surface/90 px-6 py-3.5">
          {feedbackMsg && (
            <div className="mb-2.5 flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {feedbackMsg}
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                disabled={submitting}
                onClick={() => handleFeedback('confirm_fraud')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
              >
                <ThumbsDown className="h-3.5 w-3.5" />
                Confirm Fraud (Train RL)
              </button>
              <button
                disabled={submitting}
                onClick={() => handleFeedback('false_positive')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <ThumbsUp className="h-3.5 w-3.5" />
                Mark Legitimate
              </button>
            </div>
            <button
              onClick={openSAR}
              disabled={sarLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {sar ? 'Hide SAR Draft' : sarLoading ? 'Generating…' : 'Preview SAR Draft'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
