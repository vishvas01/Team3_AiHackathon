# Architecture & Triage Flow

## One-page reference architecture

```mermaid
flowchart LR
    subgraph SRC[1 · Unified multi-source ingestion]
        RA[Support archive<br/>Resolved cases + outcomes]
        AC[Live case queue<br/>Open peers + TSR owners]
        BT[Engineering tracker<br/>Bugs + affected versions]
        KB[Knowledge base<br/>Mitigation + diagnostic playbooks]
        RA --> INGEST[Read-only typed ingestion]
        AC --> INGEST
        BT --> INGEST
        KB --> INGEST
        INGEST --> INDEX[(Unified knowledge & context index<br/>Concepts · TF–IDF · metadata · citation IDs)]
    end

    NEW[New customer problem statement<br/>Case ID · severity · customer metadata] --> INTAKE[TSR intake API]
    INTAKE --> SIGNAL[2 · Diagnostic signal extraction<br/>Product · component · version · symptoms<br/>Errors · recent change · negated evidence]
    SIGNAL --> ORCH[Triage orchestration service<br/>POST /api/triage]
    INDEX --> ORCH

    subgraph RETRIEVE[3 · Parallel retrieval + metadata filtering]
        ORCH --> Q1[Active-case retrieval]
        ORCH --> Q2[Bug retrieval]
        ORCH --> Q3[Playbook retrieval]
        ORCH --> Q4[Resolved-case retrieval]
        Q1 --> VF[Product / component / version evaluation]
        Q2 --> VF
        Q3 --> VF
        Q4 --> VF
    end

    VF --> RANK[Hybrid relevance & validity ranking<br/>Semantic 40 · lexical 10 · error 10<br/>Entity 10 · version 15 · validity 15]
    RANK --> GUARD{Evidence guardrails}
    GUARD -->|Aligned + verified| FIX[Engineering root cause<br/>+ approved resolution steps]
    GUARD -->|Active peer match| PEER[Concurrent incident alert<br/>+ TSR coordination action]
    GUARD -->|Old / unverified / conflicting| WARN[Demote + flag difference<br/>No recommended fix]
    GUARD -->|No confirmed precedent| DIAG[Diagnostic-only evidence plan<br/>No invented root cause]

    FIX --> SYNTH[4 · Grounded synthesis engine]
    PEER --> SYNTH
    WARN --> SYNTH
    DIAG --> SYNTH
    SYNTH --> UI[TSR precedent briefing<br/>Confidence · why matched · differences<br/>Steps · direct source citations]
    UI --> REVIEW{TSR human review}
    REVIEW -->|Helpful / confirmed fix| FB[(Triage feedback log)]
    REVIEW -->|Link active duplicate| FB
    REVIEW -->|Flag recurring knowledge gap| FB
    UI -. read-only source record .-> INDEX
```

## Modular implementation layers

| Layer | Prototype implementation | Responsibility |
|---|---|---|
| TSR Triage Interface | `public/index.html`, `public/styles.css`, `public/app.js` | Scenario intake, editable metadata/signals, categorized precedent cards, exact source steps, source drawer, confidence filters, feedback actions |
| Triage Orchestration Service | `server.js`, `src/triage.js` | Request validation, single cross-source query, briefing synthesis, metrics, source-record and feedback APIs |
| Unified Knowledge & Context | `data/knowledge.json`, `src/knowledge-store.js` | 24 typed records; normalized concepts, TF–IDF vectors, versions, components, source ownership, verification metadata |
| Synthesis & Grounding | `src/retrieval.js`, `src/triage.js` | Reproducible scores, hard validity/version caps, evidence-conflict handling, source-quoted root causes, verbatim steps and citation IDs |

`src/extractor.js` separates conversational symptoms into structured signals. Customer vocabulary maps only to **candidate retrieval concepts**; it never creates a root cause. Product/version/component fields supplied by a TSR override automatic extraction on the next triage request.

## Ranking contract

Each candidate receives a score out of 100 before guardrail caps:

| Signal | Maximum | Evidence used |
|---|---:|---|
| Semantic symptom fit | 40 | Primary customer symptom concepts, supporting concepts, and domain links to technical failure concepts |
| Lexical similarity | 10 | TF–IDF cosine similarity over source title, summary, symptoms, errors, root cause, and resolution |
| Error signatures | 10 | Literal overlap receives full credit; natural-language inferred signatures receive partial credit and explicitly require log confirmation |
| Product/component | 10 | Exact entity/component alignment |
| Version compatibility | 15 | Exact versions, wildcard/range coverage, unknown metadata, or mismatch |
| Resolution validity | 15 | Confirmed, engineering-confirmed, approved, active, diagnostic, investigating, unverified, and superseded quality weights |

Guardrails override raw similarity:

- Version mismatches are demoted and capped at **44** (superseded content at **28**); their steps cannot enter the primary plan.
- Unverified no-response threads are capped at **38** and visibly marked as having no confirmed fix.
- Diagnostic-only playbooks are capped at **58** and cannot assert a cause or resolution.
- Explicitly negated evidence, such as “no timeout” against a timeout-driven bug, incurs a conflict penalty and a maximum score of **34**.
- A synthesized root cause requires an engineering-confirmed bug scoring at least **75** with matching/compatible version coverage.
- Primary action steps come only from a high-scoring, version-aligned approved playbook. Otherwise, a diagnostic plan may provide data collection steps only.

All synthesis text is derived from retrieved metadata and source-grounded templates. Resolution steps, commands, expected outcomes, and root-cause statements are copied from retrieved records with source IDs. The default engine trains no model and requires no external AI credentials, making evaluation deterministic and preventing free-form model hallucination.

## API surface

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/triage` | POST | Extract signals, search all repositories, rank candidates, and synthesize the cited plan |
| `/api/scenarios` | GET | Return four representative intake scenarios and expected records |
| `/api/stats` | GET | Return source/product/component coverage and dataset version |
| `/api/records/:id` | GET | Retrieve one direct source citation without match annotations |
| `/api/feedback` | GET / POST | Persist helpful votes, TSR confirmations, duplicate links, and knowledge-gap flags |
| `/api/health` | GET | Service and source health |

Feedback is stored in `runtime/feedback.json`. It changes no source-system status, creates no engineering bug, sends no customer communication, and modifies no product code.
