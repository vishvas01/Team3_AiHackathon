const PRODUCT_PATTERNS = {
  Gateway: /\bgateway\b|\bbatch\s+sync|\bwebhooks?\b/i,
  Reporting: /\breporting\b|\binvoice\s+reports?\b|\breport\s+exports?\b/i,
  Identity: /\bidentity\b|\bsso\b|\bsign[- ]?in\b|\blogin\b|\bsaml\b/i,
  "API Platform": /\bapi\s+platform\b|\btenant\s+quota\b|\brate\s+limit/i,
  Analytics: /\banalytics\b|\bdashboard\b|\bcharts?\b|\bvisuali[sz]ation\b/i,
  "Payment Processing": /\bpayment\b|\btransaction\b|\bcheckout\b|\bpayment\s+processing\b/i,
  "Database Connector": /\bdatabase\s+connector\b|\bdb\s+connector\b|\bquery\s+plan\b|\bslow\s+quer/i,
  "Data Pipeline": /\bdata\s+pipeline\b|\bdag\b|\bworkflow\s+dag\b|\btask\s+executor\b/i
};

const CONCEPT_LABELS = {
  "batch-stall": "Batch synchronization stalls",
  "export-stall": "Exports stall or fail",
  "login-loop": "Repeated SSO redirects",
  "duplicate-delivery": "Duplicate webhook deliveries",
  "rate-limit": "API rate limiting",
  "ui-blank": "UI blanks or charts disappear",
  "transaction-failure": "Silent transaction failures",
  "query-regression": "Query performance regression",
  "dag-skip": "DAG tasks silently skipped",
  timeout: "Timeout signature",
  "resource-normal": "Normal CPU / memory",
  "resource-high": "High CPU or memory",
  "browser-edge": "Microsoft Edge affected",
  "firefox-control": "Firefox control succeeds",
  "recent-patch": "Recent upgrade or patch",
  "peak-hours": "Issue during peak usage"
};

const CONCEPT_EXPANSIONS = {
  "batch-stall": ["async-batch", "connection-pool-exhaustion", "batch-worker-sync-checkpoint"],
  "export-stall": ["csv-export", "thread-pool-starvation", "async-export-serialization"],
  "login-loop": ["sso-redirect", "auth-state", "browser-session-state"],
  "duplicate-delivery": ["webhook-delivery", "idempotency", "delivery-tracing", "retry-state-machine"],
  "rate-limit": ["tenant-quota", "bounded-retry"],
  "ui-blank": ["memory-leak", "websocket-reconnect", "renderer-crash", "dom-eviction"],
  "transaction-failure": ["payment-processor", "silent-failure", "transaction-state-machine"],
  "query-regression": ["query-plan", "optimizer-regression", "index-hint", "hash-join"],
  "dag-skip": ["task-executor", "orchestrator-fault", "dag-state-corruption"],
  "browser-edge": ["chromium-browser"],
  "recent-patch": ["regression-after-change"],
  "resource-normal": ["non-resource-exhaustion"],
  "resource-high": ["cpu-spike", "memory-pressure"]
};

function has(text, pattern) {
  return pattern.test(text);
}

function detectComponent(text, product) {
  if (/\bwebhooks?\b|\bdeliver(?:y|ies)\b/i.test(text) && /twice|duplicate|webhook|delivery/i.test(text)) return "Webhook Delivery";
  if (/\bbatch\b|\bsync(?:s|ing|hronization)?\b/i.test(text) && product === "Gateway") return "Async Batch Worker";
  if (/\bexports?\b|\bcsv\b|\binvoice\s+reports?\b/i.test(text) && product === "Reporting") return "CSV Export";
  if (/\blogin\b|\bsign[- ]?in\b|\bsso\b|\bredirects?\b/i.test(text) && product === "Identity") return "SSO Authentication";
  if (/\brate\s+limit|\bhttp\s*429\b/i.test(text)) return "Rate Limiter";
  if (/\bdashboard\b|\bcharts?\b|\bvisuali[sz]ation\b|\bblank\b/i.test(text) && product === "Analytics") return "Dashboard Renderer";
  if (/\btransaction\b|\bpayment\b|\bcheckout\b/i.test(text) && product === "Payment Processing") return "Transaction Handler";
  if (/\bquer(?:y|ies)\b|\bslow\b|\bquery\s+plan\b/i.test(text) && product === "Database Connector") return "Query Engine";
  if (/\bdag\b|\btask\b|\bexecut/i.test(text) && product === "Data Pipeline") return "DAG Executor";
  return "Unspecified";
}

function extractVersion(text, explicitVersion) {
  if (explicitVersion && explicitVersion.trim()) return explicitVersion.trim().replace(/^v/i, "");
  const match = text.match(/\b(?:v(?:ersion)?\s*)?(\d+\.\d+(?:\.\d+)?)\b/i);
  return match ? match[1] : null;
}

function extractRecentChange(text) {
  const changeType = /upgrad|updat|patch|deploy|migrat|moving\s+to/i;
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const prefix = sentence.match(/^(?:since|after)\b[^,;]+/i);
    if (prefix && changeType.test(prefix[0])) return prefix[0].trim();
  }
  const shortChange = text.match(/\b(upgrad\w*|updat\w*|patch\w*|deploy\w*|migrat\w+)\s+(?:[\w.]+\s+){0,5}(?:last\s+night|yesterday|today|this\s+morning)/i);
  return shortChange ? shortChange[0].trim() : null;
}

