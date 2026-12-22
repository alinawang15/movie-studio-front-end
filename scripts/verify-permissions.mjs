#!/usr/bin/env node
/**
 * Proves the editor/marketing separation against a live Engine collection.
 * Uses the app's runtime key (GRAPHON_ENGINE_APP_KEY), the same key the app
 * will use, so a pass here means the app cannot leak through Engine.
 *
 * Every private file holds a unique phrase (a "canary", listed in
 * data/manifest.json). For every persona and canary the script checks that
 * the file shows up when it should and never when it shouldn't. A test that
 * only checked "not shown" could pass on an empty index, so both directions
 * are checked.
 *
 *   node scripts/verify-permissions.mjs [--skip-answer]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createEngine } from "../lib/engine.mjs";
import { canRead } from "../lib/access.mjs";
import { NAMESPACE, COLLECTION, ACCESS_RULES, PERSONAS } from "../lib/config.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "data/manifest.json"), "utf8"));
const args = new Set(process.argv.slice(2));
const engine = createEngine({ baseUrl: process.env.GRAPHON_ENGINE_URL, apiKey: process.env.GRAPHON_ENGINE_APP_KEY });
const ns = NAMESPACE, col = COLLECTION;

let failures = 0, passes = 0;
const pass = (msg) => (passes++, console.log(`  PASS ${msg}`));
const fail = (msg) => (failures++, console.log(`  FAIL ${msg}`));
const warn = (msg) => console.log(`  WARN ${msg}`);
const expect = (ok, msg) => (ok ? pass(msg) : fail(msg));
const allPaths = manifest.files.map((f) => f.path);

console.log("1. Enforcement is on");
try {
  await engine.search(ns, col, { query: "Mara", mode: "keyword" });
  fail("a search with no principals was answered; the collection is not enforced");
} catch (err) {
  expect(err.status === 400, `a search with no principals is refused (${err.status} ${err.code})`);
}
const empty = await engine.search(ns, col, { query: "Mara", mode: "keyword", principals: [] });
expect(empty.results.length === 0, "a search with an empty principal list returns nothing");
const stranger = await engine.search(ns, col, { query: "Mara", mode: "keyword", principals: ["group:everyone-else"] });
expect(stranger.results.length === 0, "an unknown group sees nothing");

console.log("\n2. Engine's access check matches the intended rules");
for (const [name, p] of Object.entries(PERSONAS)) {
  const results = await engine.checkAccess(ns, col, allPaths, p.principals);
  for (const r of results) {
    const want = canRead(ACCESS_RULES, r.path, p.principals);
    if (r.readable !== want) fail(`${name} on ${r.path}: Engine says ${r.readable}, intended ${want}`);
  }
  pass(`${name}: ${results.filter((r) => r.readable).length}/${results.length} paths readable, as intended`);
}

console.log("\n3. Search: each canary is found by exactly the right personas");
for (const c of manifest.canaries) {
  for (const [name, p] of Object.entries(PERSONAS)) {
    const res = await engine.search(ns, col, { query: c.query, mode: c.mode, principals: p.principals, limit: 100 });
    const found = res.results.some((r) => r.path === c.path);
    const leaked = res.results.filter((r) => !canRead(ACCESS_RULES, r.path, p.principals)).map((r) => r.path);
    const want = canRead(ACCESS_RULES, c.path, p.principals);
    expect(found === want && leaked.length === 0, `${name.padEnd(16)} "${c.query}" → ${found ? "found" : "not found"} (want ${want ? "found" : "not found"})${leaked.length ? `; LEAKED ${leaked.join(", ")}` : ""}`);
  }
}

console.log("\n4. File listing shows only readable files");
const fileIds = {};
for (const [name, p] of Object.entries(PERSONAS)) {
  const seen = [];
  let cursor = null;
  do {
    const page = await engine.queryFiles(ns, col, { principals: p.principals, limit: 100, cursor });
    for (const f of page.items) (seen.push(f.path), (fileIds[f.path] = f.id));
    cursor = page.next_cursor;
  } while (cursor);
  const bad = seen.filter((path) => !canRead(ACCESS_RULES, path, p.principals));
  const want = allPaths.filter((path) => canRead(ACCESS_RULES, path, p.principals));
  const missing = want.filter((path) => !seen.includes(path));
  expect(!bad.length && !missing.length, `${name}: lists ${seen.length} files${bad.length ? `; LEAKED ${bad.join(", ")}` : ""}${missing.length ? `; missing ${missing.join(", ")}` : ""}`);
}

console.log("\n5. Reading segments of a file you can't see fails");
for (const [name, p] of Object.entries(PERSONAS)) {
  const hidden = allPaths.filter((path) => !canRead(ACCESS_RULES, path, p.principals) && fileIds[path]);
  if (!hidden.length) {
    pass(`${name}: no hidden files to try`);
    continue;
  }
  const res = await engine.readSegments(ns, col, {
    segments: hidden.map((path) => ({ type: "text", file_id: fileIds[path] })),
    include: ["text"],
    principals: p.principals,
  });
  const leaked = res.results.filter((r) => !r.error && r.text);
  expect(!leaked.length, `${name}: ${hidden.length} hidden files, ${leaked.length} returned text`);
}

if (!args.has("--skip-answer")) {
  console.log("\n6. Answers cite only readable files and don't repeat the other group's secrets");
  const question = "Who is the Archivist really? What is the codename for the reveal footage? What is the Saltglass 3 marketing campaign called, and which brand is the partner?";
  const secrets = { editorial: ["GREYWATER"], marketing: ["Brightwater", "Harbour & Pine"] };
  for (const [name, p] of Object.entries(PERSONAS)) {
    const res = await engine.answer(ns, col, { query: question, effort: "low", sources: "all", principals: p.principals });
    const badSources = res.sources.map((s) => s.path).filter((path) => !canRead(ACCESS_RULES, path, p.principals));
    const said = Object.entries(secrets)
      .filter(([folder]) => !canRead(ACCESS_RULES, `/${folder}/x`, p.principals))
      .flatMap(([, words]) => words)
      .filter((w) => res.answer.toLowerCase().includes(w.toLowerCase()));
    expect(res.sources.length > 0 && !badSources.length && !said.length, `${name}: ${res.sources.length} sources${badSources.length ? `; LEAKED ${badSources.join(", ")}` : ""}${said.length ? `; answer says ${said.join(", ")}` : ""}`);
  }
}

console.log("\n7. Downloads (not covered by access rules)");
const someHidden = allPaths.find((path) => path.startsWith("/editorial/") && fileIds[path]);
if (someHidden) {
  try {
    await engine.getFileContent(ns, col, fileIds[someHidden]);
    warn("the app key can get a download link for any file. Engine does not check readers here, so the app must call access-rules:check before handing out a link.");
  } catch (err) {
    console.log(`  INFO file content refused for the app key (${err.status} ${err.code}).`);
  }
}

console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
