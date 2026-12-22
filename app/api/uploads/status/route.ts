import { engine } from "@/lib/server/engine";
import { badRequest, errorResponse, withUser } from "@/lib/server/http";

/** GET /api/uploads/status?path=… → { status, stage, error } for a file the user can read. */
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!path.startsWith("/") || path.endsWith("/") || path.length > 1024) return badRequest("That isn't a file.");
  return withUser("check that file", async (user) => {
    // The access check answers from the rules alone, so it works before indexing finishes.
    const [check] = await engine.checkAccess([path], user.principals);
    if (!check?.readable) return errorResponse(404, { code: "not_found", message: "That file isn't in your library." });
    const file = await engine.getFile(path);
    if (!file) return errorResponse(404, { code: "not_found", message: "That file isn't in your library." });
    return Response.json({ status: file.status, stage: file.stage ?? null, error: file.error?.message ?? null });
  });
}
