const { extractSignals } = require("./extractor");
const { rankRecords } = require("./retrieval");

function stronglyAligned(record, threshold = 70) {
  return record && record.score >= threshold && ["match", "compatible"].includes(record.versionMatch.status);
}

function synthesizeBriefing(results, signals) {
  const activePeers = results.activeCases.filter((record) => stronglyAligned(record));
  const primaryBug = results.bugs.find((record) => stronglyAligned(record, 75) && record.resolutionStatus === "engineering-confirmed") || null;
  const primaryPlaybook = results.playbooks.find((record) => stronglyAligned(record, 70) && record.resolutionStatus === "approved") || null;
  const verifiedCase = results.resolvedCases.find((record) => stronglyAligned(record, 75) && record.resolutionStatus === "confirmed-fix") || null;
  const diagnostic = results.playbooks.find((record) => stronglyAligned(record, 45) && record.resolutionStatus === "diagnostic") || null;
  const concurrentAlert = activePeers.length > 0;
  const noConfirmedPrecedent = !primaryBug && !primaryPlaybook && !verifiedCase;

  let headline = "Relevant support precedents found";
  if (concurrentAlert && primaryBug && primaryPlaybook) headline = "Active incident pattern with a known mitigation";
  else if (concurrentAlert && noConfirmedPrecedent) headline = "Concurrent cases found — no confirmed fix yet";
  else if (primaryBug && primaryPlaybook) headline = "Known defect with a verified resolution path";
  else if (noConfirmedPrecedent) headline = "No confirmed precedent for this exact issue";

  const caseDescriptor = `${signals.product}${signals.version ? ` ${signals.version}` : ""} / ${signals.component}`;
  let summary;
  if (concurrentAlert) {
    summary = `${activePeers.length} active peer ${activePeers.length === 1 ? "case matches" : "cases match"} ${caseDescriptor}. Coordinate with the assigned TSRs before repeating the investigation.`;
    if (primaryBug && primaryPlaybook) summary += ` ${primaryBug.id} and ${primaryPlaybook.id} provide a same-version engineering match and approved mitigation; validate the required log evidence first.`;
    else summary += " No same-version confirmed resolution was found. Use only diagnostic guidance and flag the engineering knowledge gap.";
  } else if (primaryBug && primaryPlaybook) {
    summary = `${primaryBug.id} links the reported symptom to an engineering-confirmed failure mode in ${caseDescriptor}. ${primaryPlaybook.id} supplies the approved steps; run its verification command before any configuration change.`;
  } else if (noConfirmedPrecedent) {
    summary = `No same-version confirmed fix matches ${caseDescriptor}. Older or conflicting evidence is demoted and labeled. ${diagnostic ? `${diagnostic.id} can collect evidence without asserting a root cause.` : "Collect source evidence and escalate for engineering review."}`;
  } else {
    summary = `Relevant records were ranked by symptom semantics, exact errors, product/version alignment, and resolution validity for ${caseDescriptor}.`;
  }

  const recommendedSteps = [];
  if (activePeers.length) {
    recommendedSteps.push({
      sourceId: activePeers[0].id,
      action: `Link and coordinate with ${activePeers.map((peer) => `${peer.id} (${peer.owner.name})`).join(", ")} before running a separate investigation.`,
      command: null,
      expected: activePeers[0].linkedBug ? `Shared investigation remains linked to ${activePeers[0].linkedBug}; no bug status is changed by this assistant.` : "One shared investigation with an explicit engineering gap; no duplicate troubleshooting.",
      kind: "coordination"
    });
  }
  const actionSource = primaryPlaybook || (!primaryBug && !verifiedCase ? diagnostic : null);
  if (actionSource) {
    for (const step of actionSource.resolution.steps) {
      recommendedSteps.push({ ...step, sourceId: actionSource.id, kind: actionSource.playbookKind || "guidance" });
    }
  } else if (primaryBug && !primaryPlaybook) {
    for (const step of primaryBug.resolution.steps) recommendedSteps.push({ ...step, sourceId: primaryBug.id, kind: "engineering-guidance" });
  } else if (verifiedCase) {
    for (const step of verifiedCase.resolution.steps) recommendedSteps.push({ ...step, sourceId: verifiedCase.id, kind: "verified-precedent" });
  }

  return {
    headline,
    summary,
    confidence: noConfirmedPrecedent ? "Guarded" : primaryBug && primaryPlaybook ? "High" : "Moderate",
    concurrentAlert,
    activePeerCount: activePeers.length,
    noConfirmedPrecedent,
    knowledgeGapRecommended: noConfirmedPrecedent && (concurrentAlert || Boolean(diagnostic)),
    rootCause: primaryBug ? {
      statement: primaryBug.rootCause,
      citations: [primaryBug.id],
      evidenceRequired: primaryBug.errorSignatures,
      note: "Root cause is shown only because an engineering-confirmed, same-version record exceeds the alignment threshold. Confirm the required signature before applying guidance."
    } : null,
    primaryBugId: primaryBug?.id || null,
    primaryPlaybookId: primaryPlaybook?.id || diagnostic?.id || null,
    primaryPlaybookKind: primaryPlaybook?.playbookKind || diagnostic?.playbookKind || null,
    verifiedCaseId: verifiedCase?.id || null,
    activePeerIds: activePeers.map((record) => record.id),
    recommendedSteps,
    citations: [...new Set([
      ...activePeers.map((record) => record.id),
      ...(primaryBug ? [primaryBug.id] : []),
      ...(actionSource ? [actionSource.id] : []),
      ...(verifiedCase ? [verifiedCase.id] : [])
    ])],
    guardrails: [
      noConfirmedPrecedent ? "No root cause is synthesized without a same-version confirmed source." : "Root-cause text is quoted from an engineering-confirmed source record.",
      results.resolvedCases.some((record) => record.versionMatch.status === "mismatch") || results.bugs.some((record) => record.versionMatch.status === "mismatch")
        ? "Version-mismatched precedents are demoted and must not be used as fixes."
        : "Version alignment was evaluated for every retrieved record.",
      "All guidance requires TSR review; no customer reply, case status, or engineering bug is modified automatically."
    ]
  };
}

function runTriage(input, store) {
  const started = process.hrtime.bigint();
  const signals = extractSignals(input);
  const queryText = `${input.statement || ""} ${signals.recentChanges.join(" ")} ${signals.environment}`;
  const results = rankRecords(signals, queryText, store);
  const briefing = synthesizeBriefing(results, signals);
  const latencyMs = Number(process.hrtime.bigint() - started) / 1e6;
  const allResults = Object.values(results).flat();
  const resultCount = allResults.length;

  return {
    case: {
      caseId: String(input.caseId || "NEW-CASE").trim(),
      customer: String(input.customer || "Unspecified customer").trim(),
      severity: String(input.severity || "3"),
      statement: String(input.statement || "").trim()
    },
    signals,
    results,
    briefing,
    metrics: {
      recordsSearched: store.records.length,
      resultCount,
      retrievalLatencyMs: Math.max(1, Math.round(latencyMs)),
      bySource: Object.fromEntries(Object.entries(results).map(([key, value]) => [key, value.length])),
      datasetVersion: store.datasetVersion,
      groundedCitations: briefing.citations.length
    },
    engine: {
      mode: "deterministic-evidence-bound",
      ranking: "40 semantic + 10 lexical + 10 error + 10 entity + 15 version + 15 validity, with guardrail caps",
      sources: store.getStats().sources,
      modelTraining: "None — no custom foundation model is trained"
    }
  };
}

module.exports = { runTriage, synthesizeBriefing };
