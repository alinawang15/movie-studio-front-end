import "server-only";
import { randomBytes } from "node:crypto";

export class MissingSetting extends Error {
  constructor(public readonly setting: string) {
    super(`${setting} is not set. Add it to .env.local.`);
    this.name = "MissingSetting";
  }
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new MissingSetting(name);
  return value;
}

export const engineUrl = () => required("GRAPHON_ENGINE_URL").replace(/\/+$/, "");

/** The app's runtime key, limited to the continuity collection. Never sent to the browser. */
export const appKey = () => required("GRAPHON_ENGINE_APP_KEY");

/**
 * Signs session cookies. In development a missing secret gets a random one per
 * server start (everyone is signed out on restart). Production must set it.
 */
let devSecret: string | null = null;
let warnedDemoSecret = false;
export function sessionSecret(): string {
  const value = process.env.SESSION_SECRET;
  if (value) return value;
  if (process.env.DEMO_MODE === "1") {
    // In the demo anyone can pick any desk, so a guessable secret gives nothing away,
    // and a fixed one keeps sessions valid across serverless instances. Real mode refuses.
    if (!warnedDemoSecret) console.warn("SESSION_SECRET is not set; demo mode is using a built-in one.");
    warnedDemoSecret = true;
    return "continuity-demo-session-secret";
  }
  if (process.env.NODE_ENV === "production") throw new MissingSetting("SESSION_SECRET");
  return (devSecret ??= randomBytes(32).toString("hex"));
}
