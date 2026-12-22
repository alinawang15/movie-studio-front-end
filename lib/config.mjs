/**
 * The pilot's fixed Engine layout. No secrets here: keys come from .env.local.
 *
 * Permission model: one enforced collection, split by top-level folder.
 * Each folder rule is sealed, so no rule deeper inside can widen access.
 */

export const NAMESPACE = "studio-poc";
export const COLLECTION = "continuity";

export const GROUPS = {
  editors: "group:editors",
  marketing: "group:marketing",
};

/** Demo personas and the reader labels the server sends to Engine for each. */
export const PERSONAS = {
  editor: { label: "Editor", principals: [GROUPS.editors] },
  marketing: { label: "Marketing", principals: [GROUPS.marketing] },
  program_manager: { label: "Program manager", principals: [GROUPS.editors, GROUPS.marketing] },
};

/**
 * Access rules, applied in one atomic batch. "/" keeps an empty reader list,
 * so a file outside the three folders is readable by nobody.
 */
export const ACCESS_RULES = [
  { folder: "/", readers: [], sealed: false },
  { folder: "/shared/", readers: [GROUPS.editors, GROUPS.marketing], sealed: true },
  { folder: "/editorial/", readers: [GROUPS.editors], sealed: true },
  { folder: "/marketing/", readers: [GROUPS.marketing], sealed: true },
];

/** Metadata fields that search filters and facets can use. Engine has no list type: a list of text values is declared as text. */
export const METADATA_FIELDS = {
  franchise: { type: "text" },
  film: { type: "text" },
  kind: { type: "text" },
  production_status: { type: "text" },
  characters: { type: "text" },
  content_sha256: { type: "text" },
};

/** The app's runtime key: limited to this collection. Writes are authorized by the app, not by access rules. */
export const APP_KEY_ACTIONS = ["read", "write", "search", "query"];

/** Which folder each persona may upload into. The server decides, never the browser. */
export const UPLOAD_FOLDER = {
  editor: "/editorial/",
  marketing: "/marketing/",
  program_manager: "/shared/",
};
