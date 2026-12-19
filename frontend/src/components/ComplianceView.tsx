import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileCheck2, Lock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api, actionBadgeClass, formatChannel, formatUSD } from '../api';
import type { AuditEntry, ChainVerification } from '../types';

export const ComplianceView: React.FC = () => {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [totalEntries, setTotalEntries] = useState(0);
  const [sarStaged, setSarStaged] = useState(0);
  const [sarOnly, setSarOnly] = useState(false);
  const [verification, setVerification] = useState<ChainVerification | null>(null);
  const [verifying, setVerifying] = useState(false);

  const load = async () => {
    const res = await api.getLedger(100, sarOnly);
    setEntries(res.entries);
    setTotalEntries(res.total_entries);
    setSarStaged(res.sar_staged);
  };

  useEffect(() => {
    load();
  }, [sarOnly]);

  const verify = async () => {
    setVerifying(true);
    try {
      const v = await api.verifyChain();
      setVerification(v);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <FileCheck2 className="h-4 w-4 text-emerald-400" />
            Tamper-Evident Compliance & Audit Ledger
          </h2>
          <p className="text-xs text-slate-400">
            Append-only SHA-256 hash-chained SQLite ledger ready for BSA/AML, PCI-DSS, SOC2, and GDPR audits
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSarOnly((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              sarOnly ? 'border-amber-500/50 bg-amber-500/20 text-amber-200' : 'border-borderdim bg-surface text-slate-300'
            }`}
          >
            {sarOnly ? `Showing SAR Required (${sarStaged})` : `Filter SAR Required (${sarStaged})`}
          </button>
          <button
            onClick={verify}
            disabled={verifying}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            {verifying ? 'Verifying Hashes…' : 'Verify Chain Integrity'}
          </button>
          <a
            href="/api/compliance/export?format=csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderdim bg-surface px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </a>
          <a
            href="/api/compliance/export?format=json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderdim bg-surface px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </a>
        </div>
      </div>

      {/* Verification banner */}
      {verification && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs ${
            verification.valid
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {verification.valid ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <ShieldAlert className="h-4 w-4 text-rose-400" />}
            <span className="font-semibold">
              {verification.valid
                ? `Cryptographic Integrity Verified — All ${verification.entries_checked} ledger blocks intact`
                : `Integrity Breach Detected at seq #${verification.broken_at_seq}: ${verification.reason}`}
            </span>
          </div>
          {verification.head_hash && (
            <span className="font-mono text-[10px] text-emerald-300">HEAD: {verification.head_hash.slice(0, 22)}…</span>
          )}
        </div>
      )}

      {/* Summary strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-borderdim bg-surface p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Total Audit Blocks</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">{totalEntries}</div>
        </div>
        <div className="rounded-xl border border-borderdim bg-surface p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">SAR Filings Staged</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-300">{sarStaged}</div>
        </div>
        <div className="rounded-xl border border-borderdim bg-surface p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Hash Algorithm</div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-lg font-bold text-cyan-300">
            <Lock className="h-4 w-4" />
            SHA-256
          </div>
        </div>
        <div className="rounded-xl border border-borderdim bg-surface p-3.5">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Frameworks Tagged</div>
          <div className="mt-2 flex flex-wrap gap-1">
            {['BSA/AML', 'PCI-DSS', 'SOC2', 'GDPR'].map((f) => (
              <span key={f} className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                {f}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-borderdim bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-borderdim bg-panel/60 text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-3 py-2.5">Seq</th>
                <th className="px-3 py-2.5">TX ID / Type</th>
                <th className="px-3 py-2.5">Account / Rail</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5">Decision</th>
                <th className="px-3 py-2.5">Controls</th>
                <th className="px-3 py-2.5">Prev → Entry Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderdim/40">
              {entries.map((e) => (
                <tr key={e.seq} className="hover:bg-panel/40">
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-400">#{e.seq}</td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-[11px] font-medium text-white">{e.tx_id}</div>
                    <div className="text-[10px] text-slate-400">{e.event_type}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-[11px] text-slate-200">{e.account_id}</div>
                    <div className="text-[10px] text-slate-500">{formatChannel(e.channel)}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[11px] tabular-nums text-slate-200">
                    {e.amount > 0 ? formatUSD(e.amount) : '—'}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${actionBadgeClass(e.action)}`}>
                      {e.action}
                    </span>
                    {e.sar_required && (
                      <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                        SAR
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {e.frameworks.slice(0, 3).map((fw) => (
                        <span key={fw} className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] text-slate-300">
                          {fw}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-3 py-2 font-mono text-[10px] text-slate-400">
                    <div>prev: {e.prev_hash.slice(0, 8)}…</div>
                    <div className="text-emerald-300">hash: {e.entry_hash.slice(0, 10)}…</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
