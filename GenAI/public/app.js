"use strict";

const state = {
  scenarios: [],
  stats: null,
  triage: null,
  activeScenarioId: null,
  filter: "all",
  showFlagged: true,
  additionalSignals: [],
  feedbackEntries: [],
  completedFeedback: new Set(),
  requestSequence: 0,
  loading: false
};

const TYPE_CONFIG = {
  activeCase: { label: "Active current case", plural: "Active current cases", icon: "users", note: "Coordinate before troubleshooting" },
  bug: { label: "Known engineering bug", plural: "Known engineering bugs", icon: "bug", note: "Root cause quoted from engineering records" },
  playbook: { label: "Recommended playbook", plural: "Recommended playbooks", icon: "book", note: "Verified fixes and diagnostic-only procedures" },
  resolvedCase: { label: "Past resolved case", plural: "Past resolved cases", icon: "archive", note: "Weighted by resolution verification" }
};
const RESULT_GROUPS = ["activeCases", "bugs", "playbooks", "resolvedCases"];
const GROUP_TYPES = { activeCases: "activeCase", bugs: "bug", playbooks: "playbook", resolvedCases: "resolvedCase" };
const FILTERS = [
  { id: "all", label: "All matches", icon: "spark" },
  { id: "activeCases", label: "Active", icon: "users" },
  { id: "bugs", label: "Known bugs", icon: "bug" },
  { id: "playbooks", label: "Playbooks", icon: "book" },
  { id: "resolvedCases", label: "Resolved", icon: "archive" }
];
const FEEDBACK_LABELS = {
  helpful: "Helpful",
  "confirmed-fix": "Confirm fix",
  "link-duplicate": "Link case",
  "gap-flag": "Flag knowledge gap"
};

const form = document.getElementById("caseForm");
const resultsWorkspace = document.getElementById("resultsWorkspace");
const loadingState = document.getElementById("loadingState");
const errorState = document.getElementById("errorState");

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}

function icon(name, extraClass = "") {
  return `<svg class="icon ${extraClass}" aria-hidden="true"><use href="#i-${escapeHtml(name)}"/></svg>`;
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  let payload;
  try { payload = await response.json(); }
  catch { payload = { error: { message: "The service returned an invalid response." } }; }
  if (!response.ok) throw new Error(payload.error?.message || `Request failed (${response.status})`);
  return payload;
}

function formInput() {
  const data = new FormData(form);
  return {
    caseId: data.get("caseId"),
    customer: data.get("customer"),
    severity: data.get("severity"),
    statement: data.get("statement"),
    product: data.get("product"),
    version: data.get("version"),
    component: data.get("component"),
    environment: data.get("environment"),
    additionalSignals: [...state.additionalSignals]
  };
}

function setFormScenario(scenario) {
  for (const field of ["caseId", "customer", "severity", "product", "version", "environment", "statement"]) {
    if (form.elements[field]) form.elements[field].value = scenario[field] ?? "";
  }
  form.elements.component.value = "";
  document.getElementById("advancedFields").open = false;
  document.getElementById("addSignalForm").classList.add("hidden");
}

function scenarioIcon(scenario) {
  if (scenario.caseId === "CASE-9602") return "shield";
  if (scenario.expected.some((id) => id.startsWith("BUG"))) return "bug";
  return "users";
}

function renderScenarios() {
  document.getElementById("scenarioCount").textContent = state.scenarios.length;
  document.getElementById("scenarioList").innerHTML = state.scenarios.map((scenario) => `
    <button type="button" class="scenario-item ${scenario.caseId === state.activeScenarioId ? "active" : ""}" data-scenario="${escapeHtml(scenario.caseId)}" aria-pressed="${scenario.caseId === state.activeScenarioId}">
      <span class="scenario-icon">${icon(scenarioIcon(scenario))}</span>
      <span><span class="scenario-title">${escapeHtml(scenario.shortLabel)}</span><span class="scenario-meta">${escapeHtml(scenario.caseId)} · ${escapeHtml(scenario.product)} ${escapeHtml(scenario.version)} · Sev ${escapeHtml(scenario.severity)}</span></span>
      ${icon("chevron")}
    </button>`).join("");
}

