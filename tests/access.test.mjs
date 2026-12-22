import { test } from "node:test";
import assert from "node:assert/strict";
import { governingRule, canRead, ancestorFolders } from "../lib/access.mjs";
import { ACCESS_RULES, PERSONAS } from "../lib/config.mjs";

const r = (folder, readers, sealed = false) => ({ folder, readers, sealed });

test("ancestor folders run from the root down", () => {
  assert.deepEqual(ancestorFolders("/a/b/c.txt"), ["/", "/a/", "/a/b/"]);
  assert.deepEqual(ancestorFolders("/a/b/"), ["/", "/a/", "/a/b/"]);
  assert.deepEqual(ancestorFolders("/top.txt"), ["/"]);
});

test("the closest folder rule wins and replaces its parent's readers", () => {
  const rules = [r("/", ["group:a"]), r("/x/", ["group:b"])];
  assert.equal(governingRule(rules, "/x/f.txt").folder, "/x/");
  assert.equal(canRead(rules, "/x/f.txt", ["group:a"]), false);
  assert.equal(canRead(rules, "/y/f.txt", ["group:a"]), true);
});

test("a file rule beats folder rules, unless a sealed folder is above it", () => {
  const open = [r("/x/", ["group:b"]), { file: "/x/f.txt", readers: ["group:c"] }];
  assert.equal(canRead(open, "/x/f.txt", ["group:c"]), true);
  const sealed = [r("/x/", ["group:b"], true), { file: "/x/f.txt", readers: ["group:c"] }];
  assert.equal(canRead(sealed, "/x/f.txt", ["group:c"]), false);
  assert.equal(canRead(sealed, "/x/f.txt", ["group:b"]), true);
});

test("the highest sealed folder governs everything below it", () => {
  const rules = [r("/x/", ["group:a"], true), r("/x/y/", ["group:b"], true)];
  assert.equal(governingRule(rules, "/x/y/f.txt").folder, "/x/");
});

test("folder prefixes match whole segments, and paths are case-sensitive", () => {
  const rules = [r("/", []), r("/hr/", ["group:hr"])];
  assert.equal(canRead(rules, "/hr/a.pdf", ["group:hr"]), true);
  assert.equal(canRead(rules, "/hrm/a.pdf", ["group:hr"]), false);
  assert.equal(canRead(rules, "/HR/a.pdf", ["group:hr"]), false);
});

test("the pilot's rules separate editors and marketing", () => {
  const ed = PERSONAS.editor.principals, mk = PERSONAS.marketing.principals, pm = PERSONAS.program_manager.principals;
  const draft = "/editorial/films/saltglass-3-lowtide/draft-v4.txt";
  const brief = "/marketing/campaigns/saltglass-3/campaign-brief.txt";
  const bible = "/shared/series-bible.txt";
  assert.equal(canRead(ACCESS_RULES, draft, ed), true);
  assert.equal(canRead(ACCESS_RULES, draft, mk), false);
  assert.equal(canRead(ACCESS_RULES, brief, mk), true);
  assert.equal(canRead(ACCESS_RULES, brief, ed), false);
  for (const p of [ed, mk, pm]) assert.equal(canRead(ACCESS_RULES, bible, p), true);
  assert.equal(canRead(ACCESS_RULES, "/stray.txt", pm), false, "files outside the three folders are readable by nobody");
  assert.equal(canRead(ACCESS_RULES, draft, []), false);
});
