const test = require("node:test");
const assert = require("node:assert/strict");
const { isDeepStrictEqual } = require("node:util");
const { KnowledgeStore } = require("../src/knowledge-store");
const { runTriage } = require("../src/triage");
const { compareVersion } = require("../src/retrieval");

const store = new KnowledgeStore();
const scenario = (caseId) => {
  const value = store.getScenario(caseId);
  assert.ok(value, `Missing scenario ${caseId}`);
  return value;
};
const triage = (caseId, overrides = {}) => runTriage({ ...scenario(caseId), ...overrides }, store);
const ids = (records) => records.map((record) => record.id);

test("signal extraction separates symptoms, metadata, constraints, and inferred errors", () => {
  const result = triage("CASE-9104");
  assert.equal(result.signals.product, "Gateway");
  assert.equal(result.signals.version, "4.2");
  assert.equal(result.signals.component, "Async Batch Worker");
  assert.ok(result.signals.concepts.includes("batch-stall"));
  assert.ok(result.signals.concepts.includes("resource-normal"));
  assert.ok(result.signals.concepts.includes("recent-patch"));
  assert.match(result.signals.recentChange, /Since upgrading.*last night/i);
  assert.deepEqual(result.signals.errorSignatures, [], "A natural-language warning is not a literal error code");
  assert.deepEqual(result.signals.inferredSignatures, ["BATCH_TIMEOUT"]);
  assert.equal(result.signals.environment, "Production · 12 gateway nodes");
});

test("historical scenario maps symptoms to bug and exact playbook", () => {
  const result = triage("CASE-9206");
  assert.equal(result.signals.product, "Reporting");
  assert.equal(result.signals.component, "CSV Export");
  assert.deepEqual(result.signals.errorSignatures, ["EXPORT_TIMEOUT"]);
  assert.ok(ids(result.results.bugs).includes("BUG-2410"));
  assert.ok(ids(result.results.playbooks).includes("PB-086"));
  assert.ok(ids(result.results.resolvedCases).includes("CASE-8812"));
  assert.equal(result.briefing.primaryBugId, "BUG-2410");
  assert.equal(result.briefing.primaryPlaybookId, "PB-086");
  assert.equal(result.briefing.noConfirmedPrecedent, false);
  assert.equal(result.briefing.recommendedSteps.length, 5);
  assert.equal(result.briefing.rootCause.statement, store.getRecord("BUG-2410").rootCause);
  assert.equal(result.results.activeCases[0].id, "CASE-9154");
  assert.equal(result.results.activeCases[0].versionMatch.status, "mismatch");
});

test("batch scenario detects peer incident, bug, history, and mitigation", () => {
  const result = triage("CASE-9104");
  for (const id of ["CASE-9088", "CASE-9091", "BUG-3312", "PB-109", "CASE-8796"]) {
    assert.ok(Object.values(result.results).flat().some((record) => record.id === id), `Expected ${id}`);
  }
  assert.equal(result.briefing.concurrentAlert, true);
  assert.equal(result.briefing.activePeerCount, 2);
  assert.equal(result.briefing.primaryBugId, "BUG-3312");
  assert.equal(result.briefing.primaryPlaybookId, "PB-109");
  assert.equal(result.briefing.verifiedCaseId, "CASE-8796");
  assert.equal(result.briefing.recommendedSteps[0].kind, "coordination");
  assert.equal(result.briefing.recommendedSteps[0].sourceId, "CASE-9088");
  assert.equal(result.briefing.recommendedSteps.length, 6, "One coordination action plus five source steps");
  const activeMatch = result.results.activeCases.find((record) => record.id === "CASE-9088");
  assert.deepEqual(activeMatch.match.exactErrors, []);
  assert.deepEqual(activeMatch.match.inferredErrors, ["BATCH_TIMEOUT"]);
  assert.ok(activeMatch.match.whyMatched.some((reason) => /inferred signature/i.test(reason)));
});

test("older Gateway guidance is flagged and excluded from the batch action plan", () => {
  const result = triage("CASE-9104");
  const oldCase = result.results.resolvedCases.find((record) => record.id === "CASE-8610");
  const superseded = result.results.playbooks.find((record) => record.id === "PB-177");
  assert.equal(oldCase.confidence, "low");
  assert.equal(oldCase.versionMatch.status, "mismatch");
  assert.equal(superseded.confidence, "low");
  assert.equal(superseded.resolutionStatus, "superseded");
  assert.ok(!result.briefing.recommendedSteps.some((step) => ["CASE-8610", "PB-177"].includes(step.sourceId)));
});

test("emerging issue coordinates peers without inventing a fix", () => {
  const result = triage("CASE-9238");
  assert.ok(ids(result.results.activeCases).includes("CASE-9230"));
  assert.ok(ids(result.results.activeCases).includes("CASE-9231"));
  assert.equal(result.briefing.concurrentAlert, true);
  assert.equal(result.briefing.activePeerCount, 2);
  assert.equal(result.briefing.noConfirmedPrecedent, true);
  assert.equal(result.briefing.rootCause, null);
  assert.equal(result.briefing.knowledgeGapRecommended, true);
  assert.equal(result.briefing.primaryPlaybookId, "PB-150");
  assert.equal(result.briefing.primaryPlaybookKind, "diagnostic");
  assert.ok(result.briefing.recommendedSteps.every((step) => step.kind === "coordination" || step.sourceId === "PB-150"));
});

