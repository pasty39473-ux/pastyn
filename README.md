# PASTYN — Problem Processing System + Business Pulse

**🔴 Live demo: https://solvex-qan1.onrender.com** (free tier — sleeps after 15 min idle; first visit takes ~50s to wake)

PASTYN is now **proactive AI**, not just reactive:

- **Business Pulse** (main feature) — a Data Monitoring Engine scans sales, customers,
  inventory, marketing and finance records; Change Detection emits opportunities and risks
  ("customers with no order in 90 days · potential recovery pool · [Create Campaign]"),
  every insight carries executable buttons, and every insight answers **Why?** with causes,
  evidence, confidence and a ranked recovery plan.
- **AI Business Manager** — guided goals ("Increase sales" → Find inactive customers / …)
  instead of prompt-writing. Answers are computed from the company's own records.
- **Business Memory** — persistent company profile: products, customers, employees, orders,
  channels, expenses, goals. Ships with a bundled Corbel International snapshot
  (`data/sql-dataset.json`) and falls back to a deterministic demo business if absent.
- **Context Graph** — typed relationships (customer ─bought→ product, contacted_by employee,
  belongs_to segment) enabling multi-hop discoveries like
  *sales drop → product → low inventory + high demand*.
- **Deep Solve** — the original problem-processing pipeline (classify → plan → hypotheses →
  evidence → verify → final plan), reachable directly or from the Assistant's free-text box.

Give PASTYN a real problem. It classifies it, plans the work, generates **competing
hypotheses**, detects missing information (and asks you for it), gathers evidence with
tools, revises hypothesis confidences Bayesian-style, simulates scenarios, generates an
actionable plan and **verifies it before delivery**.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000

**No API key needed.** Without credentials the built-in *Simulated Brain* executes the
identical pipeline deterministically. To go live later, copy `.env.local.example` to
`.env.local` and fill in your Azure OpenAI values — every agent switches to the deployed
model automatically on restart.

## Architecture

```
Business Data (data/sql-dataset.json, or .data/business/dataset.json)
      │
      ▼
Data Monitoring Engine            src/lib/business/metrics.ts
  ├── Sales   ├── Customers       src/lib/business/seed.ts
  ├── Inventory └── Marketing
      │
      ▼
Change Detection                  src/lib/business/detectors.ts   → 7 insight generators
      │
      ▼
AI Investigation (Why?)           src/lib/business/investigate.ts → causes+evidence+priorities
      │
      ▼
Action Recommendation             src/lib/business/actions.ts     → persisted artifacts

                ┌───────────────────┐
                │  PASTYN BRAIN     │
                │   Orchestrator    │    src/lib/orchestrator.ts
                └─────────┬─────────┘
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   Task Router      Memory Manager      Tool Manager
   (agents.ts)      (memory.ts)         (tools.ts)
```

### API surface

| Endpoint | Purpose |
| --- | --- |
| `GET /api/pulse` | Monitoring scan → insights, metrics, action log |
| `POST /api/pulse/why` | AI Investigation pack for one insight |
| `POST /api/pulse/action` | Execute a button → real artifact (campaign, task, PO…) |
| `GET /api/graph?entity=id` | Context graph / entity neighborhood + discoveries |
| `GET /api/memory` | Business Memory profile & KPIs |
| `POST /api/assistant` | Goal list / guided sub-goal results / free-text handoff |
| `POST /api/sessions` | Deep Solve phase 1 (classify → plan → hypotheses → audit) |
| `GET /api/sessions/:id/stream` | Deep Solve phase 2 over SSE |

Every Pulse button does something real: campaigns, outreach queues, assignments, tasks,
purchase orders and budget plans are persisted to `.data/business/actions.json` and shown
in "Actions taken".

## Stack

Next.js 16 · React 19 · Tailwind 4 · TypeScript · SSE streaming · Azure OpenAI (`openai`)
