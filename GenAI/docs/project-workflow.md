# Project Workflow — Case & Precedent Finder

## One-sentence explanation

**The assistant turns an unstructured customer problem into an explainable, version-aware briefing that shows relevant past cases, active peer investigations, engineering bugs, approved playbooks, and safe next steps.**

## Judge-friendly end-to-end workflow

```mermaid
flowchart TD
    A[Customer problem arrives<br/>Plain-language symptoms + case metadata] --> B[TSR intake workspace]
    B --> C[STAGE 1 · Extract diagnostic signals]
    C --> C1[Product · component · version]
    C --> C2[Symptoms · literal or inferred errors]
    C --> C3[Recent changes · resources · environment]
    C --> C4[Negated evidence such as no timeout]
    C1 --> D{TSR wants to refine?}
    C2 --> D
    C3 --> D
    C4 --> D
    D -->|Yes: edit metadata or add signal| B
    D -->|No: continue| E[STAGE 2 · One orchestration request]

    E --> F1[Search active cases]
    E --> F2[Search resolved cases]
    E --> F3[Search engineering bugs]
    E --> F4[Search playbooks]

    F1 --> G[Merge and rank candidates]
    F2 --> G
    F3 --> G
    F4 --> G
    G --> H[Hybrid relevance + validity score<br/>Symptoms · words · errors · entity · version · verification]
    H --> I{Evidence guardrails}

    I -->|Strong active peer match| J[Concurrent-incident alert<br/>Owner + age + linked bug]
    I -->|Confirmed same-version defect| K[Source-quoted root cause<br/>+ approved mitigation]
    I -->|Old / unverified / conflicting| L[Demote and flag<br/>No primary fix]
    I -->|No confirmed precedent| M[Guarded briefing<br/>Diagnostic evidence plan only]

    J --> N[STAGE 3 · Grounded TSR briefing]
    K --> N
    L --> N
    M --> N

    N --> N1[Confidence and match rationale]
    N --> N2[Differences and missing evidence]
    N --> N3[Exact source steps + direct citations]
    N1 --> O{TSR human review}
    N2 --> O
    N3 --> O

    O -->|Coordinate| P[Link active duplicate in triage log]
    O -->|Validate and apply| Q[Follow approved playbook manually]
    O -->|Pattern lacks bug or fix| R[Flag engineering knowledge gap]
    O -->|Vote| S[Helpful / confirmed-fix feedback]
    P --> T[Workflow and audit feedback]
    Q --> T
    R --> T
    S --> T
    T -. improves future review .-> C
```

## Three required stages in plain English

| Stage | What happens | What the TSR sees |
|---|---|---|
| 1. Signal extraction | The system identifies technical meaning and environment constraints without requiring customers to use engineering terms | Product, component, version, symptoms, recent changes, errors, resources, environment, and editable additional signals |
| 2. Multi-source retrieval | One request searches all four repositories; candidates are scored using semantic fit, lexical matching, error overlap, component, version, and resolution quality | Categorized cards for active cases, bugs, playbooks, and resolved cases, with scores and evidence |
| 3. Synthesis and guidance | Qualified sources contribute a root cause, coordination action, mitigation, or diagnostic plan; all commands remain tied to source IDs | A concise briefing, recommended next actions, warnings, direct citations, and feedback controls |

## Decision rules shown in the workflow

1. **Similarity is not proof.** Similar words only make a record a candidate.
2. **Version suitability is explicit.** Old-version records are labeled and cannot supply the primary fix.
3. **Resolution quality matters.** Verified mitigations outrank abandoned or speculative threads.
4. **Active cases trigger coordination.** Peer ownership and investigation status appear before troubleshooting steps.
5. **Missing knowledge produces abstention, not invention.** A diagnostic playbook may collect evidence, but no root cause is fabricated.
6. **Every action has provenance.** The source ID, exact steps, commands, and expected results remain attached.
7. **The TSR stays in control.** No customer message, CRM status, engineering bug, or product configuration is changed automatically.

## The core scoring sequence

```text
Extracted customer signals
            +
Source semantic concepts and indexed text
            ↓
Relevant candidate retrieval from each source
            ↓
40 semantic + 10 lexical + 10 error
+ 10 entity + 15 version + 15 validity
            ↓
Guardrail penalties and score caps
            ↓
Ranked evidence, not an automatic answer
            ↓
Only qualified records enter the synthesized action plan
```

## Primary demonstration path

```text
CASE-9104 · Active Gateway incident
    → signals and active-peer alert
    → BUG-3312 and PB-109 citation check
    → duplicate-link feedback workflow

CASE-9206 · Historical Reporting resolution
    → customer vocabulary to CSV serializer bug
    → PB-086 exact resolution steps

CASE-9602 · Gateway 5.0 novel version/evidence conflict
    → old timeout fixes rejected
    → no root cause synthesized
    → PB-140 diagnostic evidence plan only

Optional if time remains:
CASE-9238 · Emerging Identity pattern
    → active peers without a formal bug
    → unverified old thread demoted
    → engineering-gap flag
```

## Facts that must remain consistent during presentation

- The dataset contains **24 representative records**: 6 active cases, 6 resolved cases, 5 bugs, and 7 playbooks.
- The current local engine is deterministic and works without external API keys.
- Semantic concept mapping and TF–IDF locate candidates; templates and verbatim source steps ground the output.
- The current system does **not** call an external LLM or train a custom model.
- All required demo records are returned in the controlled fixture; this is not a production accuracy claim.
- Feedback links and votes are persisted in the local triage layer, not written to an external CRM.
- Retrieval time shown in the UI is measured engine time, not a claimed percentage reduction in total support resolution time.