test("unverified and outdated records stay below active evidence", () => {
  const result = triage("CASE-9238");
  const unverified = result.results.resolvedCases.find((record) => record.id === "CASE-8702");
  const oldBug = result.results.bugs.find((record) => record.id === "BUG-1754");
  assert.ok(unverified, "Unverified precedent remains inspectable as flagged context");
  assert.equal(unverified.confidence, "low");
  assert.ok(unverified.score <= 38);
  assert.ok(unverified.match.keyDifferences.some((difference) => /Unverified thread/i.test(difference)));
  assert.ok(result.results.activeCases[0].score > unverified.score);
  assert.equal(oldBug.versionMatch.status, "mismatch");
  assert.ok(!result.briefing.recommendedSteps.some((step) => step.sourceId === "CASE-8702" || step.sourceId === "BUG-1754"));
});

test("novel version rejects obsolete fix and recommends diagnostics", () => {
  const result = triage("CASE-9602");
  assert.ok(result.signals.negatedConcepts.includes("timeout"));
  assert.ok(result.signals.negatedConcepts.includes("http-5xx"));
  assert.equal(result.briefing.noConfirmedPrecedent, true);
  assert.equal(result.briefing.rootCause, null);
  assert.equal(result.briefing.primaryPlaybookId, "PB-140");
  assert.equal(result.briefing.primaryPlaybookKind, "diagnostic");
  const oldBug = result.results.bugs.find((record) => record.id === "BUG-3021");
  const oldCase = result.results.resolvedCases.find((record) => record.id === "CASE-8460");
  const oldPlaybook = result.results.playbooks.find((record) => record.id === "PB-067");
  for (const oldRecord of [oldBug, oldCase, oldPlaybook]) {
    assert.ok(oldRecord, "Related legacy evidence is visible");
    assert.equal(oldRecord.confidence, "low");
    assert.equal(oldRecord.versionMatch.status, "mismatch");
    assert.ok(oldRecord.score <= 34);
    assert.ok(oldRecord.match.negatedConflicts.includes("timeout"));
  }
  assert.ok(oldBug.match.keyDifferences.some((difference) => /explicitly reports no timeout/i.test(difference)));
  assert.ok(result.briefing.recommendedSteps.every((step) => step.sourceId === "PB-140"));
  assert.ok(!result.briefing.recommendedSteps.some((step) => /retryOnLate202/i.test(step.command || "")));
});

test("every primary action step traces verbatim to its cited record", () => {
  for (const { caseId } of store.scenarios) {
    const result = triage(caseId);
    for (const step of result.briefing.recommendedSteps) {
      const source = store.getRecord(step.sourceId);
      assert.ok(source, `${caseId}: missing citation ${step.sourceId}`);
      if (step.kind === "coordination") {
        assert.equal(source.type, "activeCase");
        assert.match(step.action, new RegExp(source.id));
        continue;
      }
      const expectedSourceStep = { action: step.action, command: step.command, expected: step.expected };
      assert.ok(source.resolution.steps.some((candidate) => isDeepStrictEqual(candidate, expectedSourceStep)), `${caseId}: step not verbatim in ${source.id}`);
    }
  }
});

test("13 required source IDs are returned across all demo scenarios", () => {
  let requiredCount = 0;
  for (const item of store.scenarios) {
    const retrieved = Object.values(triage(item.caseId).results).flat().map((record) => record.id);
    for (const expectedId of item.expected) {
      requiredCount += 1;
      assert.ok(retrieved.includes(expectedId), `${item.caseId}: expected ${expectedId}`);
    }
  }
  assert.equal(requiredCount, 13);
});

test("TSR metadata overrides drive version guardrails", () => {
  const result = triage("CASE-9104", { version: "5.0", additionalSignals: ["DB_POOL_EXHAUSTED"] });
  assert.equal(result.signals.version, "5.0");
  assert.deepEqual(result.signals.additionalSignals, ["DB_POOL_EXHAUSTED"]);
  assert.equal(result.briefing.rootCause, null);
  assert.equal(result.briefing.noConfirmedPrecedent, true);
  assert.ok(!result.briefing.recommendedSteps.some((step) => step.sourceId === "PB-109"));
});

test("version evaluation supports exact, patch range, wildcard, and mismatch", () => {
  assert.equal(compareVersion("4.2", store.getRecord("BUG-3312")).status, "match");
  assert.equal(compareVersion("4.2.1", store.getRecord("BUG-3312")).status, "match");
  assert.equal(compareVersion("5.0", store.getRecord("PB-140")).status, "match");
  assert.equal(compareVersion("5.0", store.getRecord("BUG-3021")).status, "mismatch");
  assert.equal(compareVersion(null, store.getRecord("BUG-3021")).status, "unknown");
});

test("novel unmatched symptoms produce no root cause even with low lexical candidates", () => {
  const result = runTriage({
    ...scenario("CASE-9602"),
    statement: "Since updating to Gateway v5.0, the configuration display has purple stripes and a quiet clicking sound. CPU is normal and there are no timeout errors."
  }, store);
  assert.equal(result.briefing.noConfirmedPrecedent, true);
  assert.equal(result.briefing.rootCause, null);
  assert.ok(result.briefing.guardrails.some((guardrail) => /No root cause/i.test(guardrail)));
});