function renderSignals() {
  const { signals, case: activeCase } = state.triage;
  const panel = document.getElementById("signalsPanel");
  const valueOrMissing = (value, fallback = "Not extracted") => value
    ? escapeHtml(value)
    : `<span class="signal-fact-value missing">${escapeHtml(fallback)}</span>`;
  const facts = [
    { label: "Product", value: signals.product },
    { label: "Version", value: signals.version, fallback: "Needs TSR input" },
    { label: "Component", value: signals.component },
    { label: "Resource state", value: signals.resourceState },
    { label: "Environment", value: signals.environment || "Not supplied", wide: true },
    { label: "Recent change", value: signals.recentChange || "No recent change extracted", wide: true }
  ];
  const symptoms = signals.symptomLabels.length
    ? signals.symptomLabels.map((label) => `<span class="signal-chip">${escapeHtml(label)}</span>`).join("")
    : `<span class="signal-chip neutral">No dominant symptom concept</span>`;
  const customSignals = signals.additionalSignals.map((signal) => `<span class="signal-chip neutral">${escapeHtml(signal)}</span>`).join("");
  const errors = signals.errorSignatures.map((signature) => `<span class="signal-chip error">${escapeHtml(signature)}</span>`).join("");
  const inferred = signals.inferredSignatures.map((signature) => `<span class="signal-chip inferred" title="Inferred from natural language; log confirmation required">${escapeHtml(signature)} · inferred</span>`).join("");

  document.getElementById("signalsContent").innerHTML = `
    <div class="signal-grid">${facts.map((fact) => `<div class="signal-fact ${fact.wide ? "wide" : ""}"><span class="signal-fact-label">${escapeHtml(fact.label)}</span><span class="signal-fact-value">${valueOrMissing(fact.value, fact.fallback)}</span></div>`).join("")}</div>
    <div class="signal-block"><div class="signal-block-title">Extracted symptom concepts</div><div class="chip-list">${symptoms}${customSignals}</div></div>
    <div class="signal-block"><div class="signal-block-title">Error evidence ${inferred ? "(literal + inferred)" : ""}</div><div class="chip-list">${errors || inferred ? `${errors}${inferred}` : `<span class="signal-chip neutral">None supplied — log validation required</span>`}</div></div>`;
  panel.setAttribute("aria-label", `Diagnostic signals for ${activeCase.caseId}`);
  panel.classList.remove("hidden");
}

function confidenceBadge(record) {
  const label = record.confidence === "diagnostic" ? "Diagnostic" : `${record.confidence} match`;
  const badgeIcon = record.confidence === "high" ? "check-circle" : record.confidence === "diagnostic" ? "search" : "alert";
  return `<span class="score-badge ${escapeHtml(record.confidence)}" title="Relevance ${record.score}/100. ${escapeHtml(record.confidence === "diagnostic" ? "Evidence collection only; not a fix." : `${record.confidence} retrieval confidence.`)}">${icon(badgeIcon)}<span class="score-number">${record.score}%</span><span class="score-label">${escapeHtml(label)}</span></span>`;
}

function versionBadge(record) {
  const match = record.versionMatch;
  const badgeIcon = match.status === "match" ? "check" : match.status === "compatible" ? "info" : "alert";
  return `<span class="version-chip ${escapeHtml(match.status)}" title="${escapeHtml(match.label)}">${icon(badgeIcon)}${escapeHtml(match.status === "mismatch" ? "Version mismatch" : match.status === "unknown" ? "Version unknown" : match.label)}</span>`;
}

function isFeedbackDone(action, recordId) {
  const caseId = state.triage?.case.caseId || "";
  return state.completedFeedback.has(`${caseId}:${action}:${recordId || "gap"}`);
}

function feedbackButton(action, record, label, extraClass = "") {
  const done = isFeedbackDone(action, record.id);
  const feedbackIcon = action === "confirmed-fix" ? "check-circle" : action === "link-duplicate" ? "link" : "thumb";
  return `<button type="button" class="feedback-button ${extraClass} ${done ? "done" : ""}" data-feedback="${escapeHtml(action)}" data-record-id="${escapeHtml(record.id)}" ${done ? "disabled" : ""} title="${done ? "Feedback already logged" : escapeHtml(label)}">${icon(done ? "check" : feedbackIcon)}${escapeHtml(done ? action === "link-duplicate" ? "Linked" : action === "confirmed-fix" ? "Confirmed" : "Helpful" : label)}</button>`;
}

