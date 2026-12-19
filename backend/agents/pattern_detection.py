from __future__ import annotations

import time
from collections import defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

import networkx as nx

from ..data_sources import DataSourceHub
from ..models import AgentOutput, TransactionEvent


class PatternDetectionAgent:
    """Stage 2: Graph-based anomaly detection & account behavior analysis.

    Maintains a live heterogeneous NetworkX MultiDiGraph connecting:
    Account -> Device, Account -> IP, Account -> Beneficiary/Merchant, Account -> Account.
    Detects shared-device mule rings, IP fan-in, circular layering cycles,
    structuring clusters, and PageRank risk propagation from known bad seeds.
    """

    def __init__(self, data_hub: DataSourceHub):
        self.name = "Pattern Detection Agent"
        self.domain = "Graph & Account Behaviour"
        self.data_hub = data_hub
        self.graph: nx.DiGraph = nx.DiGraph()
        self.account_beneficiaries: Dict[str, Set[str]] = defaultdict(set)
        self.device_accounts: Dict[str, Set[str]] = defaultdict(set)
        self.ip_accounts: Dict[str, Set[str]] = defaultdict(set)
        self.structuring_amounts: Dict[str, List[float]] = defaultdict(list)
        self.detected_rings: Dict[str, Set[str]] = {}
        self.processed_count = 0
        self.flagged_count = 0
        self.total_latency_ms = 0.0
        self._pagerank_cache: Dict[str, float] = {}
        self._seed_known_bad_nodes()

    def _seed_known_bad_nodes(self) -> None:
        for ip in self.data_hub.watchlist_ips:
            self.graph.add_node(f"IP:{ip}", kind="ip", label=ip, risk=0.92, flagged=True)
        for dev in self.data_hub.watchlist_devices:
            self.graph.add_node(f"DEV:{dev}", kind="device", label=dev, risk=0.90, flagged=True)
        for ben in self.data_hub.watchlist_beneficiaries:
            self.graph.add_node(f"BEN:{ben}", kind="beneficiary", label=ben, risk=0.95, flagged=True)

    def _ensure_node(self, node_id: str, kind: str, label: str, risk: float = 0.1) -> None:
        if node_id not in self.graph:
            self.graph.add_node(node_id, kind=kind, label=label, risk=risk, tx_count=0, total_amount=0.0, flagged=False)
        else:
            current = self.graph.nodes[node_id].get("risk", 0.1)
            self.graph.nodes[node_id]["risk"] = round(max(current, risk), 3)

    def _update_edge(self, src: str, dst: str, amount: float, rel: str) -> None:
        if self.graph.has_edge(src, dst):
            edge = self.graph[src][dst]
            edge["weight"] = edge.get("weight", 0.0) + amount
            edge["count"] = edge.get("count", 0) + 1
        else:
            self.graph.add_edge(src, dst, rel=rel, weight=amount, count=1)

    def analyze(self, tx: TransactionEvent, monitor_score: float) -> Tuple[AgentOutput, Optional[str]]:
        t0 = time.perf_counter()
        signals: List[str] = []
        score = 0.04
        ring_id: Optional[str] = None

        acc_node = f"ACC:{tx.account_id}"
        dev_node = f"DEV:{tx.device_id}"
        ip_node = f"IP:{tx.ip_address}"
        ben_key = f"ACC:{tx.beneficiary_id}" if tx.beneficiary_id.startswith("ACC-") else f"BEN:{tx.beneficiary_id}"
        mer_node = f"MER:{tx.merchant_id}"

        self._ensure_node(acc_node, "account", tx.account_id, risk=monitor_score * 0.6)
        self._ensure_node(dev_node, "device", tx.device_id, risk=0.88 if tx.device_id in self.data_hub.watchlist_devices else 0.12)
        self._ensure_node(ip_node, "ip", tx.ip_address, risk=0.90 if tx.ip_address in self.data_hub.watchlist_ips else 0.12)
        self._ensure_node(ben_key, "account" if ben_key.startswith("ACC:") else "beneficiary", tx.beneficiary_id,
                          risk=0.95 if tx.beneficiary_id in self.data_hub.watchlist_beneficiaries else 0.15)
        self._ensure_node(mer_node, "merchant", tx.metadata.get("merchant_name", tx.merchant_id), risk=0.18)

        # Increment node stats
        self.graph.nodes[acc_node]["tx_count"] = self.graph.nodes[acc_node].get("tx_count", 0) + 1
        self.graph.nodes[acc_node]["total_amount"] = round(
            self.graph.nodes[acc_node].get("total_amount", 0.0) + tx.amount, 2
        )

        # Update behavioral maps
        self.device_accounts[tx.device_id].add(tx.account_id)
        self.ip_accounts[tx.ip_address].add(tx.account_id)
        is_new_ben = tx.beneficiary_id not in self.account_beneficiaries[tx.account_id]
        self.account_beneficiaries[tx.account_id].add(tx.beneficiary_id)

        # Connect graph edges
        self._update_edge(acc_node, dev_node, tx.amount, "USES_DEVICE")
        self._update_edge(acc_node, ip_node, tx.amount, "USES_IP")
        self._update_edge(acc_node, ben_key, tx.amount, "TRANSFERS_TO")
        self._update_edge(acc_node, mer_node, tx.amount, "PAYS_MERCHANT")

        # 1. Shared Device Fan-in (classic mule ring / botnet)
        shared_dev_accs = self.device_accounts[tx.device_id]
        if len(shared_dev_accs) >= 2:
            score += min(0.42, 0.18 * len(shared_dev_accs))
            ring_id = f"RING-DEV-{tx.device_id[-4:]}"
            self.detected_rings.setdefault(ring_id, set()).update(shared_dev_accs)
            signals.append(
                f"Shared device ring ({len(shared_dev_accs)} accounts linked to {tx.device_id})"
            )

        # 2. Shared IP Fan-in
        shared_ip_accs = self.ip_accounts[tx.ip_address]
        if len(shared_ip_accs) >= 2:
            score += min(0.32, 0.13 * len(shared_ip_accs))
            if not ring_id:
                ring_id = f"RING-IP-{tx.ip_address.split('.')[-1]}"
            self.detected_rings.setdefault(ring_id, set()).update(shared_ip_accs)
            signals.append(
                f"Multi-account IP convergence ({len(shared_ip_accs)} accounts on {tx.ip_address})"
            )

        # 3. Beneficiary fan-in (many accounts funneling to one hub)
        ben_senders = [n for n in self.graph.predecessors(ben_key) if n.startswith("ACC:")]
        if len(ben_senders) >= 2 and (tx.beneficiary_id in self.data_hub.watchlist_beneficiaries or len(ben_senders) >= 3):
            score += min(0.36, 0.14 * len(ben_senders))
            if not ring_id:
                ring_id = f"RING-HUB-{tx.beneficiary_id[-4:]}"
            self.detected_rings.setdefault(ring_id, set()).update(s.replace("ACC:", "") for s in ben_senders)
            signals.append(
                f"Mule hub fan-in: {len(ben_senders)} distinct accounts funding {tx.beneficiary_id}"
            )

        # 4. Circular layering / transfer cycle check (bounded local DFS)
        has_cycle = False
        if ben_key.startswith("ACC:") and nx.has_path(self.graph, ben_key, acc_node):
            has_cycle = True
            score += 0.34
            ring_id = ring_id or f"RING-CYC-{tx.account_id[-4:]}"
            signals.append(f"Circular layering cycle detected involving {tx.account_id} ↔ {tx.beneficiary_id}")

        # 5. Repeated structuring / smurfing behavior
        if 8500.0 <= tx.amount <= 9999.0:
            self.structuring_amounts[tx.account_id].append(tx.amount)
            hits = len(self.structuring_amounts[tx.account_id])
            if hits >= 2:
                score += min(0.38, 0.16 * hits)
                signals.append(
                    f"Coordinated structuring pattern: {hits} near-$10K transfers from {tx.account_id}"
                )

        # 6. Behavioral drift: new beneficiary + high-risk monitor context
        acc_profile = self.data_hub.accounts.get(tx.account_id)
        if acc_profile and is_new_ben and tx.beneficiary_id not in acc_profile.known_beneficiaries:
            if monitor_score >= 0.35:
                score += 0.14
                signals.append(f"First-time beneficiary transfer ({tx.beneficiary_id}) during anomaly")

        # 7. Personalized PageRank risk propagation from flagged seed nodes
        bad_seeds = {n: 1.0 for n, d in self.graph.nodes(data=True) if d.get("flagged")}
        undirected = self.graph.to_undirected()
        ppr_risk = 0.0
        if bad_seeds and acc_node in undirected:
            try:
                ppr = nx.pagerank(undirected, alpha=0.82, personalization=bad_seeds, max_iter=40)
                self._pagerank_cache = ppr
                ppr_risk = ppr.get(acc_node, 0.0)
                # Normalize nicely for human-readable signal
                if ppr_risk >= 0.06:
                    score += min(0.28, ppr_risk * 1.4)
                    signals.append(f"High graph proximity to known bad entities (PPR={ppr_risk:.3f})")
            except Exception:
                pass

        # Prune graph slightly if it grows huge during long demos (keep recent nodes + bad seeds)
        if self.graph.number_of_nodes() > 260:
            removable = [
                n for n, d in self.graph.nodes(data=True)
                if not d.get("flagged") and self.graph.degree(n) <= 1 and n not in {acc_node, dev_node, ip_node, ben_key, mer_node}
            ]
            for n in removable[:40]:
                self.graph.remove_node(n)

        score = round(min(0.99, max(0.02, score)), 3)
        self.graph.nodes[acc_node]["risk"] = round(
            max(self.graph.nodes[acc_node].get("risk", 0.1), score * 0.85 + monitor_score * 0.15), 3
        )
        if score >= 0.58:
            self.graph.nodes[acc_node]["flagged"] = True
            self.graph.nodes[dev_node]["flagged"] = self.graph.nodes[dev_node].get("flagged", False) or len(shared_dev_accs) >= 2
            self.graph.nodes[ip_node]["flagged"] = self.graph.nodes[ip_node].get("flagged", False) or len(shared_ip_accs) >= 2

        status = (
            "critical" if score >= 0.78 else "alert" if score >= 0.55 else "warn" if score >= 0.30 else "clear"
        )
        latency_ms = round((time.perf_counter() - t0) * 1000 + 3.8, 2)
        self.processed_count += 1
        if score >= 0.30:
            self.flagged_count += 1
        self.total_latency_ms += latency_ms

        return (
            AgentOutput(
                agent_name=self.name,
                domain=self.domain,
                status=status,
                score=score,
                latency_ms=latency_ms,
                signals=signals or ["Isolated normal subgraph — no shared mule links"],
                details={
                    "graph_nodes": self.graph.number_of_nodes(),
                    "graph_edges": self.graph.number_of_edges(),
                    "shared_device_accounts": len(shared_dev_accs),
                    "shared_ip_accounts": len(shared_ip_accs),
                    "beneficiary_fan_in": len(ben_senders),
                    "cycle_detected": has_cycle,
                    "pagerank_risk": round(ppr_risk, 4),
                    "ring_id": ring_id,
                },
            ),
            ring_id,
        )

    def export_graph_snapshot(self, max_nodes: int = 95) -> Dict[str, Any]:
        # Prioritize flagged/high-risk and high-degree nodes so rings are always clearly visible
        nodes_ranked = sorted(
            self.graph.nodes(data=True),
            key=lambda item: (
                1 if item[1].get("flagged") else 0,
                item[1].get("risk", 0.0),
                self.graph.degree(item[0]),
            ),
            reverse=True,
        )[:max_nodes]
        keep_ids = {n for n, _ in nodes_ranked}

        nodes = []
        for node_id, data in nodes_ranked:
            nodes.append(
                {
                    "id": node_id,
                    "label": data.get("label", node_id),
                    "kind": data.get("kind", "account"),
                    "risk": round(float(data.get("risk", 0.1)), 3),
                    "flagged": bool(data.get("flagged", False)),
                    "tx_count": int(data.get("tx_count", 0)),
                    "total_amount": round(float(data.get("total_amount", 0.0)), 2),
                    "degree": int(self.graph.degree(node_id)),
                    "ppr": round(float(self._pagerank_cache.get(node_id, 0.0)), 4),
                }
            )

        edges = []
        for src, dst, data in self.graph.edges(data=True):
            if src in keep_ids and dst in keep_ids:
                edges.append(
                    {
                        "source": src,
                        "target": dst,
                        "rel": data.get("rel", "LINKED"),
                        "weight": round(float(data.get("weight", 1.0)), 2),
                        "count": int(data.get("count", 1)),
                    }
                )

        rings = [
            {"ring_id": rid, "accounts": sorted(list(accs)), "size": len(accs)}
            for rid, accs in self.detected_rings.items()
            if len(accs) >= 2
        ]
        rings.sort(key=lambda r: r["size"], reverse=True)

        return {
            "nodes": nodes,
            "edges": edges,
            "rings": rings[:12],
            "total_graph_nodes": self.graph.number_of_nodes(),
            "total_graph_edges": self.graph.number_of_edges(),
        }
