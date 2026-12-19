"""End-to-end verification tests for AegisNet's 5-agent fraud network."""

from __future__ import annotations

import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.models import ActionType, CustomTransactionRequest, Channel, ScenarioType
from backend.orchestrator import FraudNetworkOrchestrator


def run_tests() -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = str(Path(tmpdir) / "test_audit.db")
        orch = FraudNetworkOrchestrator(db_path=db_path)

        # 1. Seeded baseline populated all 5 agents & ledger
        ov = orch.get_overview()
        assert ov["total_processed"] >= 19, f"Expected seeded tx >= 19, got {ov['total_processed']}"
        assert len(ov["agents"]) == 5
        assert ov["rings_detected"] >= 1, "Expected seeded mule ring detection"

        # 2. Custom clean transaction should be low risk & approved
        clean = orch.process_custom(
            CustomTransactionRequest(
                account_id="ACC-1001",
                beneficiary_id="BEN-1001-1",
                merchant_id="MER-AMZ-01",
                channel=Channel.CARD_CNP,
                amount=48.0,
                device_id="DEV-1001-A",
                ip_address="10.22.10.5",
                country="US",
                city="New York",
                lat=40.7128,
                lon=-74.0060,
                card_bin="411122",
            )
        )
        assert clean.composite_risk < 0.45, f"Clean tx scored too high: {clean.composite_risk}"

        # 3. High-risk mule ring attack triggers BLOCK/FLAG and graph ring link
        ring_recs = orch.inject_attack(ScenarioType.MULE_RING, burst_size=4)
        assert len(ring_recs) == 4
        assert any(r.rl_action in {ActionType.BLOCK_FREEZE, ActionType.FLAG_HOLD} for r in ring_recs)
        assert any(r.ring_id is not None for r in ring_recs)

        # 4. Analyst feedback updates RL Q-table and appends audit record
        target = ring_recs[-1]
        before_updates = orch.rl_policy.updates_count
        fb = orch.submit_feedback(target.tx.tx_id, "confirm_fraud", "Verified mule ring")
        assert fb is not None
        assert orch.rl_policy.updates_count == before_updates + 1

        # 5. SAR draft generation succeeds
        sar = orch.build_sar_draft(target.tx.tx_id)
        assert sar is not None and sar["filing_id"] == f"SAR-{target.tx.tx_id}"

        # 6. Cryptographic SHA-256 audit chain integrity passes
        verification = orch.compliance_agent.verify_chain()
        assert verification["valid"] is True, f"Chain invalid: {verification}"
        assert verification["entries_checked"] >= ov["total_processed"]

        # 7. Graph snapshot exports nodes, edges, and rings
        graph = orch.pattern_agent.export_graph_snapshot()
        assert len(graph["nodes"]) > 10 and len(graph["edges"]) > 10

        # 8. RL batch epoch updates policy
        epoch = orch.rl_policy.run_training_epoch(episodes=10)
        assert epoch["episodes"] == 10

        print("ALL_TESTS_PASSED", {
            "total_processed": orch.total_processed,
            "rings_detected": len(graph["rings"]),
            "ledger_entries": verification["entries_checked"],
            "loss_prevented_usd": orch.rl_policy.loss_prevented_usd,
        })


if __name__ == "__main__":
    run_tests()
