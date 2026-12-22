#!/usr/bin/env node
/**
 * Bundles data/manifest.json and data/sample/ into lib/demo-data.json, so demo
 * mode can seed itself on a host with no file system access (such as Vercel).
 * Runs before every build; commit the output too.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "data/manifest.json"), "utf8"));
const files = manifest.files.map((f) => ({
  path: f.path,
  content_type: f.content_type,
  metadata: f.metadata,
  text: readFileSync(join(root, "data/sample", f.path), "utf8"),
}));
writeFileSync(join(root, "lib/demo-data.json"), JSON.stringify({ files }, null, 2) + "\n");
console.log(`Bundled ${files.length} sample files into lib/demo-data.json`);