function renderSourceSteps(record) {
  if (record.type === "activeCase") {
    return `<div class="active-investigation"><strong>${escapeHtml(record.owner.name)} · ${escapeHtml(record.owner.team)}</strong><br>${escapeHtml(record.openedLabel)} · Customer: ${escapeHtml(record.customer)}. ${record.linkedBug ? `Currently linked to <button class="text-button" data-source="${escapeHtml(record.linkedBug)}" type="button">${escapeHtml(record.linkedBug)}</button>.` : "No engineering bug is linked yet; this is an emerging-issue candidate."}</div>`;
  }
  if (!record.resolution) return `<p class="resolution-summary">The source record does not contain resolution guidance.</p>`;
  const resolution = record.resolution;
  return `
    <p class="resolution-summary">${escapeHtml(resolution.summary)}</p>
    ${resolution.verifiedBy ? `<div class="verification-line">${icon("check-circle")}Verification: ${escapeHtml(resolution.verifiedBy)}</div>` : `<div class="verification-line">${icon("alert")}No resolution verification is recorded.</div>`}
    <ol class="source-steps">${resolution.steps.map((step, index) => `<li class="source-step"><span class="source-step-number">${String(index + 1).padStart(2, "0")}</span><div><p>${escapeHtml(step.action)}</p>${step.command ? `<code>${escapeHtml(step.command)}</code>` : ""}<small><strong>Expected:</strong> ${escapeHtml(step.expected)}</small></div></li>`).join("")}</ol>`;
}

function renderRecordCard(record) {
  const config = TYPE_CONFIG[record.type];
  const flagged = record.confidence === "low";
  const canConfirm = ["confirmed-fix", "approved", "engineering-confirmed"].includes(record.resolutionStatus)
    && ["match", "compatible"].includes(record.versionMatch.status)
    && record.score >= 70;
  const canLink = record.type === "activeCase" && record.score >= 65 && ["match", "compatible"].includes(record.versionMatch.status);
  const detailLabel = record.type === "activeCase" ? "Investigation details & linked source" : record.resolutionStatus === "diagnostic" ? "Diagnostic steps (no fix asserted)" : "Resolution summary & exact source steps";
  return `
    <article class="precedent-card type-${escapeHtml(record.type)} ${flagged ? "flagged" : ""}" id="card-${escapeHtml(record.id)}" data-record-card="${escapeHtml(record.id)}">
      <div class="record-header">
        <div>
          <div class="record-kicker">${icon(config.icon)}<span>${escapeHtml(config.label)}</span><span class="kicker-divider"></span><span>${escapeHtml(record.source.system)}</span></div>
          <h4 class="record-title"><button type="button" data-source="${escapeHtml(record.id)}">${escapeHtml(record.title)}</button></h4>
          <div class="record-subline"><span class="record-id">${escapeHtml(record.id)}</span><span>·</span><span class="record-status ${record.type === "activeCase" ? "active" : ""}">${escapeHtml(record.status)}</span>${record.type === "activeCase" ? `<span>· ${escapeHtml(record.openedLabel)}</span>` : ""}</div>
        </div>
        ${confidenceBadge(record)}
      </div>
      <p class="record-summary">${escapeHtml(record.summary)}</p>
      <div class="chip-list" style="margin-bottom:11px">${versionBadge(record)}${record.product ? `<span class="signal-chip neutral">${escapeHtml(record.product)} / ${escapeHtml(record.component)}</span>` : ""}</div>
      <div class="match-explanation"><div class="match-title"><span>Why this matched</span><button type="button" data-source="${escapeHtml(record.id)}">Inspect evidence ↗</button></div><ul class="reason-list">${record.match.whyMatched.slice(0, 5).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul></div>
      ${record.match.keyDifferences.length ? `<div class="difference-box">${icon("alert")}<div><strong>Key differences / limits</strong>${record.match.keyDifferences.map((difference) => `<p>${escapeHtml(difference)}</p>`).join("")}</div></div>` : ""}
      <div class="next-action">${icon("arrow")}<div><strong>TSR next action</strong><p>${escapeHtml(record.match.recommendedAction)}</p></div></div>
      <details class="resolution-details"><summary>${icon(record.type === "activeCase" ? "users" : "book")}${escapeHtml(detailLabel)}${icon("chevron", "chevron")}</summary><div class="resolution-content">${renderSourceSteps(record)}</div></details>
      <div class="record-footer"><button class="source-citation" type="button" data-source="${escapeHtml(record.id)}">${icon("external")}<span>${escapeHtml(record.source.system)} / ${escapeHtml(record.source.collection)}</span><strong>${escapeHtml(record.id)}</strong></button><div class="feedback-actions">${feedbackButton("helpful", record, "Helpful")}${canConfirm ? feedbackButton("confirmed-fix", record, "Confirm fix", "confirm") : ""}${canLink ? feedbackButton("link-duplicate", record, "Link duplicate", "link") : ""}</div></div>
    </article>`;
}

