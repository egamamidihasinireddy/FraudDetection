from __future__ import annotations

import asyncio
import random
import threading
import uuid
from collections import Counter, deque
from typing import Any, Callable, Deque, Dict, List, Optional

from .agents.alert_block import AlertBlockAgent
from .agents.compliance_logger import ComplianceLoggingAgent
from .agents.llm_engine import ForensicLLMEngine
from .agents.pattern_detection import PatternDetectionAgent
from .agents.risk_assessment import RiskAssessmentAgent
from .agents.rl_policy import RLDecisionPolicy
from .agents.transaction_monitor import TransactionMonitorAgent
from .data_sources import DataSourceHub
from .models import (
    ActionType,
    CustomTransactionRequest,
    ProcessedTransaction,
    ScenarioType,
    TransactionEvent,
    utc_now_iso,
)


class FraudNetworkOrchestrator:
    """Coordinates the 5-stage autonomous fraud detection & response pipeline:
    TransactionMonitor -> PatternDetection (Graph) -> RiskAssessment (Market + RL + LLM)
    -> AlertBlock (Cross-platform) -> ComplianceLogging (SHA-256 Ledger).
    """

    def __init__(self, db_path: str = "backend/aegis_audit.db"):
        self.lock = threading.Lock()
        self.rng = random.Random(2026)

        # Data sources & AI engines
        self.data_hub = DataSourceHub(seed=42)
        self.llm_engine = ForensicLLMEngine()
        self.rl_policy = RLDecisionPolicy(alpha=0.14, epsilon=0.08)

        # 5 specialized agents
        self.monitor_agent = TransactionMonitorAgent(self.data_hub)
        self.pattern_agent = PatternDetectionAgent(self.data_hub)
        self.risk_agent = RiskAssessmentAgent(self.rl_policy, self.llm_engine)
        self.alert_agent = AlertBlockAgent()
        self.compliance_agent = ComplianceLoggingAgent(db_path=db_path)

        # Operational state
        self.transactions: Deque[ProcessedTransaction] = deque(maxlen=250)
        self.tx_index: Dict[str, ProcessedTransaction] = {}
        self.timeline_series: Deque[Dict[str, Any]] = deque(maxlen=40)
        self.channel_counts: Counter[str] = Counter()
        self.scenario_counts: Counter[str] = Counter()
        self.total_volume_usd = 0.0
        self.total_processed = 0
        self.total_flagged = 0
        self.total_blocked = 0
        self.true_positives = 0
        self.false_positives = 0
        self.false_negatives = 0
        self.true_negatives = 0

        # Stream controls
        self.paused = False
        self.interval_ms = 2200
        self.attack_probability = 0.20
        self._pending_queue: Deque[TransactionEvent] = deque()
        self._subscribers: List[Callable[[Dict[str, Any]], Any]] = []

        self._seed_initial_activity()

    def _seed_initial_activity(self) -> None:
        """Populate realistic initial traffic & attack patterns so dashboard opens rich."""
        if self.compliance_agent.total_entries() > 0:
            # Start with a clean in-memory view, plus modest baseline traffic
            pass
        seed_events: List[TransactionEvent] = []
        for _ in range(10):
            seed_events.append(self.data_hub.generate_normal_tx())
        seed_events.extend(self.data_hub.generate_attack_burst(ScenarioType.MULE_RING, burst_size=4))
        for _ in range(4):
            seed_events.append(self.data_hub.generate_normal_tx())
        seed_events.extend(self.data_hub.generate_attack_burst(ScenarioType.STRUCTURING, burst_size=3))
        seed_events.extend(self.data_hub.generate_attack_burst(ScenarioType.ACCOUNT_TAKEOVER, burst_size=2))
        for ev in seed_events:
            self.process_transaction(ev, auto_rl_update=True)

    def process_transaction(
        self, tx: TransactionEvent, auto_rl_update: bool = True
    ) -> ProcessedTransaction:
        with self.lock:
            # Periodically refresh market feed
            if self.total_processed % 5 == 0 and tx.scenario_tag != ScenarioType.CRYPTO_SURGE:
                self.data_hub.refresh_market_feed(spike_crypto=False)
            market = self.data_hub.market_state

            # Stage 1: Transaction Monitoring Agent
            monitor_out = self.monitor_agent.analyze(tx)

            # Stage 2: Pattern Detection Agent (Graph + Account Behaviour)
            pattern_out, ring_id = self.pattern_agent.analyze(tx, monitor_out.score)

            # Stage 3: Risk Assessment Agent (Market + RL Policy + LLM Synthesis)
            (
                risk_out,
                composite_risk,
                rl_state,
                rl_action,
                q_values,
                narrative,
                llm_mode,
            ) = self.risk_agent.assess(tx, monitor_out, pattern_out, market, ring_id)

            # Stage 4: Alert / Block Agent (Cross-platform mitigation)
            action_out = self.alert_agent.execute(tx, rl_action, composite_risk, ring_id)

            # Stage 5: Compliance Logging Agent (SHA-256 hash-chained SQLite ledger)
            compliance_out, audit_hash, sar_required = self.compliance_agent.log_decision(
                tx=tx,
                composite_risk=composite_risk,
                action=rl_action,
                rl_state=rl_state,
                narrative=narrative,
                ring_id=ring_id,
                monitor_score=monitor_out.score,
                pattern_score=pattern_out.score,
            )

            total_latency = round(
                monitor_out.latency_ms
                + pattern_out.latency_ms
                + risk_out.latency_ms
                + action_out.latency_ms
                + compliance_out.latency_ms,
                2,
            )

            record = ProcessedTransaction(
                tx=tx,
                market_context=market,
                monitor_output=monitor_out,
                pattern_output=pattern_out,
                risk_output=risk_out,
                action_output=action_out,
                compliance_output=compliance_out,
                composite_risk=composite_risk,
                rl_state=rl_state,
                rl_action=rl_action,
                rl_q_values=q_values,
                llm_narrative=narrative,
                llm_mode=llm_mode,
                total_latency_ms=total_latency,
                audit_hash=audit_hash,
                ring_id=ring_id,
                sar_required=sar_required,
            )

            # Update KPIs
            self.transactions.appendleft(record)
            self.tx_index[tx.tx_id] = record
            self.channel_counts[tx.channel.value] += 1
            self.scenario_counts[tx.scenario_tag.value] += 1
            self.total_volume_usd = round(self.total_volume_usd + tx.amount, 2)
            self.total_processed += 1

            is_mitigated = rl_action != ActionType.APPROVE
            if is_mitigated:
                self.total_flagged += 1
            if rl_action == ActionType.BLOCK_FREEZE:
                self.total_blocked += 1

            # Track confusion matrix metrics
            if tx.ground_truth_fraud and is_mitigated:
                self.true_positives += 1
            elif tx.ground_truth_fraud and not is_mitigated:
                self.false_negatives += 1
            elif not tx.ground_truth_fraud and is_mitigated:
                self.false_positives += 1
            else:
                self.true_negatives += 1

            # Online post-settlement RL policy update using simulated delayed ground truth
            if auto_rl_update:
                self.rl_policy.update(
                    state=rl_state,
                    action=rl_action,
                    is_fraud=tx.ground_truth_fraud,
                    amount=tx.amount,
                    source="auto_settlement",
                    tx_id=tx.tx_id,
                )

            self.timeline_series.append(
                {
                    "idx": self.total_processed,
                    "label": tx.timestamp[11:19],
                    "risk": round(composite_risk * 100, 1),
                    "amount": round(tx.amount, 2),
                    "latency_ms": total_latency,
                    "blocked": 1 if rl_action == ActionType.BLOCK_FREEZE else 0,
                    "flagged": 1 if is_mitigated else 0,
                    "action": rl_action.value,
                }
            )
            return record

    def process_custom(self, req: CustomTransactionRequest) -> ProcessedTransaction:
        inferred_fraud = req.ground_truth_fraud
        if inferred_fraud is None:
            inferred_fraud = (
                req.ip_address in self.data_hub.watchlist_ips
                or req.device_id in self.data_hub.watchlist_devices
                or req.beneficiary_id in self.data_hub.watchlist_beneficiaries
                or (9000 <= req.amount <= 9999)
                or req.country in self.data_hub.market_state.high_risk_regions
            )
        tx = TransactionEvent(
            tx_id=f"TX-{uuid.uuid4().hex[:8].upper()}",
            account_id=req.account_id,
            beneficiary_id=req.beneficiary_id,
            merchant_id=req.merchant_id,
            channel=req.channel,
            amount=req.amount,
            currency=req.currency,
            device_id=req.device_id,
            ip_address=req.ip_address,
            country=req.country,
            city=req.city,
            lat=req.lat,
            lon=req.lon,
            card_bin=req.card_bin,
            data_source="core_banking" if req.channel.value in {"core_banking_wire", "ach_transfer"} else "payment_gateway",
            scenario_tag=ScenarioType.NORMAL,
            ground_truth_fraud=bool(inferred_fraud),
            metadata={"custom_submission": True, "is_new_beneficiary": req.is_new_beneficiary},
        )
        return self.process_transaction(tx, auto_rl_update=False)

    def inject_attack(self, scenario: ScenarioType, burst_size: int = 4) -> List[ProcessedTransaction]:
        events = self.data_hub.generate_attack_burst(scenario, burst_size=burst_size)
        return [self.process_transaction(ev, auto_rl_update=True) for ev in events]

    def submit_feedback(self, tx_id: str, label: str, analyst_note: str = "") -> Optional[Dict[str, Any]]:
        record = self.tx_index.get(tx_id)
        if not record:
            return None
        is_fraud = label == "confirm_fraud"
        reward = self.rl_policy.update(
            state=record.rl_state,
            action=record.rl_action,
            is_fraud=is_fraud,
            amount=record.tx.amount,
            source="analyst",
            tx_id=tx_id,
            note=analyst_note,
        )
        audit_hash = self.compliance_agent.log_feedback(
            tx_id=tx_id,
            account_id=record.tx.account_id,
            label=label,
            reward=reward,
            rl_state=record.rl_state,
            note=analyst_note,
        )
        record.feedback_status = "confirmed_fraud" if is_fraud else "false_positive"
        record.feedback_at = utc_now_iso()
        return {
            "tx_id": tx_id,
            "feedback_status": record.feedback_status,
            "reward": reward,
            "rl_state": record.rl_state,
            "audit_hash": audit_hash,
            "updated_q_values": self.rl_policy.q_table[record.rl_state],
        }

    def generate_next_event(self) -> ProcessedTransaction:
        if self._pending_queue:
            ev = self._pending_queue.popleft()
            return self.process_transaction(ev, auto_rl_update=True)
        if self.rng.random() < self.attack_probability:
            scenario = self.rng.choice(
                [
                    ScenarioType.MULE_RING,
                    ScenarioType.ACCOUNT_TAKEOVER,
                    ScenarioType.STRUCTURING,
                    ScenarioType.CRYPTO_SURGE,
                    ScenarioType.CARD_TESTING,
                ]
            )
            burst = self.data_hub.generate_attack_burst(scenario, burst_size=self.rng.randint(2, 3))
            first = burst[0]
            for rest in burst[1:]:
                self._pending_queue.append(rest)
            return self.process_transaction(first, auto_rl_update=True)
        return self.process_transaction(self.data_hub.generate_normal_tx(), auto_rl_update=True)

    def get_agents_telemetry(self) -> List[Dict[str, Any]]:
        def avg(total: float, count: int) -> float:
            return round(total / count, 2) if count else 0.0

        return [
            {
                "id": "monitor",
                "stage": 1,
                "name": self.monitor_agent.name,
                "domain": self.monitor_agent.domain,
                "role": "Velocity windows, amount Z-score, impossible travel & consortium DB lookups",
                "processed": self.monitor_agent.processed_count,
                "flagged": self.monitor_agent.flagged_count,
                "avg_latency_ms": avg(self.monitor_agent.total_latency_ms, self.monitor_agent.processed_count),
                "status": "active",
            },
            {
                "id": "pattern",
                "stage": 2,
                "name": self.pattern_agent.name,
                "domain": self.pattern_agent.domain,
                "role": "Live NetworkX entity graph, shared device/IP rings, cycle detection & PageRank",
                "processed": self.pattern_agent.processed_count,
                "flagged": self.pattern_agent.flagged_count,
                "avg_latency_ms": avg(self.pattern_agent.total_latency_ms, self.pattern_agent.processed_count),
                "graph_nodes": self.pattern_agent.graph.number_of_nodes(),
                "graph_edges": self.pattern_agent.graph.number_of_edges(),
                "rings_detected": len([r for r in self.pattern_agent.detected_rings.values() if len(r) >= 2]),
                "status": "active",
            },
            {
                "id": "risk",
                "stage": 3,
                "name": self.risk_agent.name,
                "domain": self.risk_agent.domain,
                "role": "Fuses domain scores + Market Trends, RL Q-learning policy & LLM rationale",
                "processed": self.risk_agent.processed_count,
                "flagged": self.risk_agent.flagged_count,
                "avg_latency_ms": avg(self.risk_agent.total_latency_ms, self.risk_agent.processed_count),
                "llm_mode": self.llm_engine.mode,
                "rl_updates": self.rl_policy.updates_count,
                "status": "active",
            },
            {
                "id": "alert",
                "stage": 4,
                "name": self.alert_agent.name,
                "domain": self.alert_agent.domain,
                "role": "Core banking freeze, payment gateway decline, MFA step-up & ring cascade",
                "processed": self.alert_agent.processed_count,
                "flagged": self.alert_agent.blocked_tx_count + self.alert_agent.held_tx_count,
                "avg_latency_ms": avg(self.alert_agent.total_latency_ms, self.alert_agent.processed_count),
                "frozen_accounts": len(self.alert_agent.frozen_accounts),
                "blocked": self.alert_agent.blocked_tx_count,
                "held": self.alert_agent.held_tx_count,
                "challenged": self.alert_agent.challenged_tx_count,
                "status": "active",
            },
            {
                "id": "compliance",
                "stage": 5,
                "name": self.compliance_agent.name,
                "domain": self.compliance_agent.domain,
                "role": "SHA-256 hash-chained SQLite ledger, framework tagging & SAR draft staging",
                "processed": self.compliance_agent.processed_count,
                "flagged": self.compliance_agent.sar_count,
                "avg_latency_ms": avg(self.compliance_agent.total_latency_ms, self.compliance_agent.processed_count),
                "ledger_entries": self.compliance_agent.total_entries(),
                "sar_staged": self.compliance_agent.sar_count,
                "status": "active",
            },
        ]

    def get_overview(self) -> Dict[str, Any]:
        avg_latency = 0.0
        if self.transactions:
            avg_latency = round(sum(t.total_latency_ms for t in list(self.transactions)[:40]) / min(40, len(self.transactions)), 2)

        precision = round(self.true_positives / max(1, self.true_positives + self.false_positives), 3)
        recall = round(self.true_positives / max(1, self.true_positives + self.false_negatives), 3)

        return {
            "total_processed": self.total_processed,
            "total_flagged": self.total_flagged,
            "total_blocked": self.total_blocked,
            "total_volume_usd": self.total_volume_usd,
            "loss_prevented_usd": self.rl_policy.loss_prevented_usd,
            "fraud_slipped_usd": self.rl_policy.fraud_slipped_usd,
            "false_positive_cost_usd": self.rl_policy.false_positive_cost_usd,
            "avg_latency_ms": avg_latency,
            "precision": precision,
            "recall": recall,
            "rl_cumulative_reward": self.rl_policy.cumulative_reward,
            "rl_epsilon": self.rl_policy.epsilon,
            "llm_mode": self.llm_engine.mode,
            "frozen_accounts": len(self.alert_agent.frozen_accounts),
            "rings_detected": len([r for r in self.pattern_agent.detected_rings.values() if len(r) >= 2]),
            "sar_staged": self.compliance_agent.sar_count,
            "ledger_entries": self.compliance_agent.total_entries(),
            "paused": self.paused,
            "interval_ms": self.interval_ms,
            "attack_probability": self.attack_probability,
            "market_context": self.data_hub.market_state.model_dump(),
            "data_source_counts": dict(self.data_hub.feed_counts),
            "channel_counts": dict(self.channel_counts),
            "scenario_counts": dict(self.scenario_counts),
            "action_counts": dict(self.rl_policy.action_counts),
            "timeline": list(self.timeline_series),
            "agents": self.get_agents_telemetry(),
            "recent_alerts": [
                t.model_dump() for t in list(self.transactions)[:10]
            ],
            "multi_cloud": [
                {"region": "AWS us-east-1", "role": "Primary Orchestrator", "status": "healthy", "latency_ms": 11.4, "tls": "mTLS 1.3 + KMS"},
                {"region": "Azure eu-west-1", "role": "Active-Active Failover", "status": "healthy", "latency_ms": 18.2, "tls": "mTLS 1.3 + KeyVault"},
                {"region": "GCP asia-south1", "role": "Edge Graph Inference", "status": "healthy", "latency_ms": 14.9, "tls": "mTLS 1.3 + CloudHSM"},
            ],
        }

    def build_sar_draft(self, tx_id: str) -> Optional[Dict[str, Any]]:
        rec = self.tx_index.get(tx_id)
        if not rec:
            return None
        acc = self.data_hub.accounts.get(rec.tx.account_id)
        return {
            "report_type": "FinCEN Suspicious Activity Report (Draft)",
            "filing_id": f"SAR-{rec.tx.tx_id}",
            "generated_at": utc_now_iso(),
            "status": "STAGED_FOR_COMPLIANCE_OFFICER",
            "subject": {
                "account_id": rec.tx.account_id,
                "holder_name": acc.holder_name if acc else "External / Unknown",
                "kyc_tier": acc.kyc_tier if acc else "UNVERIFIED",
                "home_jurisdiction": f"{acc.home_city}, {acc.home_country}" if acc else "Unknown",
            },
            "suspicious_activity": {
                "transaction_id": rec.tx.tx_id,
                "timestamp": rec.tx.timestamp,
                "amount_usd": rec.tx.amount,
                "channel": rec.tx.channel.value,
                "beneficiary_id": rec.tx.beneficiary_id,
                "origin_location": f"{rec.tx.city}, {rec.tx.country}",
                "ip_address": rec.tx.ip_address,
                "device_id": rec.tx.device_id,
                "composite_risk_score": rec.composite_risk,
                "cluster_ring_id": rec.ring_id,
                "action_taken": rec.rl_action.value,
            },
            "indicators": list(set(rec.monitor_output.signals + rec.pattern_output.signals)),
            "narrative": rec.llm_narrative,
            "audit_hash": rec.audit_hash,
            "regulatory_frameworks": rec.compliance_output.details.get("frameworks", []),
        }
