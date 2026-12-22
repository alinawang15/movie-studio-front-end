import { engine } from "@/lib/server/engine";
import { parseDemoDownload } from "@/lib/server/demo";
import { badRequest, errorResponse, readBody, str, withUser } from "@/lib/server/http";
import { seal } from "@/lib/server/seal";

/**
 * POST /api/files/open { path } → { url, expiresAt }
 * Engine's file-content endpoint doesn't check readers, so the app asks Engine's
 * access check first and refuses a file the user can't read.
 */
export async function POST(request: Request) {
  const body = await readBody<{ path: string }>(request);
  const path = str(body.path, 1024);
  if (!path.startsWith("/") || path.endsWith("/")) return badRequest("That isn't a file.");

  return withUser("open that file", async (user) => {
    const [check] = await engine.checkAccess([path], user.principals);
    // Same answer whether the file is hidden or missing, so the reply reveals nothing.
    if (!check?.readable) return errorResponse(404, { code: "not_found", message: "That file isn't in your library." });
    const content = await engine.getFileContent(path);
    const demoId = parseDemoDownload(content.url);
    if (demoId) {
      // Demo mode: a short-lived, sealed link to the app's own file route.
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      return Response.json({ url: `/api/demo-file?t=${seal({ fileId: demoId, persona: user.persona, expiresAt })}`, expiresAt });
    }
    return Response.json({ url: content.url, expiresAt: content.expires_at });
  });
}