function visibleRecords(records) {
  return state.showFlagged ? records : records.filter((record) => record.confidence !== "low");
}

function renderResults() {
  const { results } = state.triage;
  const tabs = document.getElementById("resultTabs");
  tabs.innerHTML = FILTERS.map((filter) => {
    const count = filter.id === "all" ? Object.values(results).flat().length : results[filter.id].length;
    return `<button type="button" role="tab" aria-selected="${state.filter === filter.id}" class="result-tab ${state.filter === filter.id ? "active" : ""}" data-filter="${escapeHtml(filter.id)}">${icon(filter.icon)}${escapeHtml(filter.label)}<span class="tab-count">${count}</span></button>`;
  }).join("");

  const groups = state.filter === "all" ? RESULT_GROUPS : [state.filter];
  let sectionCount = 0;
  const html = groups.map((group) => {
    const records = visibleRecords(results[group]);
    if (!records.length) return "";
    sectionCount += 1;
    const type = GROUP_TYPES[group];
    const config = TYPE_CONFIG[type];
    return `<section class="result-source-section" aria-label="${escapeHtml(config.plural)}"><div class="source-section-heading">${icon(config.icon)}<h3>${escapeHtml(config.plural)}</h3><span class="source-section-count">${records.length}</span><span class="source-section-line"></span><span class="source-section-note">${escapeHtml(config.note)}</span></div><div class="card-stack">${records.map(renderRecordCard).join("")}</div></section>`;
  }).join("");
  document.getElementById("resultsContainer").innerHTML = sectionCount ? html : `<div class="empty-source">No unflagged matches in this view. Enable “Include flagged context” to inspect version-mismatched or unverified records as background only.</div>`;
}

