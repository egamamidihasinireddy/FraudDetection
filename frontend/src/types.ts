export type ActionType = 'APPROVE' | 'CHALLENGE_MFA' | 'FLAG_HOLD' | 'BLOCK_FREEZE';

export type ScenarioType =
  | 'normal'
  | 'mule_ring'
  | 'account_takeover'
  | 'structuring'
  | 'crypto_surge'
  | 'card_testing';

export interface TransactionEvent {
  tx_id: string;
  timestamp: string;
  account_id: string;
  beneficiary_id: string;
  merchant_id: string;
  channel: string;
  amount: number;
  currency: string;
  device_id: string;
  ip_address: string;
  country: string;
  city: string;
  lat: number;
  lon: number;
  card_bin?: string | null;
  data_source: string;
  scenario_tag: ScenarioType;
  ground_truth_fraud: boolean;
  metadata: Record<string, unknown>;
}

export interface MarketContext {
  timestamp: string;
  fx_volatility_index: number;
  crypto_outflow_spike: number;
  global_fraud_surge_index: number;
  high_risk_regions: string[];
  active_advisory: string;
  risk_multiplier: number;
}

export interface AgentOutput {
  agent_name: string;
  domain: string;
  status: 'clear' | 'warn' | 'alert' | 'critical';
  score: number;
  latency_ms: number;
  signals: string[];
  details: Record<string, unknown>;
}

export interface ProcessedTransaction {
  tx: TransactionEvent;
  market_context: MarketContext;
  monitor_output: AgentOutput;
  pattern_output: AgentOutput;
  risk_output: AgentOutput;
  action_output: AgentOutput;
  compliance_output: AgentOutput;
  composite_risk: number;
  rl_state: string;
  rl_action: ActionType;
  rl_q_values: Record<string, number>;
  llm_narrative: string;
  llm_mode: string;
  total_latency_ms: number;
  audit_hash: string;
  feedback_status?: string | null;
  feedback_at?: string | null;
  ring_id?: string | null;
  sar_required: boolean;
}

export interface AgentTelemetry {
  id: string;
  stage: number;
  name: string;
  domain: string;
  role: string;
  processed: number;
  flagged: number;
  avg_latency_ms: number;
  status: string;
  graph_nodes?: number;
  graph_edges?: number;
  rings_detected?: number;
  llm_mode?: string;
  rl_updates?: number;
  frozen_accounts?: number;
  blocked?: number;
  held?: number;
  challenged?: number;
  ledger_entries?: number;
  sar_staged?: number;
}

export interface TimelinePoint {
  idx: number;
  label: string;
  risk: number;
  amount: number;
  latency_ms: number;
  blocked: number;
  flagged: number;
  action: ActionType;
}

export interface CloudRegion {
  region: string;
  role: string;
  status: string;
  latency_ms: number;
  tls: string;
}

export interface OverviewData {
  total_processed: number;
  total_flagged: number;
  total_blocked: number;
  total_volume_usd: number;
  loss_prevented_usd: number;
  fraud_slipped_usd: number;
  false_positive_cost_usd: number;
  avg_latency_ms: number;
  precision: number;
  recall: number;
  rl_cumulative_reward: number;
  rl_epsilon: number;
  llm_mode: string;
  frozen_accounts: number;
  rings_detected: number;
  sar_staged: number;
  ledger_entries: number;
  paused: boolean;
  interval_ms: number;
  attack_probability: number;
  market_context: MarketContext;
  data_source_counts: Record<string, number>;
  channel_counts: Record<string, number>;
  scenario_counts: Record<string, number>;
  action_counts: Record<string, number>;
  timeline: TimelinePoint[];
  agents: AgentTelemetry[];
  recent_alerts: ProcessedTransaction[];
  multi_cloud: CloudRegion[];
}

export interface GraphNode {
  id: string;
  label: string;
  kind: 'account' | 'device' | 'ip' | 'beneficiary' | 'merchant';
  risk: number;
  flagged: boolean;
  tx_count: number;
  total_amount: number;
  degree: number;
  ppr: number;
}

export interface GraphEdge {
  source: string;
  target: string;
  rel: string;
  weight: number;
  count: number;
}

export interface GraphSnapshot {
  nodes: GraphNode[];
  edges: GraphEdge[];
  rings: { ring_id: string; accounts: string[]; size: number }[];
  total_graph_nodes: number;
  total_graph_edges: number;
}

export interface RLStatus {
  alpha: number;
  epsilon: number;
  updates_count: number;
  cumulative_reward: number;
  loss_prevented_usd: number;
  fraud_slipped_usd: number;
  false_positive_cost_usd: number;
  action_counts: Record<string, number>;
  q_matrix: { state: string; q_values: Record<string, number>; best_action: string }[];
  reward_history: { step: number; reward: number; cumulative_reward: number; epsilon: number; source: string }[];
  feedback_log: {
    timestamp: string;
    tx_id: string;
    state: string;
    action: string;
    label: string;
    reward: number;
    q_before: number;
    q_after: number;
    note: string;
  }[];
}

export interface AuditEntry {
  seq: number;
  timestamp: string;
  tx_id: string;
  event_type: string;
  account_id: string;
  channel: string;
  amount: number;
  composite_risk: number;
  action: string;
  rl_state: string;
  llm_narrative: string;
  frameworks: string[];
  sar_required: boolean;
  payload: Record<string, unknown>;
  prev_hash: string;
  entry_hash: string;
}

export interface ChainVerification {
  valid: boolean;
  entries_checked: number;
  head_hash?: string;
  verified_at?: string;
  broken_at_seq?: number;
  reason?: string;
}

export interface SARDraft {
  report_type: string;
  filing_id: string;
  generated_at: string;
  status: string;
  subject: Record<string, string>;
  suspicious_activity: Record<string, unknown>;
  indicators: string[];
  narrative: string;
  audit_hash: string;
  regulatory_frameworks: string[];
}
