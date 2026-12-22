import { randomBytes } from "node:crypto";
import { UPLOAD_FOLDER } from "@/lib/config.mjs";
import { visibilityOf } from "@/lib/present";
import { engine } from "@/lib/server/engine";
import { badRequest, errorResponse, readBody, str, withUser } from "@/lib/server/http";
import { DEMO_MAX_UPLOAD_BYTES, isDemo } from "@/lib/server/demo";
import { seal } from "@/lib/server/seal";
import { extensionOf, isFilmSlug, KIND_OPTIONS, MAX_UPLOAD_BYTES, safeBaseName, UPLOAD_TYPES } from "@/lib/uploads";

export interface PendingUpload {
  url: string;
  path: string;
  size: number;
  persona: string;
  expiresAt: string;
}

/**
 * POST /api/uploads { name, size, film?, kind }
 * Starts an upload into the signed-in person's own folder. The server picks the
 * folder and the content type; the browser only names the file. Returns a sealed
 * token for PUT /api/uploads/bytes. Engine's upload URL never reaches the browser.
 */
export async function POST(request: Request) {
  const body = await readBody<{ name: string; size: number; film: string; kind: string }>(request);
  const name = str(body.name, 255);
  const size = Number(body.size);
  const film = str(body.film, 63);
  const kind = str(body.kind, 40);
  const ext = extensionOf(name);
  const contentType = UPLOAD_TYPES[ext];

  if (!name) return badRequest("Choose a file.");
  if (!contentType) return badRequest(`This type of file (${ext || "no extension"}) can't be added yet. Use ${Object.keys(UPLOAD_TYPES).join(", ")}.`);
  if (!Number.isSafeInteger(size) || size <= 0) return badRequest("That file is empty.");
  if (size > MAX_UPLOAD_BYTES) return badRequest("That file is larger than 2 GB, the pilot's limit.");
  if (isDemo() && size > DEMO_MAX_UPLOAD_BYTES) return badRequest("The demo takes files up to 4 MB. The pilot itself takes up to 2 GB.");
  if (film && !isFilmSlug(film)) return badRequest("Pick a film from the list.");
  if (!KIND_OPTIONS.some((k) => k.value === kind)) return badRequest("Pick what kind of file this is.");

  return withUser("start that upload", async (user) => {
    const folder = UPLOAD_FOLDER[user.persona];
    if (!folder) return errorResponse(403, { code: "forbidden", message: "You can't add files." });
    // A short random suffix: Engine replaces a file when a path repeats, so two uploads never collide.
    const path = `${folder}uploads/${film || "general"}/${safeBaseName(name)}-${randomBytes(3).toString("hex")}${ext}`;
    const res = await engine.addUpload({
      path,
      contentType,
      bytes: size,
      metadata: {
        ...(film ? { film, franchise: film.split("-")[0] } : {}),
        kind,
        production_status: folder === "/shared/" ? "released" : "in_production",
        uploaded_by: user.persona,
        original_name: name,
      },
    });
    if (!res.upload) return errorResponse(502, { code: "no_upload_url", message: "The search service didn't give an upload address. Try again." });
    const token = seal({ url: res.upload.url, path, size, persona: user.persona, expiresAt: res.upload.expires_at } satisfies PendingUpload);
    return Response.json({ token, path, visibility: visibilityOf(path), expiresAt: res.upload.expires_at }, { status: 201 });
  });
}
