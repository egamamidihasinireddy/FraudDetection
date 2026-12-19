from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, List, Optional, Set

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

from .models import (
    AttackInjectionRequest,
    CustomTransactionRequest,
    FeedbackRequest,
    StreamControlRequest,
)
from .orchestrator import FraudNetworkOrchestrator


class LiveBroadcaster:
    def __init__(self) -> None:
        self.clients: Set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    async def broadcast(self, message: dict[str, Any]) -> None:
        stale: List[WebSocket] = []
        for client in list(self.clients):
            try:
                await client.send_json(message)
            except Exception:
                stale.append(client)
        for ws in stale:
            self.clients.discard(ws)


orchestrator = FraudNetworkOrchestrator(db_path=str(Path(__file__).parent / "aegis_audit.db"))
broadcaster = LiveBroadcaster()


async def stream_loop() -> None:
    while True:
        delay_s = max(0.35, orchestrator.interval_ms / 1000.0)
        await asyncio.sleep(delay_s)
        if orchestrator.paused:
            continue
        record = orchestrator.generate_next_event()
        await broadcaster.broadcast(
            {
                "type": "transaction",
                "record": record.model_dump(),
                "overview": orchestrator.get_overview(),
            }
        )


@asynccontextmanager
async def lifespan(_app: FastAPI):
    task = asyncio.create_task(stream_loop())
    try:
        yield
    finally:
        task.cancel()


app = FastAPI(
    title="AegisNet — Autonomous Fraud Detection & Response Network",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "AegisNet Orchestrator",
        "llm_mode": orchestrator.llm_engine.mode,
        "total_processed": orchestrator.total_processed,
        "paused": orchestrator.paused,
        "regions": ["aws-us-east-1", "azure-eu-west-1", "gcp-asia-south1"],
    }


@app.get("/api/overview")
def overview() -> dict[str, Any]:
    return orchestrator.get_overview()


@app.get("/api/transactions")
def list_transactions(
    limit: int = Query(default=60, ge=1, le=250),
    action: Optional[str] = None,
    channel: Optional[str] = None,
    min_risk: float = Query(default=0.0, ge=0.0, le=1.0),
    search: Optional[str] = None,
) -> dict[str, Any]:
    items = list(orchestrator.transactions)
    if action and action != "ALL":
        items = [t for t in items if t.rl_action.value == action]
    if channel and channel != "ALL":
        items = [t for t in items if t.tx.channel.value == channel]
    if min_risk > 0:
        items = [t for t in items if t.composite_risk >= min_risk]
    if search:
        q = search.lower()
        items = [
            t
            for t in items
            if q in t.tx.tx_id.lower()
            or q in t.tx.account_id.lower()
            or q in t.tx.beneficiary_id.lower()
            or q in t.tx.city.lower()
            or q in t.tx.country.lower()
            or (t.ring_id and q in t.ring_id.lower())
        ]
    return {"items": [t.model_dump() for t in items[:limit]], "total": len(items)}


@app.get("/api/transactions/{tx_id}")
def get_transaction(tx_id: str) -> dict[str, Any]:
    rec = orchestrator.tx_index.get(tx_id)
    if not rec:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return rec.model_dump()


@app.get("/api/graph")
def get_graph(max_nodes: int = Query(default=90, ge=20, le=160)) -> dict[str, Any]:
    return orchestrator.pattern_agent.export_graph_snapshot(max_nodes=max_nodes)


@app.get("/api/agents")
def get_agents() -> dict[str, Any]:
    return {
        "agents": orchestrator.get_agents_telemetry(),
        "market_context": orchestrator.data_hub.market_state.model_dump(),
        "data_sources": orchestrator.data_hub.feed_counts,
    }


@app.get("/api/rl/status")
def rl_status() -> dict[str, Any]:
    return orchestrator.rl_policy.snapshot()


@app.post("/api/rl/epoch")
async def rl_epoch() -> dict[str, Any]:
    res = orchestrator.rl_policy.run_training_epoch(episodes=24)
    await broadcaster.broadcast({"type": "overview", "overview": orchestrator.get_overview()})
    return {"result": res, "status": orchestrator.rl_policy.snapshot()}


