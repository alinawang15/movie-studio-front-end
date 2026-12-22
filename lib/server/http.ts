import "server-only";
import { EngineError } from "@/lib/server/engine";
import { MissingSetting } from "@/lib/server/env";
import { currentUser, type CurrentUser } from "@/lib/server/session";
import type { AppError } from "@/lib/types";

export function errorResponse(status: number, error: AppError, headers?: HeadersInit): Response {
  return Response.json({ error }, { status, headers });
}

export const badRequest = (message: string) => errorResponse(400, { code: "bad_request", message });

export async function readBody<T extends object>(request: Request): Promise<Partial<T>> {
  return ((await request.json().catch(() => null)) ?? {}) as Partial<T>;
}

export const str = (v: unknown, max = 32_000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * Runs a route for a signed-in user. Engine and setup errors become messages a
 * non-technical user can act on. Logs only error names and codes, never keys.
 */
export async function withUser(what: string, fn: (user: CurrentUser) => Promise<Response>): Promise<Response> {
  const user = await currentUser().catch(() => null);
  if (!user) return errorResponse(401, { code: "signed_out", message: "Your session ended. Sign in again." });
  try {
    return await fn(user);
  } catch (err) {
    if (err instanceof MissingSetting) {
      console.error(`${what}: ${err.message}`);
      return errorResponse(500, { code: "missing_setting", message: `The app isn't set up yet: ${err.setting} is missing.` });
    }
    if (err instanceof EngineError) {
      console.error(`${what}: Engine ${err.status} ${err.code} (request ${err.requestId ?? "?"})`);
      if (err.code === "collection_not_ready" || err.status === 503) {
        const wait = err.retryAfter ?? 10;
        return errorResponse(503, { code: err.code, message: `The library is still being prepared. Try again in about ${wait} seconds.`, requestId: err.requestId }, { "Retry-After": String(wait) });
      }
      if (err.code === "collection_empty") return errorResponse(409, { code: err.code, message: "There are no files to search yet." });
      if (err.status === 401 || err.status === 403) return errorResponse(500, { code: "engine_key", message: "The app's connection to the search service was refused. Tell the pilot team.", requestId: err.requestId });
      if (err.status === 400) return errorResponse(400, { code: err.code, message: err.message, requestId: err.requestId });
      return errorResponse(502, { code: err.code, message: `The search service couldn't ${what}. Try again.`, requestId: err.requestId });
    }
    if ((err as { cause?: { code?: string } })?.cause?.code === "ECONNREFUSED") {
      return errorResponse(502, { code: "engine_unreachable", message: "The search service isn't reachable. If you're developing locally, start it with npm run dev:mock." });
    }
    console.error(`${what}: ${(err as Error).name}: ${(err as Error).message}`);
    return errorResponse(500, { code: "server_error", message: `Something went wrong while trying to ${what}.` });
  }
}
