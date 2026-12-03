# End-to-End Solution Walkthrough

## Run the prototype

Requirements: Node.js 20 or later. There are no third-party packages, external databases, API keys, or build steps.

From this project directory (`Desktop/GenAI`):

```powershell
npm.cmd start
```

Open **http://127.0.0.1:3000**. On Windows PowerShell, use `npm.cmd` because the `npm.ps1` launcher may be blocked by the local execution policy. Stop the service with `Ctrl+C`.

The application opens on `CASE-9104` and runs its first triage automatically. Use **Scenario guide** in the top-right for clickable demo instructions, or select cases in **Incoming cases**.

## Stage walkthrough

### 1. Historical case + playbook resolution — `CASE-9206`

Select **Export stall**. The customer describes invoice reports that “just spin” after the Reporting 3.8 update, followed by `EXPORT_TIMEOUT`, even though resources look normal.

**Stage 1 — Signal extraction**

- Product: Reporting; version: 3.8; component: CSV Export.
- Symptom concept: exports stall or fail.
- Literal error: `EXPORT_TIMEOUT` (distinct from an inferred error).
- Constraints: normal host resources; recent upgrade; production environment.

**Stage 2 — Multi-source retrieval**

- Known bug `BUG-2410`: CSV serializer thread-pool starvation in Reporting 3.8.
- Approved playbook `PB-086`: Recover stalled Reporting 3.8 CSV exports.
- Resolved case `CASE-8812`: customer-confirmed fix using the same concurrency mitigation.
- Active 3.7 case `CASE-9154` is visible only as flagged version-mismatched context.

**Stage 3 — Grounded synthesis**

The top brief says **Known defect with a verified resolution path**. The engineering root-cause paragraph quotes `BUG-2410`; confidence chips and “Why this matched” separate semantic, exact-error, version, and verification evidence. Expand **Resolution summary & exact source steps** on `PB-086` to compare the primary plan against the source verbatim:

1. Check `CSV_WORKER_STARVED` to distinguish serializer starvation from a slow query.
2. Capture the existing concurrency value for rollback.
3. Set `export.csv.maxConcurrent=2` on affected 3.8.0 only.
4. Reload only the export worker.
5. Run and verify a small CSV invoice export.

Click a citation such as `PB-086` to inspect the source card and raw JSON. Use **Helpful** or **Confirm fix** to exercise the feedback loop; no underlying source status changes.

### 2. Active incident + concurrent cases — `CASE-9104`

Select **Batch stall** (the default scenario). The plain-language timeout symptom is intentionally **not** a literal `BATCH_TIMEOUT` supplied by the customer.

**Stage 1 — Signal extraction**

Signals include Gateway 4.2, Async Batch Worker, batch stalls, normal resources, a recent upgrade, and inferred `BATCH_TIMEOUT`. The inferred chip explicitly requires log confirmation.

**Stage 2 — Cross-repository match**

- Two active peers: `CASE-9088` (Maya Chen, opened 2 hours ago) and `CASE-9091` (Luis Romero, opened 49 minutes ago).
- Engineering bug `BUG-3312`: connection-pool exhaustion in the 4.2 async worker, Fix in Progress.
- Approved mitigation `PB-109`: exact log verification, worker cap, reload, and resume commands.
- Verified historical case `CASE-8796`: two successful nightly runs after the mitigation.

**Stage 3 — Actionable incident brief**

The amber banner warns of a possible concurrent incident. Click **Link to CASE-9088**; the triage workspace records the link and shows it in **Workspace activity**, without mutating the live case queue. The action plan begins with TSR coordination, then gives five exact `PB-109` steps. The next action tells the TSR to validate `DB_POOL_EXHAUSTED` before changing worker concurrency.

With **Include flagged context** enabled, `CASE-8610` and superseded `PB-177` demonstrate the version guardrail: their Gateway 4.1 queue tuning is not selected for 4.2. Turn the toggle off to simulate a low-noise triage view.

### 3. Emerging issue without a formal bug — `CASE-9238`

Select **SSO redirect loop**. Identity 2.6 users on Edge hit repeated redirects while Firefox works as a control.

The brief says **Concurrent cases found — no confirmed fix yet**:

- `CASE-9230` and `CASE-9231` are active peer investigations with owners.
- `PB-150` is **Diagnostic**, not a resolution.
- Old `BUG-1754` applies only to Identity 2.4 and has a different cookie signature.
- `CASE-8702` closed as no response and is marked unverified.

There is deliberately **no root-cause block**. The evidence plan collects a bounded timeline, a redacted browser trace, correlation logs, and a Firefox comparison. Click **Flag engineering gap** to persist a review request; the assistant does not automatically create a bug or prescribe cookie clearing.

### 4. Newer version + novel symptom — `CASE-9602`

Select **Duplicate webhooks**. The explicit evidence is Gateway 5.0, different delivery IDs, original HTTP 202 responses, and **no timeout or 500 errors**.

The brief remains guarded: **No confirmed precedent for this exact issue**.

- Legacy `BUG-3021` and `CASE-8460` receive low scores and two explicit warnings: version mismatch and timeout-evidence conflict.
- Legacy `PB-067` is not used; disabling late-202 retry could be harmful without the legacy timeout sequence.
- `PB-140` offers only safe diagnostics: preserve both deliveries and idempotency keys, check whether timeout/retry evidence exists, export a redacted trace, and escalate if the evidence conflicts with legacy behavior.

No root cause, speculative workaround, or whether-to-upgrade statement is generated. This completes acceptance scenario 3’s novelty and version-mismatch requirements without hallucinating a fix.

## Editing and custom intake

1. Change any free-text customer statement, or start with a scenario and alter it.
2. Set Product to **Auto-detect** or select it explicitly.
3. Expand **Refine component & environment** to override component or add deployment context.
4. After triage, use **Edit metadata** to change fields, or **Add signal** to provide a newly observed log signature.
5. Select **Find precedents** (or `Ctrl+Enter`) to re-run all four searches with the TSR overrides.

## Measuring demo impact honestly

Every run displays actual records searched, source coverage, returned matches, and engine latency. The reference workflow turns four separately executed repository searches into one TSR briefing. `docs/coverage-matrix.md` records the acceptance fixture coverage (13/13 required source IDs), while `npm.cmd test` verifies all required matches and guardrails.

No customer-facing time-saving percentage is embedded in the product. To quantify operational impact in a real pilot, compare median time-to-first-valid-action and duplicate investigations per incident against the same case set without the assistant.

## Automated verification

```powershell
npm.cmd test
```

Tests cover signal extraction live, all four scenarios, exact grounding, version mismatch handling, negated evidence, unverified thread demotion, direct source citations, HTTP behavior, and feedback validation/persistence. Test feedback is written to a temporary file inside the project’s `runtime` directory and removed afterward.
