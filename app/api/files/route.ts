import { titleFromPath, visibilityOf } from "@/lib/present";
import { allReadableFiles } from "@/lib/server/engine";
import { withUser } from "@/lib/server/http";
import type { LibraryFile } from "@/lib/types";

/** GET /api/files → every file the signed-in user can read. */
export async function GET() {
  return withUser("list your files", async (user) => {
    const items = await allReadableFiles(user.principals);
    const files: LibraryFile[] = items
      .map((f) => ({
        path: f.path,
        title: typeof f.metadata?.original_name === "string" ? f.metadata.original_name : titleFromPath(f.path),
        film: typeof f.metadata?.film === "string" ? f.metadata.film : null,
        kind: typeof f.metadata?.kind === "string" ? f.metadata.kind : null,
        status: f.status,
        visibility: visibilityOf(f.path),
        updatedAt: f.updated_at,
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
    return Response.json({ files });
  });
}
