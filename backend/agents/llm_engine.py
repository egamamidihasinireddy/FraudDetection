from __future__ import annotations

import json
import os
import urllib.request
from typing import List, Tuple

from ..models import ActionType, AgentOutput, MarketContext, TransactionEvent


class ForensicLLMEngine:
    """Generates multi-agent consensus narratives and regulatory-ready explanations.

    Supports live OpenAI (`OPENAI_API_KEY`) or Gemini (`GEMINI_API_KEY`) endpoints
    via stdlib HTTPS with automatic graceful fallback to the local deterministic
    forensic synthesizer so the network operates offline with zero latency spikes.
    """

    def __init__(self) -> None:
        self.openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        self.gemini_key = os.getenv("GEMINI_API_KEY", "").strip()

    @property
    def mode(self) -> str:
        if self.gemini_key:
            return "gemini-live"
        if self.openai_key:
            return "openai-live"
        return "local-forensic-llm"

    def synthesize(
        self,
        tx: TransactionEvent,
        monitor: AgentOutput,
        pattern: AgentOutput,
        market: MarketContext,
        composite_risk: float,
        action: ActionType,
        ring_id: str | None,
    ) -> Tuple[str, str]:
        if self.gemini_key and composite_risk >= 0.48:
            try:
                text = self._call_gemini(tx, monitor, pattern, market, composite_risk, action, ring_id)
                if text:
                    return text, "gemini-live"
            except Exception:
                pass
        elif self.openai_key and composite_risk >= 0.48:
            try:
                text = self._call_openai(tx, monitor, pattern, market, composite_risk, action, ring_id)
                if text:
                    return text, "openai-live"
            except Exception:
                pass

        return self._local_synthesis(tx, monitor, pattern, market, composite_risk, action, ring_id), "local-forensic-llm"

    def _build_prompt(
        self,
        tx: TransactionEvent,
        monitor: AgentOutput,
        pattern: AgentOutput,
        market: MarketContext,
        composite_risk: float,
        action: ActionType,
        ring_id: str | None,
    ) -> str:
        return (
            "You are AegisNet's lead financial crime reasoning engine. Write a concise 2-3 sentence "
            "compliance-ready explanation of the multi-agent decision.\n"
            f"TX: {tx.tx_id} | ${tx.amount:,.2f} via {tx.channel.value} | {tx.account_id} -> {tx.beneficiary_id} | {tx.city}, {tx.country}\n"
            f"Transaction Agent ({monitor.score:.2f}): {'; '.join(monitor.signals[:3])}\n"
            f"Graph Agent ({pattern.score:.2f}, ring={ring_id}): {'; '.join(pattern.signals[:3])}\n"
            f"Market Context (mult={market.risk_multiplier}): {market.active_advisory}\n"
            f"Composite Risk: {composite_risk:.2f} -> RL Policy Action: {action.value}"
        )

    def _call_openai(
        self,
        tx: TransactionEvent,
        monitor: AgentOutput,
        pattern: AgentOutput,
        market: MarketContext,
        composite_risk: float,
        action: ActionType,
        ring_id: str | None,
    ) -> str:
        url = "https://api.openai.com/v1/chat/completions"
        payload = json.dumps(
            {
                "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
                "messages": [
                    {"role": "system", "content": "Be concise, factual, and audit-ready."},
                    {"role": "user", "content": self._build_prompt(tx, monitor, pattern, market, composite_risk, action, ring_id)},
                ],
                "max_tokens": 140,
                "temperature": 0.2,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.openai_key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["choices"][0]["message"]["content"].strip()

    def _call_gemini(
        self,
        tx: TransactionEvent,
        monitor: AgentOutput,
        pattern: AgentOutput,
        market: MarketContext,
        composite_risk: float,
        action: ActionType,
        ring_id: str | None,
    ) -> str:
        model = os.getenv("GEMINI_MODEL", "gemini-2.0-flash")
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.gemini_key}"
        payload = json.dumps(
            {
                "contents": [
                    {"parts": [{"text": self._build_prompt(tx, monitor, pattern, market, composite_risk, action, ring_id)}]}
                ]
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
        )
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["candidates"][0]["content"]["parts"][0]["text"].strip()

    def _local_synthesis(
        self,
        tx: TransactionEvent,
        monitor: AgentOutput,
        pattern: AgentOutput,
        market: MarketContext,
        composite_risk: float,
        action: ActionType,
        ring_id: str | None,
    ) -> str:
        key_signals: List[str] = []
        if monitor.score >= 0.30:
            key_signals.append(monitor.signals[0])
        if pattern.score >= 0.30:
            key_signals.append(pattern.signals[0])

        action_phrases = {
            ActionType.APPROVE: "approved for straight-through settlement",
            ActionType.CHALLENGE_MFA: "routed for step-up biometric/MFA verification",
            ActionType.FLAG_HOLD: "placed on temporary compliance hold for analyst triage",
            ActionType.BLOCK_FREEZE: "immediately blocked across payment and core banking rails",
        }

        if action == ActionType.APPROVE:
            return (
                f"Multi-agent consensus cleared ${tx.amount:,.2f} {tx.channel.value.replace('_', ' ')} "
                f"for {tx.account_id} (risk {composite_risk:.2f}). Transaction velocity, device fingerprint, "
                f"and entity graph topology align with historical baseline under {market.risk_multiplier:.2f}× market regime."
            )

        evidence = " and ".join(key_signals) if key_signals else "elevated cross-channel anomaly scores"
        ring_note = f" Linked cluster {ring_id} flagged for cascade quarantine review." if ring_id else ""
        market_note = (
            f" Macro risk elevated ({market.risk_multiplier:.2f}× multiplier: crypto outflow index {market.crypto_outflow_spike:.2f})."
            if market.risk_multiplier > 1.05
            else ""
        )

        return (
            f"Decision: {tx.tx_id} (${tx.amount:,.2f} to {tx.beneficiary_id} from {tx.city}, {tx.country}) "
            f"{action_phrases[action]} at composite risk {composite_risk:.2f}. Primary drivers: {evidence}."
            f"{ring_note}{market_note}"
        )
