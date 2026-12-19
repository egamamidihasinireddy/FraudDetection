from __future__ import annotations

import math
import random
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Dict, List, Optional, Tuple

from .models import Channel, MarketContext, ScenarioType, TransactionEvent, utc_now_iso


@dataclass
class AccountProfile:
    account_id: str
    holder_name: str
    kyc_tier: str
    account_age_days: int
    avg_tx_amount: float
    std_tx_amount: float
    balance: float
    home_country: str
    home_city: str
    home_lat: float
    home_lon: float
    known_devices: List[str]
    known_beneficiaries: List[str]
    is_dormant: bool = False


LOCATIONS: List[Tuple[str, str, float, float]] = [
    ("US", "New York", 40.7128, -74.0060),
    ("US", "San Francisco", 37.7749, -122.4194),
    ("US", "Chicago", 41.8781, -87.6298),
    ("GB", "London", 51.5072, -0.1276),
    ("IN", "Mumbai", 19.0760, 72.8777),
    ("IN", "Bengaluru", 12.9716, 77.5946),
    ("SG", "Singapore", 1.3521, 103.8198),
    ("DE", "Frankfurt", 50.1109, 8.6821),
]

HIGH_RISK_LOCATIONS: List[Tuple[str, str, float, float]] = [
    ("RU", "Moscow", 55.7558, 37.6173),
    ("NG", "Lagos", 6.5244, 3.3792),
    ("KY", "George Town", 19.2866, -81.3744),
    ("RO", "Bucharest", 44.4268, 26.1025),
    ("PA", "Panama City", 8.9824, -79.5199),
]

MERCHANTS_NORMAL = [
    ("MER-AMZ-01", "Global Retail Cloud", Channel.CARD_CNP, 140.0),
    ("MER-GRO-02", "FreshMart Supercenter", Channel.CARD_POS, 85.0),
    ("MER-UTL-03", "Metro Energy Corp", Channel.ACH_TRANSFER, 210.0),
    ("MER-AIR-04", "SkyBridge Airlines", Channel.CARD_CNP, 520.0),
    ("MER-PAY-05", "Payroll Direct ACH", Channel.ACH_TRANSFER, 2400.0),
    ("MER-FIN-06", "Vanguard Settlement", Channel.CORE_BANKING_WIRE, 3200.0),
    ("MER-CAF-07", "Artisan Coffee Roasters", Channel.INSTANT_PAYMENT, 18.0),
]

MERCHANTS_RISKY = [
    ("MER-CRYPTO-7", "OffshoreX Exchange", Channel.CRYPTO_ONRAMP),
    ("MER-WIRE-88", "Cayman Escrow Desk", Channel.CORE_BANKING_WIRE),
    ("MER-GIFT-44", "RapidVoucher Hub", Channel.CARD_CNP),
    ("MER-P2P-91", "QuickRelay FX", Channel.INSTANT_PAYMENT),
]


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    )
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1 - a)))


