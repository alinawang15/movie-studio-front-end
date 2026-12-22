/**
 * Seeds a mock Engine in-process with the pilot's layout and sample files:
 * the same steps as scripts/setup.mjs, without HTTP.
 */
import { ACCESS_RULES, COLLECTION, METADATA_FIELDS, NAMESPACE } from "./config.mjs";

export async function seedMock(mock, files) {
  const base = "http://mock.local";
  const col = `/namespaces/${NAMESPACE}/collections/${COLLECTION}`;
  const step = async (method, path, body) => {
    const [status, data] = await mock.call(method, new URL(base + path), body);
    if (status >= 400) throw new Error(`Seeding failed at ${method} ${path}: ${data?.error?.message ?? status}`);
    return data;
  };
  await step("POST", "/namespaces", { name: NAMESPACE, display_name: "Studio continuity pilot", exist_ok: true });
  await step("POST", `/namespaces/${NAMESPACE}/collections`, { name: COLLECTION, display_name: "World continuity", access_control: "enforced", exist_ok: true });
  await step("PATCH", `${col}/metadata-fields`, { fields: METADATA_FIELDS });
  await step("POST", `${col}/access-rules:batch`, {
    operations: ACCESS_RULES.map((r) => ({ op: "upsert", folder: r.folder, readers: r.readers, sealed: r.sealed })),
  });
  for (const f of files) {
    await step("POST", `${col}/files`, { path: f.path, source: { type: "inline", content_type: f.content_type, text: f.text }, metadata: f.metadata });
  }
}
