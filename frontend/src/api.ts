import type {
  AuditEntry,
  ChainVerification,
  GraphSnapshot,
  OverviewData,
  ProcessedTransaction,
  RLStatus,
  SARDraft,
  ScenarioType,
} from './types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getOverview: () => fetchJson<OverviewData>('/api/overview'),
  getTransactions: (params: {
    limit?: number;
    action?: string;
    channel?: string;
    min_risk?: number;
    search?: string;
  } = {}) => {
    const qs = new URLSearchParams();
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.action && params.action !== 'ALL') qs.set('action', params.action);
    if (params.channel && params.channel !== 'ALL') qs.set('channel', params.channel);
    if (params.min_risk) qs.set('min_risk', String(params.min_risk));
    if (params.search) qs.set('search', params.search);
    return fetchJson<{ items: ProcessedTransaction[]; total: number }>(`/api/transactions?${qs.toString()}`);
  },
  getGraph: () => fetchJson<GraphSnapshot>('/api/graph?max_nodes=90'),
  getRLStatus: () => fetchJson<RLStatus>('/api/rl/status'),
  runRLEpoch: () => fetchJson<{ result: Record<string, number>; status: RLStatus }>('/api/rl/epoch', { method: 'POST' }),
  submitFeedback: (tx_id: string, label: 'confirm_fraud' | 'false_positive', analyst_note = '') =>
    fetchJson<{ tx_id: string; feedback_status: string; reward: number; rl_state: string; audit_hash: string }>(
      '/api/rl/feedback',
      { method: 'POST', body: JSON.stringify({ tx_id, label, analyst_note }) }
    ),
  injectAttack: (scenario: ScenarioType, burst_size = 4) =>
    fetchJson<{ scenario: string; count: number; transactions: ProcessedTransaction[] }>(
      '/api/simulate/attack',
      { method: 'POST', body: JSON.stringify({ scenario, burst_size }) }
    ),
  submitCustomTx: (payload: Record<string, unknown>) =>
    fetchJson<ProcessedTransaction>('/api/simulate/custom', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  controlStream: (payload: { paused?: boolean; interval_ms?: number; attack_probability?: number }) =>
    fetchJson<{ paused: boolean; interval_ms: number; attack_probability: number }>('/api/stream/control', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getLedger: (limit = 100, sar_only = false) =>
    fetchJson<{ entries: AuditEntry[]; total_entries: number; sar_staged: number }>(
      `/api/compliance/ledger?limit=${limit}&sar_only=${sar_only}`
    ),
  verifyChain: () => fetchJson<ChainVerification>('/api/compliance/verify'),
  getSAR: (tx_id: string) => fetchJson<SARDraft>(`/api/compliance/sar/${tx_id}`),
};

export function formatUSD(val: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: val >= 1000 ? 0 : 2,
  }).format(val);
}

export function formatChannel(ch: string): string {
  const map: Record<string, string> = {
    core_banking_wire: 'Wire Transfer',
    ach_transfer: 'ACH Transfer',
    card_cnp: 'Card (CNP)',
    card_pos: 'Card (POS)',
    instant_payment: 'Instant Rail',
    crypto_onramp: 'Crypto Rail',
  };
  return map[ch] || ch;
}

export function actionBadgeClass(action: string): string {
  switch (action) {
    case 'BLOCK_FREEZE':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    case 'FLAG_HOLD':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
    case 'CHALLENGE_MFA':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40';
    case 'APPROVE':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    default:
      return 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  }
}

export function riskColor(score: number): string {
  if (score >= 0.75) return 'text-rose-400';
  if (score >= 0.52) return 'text-amber-400';
  if (score >= 0.30) return 'text-sky-400';
  return 'text-emerald-400';
}

export function riskBarBg(score: number): string {
  if (score >= 0.75) return 'bg-rose-500';
  if (score >= 0.52) return 'bg-amber-500';
  if (score >= 0.30) return 'bg-sky-500';
  return 'bg-emerald-500';
}