function renderBriefing() {
  const triage = state.triage;
  const { briefing, case: activeCase, signals } = triage;
  const guarded = briefing.noConfirmedPrecedent;
  const actionSource = briefing.primaryPlaybookId;
  const gapDone = isFeedbackDone("gap-flag", null);
  document.getElementById("briefingCard").innerHTML = `
    <article class="briefing-card">
      <div class="briefing-top ${guarded ? "guarded" : ""}">
        <div class="briefing-kicker"><span class="briefing-case"><span class="status-dot"></span>STAGE 03 · ${escapeHtml(activeCase.caseId)} · SEVERITY ${escapeHtml(activeCase.severity)} · GROUNDED SYNTHESIS</span><span class="briefing-confidence ${guarded ? "guarded" : ""}">${icon(guarded ? "shield" : "check-circle")}${escapeHtml(briefing.confidence)} confidence</span></div>
        <h2>${escapeHtml(briefing.headline)}</h2>
        <p class="briefing-summary">${escapeHtml(briefing.summary)}</p>
        <div class="citation-row"><span class="citation-label">GROUNDED IN</span>${briefing.citations.map((id) => `<button type="button" class="citation-chip" data-source="${escapeHtml(id)}">${escapeHtml(id)}${icon("external")}</button>`).join("")}</div>
      </div>
      ${briefing.concurrentAlert ? `<div class="concurrent-alert">${icon("users")}<p><strong>Possible concurrent incident:</strong> ${briefing.activePeerCount} active peer ${briefing.activePeerCount === 1 ? "case is" : "cases are"} investigating this same ${escapeHtml(signals.product)} ${escapeHtml(signals.version || "")} pattern. Avoid duplicate investigation.</p>${briefing.activePeerIds.length ? `<button class="button" type="button" data-feedback="link-duplicate" data-record-id="${escapeHtml(briefing.activePeerIds[0])}" ${isFeedbackDone("link-duplicate", briefing.activePeerIds[0]) ? "disabled" : ""}>${icon(isFeedbackDone("link-duplicate", briefing.activePeerIds[0]) ? "check" : "link")}${isFeedbackDone("link-duplicate", briefing.activePeerIds[0]) ? "Peer linked" : `Link to ${escapeHtml(briefing.activePeerIds[0])}`}</button>` : ""}</div>` : ""}
      ${briefing.rootCause ? `<div class="briefing-root-cause"><div class="root-cause-label">${icon("bug")}Matched engineering root cause <button class="text-button" type="button" data-source="${escapeHtml(briefing.rootCause.citations[0])}">${escapeHtml(briefing.rootCause.citations[0])}</button></div><p>${escapeHtml(briefing.rootCause.statement)}</p><p class="evidence-required">Evidence to confirm: ${escapeHtml(briefing.rootCause.evidenceRequired.join(", ") || "source-specific logs")}. ${escapeHtml(briefing.rootCause.note)}</p></div>` : guarded ? `<div class="no-cause">${icon("shield")}<div><strong>No root cause asserted</strong><p>The retrieved evidence does not support a same-version confirmed diagnosis. Similar historical wording is not treated as proof.</p></div></div>` : ""}
      <div class="action-plan">
        <div class="action-plan-header"><span class="action-plan-title">${icon(briefing.primaryPlaybookKind === "diagnostic" ? "search" : "check-circle")}${briefing.primaryPlaybookKind === "diagnostic" ? "Diagnostic evidence plan" : "Recommended next actions"}</span>${actionSource ? `<span class="action-source-badge ${briefing.primaryPlaybookKind === "diagnostic" ? "diagnostic" : ""}">${escapeHtml(actionSource)} · ${escapeHtml(briefing.primaryPlaybookKind === "diagnostic" ? "data collection only" : "approved guidance")}</span>` : ""}</div>
        ${briefing.recommendedSteps.length ? `<ol class="action-steps">${briefing.recommendedSteps.map((step, index) => `<li class="action-step"><span class="step-number ${step.kind === "coordination" ? "coordination" : ""}">${step.kind === "coordination" ? icon("link") : index + 1}</span><div class="step-content"><div class="step-action">${escapeHtml(step.action)}</div>${step.command ? `<div class="command-box"><code>${escapeHtml(step.command)}</code><button class="copy-button" type="button" data-copy="${escapeHtml(step.command)}" title="Copy command" aria-label="Copy command">${icon("copy")}</button></div>` : ""}<p class="step-expected"><strong>Expected:</strong> ${escapeHtml(step.expected)}</p><span class="step-source">Source: <button type="button" data-source="${escapeHtml(step.sourceId)}">${escapeHtml(step.sourceId)} ↗</button> · TSR review required</span></div></li>`).join("")}</ol>` : `<div class="empty-source">No safe action plan can be synthesized. Review the retrieved evidence and escalate without asserting a fix.</div>`}
        ${briefing.knowledgeGapRecommended ? `<div class="gap-action"><p>Recurring issue without a same-version bug or fix? Keep the evidence attached and request engineering review.</p><button class="button button-small" type="button" data-feedback="gap-flag" ${gapDone ? "disabled" : ""}>${icon(gapDone ? "check" : "flag")}${gapDone ? "Engineering gap logged" : "Flag engineering gap"}</button></div>` : ""}
      </div>
      <div class="human-review">${icon("shield")}Decision support only — no customer reply is sent and no case or bug status is modified automatically.</div>
    </article>`;

  const { metrics } = triage;
  document.getElementById("metricsStrip").innerHTML = `
    <div class="metric"><span class="metric-value">${metrics.recordsSearched}</span><span class="metric-label">${icon("database")}records searched</span></div>
    <div class="metric"><span class="metric-value">4 / 4</span><span class="metric-label">${icon("check-circle")}knowledge sources</span></div>
    <div class="metric"><span class="metric-value">${metrics.resultCount}</span><span class="metric-label">${icon("filter")}ranked precedents</span></div>
    <div class="metric"><span class="metric-value">${metrics.retrievalLatencyMs} ms</span><span class="metric-label">${icon("clock")}retrieval engine time</span></div>`;
}

function renderTriage() {
  renderSignals();
  renderBriefing();
  renderResults();
  renderActivity();
  document.getElementById("datasetLabel").textContent = `Dataset ${state.triage.metrics.datasetVersion} · ${state.triage.engine.mode}`;
}

function setLoading(loading) {
  state.loading = loading;
  const button = document.getElementById("triageButton");
  button.disabled = loading;
  button.innerHTML = loading ? `<span class="spinner"></span><span>Searching 4 sources…</span>` : `${icon("spark")}<span>Find precedents</span>${icon("arrow", "end-icon")}`;
  loadingState.classList.toggle("hidden", !loading);
  if (loading) {
    resultsWorkspace.classList.add("hidden");
    errorState.classList.add("hidden");
  }
}

