import { PERSONAS } from "@/lib/config.mjs";
import { allReadableFiles, engine } from "@/lib/server/engine";
import { errorResponse, withUser } from "@/lib/server/http";
import type { PermissionsView, PersonaId } from "@/lib/types";

/**
 * GET /api/permissions (program manager only)
 * The live rules from Engine and, for every file, which personas can read it,
 * answered by Engine's own access check.
 */
export async function GET() {
  return withUser("load the permissions", async (user) => {
    if (user.persona !== "program_manager") return errorResponse(403, { code: "forbidden", message: "Only the program manager can see permissions." });
    const [rules, files] = await Promise.all([engine.listRules(), allReadableFiles(user.principals)]);
    const paths = files.map((f) => f.path).sort();
    const ids = Object.keys(PERSONAS) as PersonaId[];
    const checks = await Promise.all(ids.map((id) => (paths.length ? engine.checkAccess(paths, [...PERSONAS[id].principals]) : [])));
    const view: PermissionsView = {
      rules: rules.items
        .map((r) => ({ target: r.folder ?? r.file ?? "?", readers: r.readers, sealed: r.sealed }))
        .sort((a, b) => a.target.localeCompare(b.target)),
      personas: ids.map((id) => ({ id, label: PERSONAS[id].label, principals: [...PERSONAS[id].principals] })),
      matrix: paths.map((path, i) => ({
        path,
        readable: Object.fromEntries(ids.map((id, k) => [id, Boolean(checks[k][i]?.readable)])) as Record<PersonaId, boolean>,
      })),
    };
    return Response.json(view);
  });
}
