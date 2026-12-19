from __future__ import annotations

import time
from typing import List, Set

from ..models import ActionType, AgentOutput, TransactionEvent


class AlertBlockAgent:
    """Stage 4: Executes coordinated real-time mitigation across platforms.

    Triggers payment gateway declines, core banking holds/freezes, step-up MFA,
    SOC alerts, and cascade quarantine for linked fraud-ring accounts.
    """

    def __init__(self):
        self.name = "Alert / Block Agent"
        self.domain = "Cross-Platform Response"
        self.frozen_accounts: Set[str] = set()
        self.blocked_tx_count = 0
        self.held_tx_count = 0
        self.challenged_tx_count = 0
        self.approved_tx_count = 0
        self.processed_count = 0
        self.total_latency_ms = 0.0

    def execute(
        self,
        tx: TransactionEvent,
        action: ActionType,
        composite_risk: float,
        ring_id: str | None,
    ) -> AgentOutput:
        t0 = time.perf_counter()
        executed_actions: List[str] = []

        if action == ActionType.BLOCK_FREEZE:
            self.blocked_tx_count += 1
            self.frozen_accounts.add(tx.account_id)
            executed_actions.append(f"Payment Gateway DECLINE issued for {tx.tx_id} (code: FRAUD_AI_99)")
            executed_actions.append(f"Core Banking temporary freeze applied to {tx.account_id}")
            if ring_id:
                executed_actions.append(f"Cascade quarantine queued for linked graph cluster {ring_id}")
            executed_actions.append("Priority P1 SOC alert dispatched to Fraud Ops channel")
            status = "critical"
        elif action == ActionType.FLAG_HOLD:
            self.held_tx_count += 1
            executed_actions.append(f"Settlement held in escrow queue for {tx.tx_id}")
            executed_actions.append("P2 analyst triage ticket created with full multi-agent trace")
            if ring_id:
                executed_actions.append(f"Cluster watch tag attached to {ring_id}")
            status = "alert"
        elif action == ActionType.CHALLENGE_MFA:
            self.challenged_tx_count += 1
            executed_actions.append("Step-up WebAuthn / biometric MFA challenge triggered")
            executed_actions.append("Soft velocity cap enabled on channel for next 15 min")
            status = "warn"
        else:
            self.approved_tx_count += 1
            executed_actions.append(f"Straight-through settlement cleared on {tx.data_source}")
            status = "clear"

        latency_ms = round((time.perf_counter() - t0) * 1000 + 1.9, 2)
        self.processed_count += 1
        self.total_latency_ms += latency_ms

        return AgentOutput(
            agent_name=self.name,
            domain=self.domain,
            status=status,
            score=composite_risk,
            latency_ms=latency_ms,
            signals=executed_actions,
            details={
                "action": action.value,
                "idempotency_key": f"IDEMP-{tx.tx_id}",
                "targets": ["core_banking", "payment_gateway", "soc_alerting"] if action == ActionType.BLOCK_FREEZE else [tx.data_source],
                "frozen_accounts_total": len(self.frozen_accounts),
                "cascade_ring": ring_id if action in {ActionType.BLOCK_FREEZE, ActionType.FLAG_HOLD} else None,
            },
        )
