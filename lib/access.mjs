/**
 * Engine's governing-rule logic, as the docs describe it. Used by the mock
 * Engine and by the unit tests. The real Engine is the authority: this is a
 * model of it, for local work and for explaining "who can see this".
 *
 * - A rule targets one folder ("/x/") or one file ("/x/y.txt").
 * - The highest sealed folder above a file governs it; rules below have no effect.
 * - Otherwise a file rule beats any folder rule, and the closest folder wins.
 * - A deeper rule replaces its parent's readers; it does not add to them.
 * - Prefixes match whole path segments, and paths are case-sensitive.
 */

/** Folders that contain a path, from "/" down to the closest one. */
export function ancestorFolders(path) {
  const parts = path.split("/").slice(1, -1);
  const folders = ["/"];
  let acc = "/";
  for (const p of parts) {
    acc += p + "/";
    folders.push(acc);
  }
  return folders; // for a folder path ("/a/b/"), the last entry is the folder itself
}

/** The rule that governs a file or folder path, or null when no rule applies. */
export function governingRule(rules, path) {
  const folders = ancestorFolders(path);
  const byFolder = new Map(rules.filter((r) => r.folder).map((r) => [r.folder, r]));

  for (const f of folders) {
    const r = byFolder.get(f);
    if (r?.sealed && f !== path) return r; // highest sealed ancestor
  }
  if (!path.endsWith("/")) {
    const fileRule = rules.find((r) => r.file === path);
    if (fileRule) return fileRule;
  }
  for (let i = folders.length - 1; i >= 0; i--) {
    const r = byFolder.get(folders[i]);
    if (r) return r;
  }
  return null;
}

export function canRead(rules, path, principals) {
  const rule = governingRule(rules, path);
  if (!rule) return false;
  return principals.some((p) => rule.readers.includes(p));
}
