const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { createAppServer } = require("../server");

const feedbackFile = path.join(__dirname, "..", "runtime", `test-feedback-${process.pid}.json`);
let app;
let server;
let base;

async function request(pathname, options = {}) {
  const response = await fetch(`${base}${pathname}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers || {}) }
  });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  return { response, body };
}

test.before(async () => {
  app = createAppServer({ feedbackFile });
  server = app.server;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  fs.rmSync(feedbackFile, { force: true });
  fs.rmSync(`${feedbackFile}.tmp`, { force: true });
});

test("health, stats, static console, and client assets are available", async () => {
  const health = await request("/api/health");
  assert.equal(health.response.status, 200);
  assert.equal(health.body.status, "ok");
  assert.equal(health.body.sourcesOnline, 4);

  const stats = await request("/api/stats");
  assert.equal(stats.body.totalRecords, 24);
  assert.deepEqual(stats.body.counts, { activeCase: 6, resolvedCase: 6, bug: 5, playbook: 7 });

  const page = await request("/");
  assert.equal(page.response.status, 200);
  assert.match(page.response.headers.get("content-type"), /text\/html/);
  assert.match(page.body, /Case &amp; Precedent|Find the precedent/);
  assert.match(page.body, /id="caseForm"/);

  const script = await request("/app.js");
  assert.equal(script.response.status, 200);
  assert.match(script.response.headers.get("content-type"), /javascript/);
  assert.match(script.body, /runTriage/);
});

test("HTTP triage endpoint returns all source categories and grounded actions", async () => {
  const scenarios = await request("/api/scenarios");
  assert.equal(scenarios.body.scenarios.length, 4);
  const input = scenarios.body.scenarios.find((item) => item.caseId === "CASE-9104");
  const { response, body } = await request("/api/triage", { method: "POST", body: JSON.stringify(input) });
  assert.equal(response.status, 200);
  assert.equal(body.case.caseId, "CASE-9104");
  assert.deepEqual(Object.keys(body.results), ["activeCases", "bugs", "playbooks", "resolvedCases"]);
  assert.equal(body.briefing.concurrentAlert, true);
  assert.equal(body.briefing.primaryBugId, "BUG-3312");
  assert.equal(body.briefing.primaryPlaybookId, "PB-109");
  assert.ok(body.metrics.recordsSearched >= 20);
  assert.ok(body.metrics.retrievalLatencyMs >= 1);
  assert.equal(body.engine.mode, "deterministic-evidence-bound");
});

test("direct source citation is available without retrieval annotations", async () => {
  const { response, body } = await request("/api/records/PB-109");
  assert.equal(response.status, 200);
  assert.equal(body.record.id, "PB-109");
  assert.equal(body.record.match, undefined);
  assert.equal(body.record.score, undefined);
  assert.equal(body.record.source.url, "/api/records/PB-109");
  assert.equal(body.record.resolution.steps.length, 5);
  const missing = await request("/api/records/PB-99999");
  assert.equal(missing.response.status, 404);
});

test("feedback API validates and logs actions without source mutation", async () => {
  const originalStatus = app.store.getRecord("BUG-3312").status;
  const helpful = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "helpful", caseId: "CASE-TEST", recordId: "BUG-3312" }) });
  assert.equal(helpful.response.status, 201);
  assert.match(helpful.body.entry.systemMutation, /unchanged/i);
  assert.equal(app.store.getRecord("BUG-3312").status, originalStatus);

  const duplicate = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link-duplicate", caseId: "CASE-TEST", recordId: "CASE-9088" }) });
  assert.equal(duplicate.response.status, 201);
  const gap = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "gap-flag", caseId: "CASE-TEST" }) });
  assert.equal(gap.response.status, 201);

  const history = await request("/api/feedback");
  assert.equal(history.response.status, 200);
  assert.equal(history.body.entries.length, 3);
  assert.ok(fs.existsSync(feedbackFile), "Feedback is persisted to the local runtime log");
  const persisted = JSON.parse(fs.readFileSync(feedbackFile, "utf8"));
  assert.equal(persisted.length, 3);
  assert.ok(persisted.every((entry) => entry.feedbackId && entry.createdAt));
});

test("invalid feedback and prohibited duplicate targets are rejected", async () => {
  const before = app.store.getRecord("CASE-9088").status;
  const unknown = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "close-bug", caseId: "CASE-TEST", recordId: "BUG-3312" }) });
  assert.equal(unknown.response.status, 400);
  const wrongTarget = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "link-duplicate", caseId: "CASE-TEST", recordId: "BUG-3312" }) });
  assert.equal(wrongTarget.response.status, 400);
  const missingRecord = await request("/api/feedback", { method: "POST", body: JSON.stringify({ action: "helpful", caseId: "CASE-TEST", recordId: "NOT-REAL" }) });
  assert.equal(missingRecord.response.status, 400);
  assert.equal(app.store.getRecord("CASE-9088").status, before);
});

test("short or malformed triage requests fail transparently", async () => {
  const missing = await request("/api/triage", { method: "POST", body: JSON.stringify({ statement: "Too short" }) });
  assert.equal(missing.response.status, 400);
  assert.equal(missing.body.error.code, "STATEMENT_REQUIRED");
  const malformed = await request("/api/triage", { method: "POST", body: "{invalid json" });
  assert.equal(malformed.response.status, 400);
  assert.match(malformed.body.error.message, /valid JSON/i);
});

test("unknown files and path traversal cannot expose source files", async () => {
  const unknown = await request("/does-not-exist.js");
  assert.equal(unknown.response.status, 404);
  const traversal = await request("/..%2Fserver.js");
  assert.equal(traversal.response.status, 404);
  assert.equal(typeof traversal.body, "string");
  assert.doesNotMatch(traversal.body, /createAppServer/);
  const apiMissing = await request("/api/not-a-route");
  assert.equal(apiMissing.response.status, 404);
});
