const { CONCEPT_LABELS } = require("./extractor");

const PRIMARY_CONCEPTS = new Set(["batch-stall", "export-stall", "login-loop", "duplicate-delivery", "rate-limit", "ui-blank", "transaction-failure", "query-regression", "dag-skip"]);
const QUALITY_WEIGHTS = {
  "confirmed-fix": 1,
  active: 0.7,
  "engineering-confirmed": 0.95,
  investigating: 0.45,
  approved: 1,
  diagnostic: 0.55,
  unverified: 0.12,
  superseded: 0.08
};

function parseVersion(version) {
  if (!version) return null;
  const clean = String(version).toLowerCase().replace(/^v/, "").replace(/\.x$/, "").trim();
  const parts = clean.split(".").map(Number);
  if (parts.some(Number.isNaN)) return null;
  while (parts.length < 3) parts.push(0);
  return { major: parts[0], minor: parts[1], patch: parts[2], precision: clean.split(".").length, wildcard: /\.x$/i.test(String(version)) };
}

function compareVersion(queryVersion, record) {
  const query = parseVersion(queryVersion);
  if (!query) return { status: "unknown", score: 0.4, label: "Version not supplied", sourceVersions: record.versions };
  if (record.product === "Unspecified") return { status: "unknown", score: 0.4, label: "Version coverage unknown", sourceVersions: record.versions };

  const exact = (record.versions || []).some((version) => {
    const supported = parseVersion(version);
    if (!supported) return false;
    if (supported.wildcard) return supported.major === query.major;
    if (query.precision === 2 || supported.precision === 2) return supported.major === query.major && supported.minor === query.minor;
    return supported.major === query.major && supported.minor === query.minor && supported.patch === query.patch;
  });
  let inRange = false;
  if (record.versionRange) {
    const lower = parseVersion(record.versionRange.from);
    const upper = parseVersion(record.versionRange.to);
    const value = [query.major, query.minor, query.patch];
    const lowerValue = lower ? [lower.major, lower.minor, lower.patch] : null;
    const upperValue = upper ? [upper.major, upper.minor, upper.patch] : null;
    if (query.precision === 2) {
      const lowerPrefix = lower ? [lower.major, lower.minor] : null;
      const upperPrefix = upper ? [upper.major, upper.minor] : null;
      inRange = (!lowerPrefix || value[0] > lowerPrefix[0] || (value[0] === lowerPrefix[0] && value[1] >= lowerPrefix[1]))
        && (!upperPrefix || value[0] < upperPrefix[0] || (value[0] === upperPrefix[0] && value[1] <= upperPrefix[1]));
    } else if (lowerValue && upperValue) {
      const cmp = (a, b) => { for (let i = 0; i < 3; i += 1) { if (a[i] !== b[i]) return a[i] - b[i]; } return 0; };
      inRange = cmp(value, lowerValue) >= 0 && cmp(value, upperValue) <= 0;
    }
  }

  if (exact || inRange) {
    const wildcard = !exact && inRange;
    return {
      status: wildcard ? "compatible" : "match",
      score: wildcard ? 0.9 : 1,
      label: wildcard ? `Applies to ${record.versions.join(", ")}` : `${queryVersion} supported`,
      sourceVersions: record.versions
    };
  }
  return {
    status: "mismatch",
    score: 0,
    label: `Source: ${record.versions.join(", ")} · Case: ${queryVersion}`,
    sourceVersions: record.versions
  };
}

function confidenceFor(score, version, record, primaryHits, isHarmful) {
  if (isHarmful) return "low";
  if (version.status === "mismatch" || record.resolutionStatus === "unverified" || record.resolutionStatus === "superseded") return "low";
  if (record.resolutionStatus === "diagnostic") return "diagnostic";
  if (score >= 76 && primaryHits > 0 && version.status !== "unknown") return "high";
  if (score >= 52) return "medium";
  return "low";
}

function actionFor(record, version, score, isHarmful) {
  if (isHarmful) return `Do not apply any workaround from ${record.id}. Its guidance was validated through v${record.harmfulOnVersionsAbove} only and is flagged as harmful on newer versions.`;
  if (version.status === "mismatch") return `Retain ${record.id} as historical background only. Do not apply its ${record.versions.join("/")} guidance to this case without engineering validation.`;
  if (record.resolutionStatus === "unverified") return "Do not reuse this thread as a fix. No customer or engineering verification is on record.";
  if (record.resolutionStatus === "superseded") return "Do not use this superseded procedure. Follow the currently approved playbook for the target version instead.";
  if (record.resolutionStatus === "diagnostic") return "Collect the evidence below and attach it to the case. This playbook does not establish a root cause or a fix.";
  if (record.type === "activeCase" && score >= 65) return `Coordinate with ${record.owner.name} (${record.owner.team}) and link this case to ${record.id} before starting a parallel investigation.`;
  if (record.type === "playbook") return score >= 70 ? "Validate the prerequisite evidence first, then follow the approved steps with TSR and customer approval." : "Review as related guidance only; validate applicability before taking action.";
  if (record.type === "bug") return score >= 70 ? `Confirm the cited error signature, then use ${record.linkedPlaybook || "the linked engineering guidance"} for mitigation. Engineering status remains ${record.status}.` : "Review as possible engineering context; do not assert this root cause yet.";
  if (record.type === "resolvedCase") return score >= 70 ? "Compare the customer evidence with this verified resolution before reusing any steps." : "Use this historical case as context only and verify all differences.";
  return "Review source evidence before acting.";
}

