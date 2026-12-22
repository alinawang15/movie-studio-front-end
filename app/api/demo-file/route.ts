import { demoEngine, isDemo } from "@/lib/server/demo";
import { errorResponse, withUser } from "@/lib/server/http";
import { unseal } from "@/lib/server/seal";

/**
 * GET /api/demo-file?t=…  (demo mode only)
 * Serves a file from the in-process mock. The sealed token is issued by
 * POST /api/files/open after Engine's access check, for this person only,
 * and lasts 5 minutes: the same guarantees as Engine's signed links.
 */
export async function GET(request: Request) {
  if (!isDemo()) return errorResponse(404, { code: "not_found", message: "Not found." });
  return withUser("open that file", async (user) => {
    const token = unseal<{ fileId: string; persona: string; expiresAt: string }>(new URL(request.url).searchParams.get("t") ?? "");
    if (!token || token.persona !== user.persona) return errorResponse(403, { code: "bad_link", message: "This link isn't yours. Open the file from the app again." });
    if (Date.now() > Date.parse(token.expiresAt)) return errorResponse(410, { code: "expired", message: "This link expired. Open the file from the app again." });
    await demoEngine().ready;
    const file = demoEngine().mock.fileBytes(token.fileId);
    if (!file) return errorResponse(404, { code: "not_found", message: "That file is gone. The demo resets from time to time." });
    return new Response(new Uint8Array(file.body), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `inline; filename="${String(file.name).replace(/[^\w.-]/g, "_")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
}
