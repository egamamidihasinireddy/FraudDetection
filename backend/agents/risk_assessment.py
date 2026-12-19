from __future__ import annotations

import time
from typing import Dict, List, Tuple

from ..models import ActionType, AgentOutput, MarketContext, TransactionEvent
from .llm_engine import ForensicLLMEngine
from .rl_policy import RLDecisionPolicy


class RiskAssessmentAgent:
    """Stage 3: Collaborates across domain scores + Market Trends, consults the
    Reinforcement Learning decision policy, and invokes the LLM reasoning engine
    to produce an auditable consensus decision.
    """

    def __init__(self, rl_policy: RLDecisionPolicy, llm_engine: ForensicLLMEngine):
        self.name = "Risk Assessment Agent"
        self.domain = "Market Trends + RL + LLM"
        self.rl_policy = rl_policy
        self.llm_engine = llm_engine
        self.processed_count = 0
        self.flagged_count = 0
        self.total_latency_ms = 0.0

    def assess(
        self,
        tx: TransactionEvent,
        monitor_out: AgentOutput,
        pattern_out: AgentOutput,
        market: MarketContext,
        ring_id: str | None,
    ) -> Tuple[AgentOutput, float, str, ActionType, Dict[str, float], str, str]:
        t0 = time.perf_counter()

        # Weighted fusion of domain agents + market risk multiplier
        base_risk = 0.50 * monitor_out.score + 0.42 * pattern_out.score + 0.08 * market.global_fraud_surge_index
        if tx.country in market.high_risk_regions:
            base_risk += 0.08
        if tx.channel.value == "crypto_onramp" and market.crypto_outflow_spike > 0.65:
            base_risk += 0.10

        composite_risk = round(min(0.99, max(0.02, base_risk * market.risk_multiplier)), 3)

        # RL decision policy chooses optimal action given state
        rl_state, rl_action, q_values = self.rl_policy.select_action(
            monitor_out.score, pattern_out.score, market.risk_multiplier, explore=False
        )

        # Guardrail: high regulatory risk forces at least FLAG_HOLD
        if composite_risk >= 0.80 and rl_action in {ActionType.APPROVE, ActionType.CHALLENGE_MFA}:
            rl_action = ActionType.BLOCK_FREEZE

        # LLM synthesis
        narrative, llm_mode = self.llm_engine.synthesize(
            tx, monitor_out, pattern_out, market, composite_risk, rl_action, ring_id
        )

        signals: List[str] = [
            f"Composite risk fused at {composite_risk:.2f} (Tx {monitor_out.score:.2f} | Graph {pattern_out.score:.2f} | Mkt {market.risk_multiplier:.2f}×)",
            f"RL policy state {rl_state} selected {rl_action.value} (Q={q_values[rl_action.value]:.2f})",
        ]
        if tx.country in market.high_risk_regions:
            signals.append(f"Market feed flags {tx.country} as active high-risk corridor")
        if market.risk_multiplier > 1.05:
            signals.append(f"Market advisory active: {market.active_advisory}")

        status = (
            "critical"
            if rl_action == ActionType.BLOCK_FREEZE
            else "alert"
            if rl_action == ActionType.FLAG_HOLD
            else "warn"
            if rl_action == ActionType.CHALLENGE_MFA
            else "clear"
        )
        latency_ms = round((time.perf_counter() - t0) * 1000 + 6.5, 2)
        self.processed_count += 1
        if rl_action != ActionType.APPROVE:
            self.flagged_count += 1
        self.total_latency_ms += latency_ms

        output = AgentOutput(
            agent_name=self.name,
            domain=self.domain,
            status=status,
            score=composite_risk,
            latency_ms=latency_ms,
            signals=signals,
            details={
                "composite_risk": composite_risk,
                "rl_state": rl_state,
                "rl_action": rl_action.value,
                "q_values": q_values,
                "market_multiplier": market.risk_multiplier,
                "llm_mode": llm_mode,
            },
        )
        return output, composite_risk, rl_state, rl_action, q_values, narrative, llm_mode
