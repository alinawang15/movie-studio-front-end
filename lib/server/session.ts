import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { PERSONAS } from "@/lib/config.mjs";
import { sessionSecret } from "@/lib/server/env";
import type { PersonaId } from "@/lib/types";

/**
 * A demo sign-in: the cookie names a persona and is signed, so the browser
 * can't change it. The pilot swaps this for the studio's own login; the rest
 * of the app only uses currentUser().
 */
const COOKIE = "cp_session";
const MAX_AGE = 12 * 60 * 60;

export interface CurrentUser {
  persona: PersonaId;
  label: string;
  /** The reader labels sent to Engine. Decided here, never by the browser. */
  principals: string[];
}

const sign = (payload: string) => createHmac("sha256", sessionSecret()).update(payload).digest("base64url");

export function isPersona(value: unknown): value is PersonaId {
  return typeof value === "string" && Object.hasOwn(PERSONAS, value);
}

export async function signIn(persona: PersonaId): Promise<void> {
  const payload = `${persona}.${Math.floor(Date.now() / 1000)}`;
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function signOut(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function currentUser(): Promise<CurrentUser | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [persona, issued, sig] = raw.split(".");
  if (!persona || !issued || !sig) return null;
  const expected = Buffer.from(sign(`${persona}.${issued}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  if (Date.now() / 1000 - Number(issued) > MAX_AGE) return null;
  if (!isPersona(persona)) return null;
  const p = PERSONAS[persona];
  return { persona, label: p.label, principals: [...p.principals] };
}
