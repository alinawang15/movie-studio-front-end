import { PERSONAS } from "@/lib/config.mjs";
import { DEMO_MAX_UPLOAD_BYTES, isDemo } from "@/lib/server/demo";
import { MissingSetting } from "@/lib/server/env";
import { badRequest, errorResponse } from "@/lib/server/http";
import { currentUser, isPersona, signIn, signOut } from "@/lib/server/session";

/** GET /api/session → { user, personas }. The personas list feeds the demo sign-in screen. */
export async function GET() {
  const user = await currentUser().catch(() => null);
  const personas = Object.entries(PERSONAS).map(([id, p]) => ({ id, label: p.label }));
  return Response.json({
    user: user && { persona: user.persona, label: user.label },
    personas,
    demo: isDemo() ? { maxUploadBytes: DEMO_MAX_UPLOAD_BYTES } : null,
  });
}

/** POST /api/session { persona } signs in as a demo persona. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { persona?: unknown };
  if (!isPersona(body.persona)) return badRequest("Pick one of the listed people.");
  try {
    await signIn(body.persona);
  } catch (err) {
    if (err instanceof MissingSetting) {
      console.error(`sign in: ${err.message}`);
      return errorResponse(500, { code: "missing_setting", message: `The app isn't set up yet: ${err.setting} is missing.` });
    }
    throw err;
  }
  return Response.json({ ok: true });
}

/** DELETE /api/session signs out. */
export async function DELETE() {
  await signOut();
  return Response.json({ ok: true });
}
