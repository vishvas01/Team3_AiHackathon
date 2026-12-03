# Judge Presentation Runbook

## Format assumed

- **Presentation + live demo:** 12 minutes
- **Judge Q&A:** 5 minutes
- **Presentation device:** one shared laptop; one demo driver throughout
- **Shorter slots:** use the cut plan near the end of this document

The central narrative is:

> **Support teams already have the knowledge needed to resolve many incidents, but it is scattered, hard to match to customer language, and unsafe to reuse blindly. Our assistant finds the right evidence across four sources and tells the TSR what to do next—or transparently says when there is no confirmed answer.**

---

# 1. Five-person team plan

| Person | Primary role | Presentation responsibility | Main Q&A territory | Backup responsibility |
|---|---|---|---|---|
| **Person 1 — Team Lead / Timekeeper** | Product narrative and coordination | Opening problem, value proposition, closing impact and roadmap | Problem selection, users, operational value, scope, pilot plan | Keeps time and gives handoff signals |
| **Person 2 — TSR Workflow Lead / Demo Driver** | Owns the live application | Intake, extracted signals, historical `CASE-9206`, interface and source navigation | Usability, metadata editing, source filtering, feedback workflow, accessibility | Only person controlling the demo laptop; owns browser backup tabs |
| **Person 3 — Retrieval & Architecture Lead** | Technical explanation | Project workflow, four-source retrieval, ranking, `PB-109` grounding check | Semantic search, TF–IDF, scores, database, scalability, embeddings, APIs | Answers if the driver is asked about implementation |
| **Person 4 — Support Operations Lead** | Incident and operating model | Active peers in `CASE-9104`, duplicate coordination and feedback | Concurrent incidents, duplicate investigations, support process, impact measurement, knowledge governance | Tracks scenario timing and expected record IDs |
| **Person 5 — Quality, Safety & Production Lead** | Guardrails and validation | `CASE-9602`, tests, safety, production-readiness boundaries | Hallucination prevention, versioning, unverified data, security, testing, deployment | Monitors API health and executes backup plan if needed |

## Team rules

1. **One laptop, one driver.** Person 2 controls the mouse and keyboard throughout the live demo.
2. **Speaker changes should not require device changes.** Other members speak beside the driver while the driver follows the cue sheet.
3. **Do not interrupt the driver with new clicks.** Person 4 quietly points to the next target only if necessary.
4. **Person 1 owns time.** At the one-minute warning, move directly to the closing statement.
5. **Questions are answered by role.** Person 1 redirects a question only when another member is better placed to answer.
6. **Use honest boundaries.** Representative data and prototype limitations are stronger than exaggerated production claims.

---

# 2. Suggested slide flow

Keep static slides short so most time is spent on the working product.

| Slide | Content | Owner | Intended time |
|---|---|---|---:|
| 1. Title | **Precedent — Find the precedent. Skip the repeat.** One-sentence support triage pitch | Person 1 | 20 seconds |
| 2. The precedent-discovery bottleneck | Four repositories, vocabulary gap, invisible active incidents, outdated and unverified fixes | Person 1 | 40 seconds |
| 3. End-to-end project workflow | Use the Mermaid workflow in `docs/project-workflow.md` or reproduce it as one architecture slide | Person 3 | 60 seconds |
| 4. Live product demo | Main incident, historical resolution, and novel-issue guardrail | Persons 2, 3, 4, 5 | 8 minutes |
| 5. Evidence and operational impact | 19 tests, controlled-fixture results, measured engine metrics, governance and production roadmap | Persons 5 and 1 | 2 minutes |

Do not create separate text-heavy slides for every feature. The browser is the main visual evidence.

---

# 3. Minute-by-minute presentation and demo script

## 0:00–1:00 — Opening and problem

**Speaker:** Person 1  
**Screen:** Title/problem slide  
**Driver:** No action needed

### Suggested script

> “When a support ticket arrives, a TSR needs to answer three questions quickly: have we solved this before, is anyone dealing with it now, and is there a known bug or approved playbook? Today, those answers sit in different systems. Customer language also differs from engineering language, so similar records can be irrelevant, outdated, or unverified. We built **Precedent**, a case-triage assistant that searches all four knowledge sources together and produces an explainable, version-aware action plan. Most importantly, when there is no confirmed answer, it says so instead of inventing one.”

### Handoff

> “Person 3 will show the flow, and then we will run three customer cases live.”

---

## 1:00–2:00 — Project workflow

**Speaker:** Person 3  
**Screen:** Workflow slide or `docs/project-workflow.md` rendered before the presentation  
**Driver:** Keep the application ready in the next browser tab

### Suggested script