async function runTriage() {
  if (!form.reportValidity()) return;
  const requestId = ++state.requestSequence;
  setLoading(true);
  try {
    const result = await api("/api/triage", { method: "POST", body: JSON.stringify(formInput()) });
    if (requestId !== state.requestSequence) return;
    state.triage = result;
    state.filter = "all";
    document.getElementById("showFlagged").checked = state.showFlagged;
    renderTriage();
    resultsWorkspace.classList.remove("hidden");
  } catch (error) {
    if (requestId !== state.requestSequence) return;
    document.getElementById("errorMessage").textContent = error.message;
    errorState.classList.remove("hidden");
    resultsWorkspace.classList.add("hidden");
  } finally {
    if (requestId === state.requestSequence) setLoading(false);
    else loadingState.classList.add("hidden");
  }
}

function selectScenario(caseId) {
  const scenario = state.scenarios.find((item) => item.caseId === caseId);
  if (!scenario) return;
  state.activeScenarioId = caseId;
  state.additionalSignals = [];
  setFormScenario(scenario);
  renderScenarios();
  runTriage();
}

async function submitFeedback(action, recordId, button) {
  if (!state.triage || button?.disabled) return;
  const caseId = state.triage.case.caseId;
  if (button) button.disabled = true;
  try {
    const { entry } = await api("/api/feedback", {
      method: "POST",
      body: JSON.stringify({ action, caseId, recordId: recordId || null })
    });
    state.feedbackEntries.unshift(entry);
    state.completedFeedback.add(`${caseId}:${action}:${recordId || "gap"}`);
    const messages = {
      helpful: `Helpful vote logged for ${recordId}.`,
      "confirmed-fix": `TSR confirmation logged for ${recordId}; the source record remains unchanged.`,
      "link-duplicate": `${caseId} is linked to ${recordId} in the triage activity log. Coordinate with the assigned TSR.`,
      "gap-flag": `Engineering knowledge gap logged for ${caseId}; no bug was created automatically.`
    };
    showToast(messages[action]);
    renderBriefing();
    renderResults();
    renderActivity();
  } catch (error) {
    if (button) button.disabled = false;
    showToast(error.message, true);
  }
}

function feedbackDescription(entry) {
  const labels = {
    helpful: `Marked ${entry.recordId} helpful`,
    "confirmed-fix": `Confirmed ${entry.recordId} for this case`,
    "link-duplicate": `Linked ${entry.caseId} → ${entry.recordId}`,
    "gap-flag": `Flagged a knowledge gap on ${entry.caseId}`
  };
  return labels[entry.action] || `${entry.action} on ${entry.caseId}`;
}

function renderActivity() {
  const card = document.getElementById("activityCard");
  const entries = state.feedbackEntries.slice(0, 4);
  card.classList.toggle("hidden", entries.length === 0);
  document.getElementById("feedbackCount").textContent = state.feedbackEntries.length;
  document.getElementById("activityList").innerHTML = entries.map((entry) => `<div class="activity-entry"><span>${icon(entry.action === "gap-flag" ? "flag" : entry.action === "link-duplicate" ? "link" : "check")}</span><div><p>${escapeHtml(feedbackDescription(entry))}</p><small>${entry.caseId === state.triage?.case.caseId ? "Current case" : escapeHtml(entry.caseId)} · ${escapeHtml(new Date(entry.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))}</small></div></div>`).join("");
}

function showToast(message, isError = false) {
  const region = document.getElementById("toastRegion");
  const toast = document.createElement("div");
  toast.className = `toast ${isError ? "error" : ""}`;
  toast.innerHTML = `${icon(isError ? "alert" : "check-circle")}<span>${escapeHtml(message)}</span>`;
  region.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
}

