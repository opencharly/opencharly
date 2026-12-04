// temp-root.mjs — one temporary root per gate process, removed on every exit.
//
// `/tmp` is one quota shared by every session and every charly run on a host, so a gate that
// leaves its temps behind fills it for everyone (opencharly/opencharly#1463). `useTempRoot`
// creates the root, points TMPDIR at it — so `os.tmpdir()` and every process the gate spawns
// land inside it — and removes it on the normal end, on `process.exit`, and on SIGINT, SIGTERM
// and SIGHUP.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SIGNALS = [
  ["SIGINT", 130],
  ["SIGTERM", 143],
  ["SIGHUP", 129],
];

/** Create this process's temp root under the current TMPDIR and return its path. */
export function useTempRoot(prefix) {
  const root = mkdtempSync(join(tmpdir(), `${prefix}-`));
  process.env.TMPDIR = root;
  process.on("exit", () => rmSync(root, { recursive: true, force: true }));
  for (const [signal, code] of SIGNALS) process.on(signal, () => process.exit(code));
  return root;
}