> “The flow has three stages. First, the system extracts product, component, version, symptoms, errors, recent changes, and resource constraints. The TSR can refine those signals. Second, one request searches active cases, resolved cases, engineering bugs, and playbooks. Results are ranked using symptom semantics, lexical overlap, errors, component, version, and resolution validity. Third, guardrails decide what can enter the action plan: a verified same-version bug can provide a root cause, active peers trigger coordination, and diagnostic-only playbooks cannot pretend to be fixes. Every recommendation retains its source citation.”

### Driver transition

Open `http://127.0.0.1:3000` and select **Batch stall** so `CASE-9104` is freshly loaded before speaking ends.

---

## 2:00–3:30 — Stage 1: intake and signals

**Speaker:** Person 2  
**Screen:** Live `CASE-9104`  
**Driver:** Person 2

### Actions

1. Point to the customer problem statement.
2. Point out Gateway, version 4.2, severity, and production metadata.
3. Scroll to **What the assistant understood**.
4. Point out the component, recent upgrade, resource state, and inferred signature.
5. Briefly show **Edit metadata** and **Add signal**, but do not change them during the timed run.

### Suggested script

> “The customer does not mention a connection pool or a database. They only say that after upgrading to Gateway 4.2, batch syncs stall at 80 percent with a timeout warning while CPU and memory remain normal. The assistant extracts those facts and separates them from the conversation. Notice that `BATCH_TIMEOUT` is marked **inferred**, not literal, because the customer never supplied that exact code. The TSR can correct the component or version and add signals before running retrieval.”

---

## 3:30–5:45 — Stage 2: four-source retrieval and ranking

**Speaker:** Person 3  
**Screen:** `CASE-9104` precedent briefing and cards  
**Driver:** Scroll and open the requested source when prompted

### Actions

1. Show the summary and grounded source chips.
2. Point to the two active cases, `BUG-3312`, `PB-109`, and `CASE-8796`.
3. Show one **Why this matched** section and a version badge.
4. Open `PB-109` using its citation.
5. Compare the first verification command in the source drawer with the primary action plan.
6. Close the source drawer.

### Suggested script

> “This one request searched all 24 representative records across four repositories. The assistant found two active investigations, a confirmed engineering bug, an approved mitigation, and a historical customer-verified resolution. Ranking is not based only on similar words. Version compatibility and verification quality affect the score, while mismatches and unverified records receive hard caps. Let us verify grounding directly: `PB-109` requires confirmation of `DB_POOL_EXHAUSTED` before limiting worker concurrency. The action plan preserves that exact source action, command, and expected evidence rather than generating a new fix.”

### Optional one-sentence technical response

> “The local demo uses domain concepts and TF–IDF for repeatable offline retrieval; a production extension can add an existing embedding model without relaxing these ranking and grounding rules.”

---

## 5:45–7:00 — Active-incident workflow

**Speaker:** Person 4  
**Screen:** Amber concurrent-incident alert in `CASE-9104`  
**Driver:** Click **Link to CASE-9088**, then point to Workspace activity

### Suggested script

> “The active peer changes the support workflow. `CASE-9088` was opened two hours ago and is owned by Maya Chen; `CASE-9091` was opened 49 minutes ago by Luis Romero. Rather than starting a third independent investigation, the TSR links this case and coordinates with the existing owners. The application records that action in the triage feedback log. It does not modify the external case queue or engineering bug. The same feedback loop supports helpful votes, TSR fix confirmation, and recurring knowledge-gap flags.”

### Operational value statement

> “This prevents repeated investigation and gives all participating TSRs the same approved evidence path.”

---

## 7:00–8:30 — Acceptance scenario 1: historical fix and playbook

**Speaker:** Person 2, with one retrieval sentence from Person 3 if desired  
**Screen:** Select **Export stall**, `CASE-9206`

### Actions

1. Select **Export stall**.
2. Highlight the plain-language spinner description and literal `EXPORT_TIMEOUT`.
3. Point to `BUG-2410`, `PB-086`, and `CASE-8812`.
4. Expand `PB-086` resolution details.
5. Read only the first prerequisite and the expected CSV verification outcome; do not read every command aloud.

### Suggested script

> “Here the customer talks about invoice reports spinning, not serializer thread pools. The semantic concepts connect those symptoms to `BUG-2410`, CSV serializer thread-pool starvation. `PB-086` supplies the approved steps, and `CASE-8812` supplies customer-confirmed evidence that the mitigation worked. The first command is important: if `CSV_WORKER_STARVED` is absent, the playbook says to stop rather than applying the concurrency change blindly.”

---

## 8:30–10:15 — Acceptance scenario 3: version and novelty guardrail

**Speaker:** Person 5  
**Screen:** Select **Duplicate webhooks**, `CASE-9602`

### Actions

