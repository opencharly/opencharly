import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { resolveCharlyBinary } from "./charlybin.ts";

test("CHARLY_BIN wins over the checkout's build", () => {
  const root = mkdtempSync(join(tmpdir(), "charly-bin-"));
  try {
    mkdirSync(join(root, "charly", "bin"), { recursive: true });
    writeFileSync(join(root, "charly", "bin", "charly"), "");
    assert.equal(resolveCharlyBinary({ CHARLY_BIN: "/opt/charly" } as NodeJS.ProcessEnv, root), "/opt/charly");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the checkout's own build is used when it exists", () => {
  const root = mkdtempSync(join(tmpdir(), "charly-bin-"));
  try {
    mkdirSync(join(root, "charly", "bin"), { recursive: true });
    writeFileSync(join(root, "charly", "bin", "charly"), "");
    assert.equal(resolveCharlyBinary({} as NodeJS.ProcessEnv, root), join(root, "charly", "bin", "charly"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a clone with no build falls back to charly on PATH", () => {
  const root = mkdtempSync(join(tmpdir(), "charly-bin-"));
  try {
    assert.equal(resolveCharlyBinary({} as NodeJS.ProcessEnv, root), "charly");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
