from __future__ import annotations

import time
from collections import defaultdict, deque
from typing import Deque, Dict, List, Tuple

from ..data_sources import AccountProfile, DataSourceHub, haversine_km
from ..models import AgentOutput, Channel, TransactionEvent


class TransactionMonitorAgent:
    """Stage 1: Real-time transaction & velocity monitoring across channels."""

    def __init__(self, data_hub: DataSourceHub):
        self.name = "Transaction Monitoring Agent"
        self.domain = "Transaction & Velocity"
        self.data_hub = data_hub
        # Sliding window timestamps per account (epoch seconds, amount)
        self.history: Dict[str, Deque[Tuple[float, float, float, float]]] = defaultdict(
            lambda: deque(maxlen=60)
        )
        self.processed_count = 0
        self.flagged_count = 0
        self.total_latency_ms = 0.0

    def analyze(self, tx: TransactionEvent) -> AgentOutput:
        t0 = time.perf_counter()
        now = time.time()
        signals: List[str] = []
        score = 0.05

        acc: AccountProfile | None = self.data_hub.accounts.get(tx.account_id)
        acc_hist = self.history[tx.account_id]

        # 1. Velocity checks (last 30s and 120s)
        recent_30s = [h for h in acc_hist if now - h[0] <= 30]
        recent_120s = [h for h in acc_hist if now - h[0] <= 120]
        if len(recent_30s) >= 2:
            score += 0.22
            signals.append(f"High short-term velocity: {len(recent_30s) + 1} tx in 30s window")
        elif len(recent_120s) >= 4:
            score += 0.14
            signals.append(f"Elevated burst velocity: {len(recent_120s) + 1} tx in 2m window")

        # 2. Micro-amount card testing detection
        if tx.channel == Channel.CARD_CNP and tx.amount <= 5.0:
            score += 0.24
            signals.append(f"Micro-authorization card probe detected (${tx.amount:.2f})")

        # 3. Amount Z-score vs account baseline
        z_score = 0.0
        if acc:
            z_score = (tx.amount - acc.avg_tx_amount) / max(acc.std_tx_amount, 25.0)
            if z_score > 4.0:
                score += 0.30
                signals.append(f"Extreme amount spike ({z_score:.1f}σ above baseline ${acc.avg_tx_amount:,.0f})")
            elif z_score > 2.4:
                score += 0.16
                signals.append(f"Elevated amount deviation ({z_score:.1f}σ above baseline)")

            if tx.amount > acc.balance * 0.65:
                score += 0.18
                signals.append("Transaction exceeds 65% of available core banking balance")

            if acc.is_dormant and tx.amount > 1000:
                score += 0.22
                signals.append("Dormant account reactivation with high-value transfer")

            if tx.device_id not in acc.known_devices:
                score += 0.18
                signals.append(f"Unrecognized device fingerprint ({tx.device_id})")

            if tx.country != acc.home_country:
                dist = haversine_km(acc.home_lat, acc.home_lon, tx.lat, tx.lon)
                if dist > 2000:
                    score += 0.20
                    signals.append(f"Cross-border anomaly: {tx.city}, {tx.country} ({dist:,.0f} km from home)")

        # 4. Impossible travel vs last transaction
        geo_speed_kmh = 0.0
        if acc_hist:
            last_ts, _, last_lat, last_lon = acc_hist[-1]
            dt_hours = max((now - last_ts) / 3600.0, 1e-3)
            dist_km = haversine_km(last_lat, last_lon, tx.lat, tx.lon)
            if dist_km > 800:
                geo_speed_kmh = dist_km / dt_hours
                if geo_speed_kmh > 950:
                    score += 0.28
                    signals.append(
                        f"Impossible travel detected ({dist_km:,.0f} km in {dt_hours*60:.1f} min)"
                    )

        # 5. CTR structuring threshold band ($9,000 - $9,999)
        if 9000.0 <= tx.amount <= 9999.0:
            score += 0.24
            signals.append(f"Threshold-evasion band: ${tx.amount:,.2f} just below $10,000 CTR limit")

        # 6. Watchlist / consortium fraud database lookup
        db_hits = self.data_hub.check_fraud_database(
            tx.ip_address, tx.device_id, tx.beneficiary_id, tx.card_bin
        )
        if db_hits:
            score += min(0.45, 0.22 * len(db_hits))
            signals.extend(db_hits)

        if tx.channel == Channel.CRYPTO_ONRAMP and tx.amount >= 3000:
            score += 0.14
            signals.append("High-value crypto off-ramp rail")

        acc_hist.append((now, tx.amount, tx.lat, tx.lon))
        score = round(min(0.99, max(0.02, score)), 3)

        status = (
            "critical" if score >= 0.78 else "alert" if score >= 0.55 else "warn" if score >= 0.32 else "clear"
        )
        latency_ms = round((time.perf_counter() - t0) * 1000 + 2.4, 2)
        self.processed_count += 1
        if score >= 0.32:
            self.flagged_count += 1
        self.total_latency_ms += latency_ms

        return AgentOutput(
            agent_name=self.name,
            domain=self.domain,
            status=status,
            score=score,
            latency_ms=latency_ms,
            signals=signals or ["Normal velocity, device, and geo baseline"],
            details={
                "velocity_30s": len(recent_30s) + 1,
                "velocity_120s": len(recent_120s) + 1,
                "amount_z_score": round(z_score, 2),
                "geo_speed_kmh": round(geo_speed_kmh, 1),
                "fraud_db_hits": len(db_hits),
                "data_source": tx.data_source,
                "channel": tx.channel.value,
            },
        )