1. Read the key constraints: Gateway 5.0, different delivery IDs, HTTP 202, **no timeout or 500 errors**.
2. Point to the guarded briefing and absence of a root-cause assertion.
3. Scroll to `BUG-3021` or `CASE-8460` and show the low score, version warning, and evidence conflict.
4. Show `PB-140` marked Diagnostic and the evidence-only action plan.

### Suggested script

> “This is the case where a less careful assistant would produce a dangerous answer. The older bug also mentions duplicate webhooks, but it applies to Gateway 4.2 and 4.3 and requires timeout-driven retries. Our customer is on 5.0 and explicitly has no timeout errors. The assistant shows these old records only as rejected context, not as a fix. It synthesizes no root cause and offers `PB-140` solely to collect delivery IDs, idempotency keys, retry evidence, and a redacted trace. This guarded response is a successful result—not a retrieval failure.”

### Do not say

- “The system proves no bug exists.”
- “The low score is a calibrated probability.”
- “The assistant knows the new root cause.”

---

## 10:15–11:00 — Validation and engineering discipline

**Speaker:** Person 5  
**Screen:** Prepared terminal or test slide

### Actions

Run the test suite if the terminal is already prepared:

```powershell
npm.cmd test
```

Otherwise, show the recorded passing output from rehearsal.

### Suggested script

> “We validate both retrieval and restraint. The suite contains 19 passing tests covering all four scenarios, literal versus inferred errors, version mismatches, negated evidence, unverified threads, exact source-step grounding, API validation, and read-only feedback behavior. All 13 required source IDs appear in the controlled demo fixture. That fixture proves repeatability; it is not presented as a generalized production accuracy benchmark.”

---

## 11:00–12:00 — Impact, production path, and close

**Speaker:** Person 1  
**Screen:** Results metrics for a live case or final slide

### Suggested script

> “Our prototype turns four separate repository searches into one explainable TSR briefing. The interface reports actual records searched, source coverage, matches returned, and retrieval-engine latency, rather than inventing a productivity percentage. For production, the knowledge layer moves behind a repository interface into managed PostgreSQL with full-text and vector search, while read-only connectors synchronize the live queue, archive, bug tracker, and knowledge base. Human approval and version guardrails remain mandatory. We are not replacing support systems or sending autonomous customer replies. We are helping support teams find the right precedent, avoid duplicate work, and act only on evidence.”

### Final line

> **“The right precedent, with the right evidence, for the right version—and the discipline to say when no confirmed answer exists.”**

---

# 4. Timing adjustments

## If given only 8 minutes

- Opening: 40 seconds
- Workflow: 30 seconds
- `CASE-9104`: 3 minutes
- `CASE-9206`: 1 minute
- `CASE-9602`: 2 minutes
- Validation and close: 50 seconds

Skip the live test invocation, source-owner detail for the second peer, and the optional emerging Identity scenario.

## If given only 5 minutes

- Problem and solution: 30 seconds
- `CASE-9104`: 2 minutes, including one citation
- `CASE-9602`: 1 minute 30 seconds
- `CASE-9206`: 40 seconds
- Validation and close: 20 seconds

Do not sacrifice the novel-issue guardrail to spend more time on UI details.

## Optional extension if judges request it

Show `CASE-9238`:

- Two Identity active peers
- No engineering root cause
- `PB-150` diagnostic plan
- Low-confidence unverified `CASE-8702`
- Engineering-gap feedback action

Do not add it to the base 12-minute run; it is the best response to a question about emerging incidents without formal bugs.

---

# 5. Pre-demo setup checklist

## The day before

- [ ] All five members run through their speaking roles once.
- [ ] Person 2 completes one click-perfect run without improvisation.
- [ ] Person 1 confirms the actual allotted time and Q&A format with organizers.
- [ ] Workflow slide matches `docs/project-workflow.md`.
- [ ] `npm.cmd test` passes on the presentation laptop.
- [ ] Application works with Wi-Fi disabled; no external network is required.
- [ ] Record a short backup video of the three core scenarios.
- [ ] Capture backup screenshots for `CASE-9104`, `CASE-9206`, and `CASE-9602`.
- [ ] Put the backup video and screenshots on both the primary and backup laptops.
- [ ] Charge both laptops and bring the required display adapter and power cable.

## One hour before

```powershell
cd C:\Users\GenAIAHMGPUSR286\Desktop\GenAI
npm.cmd test
npm.cmd start
```

If the service is already running, do not start a second instance on port 3000.

Open and prepare:

1. `http://127.0.0.1:3000`
2. The workflow slide
3. The terminal, already in the project directory
4. The backup video/screenshots in an easily accessible folder

Verify:

