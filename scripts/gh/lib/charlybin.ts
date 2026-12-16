import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** The umbrella checkout this file lives in: scripts/gh/lib/ -> the repository root. */
export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/**
 * Which `charly` a coordination command runs. `CHARLY_BIN` wins; then the checkout's own
 * `charly/bin/charly`, so a session proves against the binary its source built (C10, "binary
 * equals source"); then `charly` on PATH, for a fresh clone that has built nothing.
 */
export function resolveCharlyBinary(env: NodeJS.ProcessEnv = process.env, root = REPO_ROOT): string {
  if (env.CHARLY_BIN) return env.CHARLY_BIN;
  const built = join(root, "charly", "bin", "charly");
  return existsSync(built) ? built : "charly";
}
