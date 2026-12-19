import React, { useState } from 'react';
import { Send, X } from 'lucide-react';
import { api } from '../api';
import type { ProcessedTransaction } from '../types';

interface CustomTxModalProps {
  open: boolean;
  onClose: () => void;
  onResult: (rec: ProcessedTransaction) => void;
}

const PRESETS = [
  {
    name: 'Mule Ring + Watchlist',
    data: {
      account_id: 'ACC-1004',
      beneficiary_id: 'BEN-MULE-HUB-01',
      merchant_id: 'MER-P2P-91',
      channel: 'instant_payment',
      amount: 8400,
      device_id: 'DEV-MULE-X1',
      ip_address: '185.220.101.42',
      country: 'RO',
      city: 'Bucharest',
      lat: 44.4268,
      lon: 26.1025,
      card_bin: '',
    },
  },
  {
    name: 'Structuring ($9,850)',
    data: {
      account_id: 'ACC-1008',
      beneficiary_id: 'BEN-SHELL-9',
      merchant_id: 'MER-WIRE-88',
      channel: 'ach_transfer',
      amount: 9850,
      device_id: 'DEV-1008-A',
      ip_address: '172.16.40.12',
      country: 'US',
      city: 'New York',
      lat: 40.7128,
      lon: -74.006,
      card_bin: '',
    },
  },
  {
    name: 'Clean Retail Purchase',
    data: {
      account_id: 'ACC-1001',
      beneficiary_id: 'BEN-1001-1',
      merchant_id: 'MER-AMZ-01',
      channel: 'card_cnp',
      amount: 79.5,
      device_id: 'DEV-1001-A',
      ip_address: '10.42.18.9',
      country: 'US',
      city: 'New York',
      lat: 40.7128,
      lon: -74.006,
      card_bin: '411142',
    },
  },
];

export const CustomTxModal: React.FC<CustomTxModalProps> = ({ open, onClose, onResult }) => {
  const [form, setForm] = useState(PRESETS[0].data);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const rec = await api.submitCustomTx({
        ...form,
        amount: Number(form.amount),
        card_bin: form.card_bin || null,
        is_new_beneficiary: true,
      });
      onResult(rec);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-borderdim bg-[#0e1524] shadow-2xl">
        <div className="flex items-center justify-between border-b border-borderdim px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-white">Custom Transaction Sandbox</h2>
            <p className="text-[11px] text-slate-400">Run any payload through all 5 live AI agents</p>
          </div>
          <button onClick={onClose} className="rounded-lg border border-borderdim p-1 text-slate-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 p-5">
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => setForm(p.data)}
                className="rounded-lg border border-borderdim bg-panel px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-cyan-500/50 hover:text-cyan-200"
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Account ID</span>
              <input
                value={form.account_id}
                onChange={(e) => setForm({ ...form, account_id: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Beneficiary ID</span>
              <input
                value={form.beneficiary_id}
                onChange={(e) => setForm({ ...form, beneficiary_id: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Channel</span>
              <select
                value={form.channel}
                onChange={(e) => setForm({ ...form, channel: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none"
              >
                <option value="core_banking_wire">Core Banking Wire</option>
                <option value="ach_transfer">ACH Transfer</option>
                <option value="instant_payment">Instant Payment</option>
                <option value="crypto_onramp">Crypto On-Ramp</option>
                <option value="card_cnp">Card (CNP)</option>
                <option value="card_pos">Card (POS)</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Amount (USD)</span>
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Device ID</span>
              <input
                value={form.device_id}
                onChange={(e) => setForm({ ...form, device_id: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">IP Address</span>
              <input
                value={form.ip_address}
                onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Country Code</span>
              <input
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 font-mono text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">City</span>
              <input
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-lg border border-borderdim bg-obsidian px-2.5 py-1.5 text-white focus:border-cyan-500 focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-borderdim px-3.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {loading ? 'Analyzing…' : 'Submit to 5-Agent Pipeline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
