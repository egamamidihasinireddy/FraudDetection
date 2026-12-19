import React from 'react';
import { Cloud, Database, Globe2, Lock, Server, ShieldCheck, Cpu } from 'lucide-react';
import type { OverviewData } from '../types';

interface ArchitectureViewProps {
  overview: OverviewData;
}

export const ArchitectureView: React.FC<ArchitectureViewProps> = ({ overview }) => {
  const sources = [
    {
      name: 'Core Banking Systems',
      desc: 'ACH, SWIFT/Wire rails, account age, balance velocity & KYC tier profiles',
      count: overview.data_source_counts.core_banking ?? 0,
      protocol: 'ISO 20022 / mTLS Kafka',
    },
    {
      name: 'Payment Gateways',
      desc: 'Card CNP/POS, instant rails, device fingerprints, BIN metadata & geo-IP',
      count: overview.data_source_counts.payment_gateway ?? 0,
      protocol: 'gRPC Streaming / OAuth2',
    },
    {
      name: 'Fraud Databases',
      desc: 'Consortium watchlists, compromised BIN dumps, mule hashes & sanctioned entities',
      count: overview.data_source_counts.fraud_database ?? 0,
      protocol: 'Redis Cluster / Encrypted Lookup',
    },
    {
      name: 'Market Feeds',
      desc: 'FX volatility indices, crypto off-ramp surge telemetry & regional risk advisories',
      count: overview.data_source_counts.market_feed ?? 0,
      protocol: 'WebSocket Feed / Signed JSON',
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold text-white">
          <Cloud className="h-4 w-4 text-cyan-400" />
          Secure Multi-Cloud Topology & Enterprise Stack
        </h2>
        <p className="text-xs text-slate-400">
          Active-active deployment blueprint backed by Docker, Kubernetes, and Terraform manifests in <code className="text-cyan-300">infra/</code>
        </p>
      </div>

      {/* Multi-Cloud Regions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {overview.multi_cloud.map((r) => (
          <div key={r.region} className="rounded-2xl border border-borderdim bg-surface p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
                  <Server className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-mono text-xs font-semibold text-white">{r.region}</div>
                  <div className="text-[11px] text-slate-400">{r.role}</div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {r.status}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-borderdim pt-3 text-[11px]">
              <div>
                <span className="text-slate-500">Sync Latency</span>
                <div className="font-mono font-semibold text-cyan-300">{r.latency_ms} ms</div>
              </div>
              <div>
                <span className="text-slate-500">Security</span>
                <div className="font-mono font-semibold text-emerald-300">{r.tls}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* 4 Enterprise Data Sources */}
      <div className="rounded-2xl border border-borderdim bg-surface p-5">
        <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Database className="h-3.5 w-3.5 text-cyan-400" />
          Connected Enterprise Data Sources
        </h3>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {sources.map((s) => (
            <div key={s.name} className="rounded-xl border border-borderdim bg-panel/60 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-white">{s.name}</div>
                  <p className="mt-1 text-[11px] text-slate-400">{s.desc}</p>
                </div>
                <span className="shrink-0 rounded-lg border border-borderdim bg-obsidian px-2 py-1 font-mono text-xs font-semibold text-cyan-300 tabular-nums">
                  {s.count}
                </span>
              </div>
              <div className="mt-2.5 flex items-center gap-1.5 font-mono text-[10px] text-emerald-300">
                <Lock className="h-3 w-3" />
                {s.protocol}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tech Stack Cards */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-borderdim bg-surface p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
            <Cpu className="h-4 w-4 text-cyan-400" />
            AI & Graph Stack
          </div>
          <ul className="space-y-1.5 text-[11px] text-slate-300">
            <li>• LLM Engine: <span className="font-mono text-cyan-300">{overview.llm_mode}</span> (supports Gemini/OpenAI keys)</li>
            <li>• Graph Engine: NetworkX heterogeneous entity graph + PPR</li>
            <li>• Decision Policy: Online Tabular Q-Learning RL Agent</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-borderdim bg-surface p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Security & Zero-Trust
          </div>
          <ul className="space-y-1.5 text-[11px] text-slate-300">
            <li>• Kubernetes NetworkPolicies restricting east-west agent traffic</li>
            <li>• SHA-256 hash-chained audit ledger in append-only SQLite</li>
            <li>• Idempotency keys on all automated block/freeze actions</li>
          </ul>
        </div>
        <div className="rounded-2xl border border-borderdim bg-surface p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
            <Globe2 className="h-4 w-4 text-amber-400" />
            Deployment Artifacts
          </div>
          <ul className="space-y-1.5 font-mono text-[11px] text-slate-300">
            <li>• docker-compose.yml</li>
            <li>• infra/k8s/deployment.yaml</li>
            <li>• infra/terraform/main.tf</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
