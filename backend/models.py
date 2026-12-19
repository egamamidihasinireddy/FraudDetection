from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Channel(str, Enum):
    CORE_BANKING_WIRE = "core_banking_wire"
    ACH_TRANSFER = "ach_transfer"
    CARD_CNP = "card_cnp"
    CARD_POS = "card_pos"
    INSTANT_PAYMENT = "instant_payment"
    CRYPTO_ONRAMP = "crypto_onramp"


class ActionType(str, Enum):
    APPROVE = "APPROVE"
    CHALLENGE_MFA = "CHALLENGE_MFA"
    FLAG_HOLD = "FLAG_HOLD"
    BLOCK_FREEZE = "BLOCK_FREEZE"


class ScenarioType(str, Enum):
    NORMAL = "normal"
    MULE_RING = "mule_ring"
    ACCOUNT_TAKEOVER = "account_takeover"
    STRUCTURING = "structuring"
    CRYPTO_SURGE = "crypto_surge"
    CARD_TESTING = "card_testing"


class TransactionEvent(BaseModel):
    tx_id: str
    timestamp: str = Field(default_factory=utc_now_iso)
    account_id: str
    beneficiary_id: str
    merchant_id: str
    channel: Channel
    amount: float
    currency: str = "USD"
    device_id: str
    ip_address: str
    country: str
    city: str
    lat: float
    lon: float
    card_bin: Optional[str] = None
    data_source: str = "core_banking"
    scenario_tag: ScenarioType = ScenarioType.NORMAL
    ground_truth_fraud: bool = False
    metadata: Dict[str, Any] = Field(default_factory=dict)


class CustomTransactionRequest(BaseModel):
    account_id: str = "ACC-1042"
    beneficiary_id: str = "BEN-9001"
    merchant_id: str = "MER-CRYPTO-7"
    channel: Channel = Channel.CRYPTO_ONRAMP
    amount: float = 9850.0
    currency: str = "USD"
    device_id: str = "DEV-NEW-999"
    ip_address: str = "185.220.101.42"
    country: str = "RU"
    city: str = "Moscow"
    lat: float = 55.7558
    lon: float = 37.6173
    card_bin: Optional[str] = "400012"
    is_new_beneficiary: bool = True
    ground_truth_fraud: Optional[bool] = None


class MarketContext(BaseModel):
    timestamp: str = Field(default_factory=utc_now_iso)
    fx_volatility_index: float
    crypto_outflow_spike: float
    global_fraud_surge_index: float
    high_risk_regions: List[str]
    active_advisory: str
    risk_multiplier: float


class AgentOutput(BaseModel):
    agent_name: str
    domain: str
    status: str  # "clear" | "warn" | "alert" | "critical"
    score: float  # 0.0 - 1.0
    latency_ms: float
    signals: List[str]
    details: Dict[str, Any] = Field(default_factory=dict)


class ProcessedTransaction(BaseModel):
    tx: TransactionEvent
    market_context: MarketContext
    monitor_output: AgentOutput
    pattern_output: AgentOutput
    risk_output: AgentOutput
    action_output: AgentOutput
    compliance_output: AgentOutput
    composite_risk: float
    rl_state: str
    rl_action: ActionType
    rl_q_values: Dict[str, float]
    llm_narrative: str
    llm_mode: str
    total_latency_ms: float
    audit_hash: str
    feedback_status: Optional[str] = None  # "confirmed_fraud" | "false_positive" | None
    feedback_at: Optional[str] = None
    ring_id: Optional[str] = None
    sar_required: bool = False


class FeedbackRequest(BaseModel):
    tx_id: str
    label: str  # "confirm_fraud" | "false_positive"
    analyst_note: Optional[str] = ""


class StreamControlRequest(BaseModel):
    paused: Optional[bool] = None
    interval_ms: Optional[int] = Field(default=None, ge=300, le=10000)
    attack_probability: Optional[float] = Field(default=None, ge=0.0, le=0.95)


class AttackInjectionRequest(BaseModel):
    scenario: ScenarioType
    burst_size: int = Field(default=4, ge=1, le=12)
