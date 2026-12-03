const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { KnowledgeStore } = require("./src/knowledge-store");
const { runTriage } = require("./src/triage");

const PUBLIC_DIR = path.join(__dirname, "public");
const DEFAULT_FEEDBACK_FILE = path.join(__dirname, "runtime", "feedback.json");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(body);
}

function readJsonBody(request, maxBytes = 100_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      size += Buffer.byteLength(chunk);
      if (size > maxBytes) {
        const error = new Error("Request body exceeds 100 KB");
        error.status = 413;
        reject(error);
        request.destroy();
        return;
      }
      body += chunk;
    });
    request.on("end", () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { const error = new Error("Request body must be valid JSON"); error.status = 400; reject(error); }
    });
    request.on("error", reject);
  });
}

function cleanString(value, maxLength) {
  return String(value ?? "").trim().slice(0, maxLength);
}

function createAppServer(options = {}) {
  const store = options.store || new KnowledgeStore();
  const feedbackFile = options.feedbackFile === undefined ? DEFAULT_FEEDBACK_FILE : options.feedbackFile;
  let feedback = [];
  if (feedbackFile && fs.existsSync(feedbackFile)) {
    try { feedback = JSON.parse(fs.readFileSync(feedbackFile, "utf8")); }
    catch { feedback = []; }
  }

  function saveFeedback() {
    if (!feedbackFile) return;
    fs.mkdirSync(path.dirname(feedbackFile), { recursive: true });
    const temporaryFile = `${feedbackFile}.tmp`;
    fs.writeFileSync(temporaryFile, JSON.stringify(feedback, null, 2));
    fs.renameSync(temporaryFile, feedbackFile);
  }

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    const pathname = url.pathname;
    response.setHeader("X-Frame-Options", "DENY");
    response.setHeader("Referrer-Policy", "no-referrer");

    try {
      if (pathname === "/api/health" && request.method === "GET") {
        return sendJson(response, 200, { status: "ok", sourcesOnline: 4, datasetVersion: store.datasetVersion });
      }
      if (pathname === "/api/scenarios" && request.method === "GET") {
        return sendJson(response, 200, { scenarios: store.scenarios });
      }
      if (pathname === "/api/stats" && request.method === "GET") {
        return sendJson(response, 200, store.getStats());
      }
      if (pathname.startsWith("/api/records/") && request.method === "GET") {
        const id = decodeURIComponent(pathname.slice("/api/records/".length)).toUpperCase();
        if (!/^[A-Z]+-\d+$/.test(id)) return sendJson(response, 400, { error: { message: "Invalid source record ID" } });
        const record = store.getRecord(id);
        return record ? sendJson(response, 200, { record }) : sendJson(response, 404, { error: { message: `Source record ${id} was not found` } });
      }
      if (pathname === "/api/feedback" && request.method === "GET") {
        return sendJson(response, 200, { entries: feedback.slice(-50).reverse() });
      }
      if (pathname === "/api/triage" && request.method === "POST") {
        const input = await readJsonBody(request);
        const statement = cleanString(input.statement, 12_000);
        if (statement.length < 20) return sendJson(response, 400, { error: { code: "STATEMENT_REQUIRED", message: "Enter a customer problem statement of at least 20 characters." } });
        const result = runTriage({ ...input, statement }, store);
        return sendJson(response, 200, result);
      }
      if (pathname === "/api/feedback" && request.method === "POST") {
        const input = await readJsonBody(request);
        const allowedActions = new Set(["helpful", "confirmed-fix", "link-duplicate", "gap-flag"]);
        if (!allowedActions.has(input.action)) return sendJson(response, 400, { error: { message: "Unsupported feedback action" } });
        const caseId = cleanString(input.caseId, 64);
        const recordId = cleanString(input.recordId, 64);
        if (!caseId) return sendJson(response, 400, { error: { message: "A case ID is required for feedback" } });
        if (["helpful", "confirmed-fix", "link-duplicate"].includes(input.action) && !store.getRecord(recordId)) {
          return sendJson(response, 400, { error: { message: "A valid source record is required for this feedback action" } });
        }
        if (input.action === "link-duplicate" && store.getRecord(recordId)?.type !== "activeCase") {
          return sendJson(response, 400, { error: { message: "Duplicates can only be linked to an active case" } });
        }
        const entry = {
          feedbackId: randomUUID(),
          action: input.action,
          caseId,
          recordId: recordId || null,
          note: cleanString(input.note, 1000) || null,
          createdAt: new Date().toISOString(),
          appliedBy: "TSR demo workspace",
          systemMutation: "Feedback log only; CRM and engineering systems unchanged"
        };
        feedback.push(entry);
        saveFeedback();
        return sendJson(response, 201, { entry });
      }
      if (pathname.startsWith("/api/")) return sendJson(response, 404, { error: { message: "API route not found" } });
      if (!["GET", "HEAD"].includes(request.method)) {
        response.writeHead(405, { Allow: "GET, HEAD" });
        return response.end("Method not allowed");
      }

      let decodedPath;
      try { decodedPath = decodeURIComponent(pathname); }
      catch { response.writeHead(400); return response.end("Invalid path"); }
      const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
      const filePath = path.resolve(PUBLIC_DIR, relativePath);
      if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return response.end("Not found");
      }
      const contentType = MIME_TYPES[path.extname(filePath)] || "application/octet-stream";
      const stat = fs.statSync(filePath);
      response.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": stat.size,
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff"
      });
      if (request.method === "HEAD") return response.end();
      return fs.createReadStream(filePath).pipe(response);
    } catch (error) {
      if (!response.headersSent) sendJson(response, error.status || 500, { error: { message: error.status ? error.message : "The triage service could not complete the request" } });
      if (!error.status) console.error(error);
    }
  });
  return { server, store };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || "127.0.0.1";
  const { server } = createAppServer();
  server.listen(port, host, () => {
    console.log(`Precedent Finder running at http://${host}:${port}`);
    console.log("Sources: Support Archive, Live Case Queue, Engineering Tracker, Knowledge Base");
  });
}

module.exports = { createAppServer };