function extractSignals(input) {
  const statement = String(input.statement || "").trim();
  const text = statement.toLowerCase();
  const explicitProduct = input.product && input.product !== "auto" ? input.product : null;
  const product = explicitProduct || Object.keys(PRODUCT_PATTERNS).find((name) => PRODUCT_PATTERNS[name].test(statement)) || "Unspecified";
  const version = extractVersion(statement, input.version);
  const component = input.component && input.component.trim() ? input.component.trim() : detectComponent(statement, product);

  const concepts = [];
  const addConcept = (concept) => { if (!concepts.includes(concept)) concepts.push(concept); };

  const failureWords = /stall|stuck|hang|spin|paus|timeout|timed out|fail|not complete|doesn.t complete|80\s*%/i;
  if (has(text, /\bbatch\b|\bsync(?:s|ing|hronization)?\b/i) && has(text, failureWords)) addConcept("batch-stall");
  if (has(text, /\bexports?\b|\bdownloads?\b|\binvoice\s+reports?\b/i) && has(text, failureWords)) addConcept("export-stall");
  if (has(text, /\blogin\b|\bsign[- ]?in\b|\bsso\b|\bportal\b/i) && has(text, /redirect|loop|back and forth/i)) addConcept("login-loop");
  if (has(text, /\bwebhooks?\b|\bdeliver(?:y|ies)\b/i) && has(text, /twice|duplicate|duplicated|show up two/i)) addConcept("duplicate-delivery");
  if (has(text, /\bhttp\s*429\b|\brate\s+limit|\btenant\s+quota\b/i)) addConcept("rate-limit");
  if (has(text, /\bdashboard\b|\bcharts?\b/i) && has(text, /blank|disappear|gone|los(?:ing|es)\s+charts?|goes?\s+blank/i)) addConcept("ui-blank");
  if (has(text, /\btransaction\b|\bpayment\b/i) && has(text, /fail(?:ing|ure|ed)?|silent(?:ly)?|no\s+error|not\s+complet/i)) addConcept("transaction-failure");
  if (has(text, /\bquer(?:y|ies)\b/i) && has(text, /slow|regress|took\s+longer|second|QUERY_PLAN/i)) addConcept("query-regression");
  if (has(text, /\bdag\b|\btask/i) && has(text, /skip|stop|random|silently|40\s*%/i)) addConcept("dag-skip");

  const negatedTimeout = /\b(?:no|without)\s+(?:\w+\s+){0,2}timeouts?\b|\btimeouts?\s+(?:errors?\s+)?(?:absent|not present)/i.test(statement);
  const negated5xx = /\b(?:no|without)\s+(?:\w+\s+){0,2}(?:500|5xx)\s+errors?\b/i.test(statement);
  const negatedConcepts = [];
  if (negatedTimeout) negatedConcepts.push("timeout");
  if (negated5xx) negatedConcepts.push("http-5xx");
  if (/\btimeout\b|\btimed out\b/i.test(text) && !negatedTimeout) addConcept("timeout");
  if (/\bcpu\b|\bmemory\b|\bservers?\b/i.test(text) && /normal|fine|not busy|healthy|below/i.test(text)) addConcept("resource-normal");
  if (/\bcpu\b|\bmemory\b|\bram\b/i.test(text) && /high|abnormal|spike|elevated|exceed/i.test(text)) addConcept("resource-high");
  if (/\bpeak\s+hours?\b|\bpeak\s+load\b|\bduring\s+peak\b/i.test(text)) addConcept("peak-hours");
  if (/\bedge\b/i.test(statement)) addConcept("browser-edge");
  if (/\bfirefox\b/i.test(statement) && /work|success|unaffected|control/i.test(statement)) addConcept("firefox-control");
  if (/\bupgrad|\bupdat|\bpatch|\bdeploy|\bmigrat/i.test(statement)) addConcept("recent-patch");

  const errorSignatures = [...new Set(statement.match(/\b[A-Z][A-Z0-9]+(?:_[A-Z0-9]+)+\b/g) || [])];
  const inferredSignatures = [];
  const inferSignature = (signature) => { if (!errorSignatures.includes(signature) && !inferredSignatures.includes(signature)) inferredSignatures.push(signature); };
  if (concepts.includes("batch-stall") && concepts.includes("timeout")) inferSignature("BATCH_TIMEOUT");
  if (concepts.includes("export-stall") && concepts.includes("timeout")) inferSignature("EXPORT_TIMEOUT");
  if (/too many redirects/i.test(statement)) inferSignature("TOO_MANY_REDIRECTS");

  const recentChange = extractRecentChange(statement);
  const resourceState = concepts.includes("resource-normal") ? "Customer reports normal host resources" : "Not reported";
  const environment = String(input.environment || "").trim();
  const additionalSignals = Array.isArray(input.additionalSignals)
    ? input.additionalSignals.map((value) => String(value).trim()).filter(Boolean).slice(0, 12)
    : [];

  const expandedConcepts = [...new Set(concepts.flatMap((concept) => [concept, ...(CONCEPT_EXPANSIONS[concept] || [])]))];
  const symptomLabels = concepts.filter((concept) => CONCEPT_LABELS[concept]).map((concept) => CONCEPT_LABELS[concept]);

  return {
    product,
    version,
    component,
    environment,
    concepts,
    expandedConcepts,
    conceptLabels: Object.fromEntries(concepts.map((concept) => [concept, CONCEPT_LABELS[concept] || concept])),
    symptomLabels,
    errorSignatures,
    inferredSignatures,
    recentChange,
    recentChanges: recentChange ? [recentChange] : [],
    resourceState,
    negatedConcepts,
    additionalSignals,
    extractionNotes: [
      statement ? "Symptoms and environment extracted from the customer statement" : "No statement supplied",
      input.version ? "Version supplied by TSR metadata" : version ? "Version detected in customer statement" : "Version not detected — TSR confirmation recommended"
    ]
  };
}

module.exports = { extractSignals, CONCEPT_LABELS, CONCEPT_EXPANSIONS };
