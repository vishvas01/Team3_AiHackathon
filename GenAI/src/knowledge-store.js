const data = require("../data/knowledge.json");

const STOP_WORDS = new Set("a an and are as at be been before but by can could customer did do does for from had has have how i in into is it its last look looks more much my no not of on or our same since so some than that the their them then there these they this to too under until up use used using very was we were what when where which while with without would yesterday".split(" "));
const TOKEN_EQUIVALENTS = {
  spins: "spin", spinning: "spin", hangs: "stall", hanging: "stall", hung: "stall", stuck: "stall", stalled: "stall", stalls: "stall",
  syncs: "sync", syncing: "sync", synchronization: "sync", synchronisation: "sync", synchronize: "sync",
  timeouts: "timeout", timed: "timeout", updating: "upgrade", updated: "upgrade", updates: "upgrade", upgraded: "upgrade", upgrading: "upgrade",
  nodes: "node", deliveries: "delivery", exports: "export", exported: "export", reports: "report", invoices: "invoice", errors: "error",
  redirects: "redirect", redirected: "redirect", browsers: "browser", workers: "worker", jobs: "job", logs: "log"
};

function flattenText(value) {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(flattenText).join(" ");
  if (typeof value === "object") return Object.values(value).map(flattenText).join(" ");
  return String(value);
}

function tokenize(value) {
  return flattenText(value)
    .toLowerCase()
    .replace(/([a-z])([0-9])/g, "$1 $2")
    .split(/[^a-z0-9]+/)
    .map((token) => TOKEN_EQUIVALENTS[token] || token)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

class KnowledgeStore {
  constructor(dataset = data) {
    this.datasetVersion = dataset.datasetVersion;
    this.asOf = dataset.asOf;
    this.scenarios = dataset.scenarios;
    this.records = dataset.records.map((record) => ({
      ...record,
      source: { ...record.source, url: `/api/records/${record.id}` }
    }));
    this.recordMap = new Map(this.records.map((record) => [record.id, record]));
    this.documentFrequency = new Map();
    this.vectors = new Map();
    this.buildIndex();
  }

  buildIndex() {
    for (const record of this.records) {
      const text = flattenText({
        title: record.title,
        summary: record.summary,
        product: record.product,
        component: record.component,
        versions: record.versions,
        status: record.status,
        symptoms: record.symptoms,
        concepts: record.concepts,
        errors: record.errorSignatures,
        rootCause: record.rootCause,
        resolution: record.resolution?.summary
      });
      const frequencies = new Map();
      for (const token of tokenize(text)) frequencies.set(token, (frequencies.get(token) || 0) + 1);
      for (const token of frequencies.keys()) this.documentFrequency.set(token, (this.documentFrequency.get(token) || 0) + 1);
      this.vectors.set(record.id, frequencies);
    }
  }

  idf(token) {
    const count = this.documentFrequency.get(token) || 0;
    return Math.log((this.records.length + 1) / (count + 1)) + 1;
  }

  lexicalSimilarity(queryText, recordId) {
    const queryTokens = tokenize(queryText);
    if (!queryTokens.length) return 0;
    const queryFrequency = new Map();
    for (const token of queryTokens) queryFrequency.set(token, (queryFrequency.get(token) || 0) + 1);
    const document = this.vectors.get(recordId);
    const norm = (frequencies) => Math.sqrt([...frequencies.entries()].reduce((sum, [token, frequency]) => {
      const weight = frequency * this.idf(token);
      return sum + weight * weight;
    }, 0));
    const queryNorm = norm(queryFrequency);
    const documentNorm = norm(document);
    if (!queryNorm || !documentNorm) return 0;
    let dot = 0;
    for (const [token, frequency] of queryFrequency) {
      if (document.has(token)) dot += frequency * document.get(token) * this.idf(token) ** 2;
    }
    return Math.min(1, dot / (queryNorm * documentNorm));
  }

  getRecord(id) {
    return this.recordMap.get(id) || null;
  }

  getScenario(caseId) {
    return this.scenarios.find((scenario) => scenario.caseId === caseId) || null;
  }

  byType(type) {
    return this.records.filter((record) => record.type === type);
  }

  getStats() {
    const counts = Object.fromEntries(["activeCase", "resolvedCase", "bug", "playbook"].map((type) => [type, this.byType(type).length]));
    return {
      datasetVersion: this.datasetVersion,
      asOf: this.asOf,
      totalRecords: this.records.length,
      counts,
      sources: [...new Set(this.records.map((record) => record.source.system))],
      components: [...new Set(this.records.map((record) => record.component))].sort(),
      products: [...new Set(this.records.map((record) => record.product))].sort()
    };
  }
}

module.exports = { KnowledgeStore, tokenize, flattenText };