async function openSource(recordId) {
  const dialog = document.getElementById("sourceDialog");
  const content = document.getElementById("sourceDialogContent");
  document.getElementById("sourceDialogTitle").textContent = recordId;
  content.innerHTML = `<p class="modal-intro"><span class="spinner"></span> Loading the cited source record…</p>`;
  if (!dialog.open) dialog.showModal();
  try {
    const { record } = await api(`/api/records/${encodeURIComponent(recordId)}`);
    if (document.getElementById("sourceDialogTitle").textContent !== recordId) return;
    const config = TYPE_CONFIG[record.type];
    content.innerHTML = `
      <div class="source-record-banner"><code>${escapeHtml(record.id)}</code><span>${escapeHtml(config.label)}</span><span class="version-chip ${record.versions.includes("5.x") ? "compatible" : ""}">${escapeHtml(record.versions.join(", "))}</span></div>
      <h3>${escapeHtml(record.title)}</h3>
      <p class="modal-intro">${escapeHtml(record.summary)}</p>
      <div class="source-properties"><div class="source-property"><span>Source system</span><strong>${escapeHtml(record.source.system)}</strong></div><div class="source-property"><span>Collection</span><strong>${escapeHtml(record.source.collection)}</strong></div><div class="source-property"><span>Product / component</span><strong>${escapeHtml(record.product)} / ${escapeHtml(record.component)}</strong></div><div class="source-property"><span>Status</span><strong>${escapeHtml(record.status)}</strong></div></div>
      <section class="source-section"><h3>Source-reported symptoms</h3><ul>${record.symptoms.map((symptom) => `<li>${escapeHtml(symptom)}</li>`).join("")}</ul></section>
      <section class="source-section"><h3>Root cause statement</h3><p>${escapeHtml(record.rootCause || "No root cause is asserted by this source.")}</p></section>
      ${record.resolution ? `<section class="source-section"><h3>Resolution / verification</h3><p>${escapeHtml(record.resolution.summary)}</p><p><strong>Verified by:</strong> ${escapeHtml(record.resolution.verifiedBy || "No verification recorded")}</p></section><section class="source-section"><h3>Verbatim source steps</h3>${renderSourceSteps(record)}</section>` : `<section class="source-section"><h3>Active investigation</h3>${renderSourceSteps(record)}</section>`}
      <details class="source-section"><summary class="text-button">View raw source record ${icon("chevron")}</summary><pre class="raw-json">${escapeHtml(JSON.stringify(record, null, 2))}</pre></details>
      <div class="api-citation">Direct citation endpoint: <a href="${escapeHtml(record.source.url)}" target="_blank" rel="noopener"><code>${escapeHtml(record.source.url)}</code></a></div>`;
  } catch (error) {
    content.innerHTML = `<div class="difference-box">${icon("alert")}<div><strong>Unable to load source</strong><p>${escapeHtml(error.message)}</p></div></div>`;
  }
}

function openGuide() {
  const content = document.getElementById("guideContent");
  const acceptanceLabels = ["Acceptance test 1 · Historical resolution", "Acceptance test 2 · Active incident", "Edge-case coverage · Emerging pattern", "Acceptance test 3 · Version & novelty guardrail"];
  content.innerHTML = `<p class="modal-intro">Load each case from the demo inbox. Confirm the extracted signals first, then trace every recommendation back to its cited source. The fourth scenario deliberately has no valid fix.</p>${state.scenarios.map((scenario, index) => `<section class="guide-scenario"><span class="acceptance-tag">${escapeHtml(acceptanceLabels[index])}</span><h3>${escapeHtml(scenario.shortLabel)} <span class="record-id">${escapeHtml(scenario.caseId)}</span></h3><p>${escapeHtml(scenario.demoNote)}</p><div class="expected-records">${scenario.expected.map((id) => `<code>${escapeHtml(id)}</code>`).join("")}</div><button class="button button-small" type="button" data-load-scenario="${escapeHtml(scenario.caseId)}">${icon("arrow")}Load and run this case</button></section>`).join("")}`;
  document.getElementById("guideDialog").showModal();
}

function openCoverage() {
  const dialog = document.getElementById("coverageDialog");
  if (state.stats) {
    const sourceCards = [
      { type: "activeCase", title: "Live Case Queue", note: "Open peer investigations and assigned TSRs" },
      { type: "bug", title: "Engineering Tracker", note: "Root causes, affected versions, and fix status" },
      { type: "playbook", title: "Knowledge Base", note: "Approved mitigations and diagnostic procedures" },
      { type: "resolvedCase", title: "Support Archive", note: "Historical outcomes with verification quality" }
    ];
    document.getElementById("coverageContent").innerHTML = `<p class="modal-intro">A single query executes across four typed repositories. Shared metadata makes cross-source ranking and version filtering possible without changing the underlying systems.</p><div class="coverage-grid">${sourceCards.map((source) => `<div class="coverage-source"><span>${icon(TYPE_CONFIG[source.type].icon)}</span><h3>${escapeHtml(source.title)}</h3><p>${escapeHtml(source.note)}</p><strong>${state.stats.counts[source.type]} records</strong></div>`).join("")}</div><p class="coverage-meta">Snapshot ${escapeHtml(state.stats.asOf)} · ${state.stats.totalRecords} total records · Products: ${state.stats.products.map(escapeHtml).join(", ")}</p><div class="guardrail-note">${icon("database")}<div><strong>Read-only source integrations</strong><p>This prototype searches a unified index. It does not replace the CRM, ticket archive, bug tracker, or knowledge base, and all guidance remains subject to TSR review.</p></div></div>`;
  }
  dialog.showModal();
}

