/** Read and update .env.local without ever printing a value. */
import { readFileSync, writeFileSync, existsSync, chmodSync } from "node:fs";

export function setEnvValue(file, name, value) {
  const lines = existsSync(file) ? readFileSync(file, "utf8").split("\n") : [];
  const line = `${name}=${value}`;
  const i = lines.findIndex((l) => l.startsWith(`${name}=`));
  if (i >= 0) lines[i] = line;
  else {
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    lines.push(line, "");
  }
  writeFileSync(file, lines.join("\n"), { mode: 0o600 });
  chmodSync(file, 0o600);
}
