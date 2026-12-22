import type { AppError } from "@/lib/types";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: AppError };

/** Calls an app route with JSON and reads its { error } shape when it fails. */
export async function api<T>(url: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? (init?.body === undefined ? "GET" : "POST"),
      headers: init?.body === undefined ? undefined : { "content-type": "application/json" },
      body: init?.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, error: { code: "network_error", message: "Couldn't reach the app. Check your connection and try again." } };
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: AppError }) | null;
  if (res.ok && json) return { ok: true, data: json };
  if (res.status === 401) window.dispatchEvent(new Event("signed-out"));
  return { ok: false, status: res.status, error: json?.error ?? { code: "http_error", message: `The app answered ${res.status}.` } };
}

export function describe(error: AppError): string {
  return error.requestId ? `${error.message} (reference ${error.requestId})` : error.message;
}

/**
 * Opens a file in a new tab. The tab opens during the click, so pop-up blockers
 * allow it, and gets its address once the server has checked access.
 */
export async function openFile(path: string): Promise<string | null> {
  const tab = window.open("about:blank", "_blank");
  const res = await api<{ url: string }>("/api/files/open", { body: { path } });
  if (!res.ok) {
    tab?.close();
    return describe(res.error);
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = res.data.url;
  } else window.location.href = res.data.url;
  return null;
}
