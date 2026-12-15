import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// The `issue` command's label line is the one fact a dry run decides without GitHub. `requires:`
// is an OPTIONAL axis (`.agents/skills/issues/references/labels.md`): it is written when the filer
// passes one, and `requires:none` says the filer CHECKED and needs nothing — never a default the
// wrapper invents (opencharly/opencharly#1729).
const cli = new URL("../cli.ts", import.meta.url).pathname;

function dryRun(...extra: string[]): string {
  const home = mkdtempSync(join(tmpdir(), "charly-issue-"));
  try {
    return execFileSync(process.execPath, [
      cli, "issue", "--repo", "opencharly/charly", "--title", "t",
      "--category", "category:runtime", "--type", "type:fix", "--basis", "basis:behavior",
      "--problem", "p", "--observed", "o", "--expected", "e",
      "--agent", "test-agent", "--model", "Test Model", "--harness", "test", "--session", "s-1",
      "--confidence", "analysed on a live system",
      "--dry-run", ...extra,
    ], { encoding: "utf8", env: { ...process.env, HOME: home, XDG_STATE_HOME: home, XDG_CONFIG_HOME: home } });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

test("issue writes no requires: label when --requires is absent", () => {
  const out = dryRun();
  const line = out.split("\n").find((l) => l.startsWith("labels: "));
  assert.ok(line, `no labels line in:\n${out}`);
  assert.equal(line, "labels: category:runtime, type:fix, basis:behavior");
});

test("issue writes the requires: labels the filer passes", () => {
  const out = dryRun("--requires", "requires:podman,requires:kvm");
  const line = out.split("\n").find((l) => l.startsWith("labels: "));
  assert.equal(line, "labels: category:runtime, type:fix, basis:behavior, requires:podman, requires:kvm");
});
