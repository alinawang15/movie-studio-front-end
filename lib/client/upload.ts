import { api, describe } from "@/lib/client/api";
import type { Visibility } from "@/lib/types";

export type UploadState =
  | { phase: "starting" }
  | { phase: "sending"; percent: number }
  | { phase: "indexing"; stage: string | null }
  | { phase: "ready"; path: string }
  | { phase: "failed"; message: string };

const STAGES: Record<string, string> = {
  queued: "Waiting in line",
  checking_source: "Checking the file",
  queued_for_processing: "Waiting to be read",
  processing: "Reading the file",
  building_index: "Making it searchable",
};
export const stageLabel = (stage: string | null) => (stage && STAGES[stage]) || "Preparing for search";

/** Sends the bytes with XHR, because fetch can't report upload progress. */
function put(token: string, file: File, onProgress: (p: number) => void): Promise<string | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", "/api/uploads/bytes");
    xhr.setRequestHeader("X-Upload-Token", token);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve(null);
      try {
        resolve(describe(JSON.parse(xhr.responseText).error));
      } catch {
        resolve(`The upload failed (${xhr.status}).`);
      }
    };
    xhr.onerror = () => resolve("The connection dropped during the upload. Try again.");
    xhr.send(file);
  });
}

/**
 * Start → send → wait until Engine has indexed the file. Calls onState at each
 * step. Waits up to 15 minutes for indexing; long video can take a while.
 */
export async function uploadFile(file: File, meta: { film: string; kind: string }, onState: (s: UploadState) => void): Promise<void> {
  onState({ phase: "starting" });
  const start = await api<{ token: string; path: string; visibility: Visibility }>("/api/uploads", {
    body: { name: file.name, size: file.size, film: meta.film, kind: meta.kind },
  });
  if (!start.ok) return onState({ phase: "failed", message: describe(start.error) });

  onState({ phase: "sending", percent: 0 });
  const sendError = await put(start.data.token, file, (percent) => onState({ phase: "sending", percent }));
  if (sendError) return onState({ phase: "failed", message: sendError });

  const deadline = Date.now() + 15 * 60_000;
  for (;;) {
    const res = await api<{ status: string; stage: string | null; error: string | null }>(`/api/uploads/status?path=${encodeURIComponent(start.data.path)}`);
    if (!res.ok) return onState({ phase: "failed", message: describe(res.error) });
    if (res.data.status === "ready") return onState({ phase: "ready", path: start.data.path });
    if (res.data.status === "failed") return onState({ phase: "failed", message: res.data.error ?? "The file couldn't be read. It may be damaged or an unsupported format." });
    onState({ phase: "indexing", stage: res.data.stage });
    if (Date.now() > deadline) return onState({ phase: "failed", message: "This is taking longer than expected. It will appear in your library when it's ready." });
    await new Promise((r) => setTimeout(r, 2000));
  }
}
