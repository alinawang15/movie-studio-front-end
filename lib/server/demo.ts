import "server-only";
import demoData from "@/lib/demo-data.json";
import { createMockEngine } from "@/lib/mock-core.mjs";
import { seedMock } from "@/lib/mock-seed.mjs";

/**
 * Demo mode: the app runs its own in-memory mock of Graphon Engine, seeded with
 * the sample files, so it works on a host with no cluster (such as Vercel).
 * Turn it on with DEMO_MODE=1. Everything above the Engine client (routes,
 * access checks, UI) runs the same code as against a real cluster.
 *
 * State lives in memory: it resets when the server restarts, and on Vercel
 * whenever a new instance starts. Uploads are kept only until then.
 */
export const isDemo = () => process.env.DEMO_MODE === "1";

/** Vercel refuses function request bodies over 4.5 MB, so demo uploads stop at 4 MB. */
export const DEMO_MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const UPLOAD = "demo-upload://";
const DOWNLOAD = "demo-download://";

type Demo = { mock: ReturnType<typeof createMockEngine>; ready: Promise<void>; startedAt: number };
const g = globalThis as typeof globalThis & { __continuityDemo?: Demo };

export function demoEngine(): Demo {
  if (!g.__continuityDemo) {
    const mock = createMockEngine({
      upload: (fileId: string, secret: string) => `${UPLOAD}${fileId}?sig=${secret}`,
      download: (fileId: string) => `${DOWNLOAD}${fileId}`,
    });
    g.__continuityDemo = { mock, ready: seedMock(mock, demoData.files), startedAt: Date.now() };
  }
  return g.__continuityDemo;
}

/** For an upload URL the demo engine issued: { fileId, sig }, else null. */
export function parseDemoUpload(url: string): { fileId: string; sig: string } | null {
  if (!url.startsWith(UPLOAD)) return null;
  const [fileId, query] = url.slice(UPLOAD.length).split("?");
  return { fileId, sig: new URLSearchParams(query).get("sig") ?? "" };
}

/** For a download URL the demo engine issued: the file id, else null. */
export function parseDemoDownload(url: string): string | null {
  return url.startsWith(DOWNLOAD) ? url.slice(DOWNLOAD.length) : null;
}
