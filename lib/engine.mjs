/**
 * A small Graphon Engine client: JSON over fetch, Engine's error shape,
 * retries on retryable errors with the same Idempotency-Key, and job polling.
 */
import { randomUUID } from "node:crypto";

export class EngineError extends Error {
  constructor(status, body, method, path) {
    const e = body?.error ?? {};
    super(`${method} ${path} → ${status} ${e.code ?? "unknown"}: ${e.message ?? "no message"}${e.request_id ? ` (request_id ${e.request_id})` : ""}`);
    this.status = status;
    this.code = e.code;
    this.retryable = Boolean(e.retryable);
    this.details = e.details;
    this.requestId = e.request_id;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createEngine({ baseUrl, apiKey, log = () => {} }) {
  if (!baseUrl) throw new Error("GRAPHON_ENGINE_URL is not set.");
  if (!apiKey) throw new Error("No Engine key is set.");
  const base = baseUrl.replace(/\/+$/, "");

  async function request(method, path, { body, idempotent = false, query, attempts = 4 } = {}) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v != null) url.searchParams.set(k, String(v));
    const headers = { Authorization: `Bearer ${apiKey}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    // One key per logical request, reused on retry, so a retried write is never applied twice.
    if (idempotent) headers["Idempotency-Key"] = randomUUID();

    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      } catch (err) {
        if (attempt >= attempts) throw err;
        await sleep(1000 * 2 ** (attempt - 1));
        continue;
      }
      if (res.status === 204) return { status: 204, data: null };
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (res.ok) return { status: res.status, data };

      const err = new EngineError(res.status, data, method, path);
      const wait = Number(err.details?.retry_after_seconds ?? res.headers.get("retry-after") ?? 0);
      if ((err.retryable || res.status === 429) && attempt < attempts) {
        log(`  retrying ${method} ${path} (${err.code}) in ${wait || 2 ** attempt}s`);
        await sleep(1000 * (wait || 2 ** attempt));
        continue;
      }
      throw err;
    }
  }

  const col = (ns, c) => `/namespaces/${encodeURIComponent(ns)}/collections/${encodeURIComponent(c)}`;

  async function waitForJob(job, { timeoutMs = 10 * 60_000, label = job.type } = {}) {
    const started = Date.now();
    let current = job;
    while (!["succeeded", "failed", "canceled"].includes(current.status)) {
      if (Date.now() - started > timeoutMs) throw new Error(`Timed out waiting for ${label} job ${current.id} (last status ${current.status}).`);
      await sleep(2000);
      current = (await request("GET", `/jobs/${current.id}`)).data;
    }
    if (current.status !== "succeeded") {
      throw new Error(`${label} job ${current.id} ${current.status}: ${current.error?.code ?? ""} ${current.error?.message ?? ""}`.trim());
    }
    return current;
  }

  return {
    request,
    waitForJob,
    info: () => request("GET", "/info").then((r) => r.data),

    createNamespace: (name, display_name) =>
      request("POST", "/namespaces", { body: { name, display_name, exist_ok: true }, idempotent: true }).then((r) => r.data),

    createCollection: (ns, body) =>
      request("POST", `/namespaces/${encodeURIComponent(ns)}/collections`, { body: { ...body, exist_ok: true }, idempotent: true }).then((r) => r.data),
    getCollection: (ns, c) => request("GET", col(ns, c)).then((r) => r.data),
    /** Returns { collection } on 200 or { job } on 202. */
    updateCollection: (ns, c, body) =>
      request("PATCH", col(ns, c), { body }).then((r) => (r.status === 202 ? { job: r.data } : { collection: r.data })),

    getMetadataFields: (ns, c) => request("GET", `${col(ns, c)}/metadata-fields`).then((r) => r.data),
    /** Returns { fields } on 200 or { job } on 202. */
    updateMetadataFields: (ns, c, fields) =>
      request("PATCH", `${col(ns, c)}/metadata-fields`, { body: { fields } }).then((r) => (r.status === 202 ? { job: r.data } : r.data)),

    batchAccessRules: (ns, c, operations) =>
      request("POST", `${col(ns, c)}/access-rules:batch`, { body: { operations }, idempotent: true }).then((r) => r.data),
    listAccessRules: (ns, c, query) => request("GET", `${col(ns, c)}/access-rules`, { query }).then((r) => r.data),
    checkAccess: (ns, c, paths, principals) =>
      request("POST", `${col(ns, c)}/access-rules:check`, { body: { paths, principals } }).then((r) => r.data.results),

    getFile: (ns, c, path) =>
      request("GET", `${col(ns, c)}/files/${encodeURIComponent(path)}`, { attempts: 1 })
        .then((r) => r.data)
        .catch((err) => (err.status === 404 ? null : Promise.reject(err))),
    addFile: (ns, c, body) => request("POST", `${col(ns, c)}/files`, { body, idempotent: true }).then((r) => r.data),
    queryFiles: (ns, c, body) => request("POST", `${col(ns, c)}/files:query`, { body }).then((r) => r.data),

    search: (ns, c, body) => request("POST", `${col(ns, c)}:search`, { body }).then((r) => r.data),
    answer: (ns, c, body) => request("POST", `${col(ns, c)}:answer`, { body }).then((r) => r.data),
    readSegments: (ns, c, body) => request("POST", `${col(ns, c)}:read-segments`, { body }).then((r) => r.data),
    getFileContent: (ns, c, file) => request("GET", `${col(ns, c)}/files/${encodeURIComponent(file)}/content`).then((r) => r.data),

    createKey: (name, scope) => request("POST", "/keys", { body: { name, scope } }).then((r) => r.data),
  };
}
