import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, Network, AlertTriangle } from 'lucide-react';
import { api, formatUSD } from '../api';
import type { GraphNode, GraphSnapshot } from '../types';

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const KIND_COLOR: Record<string, string> = {
  account: '#38bdf8',
  device: '#a78bfa',
  ip: '#f59e0b',
  beneficiary: '#fb7185',
  merchant: '#34d399',
};

export const GraphExplorer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [snapshot, setSnapshot] = useState<GraphSnapshot | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [loading, setLoading] = useState(false);
  const simRef = useRef<{ nodes: SimNode[]; edges: GraphSnapshot['edges'] }>({ nodes: [], edges: [] });

  const loadGraph = async () => {
    setLoading(true);
    try {
      const data = await api.getGraph();
      setSnapshot(data);
      const existing = new Map(simRef.current.nodes.map((n) => [n.id, n]));
      const cx = 380;
      const cy = 240;
      const nodes: SimNode[] = data.nodes.map((n, i) => {
        const prev = existing.get(n.id);
        if (prev) {
          return { ...n, x: prev.x, y: prev.y, vx: prev.vx, vy: prev.vy };
        }
        const angle = (i / Math.max(1, data.nodes.length)) * Math.PI * 2;
        const radius = n.flagged ? 95 + (i % 5) * 18 : 170 + (i % 7) * 16;
        return {
          ...n,
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        };
      });
      simRef.current = { nodes, edges: data.edges };
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadGraph();
    const timer = setInterval(loadGraph, 8000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const tick = () => {
      const w = canvas.width;
      const h = canvas.height;
      const { nodes, edges } = simRef.current;
      const nodeMap = new Map(nodes.map((n) => [n.id, n]));

      // Force simulation step
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        // Center gravity
        a.vx += (w / 2 - a.x) * 0.004;
        a.vy += (h / 2 - a.y) * 0.004;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy + 1;
          if (d2 < 14000) {
            const f = 140 / d2;
            a.vx += dx * f;
            a.vy += dy * f;
            b.vx -= dx * f;
            b.vy -= dy * f;
          }
        }
      }

      for (const e of edges) {
        const src = nodeMap.get(e.source);
        const dst = nodeMap.get(e.target);
        if (!src || !dst) continue;
        const dx = dst.x - src.x;
        const dy = dst.y - src.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const desired = 68;
        const f = (dist - desired) * 0.014;
        const fx = (dx / dist) * f;
        const fy = (dy / dist) * f;
        src.vx += fx;
        src.vy += fy;
        dst.vx -= fx;
        dst.vy -= fy;
      }

      for (const n of nodes) {
        n.vx *= 0.82;
        n.vy *= 0.82;
        n.x = Math.max(24, Math.min(w - 24, n.x + n.vx));
        n.y = Math.max(24, Math.min(h - 24, n.y + n.vy));
      }

      // Draw
      ctx.clearRect(0, 0, w, h);

      // Subtle grid
      ctx.strokeStyle = 'rgba(30, 41, 59, 0.35)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 48) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 48) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Edges
      for (const e of edges) {
        const src = nodeMap.get(e.source);
        const dst = nodeMap.get(e.target);
        if (!src || !dst) continue;
        const risky = src.flagged || dst.flagged || Math.max(src.risk, dst.risk) >= 0.6;
        ctx.strokeStyle = risky ? 'rgba(244, 63, 94, 0.45)' : 'rgba(100, 116, 139, 0.25)';
        ctx.lineWidth = risky ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.lineTo(dst.x, dst.y);
        ctx.stroke();
      }

      // Nodes
      for (const n of nodes) {
        const isSel = selected?.id === n.id;
        const r = Math.min(13, 5 + n.degree * 0.9);
        const baseColor = n.flagged ? '#f43f5e' : KIND_COLOR[n.kind] || '#94a3b8';

        if (n.flagged || isSel) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, r + 5, 0, Math.PI * 2);
          ctx.fillStyle = isSel ? 'rgba(56, 189, 248, 0.28)' : 'rgba(244, 63, 94, 0.20)';
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
        ctx.strokeStyle = isSel ? '#ffffff' : '#0b1120';
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.stroke();

        if (n.flagged || n.degree >= 3 || isSel) {
          ctx.font = '10px JetBrains Mono, monospace';
          ctx.fillStyle = '#e2e8f0';
          ctx.textAlign = 'center';
          ctx.fillText(n.label.length > 14 ? n.label.slice(0, 12) + '…' : n.label, n.x, n.y - r - 4);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [selected]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    let found: GraphNode | null = null;
    for (const n of simRef.current.nodes) {
      const dx = mx - n.x;
      const dy = my - n.y;
      if (dx * dx + dy * dy <= 18 * 18) {
        found = n;
        break;
      }
    }
    setSelected(found);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-white">
            <Network className="h-4 w-4 text-cyan-400" />
            Graph-Based Anomaly Explorer (NetworkX)
          </h2>
          <p className="text-xs text-slate-400">
            Live entity graph tracking shared devices, IP fan-in, circular layering, and PageRank risk propagation
          </p>
        </div>
        <button
          onClick={loadGraph}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-borderdim bg-surface px-3 py-1.5 text-xs text-slate-200 hover:border-cyan-500/40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Graph ({snapshot?.total_graph_nodes ?? 0} nodes / {snapshot?.total_graph_edges ?? 0} edges)
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="relative overflow-hidden rounded-2xl border border-borderdim bg-[#090f1c] lg:col-span-2">
          <canvas
            ref={canvasRef}
            width={760}
            height={480}
            onClick={handleCanvasClick}
            className="h-[460px] w-full cursor-pointer"
          />
          {/* Legend */}
          <div className="absolute bottom-3 left-3 flex flex-wrap gap-2 rounded-lg border border-borderdim/80 bg-obsidian/90 px-3 py-1.5 text-[10px] text-slate-300 backdrop-blur">
            {Object.entries(KIND_COLOR).map(([k, col]) => (
              <span key={k} className="flex items-center gap-1 capitalize">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: col }} />
                {k}
              </span>
            ))}
            <span className="flex items-center gap-1 text-rose-300">
              <span className="h-2 w-2 rounded-full bg-rose-500" />
              flagged ring
            </span>
          </div>
        </div>

        <div className="space-y-4">
          {/* Selected Node */}
          <div className="rounded-2xl border border-borderdim bg-surface p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Entity Inspector</h3>
            {selected ? (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-white">{selected.label}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${selected.flagged ? 'bg-rose-500/20 text-rose-300' : 'bg-slate-700/60 text-slate-300'}`}>
                    {selected.flagged ? 'Flagged' : selected.kind}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="rounded-lg bg-panel p-2">
                    <div className="text-slate-400">Risk Score</div>
                    <div className="font-mono text-sm font-semibold text-white">{Math.round(selected.risk * 100)}%</div>
                  </div>
                  <div className="rounded-lg bg-panel p-2">
                    <div className="text-slate-400">PageRank (PPR)</div>
                    <div className="font-mono text-sm font-semibold text-cyan-300">{selected.ppr.toFixed(4)}</div>
                  </div>
                  <div className="rounded-lg bg-panel p-2">
                    <div className="text-slate-400">Degree Links</div>
                    <div className="font-mono text-sm font-semibold text-white">{selected.degree}</div>
                  </div>
                  <div className="rounded-lg bg-panel p-2">
                    <div className="text-slate-400">Volume</div>
                    <div className="font-mono text-sm font-semibold text-white">{formatUSD(selected.total_amount)}</div>
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-400">Click any node in the graph to inspect risk, PageRank score, and linked transaction volume.</p>
            )}
          </div>

          {/* Detected Fraud Rings */}
          <div className="rounded-2xl border border-borderdim bg-surface p-4">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Detected Fraud Rings ({snapshot?.rings.length ?? 0})
            </h3>
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {snapshot?.rings.length ? (
                snapshot.rings.map((ring) => (
                  <div key={ring.ring_id} className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-rose-200">{ring.ring_id}</span>
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">
                        {ring.size} accounts
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {ring.accounts.slice(0, 6).map((acc) => (
                        <span key={acc} className="rounded bg-obsidian px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                          {acc}
                        </span>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-500">No coordinated rings detected yet. Inject a Mule Ring attack from the Command Center.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
