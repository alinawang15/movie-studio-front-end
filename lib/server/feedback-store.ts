import "server-only";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FeedbackRecord } from "@/lib/types";

/**
 * Where pilot feedback lives. Locally: one JSON line per rating in
 * .data/feedback.jsonl (or FEEDBACK_DIR). A hosted pilot needs a real store
 * (a database or a Graphon bucket); only these two functions change.
 */
// On Vercel only /tmp is writable, and it doesn't last: fine for the demo, not for the pilot.
const dir = () => process.env.FEEDBACK_DIR || (process.env.VERCEL ? "/tmp/continuity-feedback" : join(process.cwd(), ".data"));
const file = () => join(dir(), "feedback.jsonl");

export async function saveFeedback(record: Omit<FeedbackRecord, "id" | "at">): Promise<FeedbackRecord> {
  const full: FeedbackRecord = { id: randomUUID(), at: new Date().toISOString(), ...record };
  await mkdir(dir(), { recursive: true });
  await appendFile(file(), JSON.stringify(full) + "\n", { encoding: "utf8", mode: 0o600 });
  return full;
}

export async function allFeedback(): Promise<FeedbackRecord[]> {
  const text = await readFile(file(), "utf8").catch((err) => (err.code === "ENOENT" ? "" : Promise.reject(err)));
  return text
    .split("\n")
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return [JSON.parse(line) as FeedbackRecord];
      } catch {
        return []; // a half-written last line from a crash
      }
    });
}