function rankRecord(record, signals, queryText, store) {
  const recordConcepts = new Set(record.concepts || []);
  const primaryQuery = signals.concepts.filter((concept) => PRIMARY_CONCEPTS.has(concept));
  const primaryHits = primaryQuery.filter((concept) => recordConcepts.has(concept));
  const genericConcepts = signals.concepts.filter((concept) => !PRIMARY_CONCEPTS.has(concept));
  const genericHits = genericConcepts.filter((concept) => recordConcepts.has(concept));
  const expandedHits = signals.expandedConcepts.filter((concept) => recordConcepts.has(concept) && !signals.concepts.includes(concept));

  let semanticRaw = 0;
  if (primaryHits.length) {
    const primaryCoverage = primaryHits.length / Math.max(1, primaryQuery.length);
    semanticRaw = 0.64 * primaryCoverage + Math.min(0.22, genericHits.length * 0.07) + Math.min(0.14, expandedHits.length * 0.05);
  } else {
    semanticRaw = Math.min(0.42, expandedHits.length * 0.12 + genericHits.length * 0.08);
  }
  semanticRaw = Math.min(1, semanticRaw);

  const lexicalRaw = store.lexicalSimilarity(`${queryText} ${signals.component} ${signals.product} ${signals.additionalSignals.join(" ")}`, record.id);
  const exactErrors = signals.errorSignatures.filter((signature) => (record.errorSignatures || []).includes(signature));
  const inferredErrors = (signals.inferredSignatures || []).filter((signature) => (record.errorSignatures || []).includes(signature));
  const errorRaw = exactErrors.length ? 1 : inferredErrors.length ? 0.5 : 0;
  const productMatch = record.product === signals.product;
  const componentMatch = productMatch && (record.component === signals.component || signals.component === "Unspecified");
  const entityRaw = componentMatch ? 1 : productMatch ? 0.35 : 0;
  const version = compareVersion(signals.version, record);
  const qualityRaw = QUALITY_WEIGHTS[record.resolutionStatus] ?? 0.35;

  const parts = {
    semantic: Math.round(semanticRaw * 40),
    lexical: Math.round(lexicalRaw * 10),
    error: Math.round(errorRaw * 10),
    entity: Math.round(entityRaw * 10),
    version: Math.round(version.score * 15),
    validity: Math.round(qualityRaw * 15)
  };
  let rawScore = Object.values(parts).reduce((sum, value) => sum + value, 0);
  const negatedHits = signals.negatedConcepts.filter((concept) => recordConcepts.has(concept)
    || (concept === "http-5xx" && (record.errorSignatures || []).some((signature) => signature.includes("5XX"))));

  const harmfulAbove = record.harmfulOnVersionsAbove ? parseVersion(record.harmfulOnVersionsAbove) : null;
  const queryParsed = parseVersion(signals.version);
  const isHarmful = !!(harmfulAbove && queryParsed && (
    queryParsed.major > harmfulAbove.major ||
    (queryParsed.major === harmfulAbove.major && queryParsed.minor > harmfulAbove.minor)
  ));

  if (!productMatch && signals.product !== "Unspecified") rawScore -= 18;
  if (version.status === "mismatch") rawScore -= 12;
  if (record.resolutionStatus === "unverified") rawScore -= 8;
  if (record.resolutionStatus === "superseded") rawScore -= 12;
  if (isHarmful) rawScore -= 30;
  if (negatedHits.length) rawScore -= negatedHits.length * 18;
  if (record.resolutionStatus === "diagnostic") rawScore = Math.min(rawScore, 58);
  if (version.status === "mismatch") rawScore = Math.min(rawScore, record.resolutionStatus === "superseded" ? 28 : 44);
  if (record.resolutionStatus === "unverified") rawScore = Math.min(rawScore, 38);
  if (isHarmful) rawScore = Math.min(rawScore, 22);
  if (negatedHits.length) rawScore = Math.min(rawScore, 34);
  if (!primaryHits.length && !exactErrors.length) rawScore = Math.min(rawScore, 54);
  const score = Math.max(0, Math.min(99, Math.round(rawScore)));

  if (!primaryHits.length && !exactErrors.length && expandedHits.length < 2 && lexicalRaw < 0.16) return null;
  const minScore = isHarmful ? 12 : 18;
  if (score < minScore || (!productMatch && signals.product !== "Unspecified")) return null;

  const whyMatched = [];
  if (primaryHits.length) whyMatched.push(`${primaryHits.map((concept) => CONCEPT_LABELS[concept] || concept).join(", ")} matches the source symptom concepts.`);
  else if (expandedHits.length) whyMatched.push(`Related diagnostic concepts: ${expandedHits.slice(0, 3).join(", ")}.`);
  if (exactErrors.length) whyMatched.push(`Exact error overlap: ${exactErrors.join(", ")}.`);
  if (!exactErrors.length && inferredErrors.length) whyMatched.push(`Compatible inferred signature: the reported timeout/redirect behavior maps to ${inferredErrors.join(", ")}; confirm it in logs.`);
  if (componentMatch && signals.component !== "Unspecified") whyMatched.push(`Same product component: ${signals.product} / ${signals.component}.`);
  if (version.status === "match" || version.status === "compatible") whyMatched.push(`Version coverage aligns with ${signals.version}.`);
  if (record.resolutionStatus === "confirmed-fix") whyMatched.push(`Resolution verified: ${record.resolution.verifiedBy}.`);
  if (record.resolutionStatus === "engineering-confirmed") whyMatched.push(`Engineering evidence: ${record.resolution.verifiedBy}.`);
  if (record.resolutionStatus === "approved") whyMatched.push(`Approved source: ${record.source.review || record.resolution.verifiedBy}.`);
  if (record.type === "activeCase") whyMatched.push(`${record.openedLabel}; owned by ${record.owner.name} in ${record.owner.team}.`);
  if (record.resolutionStatus === "diagnostic") whyMatched.push("Diagnostic-only source: suitable for evidence collection, not for claiming a fix.");

  const keyDifferences = [];
  if (version.status === "mismatch") keyDifferences.push(`Version mismatch: this record covers ${record.versions.join(", ")}, while the new case is ${signals.version}. Do not transfer its workaround.`);
  if (version.status === "unknown") keyDifferences.push("Version compatibility cannot be established until the TSR supplies the missing version.");
  if (negatedHits.includes("timeout")) keyDifferences.push("Evidence conflict: this record expects timeout-driven behavior, but the customer explicitly reports no timeout.");
  if (negatedHits.includes("http-5xx")) keyDifferences.push("Evidence conflict: the source involves HTTP 5xx behavior that the customer explicitly rules out.");
  if (record.resolutionStatus === "unverified") keyDifferences.push("Unverified thread: the case closed without customer response; no fix was confirmed.");
  if (record.resolutionStatus === "superseded") keyDifferences.push("This procedure is superseded and retained for audit history only.");
  if (record.type === "activeCase" && !version.status.includes("mismatch")) keyDifferences.push("The peer investigation is still open; its root cause and customer-specific resolution are not final.");
  if (record.type === "bug" && /progress|backlog|investigating/i.test(record.status)) keyDifferences.push(`Engineering status is ${record.status}; permanent closure is still pending.`);
  if (record.resolutionStatus === "diagnostic") keyDifferences.push("This source intentionally provides data collection only. It makes no root-cause or resolution claim.");
  if (isHarmful) keyDifferences.push(`⚠ Workaround harmful on newer versions: ${record.harmfulWarning || `The workaround in this record was validated only through v${record.harmfulOnVersionsAbove}; applying it on v${signals.version} may cause data corruption or service degradation.`}`);

  return {
    ...record,
    score,
    confidence: confidenceFor(score, version, record, primaryHits.length, isHarmful),
    versionMatch: version,
    match: {
      semanticConcepts: [...primaryHits, ...genericHits, ...expandedHits],
      exactErrors,
      inferredErrors,
      harmfulWorkaround: isHarmful,
      scoreParts: parts,
      whyMatched,
      keyDifferences,
      recommendedAction: actionFor(record, version, score, isHarmful),
      negatedConflicts: negatedHits
    }
  };
}

function rankRecords(signals, queryText, store, limitPerSource = 3) {
  const ranked = store.records
    .map((record) => rankRecord(record, signals, queryText, store))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const take = (type) => ranked.filter((record) => record.type === type).slice(0, limitPerSource);
  return {
    activeCases: take("activeCase"),
    bugs: take("bug"),
    playbooks: take("playbook"),
    resolvedCases: take("resolvedCase")
  };
}

module.exports = { rankRecords, rankRecord, compareVersion, parseVersion, QUALITY_WEIGHTS };