class DataSourceHub:
    """Simulates the 4 enterprise data sources:
    1. Core Banking Systems (accounts, balances, KYC, wire/ACH history)
    2. Payment Gateways (cards, POS, instant rails, device fingerprints)
    3. Fraud Databases (consortium watchlists, mule hashes, compromised BINs)
    4. Market Feeds (FX volatility, crypto spikes, regional fraud surge index)
    """

    def __init__(self, seed: int = 42):
        self.rng = random.Random(seed)
        self.accounts: Dict[str, AccountProfile] = {}
        self.watchlist_ips = {
            "185.220.101.42",
            "91.199.212.52",
            "45.142.120.18",
            "194.26.135.9",
        }
        self.watchlist_devices = {"DEV-EMULATOR-77", "DEV-BOT-404", "DEV-MULE-X1"}
        self.watchlist_beneficiaries = {"BEN-SANCTION-99", "BEN-MULE-HUB-01", "BEN-OFFSHORE-77"}
        self.compromised_bins = {"400012", "510510", "453201"}

        self.market_state = MarketContext(
            fx_volatility_index=0.28,
            crypto_outflow_spike=0.22,
            global_fraud_surge_index=0.31,
            high_risk_regions=["KY", "PA", "RU"],
            active_advisory="Baseline monitoring — normal cross-border volume",
            risk_multiplier=1.0,
        )
        self._init_accounts()
        self.feed_counts: Dict[str, int] = {
            "core_banking": 0,
            "payment_gateway": 0,
            "fraud_database": 0,
            "market_feed": 0,
        }

    def _init_accounts(self) -> None:
        names = [
            "Aarav Mehta", "Sophia Chen", "Liam O'Connor", "Maya Kapoor",
            "Noah Williams", "Elena Rostova", "Daniel Park", "Priya Nair",
            "Lucas Silva", "Hannah Brooks", "Omar Al-Farsi", "Chloe Dubois",
            "Ethan Wright", "Zara Khan", "Mateo Alvarez", "Amara Okafor",
            "Victor Lindqvist", "Nisha Verma", "Jacob Miller", "Grace Tanaka",
            "Rohan Kulkarni", "Isabella Rossi", "Samuel Kim", "Freya Patel",
        ]
        for idx, name in enumerate(names, start=1001):
            acc_id = f"ACC-{idx}"
            country, city, lat, lon = self.rng.choice(LOCATIONS)
            avg_amt = self.rng.choice([120.0, 260.0, 480.0, 950.0, 1800.0])
            age = self.rng.randint(45, 1850)
            dormant = idx in {1017, 1022}
            self.accounts[acc_id] = AccountProfile(
                account_id=acc_id,
                holder_name=name,
                kyc_tier=self.rng.choice(["TIER_2", "TIER_3", "TIER_3"]),
                account_age_days=age,
                avg_tx_amount=avg_amt,
                std_tx_amount=max(40.0, avg_amt * 0.45),
                balance=round(avg_amt * self.rng.uniform(12.0, 40.0), 2),
                home_country=country,
                home_city=city,
                home_lat=lat,
                home_lon=lon,
                known_devices=[f"DEV-{idx}-A", f"DEV-{idx}-B"],
                known_beneficiaries=[f"BEN-{idx}-1", f"BEN-{idx}-2"],
                is_dormant=dormant,
            )

    def refresh_market_feed(self, spike_crypto: bool = False) -> MarketContext:
        self.feed_counts["market_feed"] += 1
        if spike_crypto:
            fx = round(self.rng.uniform(0.68, 0.91), 3)
            crypto = round(self.rng.uniform(0.82, 0.98), 3)
            surge = round(self.rng.uniform(0.72, 0.94), 3)
            advisory = "ELEVATED: Cross-border crypto off-ramp spike & high FX volatility detected"
            mult = 1.28
        else:
            # Gentle random walk around baseline
            fx = round(min(0.85, max(0.12, self.market_state.fx_volatility_index + self.rng.uniform(-0.06, 0.06))), 3)
            crypto = round(min(0.88, max(0.10, self.market_state.crypto_outflow_spike + self.rng.uniform(-0.05, 0.05))), 3)
            surge = round(min(0.82, max(0.15, self.market_state.global_fraud_surge_index + self.rng.uniform(-0.04, 0.04))), 3)
            if surge > 0.62:
                advisory = "WATCH: Elevated credential-stuffing chatter across consortium feeds"
                mult = 1.15
            else:
                advisory = "NOMINAL: Global payment rails and FX spreads within normal thresholds"
                mult = 1.0
        self.market_state = MarketContext(
            timestamp=utc_now_iso(),
            fx_volatility_index=fx,
            crypto_outflow_spike=crypto,
            global_fraud_surge_index=surge,
            high_risk_regions=["KY", "PA", "RU", "NG", "RO"] if surge > 0.55 else ["KY", "PA", "RU"],
            active_advisory=advisory,
            risk_multiplier=mult,
        )
        return self.market_state

    def check_fraud_database(
        self, ip: str, device_id: str, beneficiary_id: str, card_bin: Optional[str]
    ) -> List[str]:
        self.feed_counts["fraud_database"] += 1
        hits: List[str] = []
        if ip in self.watchlist_ips:
            hits.append(f"Consortium IP blacklist hit ({ip})")
        if device_id in self.watchlist_devices:
            hits.append(f"Compromised device fingerprint ({device_id})")
        if beneficiary_id in self.watchlist_beneficiaries:
            hits.append(f"Sanctioned/mule beneficiary match ({beneficiary_id})")
        if card_bin and card_bin in self.compromised_bins:
            hits.append(f"BIN {card_bin} flagged in dark-web breach dump")
        return hits

    def _source_for_channel(self, channel: Channel) -> str:
        if channel in {Channel.CORE_BANKING_WIRE, Channel.ACH_TRANSFER}:
            self.feed_counts["core_banking"] += 1
            return "core_banking"
        self.feed_counts["payment_gateway"] += 1
        return "payment_gateway"

    def _make_tx_id(self) -> str:
        return f"TX-{uuid.uuid4().hex[:8].upper()}"

    def generate_normal_tx(self) -> TransactionEvent:
        acc = self.rng.choice(list(self.accounts.values()))
        merchant_id, merchant_name, channel, typical = self.rng.choice(MERCHANTS_NORMAL)
        amount = round(max(6.5, self.rng.gauss(acc.avg_tx_amount * 0.55 + typical * 0.45, acc.std_tx_amount * 0.65)), 2)
        beneficiary = self.rng.choice(acc.known_beneficiaries) if self.rng.random() < 0.8 else f"BEN-EXT-{self.rng.randint(100, 999)}"
        device = self.rng.choice(acc.known_devices)
        ip = f"10.{self.rng.randint(10, 220)}.{self.rng.randint(1, 250)}.{self.rng.randint(2, 254)}"
        src = self._source_for_channel(channel)
        return TransactionEvent(
            tx_id=self._make_tx_id(),
            account_id=acc.account_id,
            beneficiary_id=beneficiary,
            merchant_id=merchant_id,
            channel=channel,
            amount=amount,
            device_id=device,
            ip_address=ip,
            country=acc.home_country,
            city=acc.home_city,
            lat=acc.home_lat + self.rng.uniform(-0.1, 0.1),
            lon=acc.home_lon + self.rng.uniform(-0.1, 0.1),
            card_bin=f"4111{self.rng.randint(10, 99)}" if "card" in channel.value else None,
            data_source=src,
            scenario_tag=ScenarioType.NORMAL,
            ground_truth_fraud=False,
            metadata={"merchant_name": merchant_name, "holder_name": acc.holder_name},
        )

    def generate_attack_burst(self, scenario: ScenarioType, burst_size: int = 4) -> List[TransactionEvent]:
        events: List[TransactionEvent] = []
        all_accounts = list(self.accounts.values())

        if scenario == ScenarioType.MULE_RING:
            # 3-5 accounts share the same device/IP and funnel into a single mule hub + circular hop
            ring_accounts = self.rng.sample(all_accounts, k=min(len(all_accounts), max(3, burst_size)))
            shared_device = "DEV-MULE-X1"
            shared_ip = "185.220.101.42"
            hub = "BEN-MULE-HUB-01"
            for i in range(burst_size):
                acc = ring_accounts[i % len(ring_accounts)]
                nxt = ring_accounts[(i + 1) % len(ring_accounts)].account_id
                target = hub if i < burst_size - 1 else nxt
                channel = Channel.INSTANT_PAYMENT if i % 2 == 0 else Channel.CORE_BANKING_WIRE
                events.append(
                    TransactionEvent(
                        tx_id=self._make_tx_id(),
                        account_id=acc.account_id,
                        beneficiary_id=target,
                        merchant_id="MER-P2P-91",
                        channel=channel,
                        amount=round(self.rng.uniform(4200.0, 9400.0), 2),
                        device_id=shared_device,
                        ip_address=shared_ip,
                        country="RO",
                        city="Bucharest",
                        lat=44.4268,
                        lon=26.1025,
                        data_source=self._source_for_channel(channel),
                        scenario_tag=ScenarioType.MULE_RING,
                        ground_truth_fraud=True,
                        metadata={"merchant_name": "QuickRelay FX", "holder_name": acc.holder_name, "ring_pattern": "fan-in-cycle"},
                    )
                )

        elif scenario == ScenarioType.ACCOUNT_TAKEOVER:
            victim = self.rng.choice([a for a in all_accounts if a.is_dormant] or all_accounts)
            # First a small probe, then large drain from a high-risk geo + unknown device
            for i in range(burst_size):
                country, city, lat, lon = self.rng.choice(HIGH_RISK_LOCATIONS)
                amt = round(self.rng.uniform(12.0, 45.0), 2) if i == 0 else round(self.rng.uniform(3800.0, 14500.0), 2)
                channel = Channel.CARD_CNP if i == 0 else Channel.CORE_BANKING_WIRE
                events.append(
                    TransactionEvent(
                        tx_id=self._make_tx_id(),
                        account_id=victim.account_id,
                        beneficiary_id="BEN-OFFSHORE-77",
                        merchant_id="MER-WIRE-88",
                        channel=channel,
                        amount=amt,
                        device_id=f"DEV-NEW-{self.rng.randint(800, 999)}",
                        ip_address="91.199.212.52",
                        country=country,
                        city=city,
                        lat=lat,
                        lon=lon,
                        card_bin="400012" if i == 0 else None,
                        data_source=self._source_for_channel(channel),
                        scenario_tag=ScenarioType.ACCOUNT_TAKEOVER,
                        ground_truth_fraud=True,
                        metadata={"merchant_name": "Cayman Escrow Desk", "holder_name": victim.holder_name, "takeover_stage": "probe" if i == 0 else "drain"},
                    )
                )

        elif scenario == ScenarioType.STRUCTURING:
            # Classic smurfing just below $10,000 CTR reporting threshold
            acc = self.rng.choice(all_accounts)
            for i in range(burst_size):
                amt = round(self.rng.uniform(9100.0, 9920.0), 2)
                events.append(
                    TransactionEvent(
                        tx_id=self._make_tx_id(),
                        account_id=acc.account_id,
                        beneficiary_id=f"BEN-SHELL-{i+1}",
                        merchant_id="MER-WIRE-88",
                        channel=Channel.ACH_TRANSFER,
                        amount=amt,
                        device_id=acc.known_devices[0],
                        ip_address=f"172.16.{self.rng.randint(1, 90)}.{self.rng.randint(2, 240)}",
                        country=acc.home_country,
                        city=acc.home_city,
                        lat=acc.home_lat,
                        lon=acc.home_lon,
                        data_source=self._source_for_channel(Channel.ACH_TRANSFER),
                        scenario_tag=ScenarioType.STRUCTURING,
                        ground_truth_fraud=True,
                        metadata={"merchant_name": "Cayman Escrow Desk", "holder_name": acc.holder_name, "threshold_evasion": True},
                    )
                )

        elif scenario == ScenarioType.CRYPTO_SURGE:
            self.refresh_market_feed(spike_crypto=True)
            chosen = self.rng.sample(all_accounts, k=min(len(all_accounts), burst_size))
            for acc in chosen:
                events.append(
                    TransactionEvent(
                        tx_id=self._make_tx_id(),
                        account_id=acc.account_id,
                        beneficiary_id="BEN-SANCTION-99",
                        merchant_id="MER-CRYPTO-7",
                        channel=Channel.CRYPTO_ONRAMP,
                        amount=round(self.rng.uniform(5500.0, 18000.0), 2),
                        device_id=f"DEV-ANON-{self.rng.randint(100, 399)}",
                        ip_address="45.142.120.18",
                        country="KY",
                        city="George Town",
                        lat=19.2866,
                        lon=-81.3744,
                        data_source=self._source_for_channel(Channel.CRYPTO_ONRAMP),
                        scenario_tag=ScenarioType.CRYPTO_SURGE,
                        ground_truth_fraud=True,
                        metadata={"merchant_name": "OffshoreX Exchange", "holder_name": acc.holder_name, "market_correlated": True},
                    )
                )

        elif scenario == ScenarioType.CARD_TESTING:
            acc = self.rng.choice(all_accounts)
            for i in range(burst_size):
                events.append(
                    TransactionEvent(
                        tx_id=self._make_tx_id(),
                        account_id=acc.account_id,
                        beneficiary_id="MER-GIFT-44",
                        merchant_id="MER-GIFT-44",
                        channel=Channel.CARD_CNP,
                        amount=round(self.rng.uniform(0.95, 4.99), 2) if i < burst_size - 1 else round(self.rng.uniform(1800.0, 4200.0), 2),
                        device_id="DEV-BOT-404",
                        ip_address="194.26.135.9",
                        country="NG",
                        city="Lagos",
                        lat=6.5244,
                        lon=3.3792,
                        card_bin=self.rng.choice(list(self.compromised_bins)),
                        data_source=self._source_for_channel(Channel.CARD_CNP),
                        scenario_tag=ScenarioType.CARD_TESTING,
                        ground_truth_fraud=True,
                        metadata={"merchant_name": "RapidVoucher Hub", "holder_name": acc.holder_name, "bot_velocity": True},
                    )
                )
        else:
            for _ in range(burst_size):
                events.append(self.generate_normal_tx())

        return events