form.addEventListener("submit", (event) => { event.preventDefault(); runTriage(); });
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && !document.querySelector("dialog[open]")) {
    event.preventDefault();
    runTriage();
  }
});
document.getElementById("retryButton").addEventListener("click", runTriage);
document.getElementById("rankingButton").addEventListener("click", () => document.getElementById("rankingDialog").showModal());
document.getElementById("guideButton").addEventListener("click", openGuide);
document.getElementById("coverageButton").addEventListener("click", openCoverage);
document.getElementById("showFlagged").addEventListener("change", (event) => { state.showFlagged = event.target.checked; renderResults(); });
document.getElementById("editSignalsButton").addEventListener("click", () => {
  const details = document.getElementById("advancedFields");
  details.open = true;
  if (!form.elements.component.value && state.triage) form.elements.component.value = state.triage.signals.component;
  form.elements.component.focus();
  details.scrollIntoView({ behavior: "smooth", block: "center" });
});
document.getElementById("addSignalButton").addEventListener("click", () => {
  const addForm = document.getElementById("addSignalForm");
  addForm.classList.toggle("hidden");
  if (!addForm.classList.contains("hidden")) addForm.elements.signal.focus();
});
document.getElementById("addSignalForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = event.currentTarget.elements.signal;
  const signal = input.value.trim();
  if (!signal) return;
  if (!state.additionalSignals.some((item) => item.toLowerCase() === signal.toLowerCase())) state.additionalSignals.push(signal);
  input.value = "";
  runTriage();
});

document.body.addEventListener("click", async (event) => {
  const scenario = event.target.closest("[data-scenario]");
  if (scenario) return selectScenario(scenario.dataset.scenario);
  const tab = event.target.closest("[data-filter]");
  if (tab) {
    state.filter = tab.dataset.filter;
    return renderResults();
  }
  const source = event.target.closest("[data-source]");
  if (source) return openSource(source.dataset.source);
  const feedback = event.target.closest("[data-feedback]");
  if (feedback) return submitFeedback(feedback.dataset.feedback, feedback.dataset.recordId || null, feedback);
  const close = event.target.closest("[data-close-dialog]");
  if (close) return document.getElementById(close.dataset.closeDialog).close();
  const copy = event.target.closest("[data-copy]");
  if (copy) {
    try {
      await navigator.clipboard.writeText(copy.dataset.copy);
      copy.innerHTML = icon("check");
      showToast("Verification command copied. Review it carefully before use.");
      setTimeout(() => { if (document.body.contains(copy)) copy.innerHTML = icon("copy"); }, 1800);
    } catch { showToast("Clipboard access is unavailable. Select the command text to copy it.", true); }
    return;
  }
  const load = event.target.closest("[data-load-scenario]");
  if (load) {
    document.getElementById("guideDialog").close();
    return selectScenario(load.dataset.loadScenario);
  }
});

for (const dialog of document.querySelectorAll("dialog")) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) {
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    }
  });
}

async function initialize() {
  try {
    const [{ scenarios }, stats, feedback] = await Promise.all([
      api("/api/scenarios"),
      api("/api/stats"),
      api("/api/feedback")
    ]);
    state.scenarios = scenarios;
    state.stats = stats;
    state.feedbackEntries = feedback.entries || [];
    for (const entry of state.feedbackEntries) state.completedFeedback.add(`${entry.caseId}:${entry.action}:${entry.recordId || "gap"}`);
    renderScenarios();
    renderActivity();
    selectScenario("CASE-9104");
  } catch (error) {
    loadingState.classList.add("hidden");
    document.getElementById("errorMessage").textContent = `${error.message} Start the service with “npm start” and reload this page.`;
    errorState.classList.remove("hidden");
  }
}

initialize();
