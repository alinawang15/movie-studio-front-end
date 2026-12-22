/** Upload rules shared by the browser (to refuse early) and the server (to enforce). */

/** File types the pilot accepts. Engine's docs don't publish a full list, so this stays conservative. */
export const UPLOAD_TYPES: Record<string, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".fountain": "text/plain",
  ".pdf": "application/pdf",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

/** Engine publishes no per-file limit; 2 GiB keeps the pilot to sizes we can test. */
export const MAX_UPLOAD_BYTES = 2 * 1024 ** 3;

export const KIND_OPTIONS: { value: string; label: string }[] = [
  { value: "script", label: "Script" },
  { value: "editor_notes", label: "Editor notes" },
  { value: "footage", label: "Footage or cut" },
  { value: "campaign_brief", label: "Campaign brief" },
  { value: "trailer_cut_list", label: "Trailer cut list" },
  { value: "marketing_asset", label: "Marketing asset" },
  { value: "bible", label: "Series bible" },
  { value: "other", label: "Other" },
];

export function extensionOf(name: string): string {
  const m = name.toLowerCase().match(/\.[a-z0-9]+$/);
  return m ? m[0] : "";
}

/** A file name safe for an Engine path: lowercase words joined by hyphens, plus the extension. */
export function safeBaseName(name: string): string {
  const ext = extensionOf(name);
  const base = name
    .slice(0, name.length - ext.length)
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
  return base || "file";
}

/** Film values are slugs like saltglass-3. */
export const isFilmSlug = (v: string) => /^[a-z0-9][a-z0-9-]{0,62}$/.test(v);
