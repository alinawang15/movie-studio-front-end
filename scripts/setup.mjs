#!/usr/bin/env node
/**
 * Sets up the continuity pilot on a Graphon Engine cluster. Safe to run again:
 * each step checks what is already there.
 *
 *   1. namespace studio-poc
 *   2. collection continuity, access_control "enforced"
 *   3. metadata fields for filters and facets
 *   4. folder access rules, in one atomic batch
 *   5. an app key limited to the collection, written to .env.local (never printed)
 *   6. the sample files, then wait for indexing
 *   7. print who can read what, from Engine's own access check
 *
 * Needs GRAPHON_ENGINE_URL and GRAPHON_ENGINE_CLUSTER_KEY in .env.local.
 *
 *   node scripts/setup.mjs [--dry-run] [--no-wait] [--skip-key]
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createEngine } from "../lib/engine.mjs";
import { setEnvValue } from "../lib/env-file.mjs";
import { canRead } from "../lib/access.mjs";
import { NAMESPACE, COLLECTION, ACCESS_RULES, METADATA_FIELDS, APP_KEY_ACTIONS, PERSONAS } from "../lib/config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const log = (...a) => console.log(...a);

const manifest = JSON.parse(readFileSync(join(root, "data/manifest.json"), "utf8"));
const files = manifest.files.map((f) => {
  const local = join(root, "data/sample", f.path);
  const text = readFileSync(local, "utf8");
  const sha = createHash("sha256").update(text).digest("hex");
  return { ...f, local, text, metadata: { ...f.metadata, content_sha256: sha } };
});

validate();

if (DRY) {
  log("Dry run: nothing is sent to Engine.\n");
  log(`Namespace   ${NAMESPACE}`);
  log(`Collection  ${COLLECTION} (access_control: enforced)`);
  log(`Metadata    ${Object.keys(METADATA_FIELDS).join(", ")}`);
  log("Rules");
  for (const r of ACCESS_RULES) log(`  ${r.folder.padEnd(14)} readers=[${r.readers.join(", ")}]${r.sealed ? " sealed" : ""}`);
  log(`App key     collection scope, actions ${APP_KEY_ACTIONS.join(", ")}`);
  log(`Files       ${files.length}`);
  for (const f of files) log(`  ${f.path} (${statSync(f.local).size} bytes)`);
  await printMatrix(files.map((f) => f.path), (paths, principals) => paths.map((path) => ({ path, readable: canRead(ACCESS_RULES, path, principals) })));
  log("\n(The matrix above comes from the local model of Engine's rules. A real run asks Engine.)");
  process.exit(0);
}

const engine = createEngine({
  baseUrl: process.env.GRAPHON_ENGINE_URL,
  apiKey: process.env.GRAPHON_ENGINE_CLUSTER_KEY,
  log,
});

const info = await engine.info();
log(`Cluster ${info.name}, API ${info.api_version}. Features: ${info.features.join(", ") || "none"}.`);
if (!info.features.includes("paths")) log("  Note: this cluster does not list the \"paths\" feature. The app will use path filters instead.");

// 1. Namespace
await engine.createNamespace(NAMESPACE, "Studio continuity pilot");
log(`✓ Namespace ${NAMESPACE}`);

// 2. Collection, enforced
let collection = await engine.createCollection(NAMESPACE, {
  name: COLLECTION,
  display_name: "World continuity",
  access_control: "enforced",
});
if (collection.access_control !== "enforced") {
  log("  Collection exists with access control off. Turning enforcement on (files are hidden until this finishes)…");
  const { job } = await engine.updateCollection(NAMESPACE, COLLECTION, { access_control: "enforced" });
  if (job) await engine.waitForJob(job, { label: "enforce access control" });
  collection = await engine.getCollection(NAMESPACE, COLLECTION);
}
log(`✓ Collection ${COLLECTION}: access_control ${collection.access_control}, status ${collection.status}`);

// 3. Metadata fields: send only what is missing or different.
const current = (await engine.getMetadataFields(NAMESPACE, COLLECTION)).fields ?? {};
const changes = Object.fromEntries(
  Object.entries(METADATA_FIELDS).filter(([k, v]) => current[k]?.type !== v.type),
);
if (Object.keys(changes).length) {
  const res = await retryWhileBusy(() => engine.updateMetadataFields(NAMESPACE, COLLECTION, changes));
  if (res.job) await engine.waitForJob(res.job, { label: "metadata fields" });
}
log(`✓ Metadata fields: ${Object.keys(METADATA_FIELDS).join(", ")}`);

// 4. Access rules, all at once.
const batch = await engine.batchAccessRules(
  NAMESPACE,
  COLLECTION,
  ACCESS_RULES.map((r) => ({ op: "upsert", folder: r.folder, readers: r.readers, sealed: r.sealed })),
);
if (batch.job) await engine.waitForJob(batch.job, { label: "apply access rules" });
log(`✓ Access rules: ${batch.rules.map((r) => `${r.folder ?? r.file}${r.sealed ? " (sealed)" : ""}`).join(", ")}`);

// 5. App key, limited to this collection. The secret goes to .env.local only.
const envFile = join(root, ".env.local");
if (args.has("--skip-key")) log("- App key skipped (--skip-key)");
else if (process.env.GRAPHON_ENGINE_APP_KEY) log("✓ App key already in .env.local");
else {
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
  const key = await engine.createKey(`continuity-poc-app-${stamp}`, {
    kind: "collection",
    namespace: NAMESPACE,
    collections: [COLLECTION],
    actions: APP_KEY_ACTIONS,
  });
  setEnvValue(envFile, "GRAPHON_ENGINE_APP_KEY", key.secret);
  log(`✓ App key ${key.name} (${key.id}) written to .env.local`);
}

// 6. Files: skip any already there with the same content.
const jobs = [];
for (const f of files) {
  const existing = await engine.getFile(NAMESPACE, COLLECTION, f.path);
  if (existing && existing.status !== "failed" && existing.metadata?.content_sha256 === f.metadata.content_sha256) {
    log(`  = ${f.path} (unchanged, ${existing.status})`);
    if (existing.status !== "ready") jobs.push({ path: f.path, fileId: existing.id });
    continue;
  }
  const res = await engine.addFile(NAMESPACE, COLLECTION, {
    path: f.path,
    source: { type: "inline", content_type: f.content_type, text: f.text },
    metadata: f.metadata,
  });
  log(`  + ${f.path} → ${res.file.id}, governed by ${res.file.governing_rule?.folder ?? res.file.governing_rule?.file ?? "?"}`);
  jobs.push({ path: f.path, job: res.job });
}
log(`✓ Files: ${files.length} in manifest, ${jobs.length} indexing`);

if (!args.has("--no-wait") && jobs.length) {
  log("  Waiting for indexing…");
  await Promise.all(
    jobs.map(async (j) => {
      if (j.job) await engine.waitForJob(j.job, { label: `index ${j.path}` });
      else await waitForFileReady(j.fileId, j.path);
      log(`  ✓ ready ${j.path}`);
    }),
  );
}

// 7. Who can read what, according to Engine.
await printMatrix(files.map((f) => f.path), (paths, principals) => engine.checkAccess(NAMESPACE, COLLECTION, paths, principals));
log("\nSetup finished. Next: npm run verify");

// ---------------------------------------------------------------------------

function validate() {
  const folders = ACCESS_RULES.filter((r) => r.folder !== "/").map((r) => r.folder);
  const problems = [];
  for (const f of files) {
    if (!folders.some((d) => f.path.startsWith(d))) problems.push(`${f.path} is outside ${folders.join(", ")}: nobody could read it.`);
    for (const k of Object.keys(f.metadata)) if (!METADATA_FIELDS[k]) problems.push(`${f.path}: metadata key "${k}" is not declared in METADATA_FIELDS.`);
    if (Buffer.byteLength(f.text) > 1_000_000) problems.push(`${f.path} is too large to send inline (limit 1 MiB).`);
  }
  for (const c of manifest.canaries) if (!files.some((f) => f.path === c.path)) problems.push(`Canary "${c.query}" points at ${c.path}, which is not in the manifest.`);
  if (problems.length) {
    console.error("The manifest has problems:\n  " + problems.join("\n  "));
    process.exit(1);
  }
}

async function printMatrix(paths, check) {
  log("\nWho can read what");
  const names = Object.keys(PERSONAS);
  log("  " + "path".padEnd(66) + names.map((n) => n.padEnd(17)).join(""));
  const cols = await Promise.all(names.map((n) => check(paths, PERSONAS[n].principals)));
  paths.forEach((p, i) => log("  " + p.padEnd(66) + cols.map((c) => (c[i].readable ? "yes" : "—").padEnd(17)).join("")));
}

async function retryWhileBusy(fn, tries = 30) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err.code !== "operation_in_progress" || i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function waitForFileReady(fileId, path, timeoutMs = 10 * 60_000) {
  const start = Date.now();
  for (;;) {
    const f = await engine.getFile(NAMESPACE, COLLECTION, fileId);
    if (f?.status === "ready") return;
    if (f?.status === "failed") throw new Error(`${path} failed to index: ${f.error?.code} ${f.error?.message}`);
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${path} to index.`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