@app.post("/api/rl/feedback")
async def rl_feedback(req: FeedbackRequest) -> dict[str, Any]:
    if req.label not in {"confirm_fraud", "false_positive"}:
        raise HTTPException(status_code=400, detail="label must be confirm_fraud or false_positive")
    res = orchestrator.submit_feedback(req.tx_id, req.label, req.analyst_note or "")
    if not res:
        raise HTTPException(status_code=404, detail="Transaction not found")
    await broadcaster.broadcast({"type": "overview", "overview": orchestrator.get_overview()})
    return res


@app.post("/api/simulate/attack")
async def simulate_attack(req: AttackInjectionRequest) -> dict[str, Any]:
    records = orchestrator.inject_attack(req.scenario, burst_size=req.burst_size)
    await broadcaster.broadcast(
        {
            "type": "attack_injected",
            "scenario": req.scenario.value,
            "count": len(records),
            "record": records[-1].model_dump() if records else None,
            "overview": orchestrator.get_overview(),
        }
    )
    return {
        "scenario": req.scenario.value,
        "count": len(records),
        "transactions": [r.model_dump() for r in records],
    }


@app.post("/api/simulate/custom")
async def simulate_custom(req: CustomTransactionRequest) -> dict[str, Any]:
    record = orchestrator.process_custom(req)
    await broadcaster.broadcast(
        {
            "type": "transaction",
            "record": record.model_dump(),
            "overview": orchestrator.get_overview(),
        }
    )
    return record.model_dump()


@app.post("/api/stream/control")
async def control_stream(req: StreamControlRequest) -> dict[str, Any]:
    if req.paused is not None:
        orchestrator.paused = req.paused
    if req.interval_ms is not None:
        orchestrator.interval_ms = req.interval_ms
    if req.attack_probability is not None:
        orchestrator.attack_probability = req.attack_probability
    await broadcaster.broadcast({"type": "overview", "overview": orchestrator.get_overview()})
    return {
        "paused": orchestrator.paused,
        "interval_ms": orchestrator.interval_ms,
        "attack_probability": orchestrator.attack_probability,
    }


@app.get("/api/compliance/ledger")
def compliance_ledger(
    limit: int = Query(default=80, ge=1, le=500),
    sar_only: bool = False,
) -> dict[str, Any]:
    return {
        "entries": orchestrator.compliance_agent.get_entries(limit=limit, sar_only=sar_only),
        "total_entries": orchestrator.compliance_agent.total_entries(),
        "sar_staged": orchestrator.compliance_agent.sar_count,
    }


@app.get("/api/compliance/verify")
def compliance_verify() -> dict[str, Any]:
    return orchestrator.compliance_agent.verify_chain()


@app.get("/api/compliance/sar/{tx_id}")
def compliance_sar(tx_id: str) -> dict[str, Any]:
    sar = orchestrator.build_sar_draft(tx_id)
    if not sar:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return sar


@app.get("/api/compliance/export")
def compliance_export(format: str = Query(default="json")):
    if format.lower() == "csv":
        csv_data = orchestrator.compliance_agent.export_csv(limit=500)
        return PlainTextResponse(
            content=csv_data,
            media_type="text/csv",
            headers={"Content-Disposition": "attachment; filename=aegisnet_audit_ledger.csv"},
        )
    return {
        "exported_from": "AegisNet Compliance Ledger",
        "entries": orchestrator.compliance_agent.get_entries(limit=500),
        "chain_verification": orchestrator.compliance_agent.verify_chain(),
    }


@app.websocket("/ws/live")
async def websocket_live(ws: WebSocket) -> None:
    await broadcaster.connect(ws)
    try:
        await ws.send_json({"type": "overview", "overview": orchestrator.get_overview()})
        while True:
            # Keep alive; client can send pings
            await ws.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect(ws)
    except Exception:
        broadcaster.disconnect(ws)


# Serve built frontend in production if present
frontend_dist = Path(__file__).resolve().parent.parent / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="frontend")