- [ ] Health returns OK at `http://127.0.0.1:3000/api/health`.
- [ ] `CASE-9104` loads automatically.
- [ ] The amber active-peer banner and `PB-109` source drawer work.
- [ ] `CASE-9206` returns `BUG-2410`, `PB-086`, and `CASE-8812`.
- [ ] `CASE-9602` shows no root cause and only diagnostic actions.
- [ ] Browser zoom is approximately 110–125%, readable at the back of the room.
- [ ] Notifications are disabled and unrelated tabs are closed.
- [ ] Any old demo feedback is handled deliberately before presenting; disabled buttons otherwise look like failed interactions.

To reset the local feedback state, stop the server first and remove only the generated `runtime/feedback.json` file after confirming it contains nothing needed. Do not modify `data/knowledge.json` to reset the demo.

## Ten minutes before

- [ ] Reopen `CASE-9104`.
- [ ] Close all source drawers and dialogs.
- [ ] Scroll to the top of the workspace.
- [ ] Keep **Include flagged context** enabled for the guardrail demonstration.
- [ ] Person 2 has the cue sheet visible privately.
- [ ] Person 1 confirms the time signal everyone will use.
- [ ] Person 5 knows how to launch the backup video without searching folders live.

---

# 6. Live-demo recovery plan

| Failure | Immediate response | What the presenter says |
|---|---|---|
| Port 3000 already in use | Use the existing healthy service, or start on another port with `$env:PORT=3001; npm.cmd start` and open `127.0.0.1:3001` | Continue the narrative while Person 5 handles it |
| Browser shows an old result | Reselect the intended demo scenario; use Ctrl+F5 only if needed | “I am resetting this to the seeded case so the example remains reproducible.” |
| Link or vote button is disabled | Show Workspace activity instead of retrying | “This action was already logged; the activity record is the evidence.” |
| API or server fails | Person 5 switches to backup server/device; do not debug code on the projector | “The same request is running against our backup local service.” |
| UI cannot be recovered quickly | Play the backup scenario recording or use prepared screenshots | “I will use the recorded run of the same deterministic fixture so you can still evaluate the workflow.” |
| Source drawer fails | Show the already-visible card resolution details or recorded source screenshot | Continue the grounding explanation; do not attempt live code edits |
| Judge interrupts with a question | Person 1 decides whether to answer immediately or defer to Q&A | Keep the answer under 30 seconds unless the judge asks for detail |
| Team runs long | Person 1 skips optional scenario and jumps to the final line | Never rush safety language to preserve less-important features |

Avoid trying arbitrary custom tickets for the first time on stage. Novel inputs are valuable in evaluation, but unscripted content can make the presentation unpredictable.

---

# 7. Rehearsal plan for five people

## Rehearsal 1 — Technical correctness

Goal: verify every screen and record ID, not speed.

- Run all four scenarios.
- Open every cited record used in the script.
- Verify the active duplicate-link action and feedback activity.
- Confirm test output and backup assets.
- Person 3 checks every technical statement against actual implementation.

## Rehearsal 2 — Exact timing

Goal: complete within the allotted slot.

- Person 1 times each segment.
- Person 2 follows the exact click sequence.
- Remove repeated explanations rather than speaking faster.
- Everyone uses the handoff sentence from their role card.

## Rehearsal 3 — Judge interruption and backup

Goal: remain composed under pressure.

- Other members ask difficult questions from `docs/judge-qa.md`.
- Simulate one disabled feedback button.
- Simulate one unavailable browser/server and switch to the recording.
- Practice explaining prototype limitations without becoming defensive.

---

# 8. Scoring-rubric coverage

| Evaluation criterion | Where we prove it |
|---|---|
| Retrieval precision and cross-source coverage | `CASE-9104` returns four source categories; `CASE-9206` shows customer-to-engineering vocabulary mapping |
| Synthesis quality and explainability | Why-matched reasons, key differences, exact `PB-109` source comparison and verbatim action steps |
| Version and edge-case guardrails | `CASE-9602`, old-version `PB-177`, unverified `CASE-8702`, and no-root-cause behavior |
| TSR workflow and actionability | Editable signals, categorized cards, active owner coordination, filter controls, citations and feedback actions |
| Demo quality and operational impact | Three rehearsed acceptance cases, actual engine metrics, 19 tests and honest production roadmap |

# 9. Final private cheat sheet

```text
Opening: scattered knowledge + vocabulary gap + duplicate investigations + unsafe reuse
Main case: CASE-9104 → peers 9088/9091 → BUG-3312 → PB-109 → CASE-8796
Historical: CASE-9206 → BUG-2410 → PB-086 → CASE-8812
Guardrail: CASE-9602 → BUG-3021 mismatch + no-timeouts conflict → PB-140 diagnostics
Optional: CASE-9238 → peers 9230/9231 → PB-150 → no bug + gap flag
Proof: 24 records · 4 sources · 19 passing tests · 13/13 controlled-fixture IDs
Never overclaim: no production accuracy % · no real-time external queue · no external LLM in local demo
Close: right precedent · right evidence · right version · abstain when unconfirmed
```
