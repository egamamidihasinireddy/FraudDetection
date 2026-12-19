from __future__ import annotations

import random
import threading
from collections import deque
from typing import Any, Deque, Dict, List, Tuple

from ..models import ActionType, utc_now_iso


ACTIONS: List[ActionType] = [
    ActionType.APPROVE,
    ActionType.CHALLENGE_MFA,
    ActionType.FLAG_HOLD,
    ActionType.BLOCK_FREEZE,
]


class RLDecisionPolicy:
    """Contextual Q-Learning policy optimizing fraud loss prevention vs customer friction.

    State space encodes discretized (monitor_bucket, graph_bucket, market_elevated) -> 18 states.
    Actions: APPROVE, CHALLENGE_MFA, FLAG_HOLD, BLOCK_FREEZE.
    Reward function:
      - Fraud prevented via BLOCK_FREEZE: +10.0 (+ amount bonus)
      - Fraud caught via FLAG_HOLD / CHALLENGE_MFA: +7.5 / +4.5
      - Fraud missed via APPROVE: -14.0 (high financial + regulatory loss)
      - False positive BLOCK_FREEZE on legit tx: -8.5 (severe churn & friction)
      - False positive FLAG_HOLD / CHALLENGE_MFA: -3.2 / -1.2
      - Legit tx APPROVE: +2.0
    Updates happen online whenever analyst feedback or simulated post-settlement labels arrive.
    """

    def __init__(self, alpha: float = 0.14, epsilon: float = 0.08, seed: int = 7):
        self.lock = threading.Lock()
        self.rng = random.Random(seed)
        self.alpha = alpha
        self.epsilon = epsilon
        self.min_epsilon = 0.02
        self.q_table: Dict[str, Dict[str, float]] = {}
        self.updates_count = 0
        self.cumulative_reward = 0.0
        self.loss_prevented_usd = 0.0
        self.fraud_slipped_usd = 0.0
        self.false_positive_cost_usd = 0.0
        self.reward_history: Deque[Dict[str, Any]] = deque(maxlen=80)
        self.feedback_log: Deque[Dict[str, Any]] = deque(maxlen=40)
        self.action_counts: Dict[str, int] = {a.value: 0 for a in ACTIONS}
        self._init_priors()

    def _init_priors(self) -> None:
        """Warm-start Q-values with domain-aligned banking priors so day-1 policy is safe."""
        for tx_b in ("L", "M", "H"):
            for gr_b in ("L", "M", "H"):
                for mk_b in ("N", "E"):
                    state = f"TX:{tx_b}|GR:{gr_b}|MK:{mk_b}"
                    risk_pts = {"L": 0, "M": 1, "H": 2}[tx_b] + {"L": 0, "M": 1, "H": 2}[gr_b] + (1 if mk_b == "E" else 0)
                    if risk_pts <= 1:
                        priors = {
                            "APPROVE": 2.4,
                            "CHALLENGE_MFA": -0.4,
                            "FLAG_HOLD": -2.5,
                            "BLOCK_FREEZE": -6.0,
                        }
                    elif risk_pts == 2:
                        priors = {
                            "APPROVE": -0.8,
                            "CHALLENGE_MFA": 2.9,
                            "FLAG_HOLD": 1.6,
                            "BLOCK_FREEZE": -2.2,
                        }
                    elif risk_pts == 3:
                        priors = {
                            "APPROVE": -5.5,
                            "CHALLENGE_MFA": 1.4,
                            "FLAG_HOLD": 4.2,
                            "BLOCK_FREEZE": 2.1,
                        }
                    else:
                        priors = {
                            "APPROVE": -11.5,
                            "CHALLENGE_MFA": -1.5,
                            "FLAG_HOLD": 4.8,
                            "BLOCK_FREEZE": 8.6,
                        }
                    self.q_table[state] = priors

    @staticmethod
    def encode_state(monitor_score: float, graph_score: float, market_multiplier: float) -> str:
        tx_b = "H" if monitor_score >= 0.62 else "M" if monitor_score >= 0.34 else "L"
        gr_b = "H" if graph_score >= 0.60 else "M" if graph_score >= 0.30 else "L"
        mk_b = "E" if market_multiplier > 1.05 else "N"
        return f"TX:{tx_b}|GR:{gr_b}|MK:{mk_b}"

    def select_action(
        self, monitor_score: float, graph_score: float, market_multiplier: float, explore: bool = False
    ) -> Tuple[str, ActionType, Dict[str, float]]:
        with self.lock:
            state = self.encode_state(monitor_score, graph_score, market_multiplier)
            q_vals = dict(self.q_table[state])
            if explore and self.rng.random() < self.epsilon:
                action = self.rng.choice(ACTIONS)
            else:
                best_key = max(q_vals, key=lambda k: q_vals[k])
                action = ActionType(best_key)
            self.action_counts[action.value] += 1
            return state, action, {k: round(v, 3) for k, v in q_vals.items()}

    def compute_reward(self, action: ActionType, is_fraud: bool, amount: float) -> float:
        amt_factor = min(2.5, max(0.0, amount / 5000.0))
        if is_fraud:
            if action == ActionType.BLOCK_FREEZE:
                return round(9.0 + amt_factor * 1.4, 2)
            if action == ActionType.FLAG_HOLD:
                return round(6.5 + amt_factor * 0.8, 2)
            if action == ActionType.CHALLENGE_MFA:
                return round(3.0, 2)
            return round(-12.0 - amt_factor * 2.0, 2)
        else:
            if action == ActionType.APPROVE:
                return 2.0
            if action == ActionType.CHALLENGE_MFA:
                return -1.1
            if action == ActionType.FLAG_HOLD:
                return -3.2
            return -8.5

    def update(
        self,
        state: str,
        action: ActionType,
        is_fraud: bool,
        amount: float,
        source: str = "analyst",
        tx_id: str = "",
        note: str = "",
    ) -> float:
        with self.lock:
            reward = self.compute_reward(action, is_fraud, amount)
            current_q = self.q_table[state][action.value]
            updated_q = current_q + self.alpha * (reward - current_q)
            self.q_table[state][action.value] = round(updated_q, 4)

            self.updates_count += 1
            self.cumulative_reward = round(self.cumulative_reward + reward, 2)
            self.epsilon = max(self.min_epsilon, round(self.epsilon * 0.996, 4))

            if is_fraud:
                if action in {ActionType.BLOCK_FREEZE, ActionType.FLAG_HOLD, ActionType.CHALLENGE_MFA}:
                    self.loss_prevented_usd = round(self.loss_prevented_usd + amount, 2)
                else:
                    self.fraud_slipped_usd = round(self.fraud_slipped_usd + amount, 2)
            else:
                if action == ActionType.BLOCK_FREEZE:
                    self.false_positive_cost_usd = round(self.false_positive_cost_usd + 48.0, 2)
                elif action == ActionType.FLAG_HOLD:
                    self.false_positive_cost_usd = round(self.false_positive_cost_usd + 18.0, 2)
                elif action == ActionType.CHALLENGE_MFA:
                    self.false_positive_cost_usd = round(self.false_positive_cost_usd + 3.5, 2)

            self.reward_history.append(
                {
                    "step": self.updates_count,
                    "reward": reward,
                    "cumulative_reward": self.cumulative_reward,
                    "epsilon": self.epsilon,
                    "source": source,
                }
            )
            if source == "analyst":
                self.feedback_log.appendleft(
                    {
                        "timestamp": utc_now_iso(),
                        "tx_id": tx_id,
                        "state": state,
                        "action": action.value,
                        "label": "fraud" if is_fraud else "legitimate",
                        "reward": reward,
                        "q_before": round(current_q, 3),
                        "q_after": round(updated_q, 3),
                        "note": note,
                    }
                )
            return reward

    def run_training_epoch(self, episodes: int = 24) -> Dict[str, Any]:
        """Simulates a batch reinforcement learning policy refinement epoch."""
        total_r = 0.0
        for _ in range(episodes):
            is_fraud = self.rng.random() < 0.35
            if is_fraud:
                m_s = self.rng.uniform(0.45, 0.96)
                g_s = self.rng.uniform(0.35, 0.95)
                mk = self.rng.choice([1.0, 1.25])
                amt = self.rng.uniform(1200, 14000)
            else:
                m_s = self.rng.uniform(0.03, 0.38)
                g_s = self.rng.uniform(0.03, 0.32)
                mk = self.rng.choice([1.0, 1.0, 1.15])
                amt = self.rng.uniform(25, 1600)
            state, action, _ = self.select_action(m_s, g_s, mk, explore=True)
            total_r += self.update(state, action, is_fraud, amt, source="epoch_sim")
        return {
            "episodes": episodes,
            "avg_reward": round(total_r / max(1, episodes), 3),
            "epsilon": self.epsilon,
            "cumulative_reward": self.cumulative_reward,
        }

    def snapshot(self) -> Dict[str, Any]:
        with self.lock:
            matrix = [
                {"state": s, "q_values": {k: round(v, 3) for k, v in vals.items()}, "best_action": max(vals, key=lambda k: vals[k])}
                for s, vals in sorted(self.q_table.items())
            ]
            return {
                "alpha": self.alpha,
                "epsilon": self.epsilon,
                "updates_count": self.updates_count,
                "cumulative_reward": self.cumulative_reward,
                "loss_prevented_usd": self.loss_prevented_usd,
                "fraud_slipped_usd": self.fraud_slipped_usd,
                "false_positive_cost_usd": self.false_positive_cost_usd,
                "action_counts": dict(self.action_counts),
                "q_matrix": matrix,
                "reward_history": list(self.reward_history),
                "feedback_log": list(self.feedback_log),
            }
