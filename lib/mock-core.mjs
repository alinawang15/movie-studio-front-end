/**
 * The mock Graphon Engine's logic, shared by the standalone server
 * (scripts/mock-engine.mjs) and the app's demo mode (lib/server/demo.ts).
 *
 * It implements the routes this pilot uses, enforces access rules with the
 * same model as lib/access.mjs, and finishes jobs at once. Search is a plain
 * substring match, not Engine's ranking. It shows the app is wired correctly;
 * it proves nothing about the real Engine.
 *
 * Indexing of an upload "finishes" at a timestamp checked on each request,
 * not with a timer, because a serverless function may be paused between
 * requests.
 */
import { randomUUID } from "node:crypto";
import { canRead, governingRule } from "./access.mjs";

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const now = () => new Date().toISOString();
export const mockId = (p) => `${p}_${randomUUID().replace(/-/g, "").slice(0, 12)}`;
const id = mockId;

/** How long a pretend indexing run takes, so the app's status display has something to show. */
const INDEXING_MS = 3000;

/**
 * @param {{ upload: (fileId: string, secret: string) => string, download: (fileId: string) => string }} urls
 *   How to address uploads and downloads: real HTTP URLs for the standalone
 *   server, internal ones for demo mode.
 */
export function createMockEngine(urls) {
  const db = { namespaces: new Map(), collections: new Map(), jobs: new Map(), keys: [] };
  /** Pending upload URLs: file id → { secret, expires, collection }. */
  const uploads = new Map();

  function job(type, extra = {}) {
    const j = { id: id("job"), type, status: "succeeded", error: null, created_at: now(), updated_at: now(), ...extra };
    db.jobs.set(j.id, j);
    return j;
  }

  function collectionView(c) {
    const files = [...c.files.values()];
    return {
      id: c.id, namespace: c.namespace, name: c.name, display_name: c.display_name,
      status: files.length ? "ready" : "empty", processing: { keyword: true, semantic: true, graph: true },
      access_control: c.access_control, index_generation: null, index_mode: "immediate",
      file_counts: { pending: 0, indexing: 0, ready: files.length, failed: 0 },
      created_at: c.created_at, updated_at: c.updated_at,
    };
  }

  function fileView(c, f) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { text, raw, jobId, ...rest } = f;
    const rule = c.access_control === "enforced" ? governingRule(c.rules, f.path) : null;
    return { ...rest, governing_rule: rule ? { id: rule.id, folder: rule.folder ?? null, file: rule.file ?? null } : null };
  }

  /** The principals check every retrieval route makes. Returns a "can read path" function. */
  function reader(c, principals) {
    if (c.access_control === "enforced") {
      if (!Array.isArray(principals)) throw new HttpError(400, "invalid_request", "principals is required on an enforced collection.");
      return (path) => canRead(c.rules, path, principals);
    }
    if (principals != null) throw new HttpError(400, "invalid_request", "principals is not accepted when access control is off.");
    return () => true;
  }

  function matches(text, query) {
    const t = text.toLowerCase(), q = query.toLowerCase();
    if (t.includes(q)) return true;
    const words = q.split(/\W+/).filter((w) => w.length > 2);
    return words.length > 0 && words.every((w) => t.includes(w));
  }

  /** The line (plus its neighbours) that holds the most query words. */
  function bestPassage(text, query) {
    const words = query.toLowerCase().split(/[^a-z0-9&]+/).filter((w) => w.length > 2);
    const lines = text.split("\n");
    let best = 0, bestScore = -1;
    lines.forEach((l, i) => {
      const score = words.filter((w) => l.toLowerCase().includes(w)).length;
      if (score > bestScore && l.trim()) (best = i), (bestScore = score);
    });
    const from = Math.max(0, best - 1), to = Math.min(lines.length, best + 2);
    const start = lines.slice(0, from).join("\n").length + (from ? 1 : 0);
    const end = start + lines.slice(from, to).join("\n").length;
    return { start, end };
  }

  /** Engine's paths option: entries ending in "/" or "*" are prefixes; exclude wins. */
  function inPaths(path, paths) {
    if (!paths) return true;
    const hit = (list) => list?.some((e) => (e.endsWith("/") || e.endsWith("*") ? path.startsWith(e.replace(/\*$/, "")) : path === e));
    if (hit(paths.exclude)) return false;
    return paths.include ? hit(paths.include) : true;
  }

  /** A small subset of Engine's filter grammar: and/or/not, eq/neq/prefix/in on path and metadata.<key>. */
  function passes(f, clause) {
    if (!clause) return true;
    if (clause.and) return clause.and.every((c) => passes(f, c));
    if (clause.or) return clause.or.some((c) => passes(f, c));
    if (clause.not) return !passes(f, clause.not);
    const raw = clause.field === "path" ? f.path : clause.field.startsWith("metadata.") ? f.metadata[clause.field.slice(9)] : undefined;
    const values = Array.isArray(raw) ? raw : [raw];
    switch (clause.op) {
      case "eq": return values.includes(clause.value);
      case "neq": return !values.includes(clause.value);
      case "prefix": return values.some((v) => typeof v === "string" && v.startsWith(clause.value));
      case "in": return values.some((v) => clause.value.includes(v));
      default: throw new HttpError(400, "invalid_filter", `The mock doesn't support op ${clause.op}.`);
    }
  }

  function search(c, body) {
    if (!body.query?.trim()) throw new HttpError(400, "invalid_request", "query is required.");
    const can = reader(c, body.principals);
    const hits = [...c.files.values()]
      .filter((f) => f.status === "ready" && can(f.path) && inPaths(f.path, body.paths) && passes(f, body.filter) && matches(f.text, body.query))
      .slice(0, body.limit ?? 10);
    return hits.map((f, i) => {
      const { start, end } = bestPassage(f.text, body.query);
      const seg = { type: "text", file_id: f.id, start_char: start, end_char: end, highlight: f.text.slice(start, end) };
      return { file_id: f.id, path: f.path, content_type: f.source.content_type, rank: i + 1, score: 1 / (i + 1), total_matched_segments: 1, matched_segments: [seg], spans: [] };
    });
  }

  async function handle(method, url, body) {
    settle();
    const p = url.pathname;
    if (method === "GET" && p === "/info") {
      return [200, { name: "mock-engine", api_version: "1", build: { commit: null }, auth: { required: true }, storage: { primary: "graphon", schemes: ["graphon"] }, search: { modes: ["hybrid", "keyword"], efforts: ["low"] }, answer: { efforts: ["low", "medium"] }, events: { webhooks: 0, types: [] }, features: ["paths"], metadata_max_bytes: 1048576 }];
    }
    if (method === "POST" && p === "/namespaces") {
      const existing = db.namespaces.get(body.name);
      if (existing) return [body.exist_ok ? 200 : 409, existing];
      const ns = { id: id("ns"), name: body.name, display_name: body.display_name ?? null, usage: {}, created_at: now(), updated_at: now() };
      db.namespaces.set(body.name, ns);
      return [201, ns];
    }
    if (method === "POST" && p === "/keys") {
      const k = { id: id("key"), name: body.name, prefix: "gek_", scope: body.scope, created_at: now() };
      db.keys.push(k);
      return [201, { ...k, secret: `gek_mock.${randomUUID()}` }];
    }
    let m = p.match(/^\/jobs\/([^/]+)$/);
    if (m && method === "GET") return db.jobs.has(m[1]) ? [200, db.jobs.get(m[1])] : [404, null];

    m = p.match(/^\/namespaces\/([^/]+)\/collections$/);
    if (m && method === "POST") {
      if (!db.namespaces.has(m[1])) throw new HttpError(404, "not_found", "Namespace not found.");
      const key = `${m[1]}/${body.name}`;
      if (db.collections.has(key)) return [body.exist_ok ? 200 : 409, collectionView(db.collections.get(key))];
      const c = { id: id("col"), namespace: m[1], name: body.name, display_name: body.display_name ?? null, access_control: body.access_control ?? "off", fields: {}, rules: [], files: new Map(), created_at: now(), updated_at: now() };
      if (c.access_control === "enforced") c.rules.push({ id: id("acr"), folder: "/", readers: [], sealed: false, created_at: now(), updated_at: now() });
      db.collections.set(key, c);
      return [201, collectionView(c)];
    }

    m = p.match(/^\/namespaces\/([^/]+)\/collections\/([^/:]+)(.*)$/);
    if (!m) throw new HttpError(404, "not_found", `No route ${method} ${p}`);
    const c = db.collections.get(`${m[1]}/${m[2]}`);
    if (!c) throw new HttpError(404, "not_found", "Collection not found.");
    const rest = m[3];

    if (rest === "" && method === "GET") return [200, collectionView(c)];
    if (rest === "" && method === "PATCH") {
      if (body.access_control === "enforced" && c.access_control !== "enforced") {
        c.access_control = "enforced";
        if (!c.rules.some((r) => r.folder === "/")) c.rules.push({ id: id("acr"), folder: "/", readers: [], sealed: false, created_at: now(), updated_at: now() });
        return [202, job("apply_access_rule", { namespace: c.namespace, collection: c.name })];
      }
      if (body.access_control) c.access_control = body.access_control;
      return [200, collectionView(c)];
    }
    if (rest === "/metadata-fields" && method === "GET") return [200, { fields: c.fields }];
    if (rest === "/metadata-fields" && method === "PATCH") {
      for (const [k, v] of Object.entries(body.fields)) v === null ? delete c.fields[k] : (c.fields[k] = { type: v.type, status: "ready", invalid_values: 0 });
      return [202, job("reindex_metadata")];
    }
    if (rest === ":access-rules:batch" || rest === "/access-rules:batch") {
      if (c.access_control !== "enforced") throw new HttpError(409, "invalid_request", "Access rules need an enforced collection.");
      for (const op of body.operations) {
        const target = op.folder ? { folder: op.folder } : { file: op.file };
        const i = c.rules.findIndex((r) => (op.folder ? r.folder === op.folder : r.file === op.file));
        if (op.op === "delete") i >= 0 && c.rules.splice(i, 1);
        else if (i >= 0) Object.assign(c.rules[i], { readers: op.readers ?? c.rules[i].readers, sealed: op.sealed ?? c.rules[i].sealed, updated_at: now() });
        else c.rules.push({ id: id("acr"), ...target, readers: op.readers ?? [], sealed: op.sealed ?? false, created_at: now(), updated_at: now() });
      }
      return [202, { rules: c.rules, job: job("apply_access_rule") }];
    }
    if (rest === "/access-rules:check" && method === "POST") {
      return [200, { results: body.paths.map((path) => ({ path, readable: canRead(c.rules, path, body.principals) })) }];
    }
    if (rest === "/access-rules" && method === "GET") return [200, { items: c.rules, next_cursor: null }];
    if (rest === "/files" && method === "POST") {
      if (!body.path?.startsWith("/") || body.path.endsWith("/")) throw new HttpError(400, "invalid_request", "Bad path.");
      const type = body.source?.type;
      if (type !== "inline" && type !== "upload") throw new HttpError(400, "invalid_request", "The mock accepts inline and upload sources only.");
      if (!body.source.content_type) throw new HttpError(400, "invalid_request", "source.content_type is required.");
      const f = {
        id: id("fil"), path: body.path, status: type === "inline" ? "ready" : "pending", stage: type === "inline" ? null : "queued",
        source: { type, content_type: body.source.content_type, bytes: type === "inline" ? Buffer.byteLength(body.source.text) : body.source.bytes ?? null, checksum: null, uri: null },
        metadata: body.metadata ?? {}, text: type === "inline" ? body.source.text : "", created_at: now(), updated_at: now(),
      };
      c.files.set(f.path, f); // a repeated path replaces the file, as in Engine
      if (type === "inline") return [202, { file: fileView(c, f), job: job("index_file", { file_id: f.id }), upload: null }];
      const secret = randomUUID();
      uploads.set(f.id, { secret, expires: Date.now() + 15 * 60_000, collection: c });
      const indexJob = job("index_file", { file_id: f.id, status: "queued" });
      f.jobId = indexJob.id;
      return [201, { file: fileView(c, f), job: indexJob, upload: { url: urls.upload(f.id, secret), expires_at: new Date(Date.now() + 15 * 60_000).toISOString() } }];
    }
    if (rest === "/files:query" && method === "POST") {
      const can = reader(c, body.principals);
      return [200, { items: [...c.files.values()].filter((f) => f.status === "ready" && can(f.path)).map((f) => fileView(c, f)), next_cursor: null }];
    }
    m = rest.match(/^\/files\/([^/]+)(\/content)?$/);
    if (m && method === "GET") {
      const key = decodeURIComponent(m[1]);
      const f = c.files.get(key) ?? [...c.files.values()].find((x) => x.id === key);
      if (!f) throw new HttpError(404, "not_found", "File not found.");
      // Like the docs say of Engine: content is gated by key scope, not by readers.
      return m[2] ? [200, { url: urls.download(f.id), expires_at: new Date(Date.now() + 5 * 60_000).toISOString() }] : [200, fileView(c, f)];
    }
    if (rest === ":search" && method === "POST") {
      return [200, { request_id: id("req"), index_generation: null, execution: { mode: body.mode ?? "hybrid", interpretation: "literal" }, results: search(c, body), timing_ms: { retrieval: 1, total: 1 }, warnings: [], next_cursor: null }];
    }
    if (rest === ":answer" && method === "POST") {
      // Any distinctive word counts, so a multi-part question still finds sources.
      const STOP = new Set(["what", "which", "when", "where", "does", "that", "this", "with", "from", "have", "were", "about", "check", "against", "canon", "happened", "really"]);
      const words = [...new Set(body.query.split(/[^A-Za-z&]+/).filter((w) => w.length > 3 && !STOP.has(w.toLowerCase())))];
      const hits = words.flatMap((w) => search(c, { ...body, query: w, limit: 5 }));
      const unique = [...new Map(hits.map((h) => [h.path, h])).values()].slice(0, 8);
      const sources = unique.map((h, i) => ({ ref: `SRC:${String(i + 1).padStart(4, "0")}`, segment: h.matched_segments[0], file_id: h.file_id, path: h.path, content_type: h.content_type, score: h.score, cited: true }));
      const answer = sources.length
        ? `(Mock answer. The real Engine writes this with a model; the mock only quotes the passages it found.)\n\n` +
          sources.map((s) => `• ${s.segment.highlight.replace(/\s+/g, " ").trim()} [[${s.ref}]]`).join("\n")
        : "I could not find that in the files you can read.";
      return [200, { request_id: id("req"), answer, effort: body.effort ?? "medium", sources, image_description: null, usage: { credits: 0 } }];
    }
    if (rest === ":read-segments" && method === "POST") {
      const can = reader(c, body.principals);
      const results = body.segments.map((s) => {
        const f = [...c.files.values()].find((x) => x.id === s.file_id);
        if (!f || !can(f.path)) return { type: s.type, file_id: s.file_id, text: null, error: { code: "not_found", message: "Segment not found." } };
        return { type: s.type, file_id: s.file_id, text: f.text.slice(s.start_char ?? 0, s.end_char ?? f.text.length), error: null };
      });
      return [200, { request_id: id("req"), results, next: null }];
    }
    throw new HttpError(404, "not_found", `No route ${method} ${p}`);
  }

  /** Finishes any pretend indexing whose time has come. */
  function settle() {
    const t = Date.now();
    for (const c of db.collections.values())
      for (const f of c.files.values())
        if (f.status === "indexing" && f.readyAt <= t) {
          Object.assign(f, { status: "ready", stage: null, updated_at: now() });
          const j = db.jobs.get(f.jobId);
          if (j) Object.assign(j, { status: "succeeded", updated_at: now() });
        }
  }

  const allFiles = () => [...db.collections.values()].flatMap((c) => [...c.files.values()]);

  /** The PUT to an upload URL. Returns an HTTP status. */
  function receiveUpload(fileId, sig, bytes) {
    const pending = uploads.get(fileId);
    if (!pending || pending.secret !== sig || Date.now() > pending.expires) return 403;
    const f = [...pending.collection.files.values()].find((x) => x.id === fileId);
    if (!f) return 404;
    uploads.delete(fileId);
    f.raw = bytes;
    f.source.bytes = bytes.length;
    // Only text is readable by the mock; other files are findable by their name.
    f.text = f.source.content_type.startsWith("text/")
      ? bytes.toString("utf8")
      : `${f.metadata.original_name ?? f.path} (${f.source.content_type}, ${bytes.length} bytes; the mock can't read inside this file)`;
    f.status = "indexing";
    f.stage = "processing";
    f.readyAt = Date.now() + INDEXING_MS;
    const j = db.jobs.get(f.jobId);
    if (j) Object.assign(j, { status: "running", updated_at: now() });
    return 200;
  }

  /** The bytes behind a download URL, or null. */
  function fileBytes(fileId) {
    const f = allFiles().find((x) => x.id === fileId);
    if (!f) return null;
    return f.raw
      ? { body: f.raw, contentType: f.source.content_type, name: f.metadata.original_name ?? f.path.split("/").pop() }
      : { body: Buffer.from(f.text, "utf8"), contentType: "text/plain; charset=utf-8", name: f.path.split("/").pop() };
  }

  /** Calls a route and returns [status, body], with Engine's error shape on failure. */
  async function call(method, url, body) {
    try {
      const [status, data] = await handle(method, url, body);
      if (status === 404 && data == null) throw new HttpError(404, "not_found", "Not found.");
      return [status, data];
    } catch (err) {
      return [err.status ?? 500, { error: { code: err.code ?? "internal_error", message: err.message, request_id: id("req"), retryable: false, details: {} } }];
    }
  }

  return { call, receiveUpload, fileBytes };
}
