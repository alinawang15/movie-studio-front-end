import type { PendingUpload } from "@/app/api/uploads/route";
import { DEMO_MAX_UPLOAD_BYTES, demoEngine, parseDemoUpload } from "@/lib/server/demo";
import { errorResponse, withUser } from "@/lib/server/http";
import { unseal } from "@/lib/server/seal";

/**
 * PUT /api/uploads/bytes  (header X-Upload-Token, body = the file)
 * Streams the file straight to Engine's upload URL without holding it in memory.
 * The token says which file, how big, and for whom; the browser can't alter it.
 */
export async function PUT(request: Request) {
  return withUser("upload that file", async (user) => {
    const pending = unseal<PendingUpload>(request.headers.get("x-upload-token") ?? "");
    if (!pending || pending.persona !== user.persona) return errorResponse(403, { code: "bad_token", message: "This upload isn't yours or has been tampered with. Start again." });
    if (Date.now() > Date.parse(pending.expiresAt)) return errorResponse(410, { code: "upload_expired", message: "The upload took too long to start. Choose the file again." });
    const length = Number(request.headers.get("content-length"));
    if (length !== pending.size) return errorResponse(400, { code: "size_mismatch", message: "The file changed size since you chose it. Choose it again." });
    if (!request.body) return errorResponse(400, { code: "empty", message: "No file arrived." });

    const demo = parseDemoUpload(pending.url);
    if (demo) {
      // Demo mode: hand the bytes to the in-process mock. Small files only (see DEMO_MAX_UPLOAD_BYTES).
      if (length > DEMO_MAX_UPLOAD_BYTES) return errorResponse(413, { code: "too_large", message: "The demo takes files up to 4 MB." });
      const bytes = Buffer.from(await request.arrayBuffer());
      if (bytes.length !== pending.size) return errorResponse(400, { code: "size_mismatch", message: "The file changed size since you chose it. Choose it again." });
      const status = demoEngine().mock.receiveUpload(demo.fileId, demo.sig, bytes);
      if (status !== 200) return errorResponse(502, { code: "storage_refused", message: "The upload address expired. Choose the file again." });
      return Response.json({ path: pending.path });
    }

    const res = await fetch(pending.url, {
      method: "PUT",
      headers: { "Content-Length": String(length) },
      body: request.body,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    if (!res.ok) {
      console.error(`upload: storage answered ${res.status}`);
      return errorResponse(502, { code: "storage_refused", message: res.status === 403 ? "The upload address expired. Choose the file again." : "The file couldn't be stored. Try again." });
    }
    return Response.json({ path: pending.path });
  });
}
