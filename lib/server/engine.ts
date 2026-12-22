import "server-only";
import { randomUUID } from "node:crypto";
import { COLLECTION, NAMESPACE } from "@/lib/config.mjs";
import { demoEngine, isDemo } from "@/lib/server/demo";
import { appKey, engineUrl } from "@/lib/server/env";

/** An error answer from Engine, in its { error: { code, message, request_id, retryable } } shape. */
export class EngineError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly retryAfter?: number,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

const collectionPath = `/namespaces/${encodeURIComponent(NAMESPACE)}/collections/${encodeURIComponent(COLLECTION)}`;

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, opts: { idempotent?: boolean } = {}): Promise<T> {
  let status: number;
  let data: { error?: { code?: string; message?: string; request_id?: string; details?: { retry_after_seconds?: number } } } | null;

  if (isDemo()) {
    // Demo mode: the same request, answered by the in-process mock.
    const demo = demoEngine();
    await demo.ready;
    const [s, d] = await demo.mock.call(method, new URL("http://demo.local" + path), body === undefined ? undefined : structuredClone(body));
    // Copies both ways, so neither side can change the other's objects.
    [status, data] = [s, d == null ? null : structuredClone(d)];
  } else {
    const headers: Record<string, string> = { Authorization: `Bearer ${appKey()}`, Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.idempotent) headers["Idempotency-Key"] = randomUUID();
    const res = await fetch(engineUrl() + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    const text = await res.text();
    status = res.status;
    data = text ? JSON.parse(text) : null;
  }

  if (status >= 200 && status < 300) return data as T;
  const e = data?.error ?? {};
  throw new EngineError(status, e.code ?? "unknown", e.message ?? `Engine answered ${status}.`, e.request_id, e.details?.retry_after_seconds);
}

// The shapes below hold only the fields the app reads.
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface EngineSearchResult { path: string; content_type: string; file_id: string; matched_segments: any[] }
export interface EngineSource { ref: string; path: string; file_id: string; cited: boolean; segment: any }
export interface EngineFile { id: string; path: string; status: string; metadata: Record<string, any>; updated_at: string; source: { content_type: string } }
/* eslint-enable @typescript-eslint/no-explicit-any */

export type Filter =
  | { field: string; op: string; value: unknown }
  | { and: Filter[] }
  | { or: Filter[] }
  | { not: Filter };

export const engine = {
  search: (body: { query: string; principals: string[]; mode?: string; filter?: Filter; limit?: number; include?: string[] }) =>
    call<{ results: EngineSearchResult[]; next_cursor: string | null; warnings: { code: string; message: string }[] }>("POST", `${collectionPath}:search`, body),

  answer: (body: {
    query: string;
    principals: string[];
    history?: { role: string; content: string }[];
    instructions?: string;
    paths?: { include?: string[]; exclude?: string[] };
    sources?: "all" | "cited" | "none";
    include?: string[];
    effort?: "low" | "medium" | "high";
  }) => call<{ answer: string; sources: EngineSource[] }>("POST", `${collectionPath}:answer`, body),

  queryFiles: (body: { principals: string[]; filter?: Filter; cursor?: string | null; limit?: number }) =>
    call<{ items: EngineFile[]; next_cursor: string | null }>("POST", `${collectionPath}/files:query`, body),

  getFileContent: (fileOrPath: string) =>
    call<{ url: string; expires_at: string }>("GET", `${collectionPath}/files/${encodeURIComponent(fileOrPath)}/content`),

  /** Starts an upload: Engine answers 201 with a short-lived URL to PUT the bytes to. */
  addUpload: (body: { path: string; contentType: string; bytes: number; metadata: Record<string, unknown> }) =>
    call<{ file: EngineFile; job: { id: string; status: string }; upload: { url: string; expires_at: string } | null }>(
      "POST",
      `${collectionPath}/files`,
      { path: body.path, source: { type: "upload", content_type: body.contentType, bytes: body.bytes }, metadata: body.metadata },
      { idempotent: true },
    ),

  getFile: (fileOrPath: string) =>
    call<EngineFile & { stage?: string | null; error?: { code: string; message: string } | null }>("GET", `${collectionPath}/files/${encodeURIComponent(fileOrPath)}`).catch(
      (err) => (err instanceof EngineError && err.status === 404 ? null : Promise.reject(err)),
    ),

  checkAccess: (paths: string[], principals: string[]) =>
    call<{ results: { path: string; readable: boolean }[] }>("POST", `${collectionPath}/access-rules:check`, { paths, principals }).then((r) => r.results),

  listRules: () =>
    call<{ items: { folder: string | null; file: string | null; readers: string[]; sealed: boolean }[]; next_cursor: string | null }>("GET", `${collectionPath}/access-rules?limit=100`),
};

/** Every file the principals can read, across pages. */
export async function allReadableFiles(principals: string[]): Promise<EngineFile[]> {
  const out: EngineFile[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: EngineFile[]; next_cursor: string | null } = await engine.queryFiles({ principals, cursor, limit: 100 });
    out.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor && out.length < 5000);
  return out;
}
