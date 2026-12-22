#!/usr/bin/env node
/**
 * The mock Graphon Engine as an HTTP server, for local development only.
 * The logic lives in lib/mock-core.mjs, which the app's demo mode also uses.
 *
 *   node scripts/mock-engine.mjs [port] [--seed]     (default 8787)
 *
 * --seed runs setup against the mock once it is listening, so it starts with
 * the sample files and rules.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createMockEngine, mockId } from "../lib/mock-core.mjs";

const port = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 8787);
const mock = createMockEngine({
  upload: (fileId, secret) => `http://localhost:${port}/mock-upload/${fileId}?sig=${secret}`,
  download: (fileId) => `http://localhost:${port}/mock-download/${fileId}`,
});

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const chunks = [];
  for await (const ch of req) chunks.push(ch);

  const dl = url.pathname.match(/^\/mock-download\/([^/]+)$/);
  if (dl && req.method === "GET") {
    const file = mock.fileBytes(dl[1]);
    if (!file) return res.writeHead(404).end("Not found");
    res.writeHead(200, { "Content-Type": file.contentType });
    return res.end(file.body);
  }
  // The signed upload URL: no Engine key, just the signature in the URL.
  const up = url.pathname.match(/^\/mock-upload\/([^/]+)$/);
  if (up && req.method === "PUT") {
    const status = mock.receiveUpload(up[1], url.searchParams.get("sig"), Buffer.concat(chunks));
    return res.writeHead(status).end(status === 200 ? "" : "Upload URL invalid or expired");
  }

  const reply = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(data == null ? "" : JSON.stringify(data));
  };
  if (!/^Bearer \S+/.test(req.headers.authorization ?? "")) {
    return reply(401, { error: { code: "unauthenticated", message: "Missing key.", request_id: mockId("req"), retryable: false, details: {} } });
  }
  let body;
  try {
    body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
  } catch {
    return reply(400, { error: { code: "invalid_request", message: "Body is not JSON.", request_id: mockId("req"), retryable: false, details: {} } });
  }
  const [status, data] = await mock.call(req.method, url, body);
  reply(status, data);
}).listen(port, () => {
  console.log(`Mock Engine on http://localhost:${port} (in memory, for local development only)`);
  if (process.argv.includes("--seed")) {
    const setup = fileURLToPath(new URL("./setup.mjs", import.meta.url));
    const child = spawn(process.execPath, [setup, "--skip-key", "--no-wait"], {
      env: { ...process.env, GRAPHON_ENGINE_URL: `http://localhost:${port}`, GRAPHON_ENGINE_CLUSTER_KEY: "mock-cluster" },
      stdio: ["ignore", "ignore", "inherit"],
    });
    child.on("exit", (code) => console.log(code === 0 ? "Seeded the sample files and rules." : `Seeding failed (exit ${code}).`));
  }
});
