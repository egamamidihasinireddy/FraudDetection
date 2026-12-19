# AegisNet — Autonomous Fraud Detection & Response Network

AegisNet is a real-time multi-agent financial crime defense platform demonstrating coordinated **transaction monitoring**, **graph-based anomaly detection**, **market-aware risk assessment**, **reinforcement learning decision policies**, **LLM-synthesized compliance explanations**, **cross-platform blocking**, and a **tamper-evident SHA-256 audit ledger**.

## Architecture

```mermaid
flowchart LR
    DS["Data Sources: Core Banking, Payment Gateways, Fraud DBs, Market Feeds"] --> A1["1. Transaction Monitoring Agent"]
    A1 --> A2["2. Pattern Detection Agent (NetworkX Graph)"]
    A2 --> A3["3. Risk Assessment Agent (Market + RL + LLM)"]
    A3 --> A4["4. Alert / Block Agent (Cross-Platform Action)"]
    A4 --> A5["5. Compliance Logging Agent (SHA-256 Ledger)"]
    A5 --> UI["Real-Time React Command Center + SAR Drafts"]
    UI -. "Analyst Feedback (Online Q-Update)" .-> A3
```

## Key Capabilities

- **5 Specialized Collaborating Agents**:
  1. **Transaction Monitoring Agent** — sliding 30s/2m velocity windows, amount Z-score vs account baseline, dormant account wakeup, impossible-travel Haversine check, CTR `$9k–$10k` structuring band, and consortium fraud DB lookups.
  2. **Pattern Detection Agent** — live **NetworkX** heterogeneous entity graph (`Account ↔ Device ↔ IP ↔ Beneficiary ↔ Merchant`) detecting shared-device mule rings, IP fan-in, circular layering cycles, and Personalized PageRank risk propagation from known bad seeds.
  3. **Risk Assessment Agent** — fuses domain scores with **Market Trends** volatility/crypto spikes, queries an online **Contextual Q-Learning RL Policy** (`APPROVE`, `CHALLENGE_MFA`, `FLAG_HOLD`, `BLOCK_FREEZE`), and generates audit-ready **LLM consensus explanations** (supports live `GEMINI_API_KEY` or `OPENAI_API_KEY`, with automatic offline local forensic synthesizer fallback).
  4. **Alert / Block Agent** — issues idempotent core banking freezes, payment gateway declines, step-up MFA challenges, and cascade quarantine tags for linked fraud rings.
  5. **Compliance Logging Agent** — appends every decision and analyst override to a **SHA-256 hash-chained SQLite ledger** (`prev_hash → entry_hash`) with one-click integrity verification, FinCEN-style **SAR draft generation**, and CSV/JSON export.
- **Interactive Attack Scenario Simulator**: Inject live coordinated bursts for *Mule Ring*, *Account Takeover*, *Structuring (Smurfing)*, *Crypto Surge*, or *Card Testing Botnet*, or submit custom transactions.
- **Secure Multi-Cloud Blueprint**: Reference `docker-compose.yml`, `Dockerfile.*`, Kubernetes zero-trust NetworkPolicies + HPA (`infra/k8s/deployment.yaml`), and Terraform multi-region skeleton (`infra/terraform/main.tf`).

## Quick Start

### 1. Backend (FastAPI + WebSockets + NetworkX)
```powershell
python -m pip install -r backend/requirements.txt websockets
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

> **Optional live LLM explanations**: Set `$env:GEMINI_API_KEY="..."` or `$env:OPENAI_API_KEY="..."` before starting the backend. Without a key, AegisNet runs seamlessly using its built-in deterministic forensic synthesizer (`local-forensic-llm`).

### 2. Frontend (React + Vite + TypeScript + Tailwind + Recharts)
```powershell
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** to launch the Command Center.

### 3. Single-Server Production Build
```powershell
cd frontend
npm run build
cd ..
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000
```
The FastAPI server automatically serves `frontend/dist` at **http://localhost:8000**.

### 4. Automated Pipeline Verification
```powershell
python tests/test_pipeline.py
```

### 5. Docker Compose
```bash
docker compose up --build
```
