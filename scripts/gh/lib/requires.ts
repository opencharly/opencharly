/**
 * requires.ts — the `requires:` label axis in the coordination tools.
 *
 * The axis and its VALUES are owned by opencharly/.github (`labels/taxonomy.json`); this module
 * never restates the value list. It owns three things:
 *
 *   - which issue labels ARE requirements (`requiresLabels`), and whether a member's declared
 *     capabilities satisfy them (`satisfied`, a subset test in which `requires:none` is always
 *     satisfiable);
 *   - the map from `charly doctor --json`'s `hive` facts to the labels a profile carries
 *     (`factsToCapabilities`) — facts are the doctor's, labels are the taxonomy's, and this is
 *     the one place they meet;
 *   - the per-host profile file (`readProfile` / `writeProfile` / `defaultProfilePath`).
 *
 * A fact the doctor reports but the taxonomy does not label is NOT emitted (for example the
 * doctor reports every present device word, while the minimal gate set labels only `kvm`).
 */
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { UsageError } from "./watch.ts";

export const REQUIRES_AXIS = "requires";
export const REQUIRES_PREFIX = `${REQUIRES_AXIS}:`;
export const REQUIRES_NONE = `${REQUIRES_AXIS}:none`;
export const PROFILE_ENV = "CHARLY_HIVE_PROFILE";

/** The device words the taxonomy labels (the minimal gate set carries kvm; the doctor reports more). */
const LABELED_DEVICES = new Set(["kvm"]);

/** The `hive` block `charly doctor --json` reports (see plugin-doctor's DoctorOutput). */
export interface HiveFacts {
  arch?: string;
  distro?: string;
  gpu?: string[];
  devices?: string[];
  engines?: string[];
  vm_backends?: string[];
  vm?: boolean;
  local?: boolean;
}

/** The `requires:` labels an item carries. */
export function requiresLabels(labels: string[]): string[] {
  return labels.filter((l) => l.startsWith(REQUIRES_PREFIX));
}

/** Whether a declared capability set satisfies every requirement. `requires:none` always does. */
export function satisfied(required: string[], capabilities: string[]): { ok: boolean; missing: string[] } {
  const have = new Set(capabilities);
  const missing = required.filter((r) => r !== REQUIRES_NONE && !have.has(r));
  return { ok: missing.length === 0, missing };
}

/** Map the doctor's host facts to the `requires:` labels a profile carries. */
export function factsToCapabilities(f: HiveFacts): string[] {
  const out = new Set<string>();
  if (f.arch) out.add(`${REQUIRES_PREFIX}${f.arch}`);
  if (f.distro) out.add(`${REQUIRES_PREFIX}distro-${f.distro}`);
  for (const gpu of f.gpu ?? []) out.add(`${REQUIRES_PREFIX}gpu-${gpu}`);
  for (const device of f.devices ?? []) if (LABELED_DEVICES.has(device)) out.add(`${REQUIRES_PREFIX}${device}`);
  if (f.vm) out.add(`${REQUIRES_PREFIX}vm`);
  for (const backend of f.vm_backends ?? []) out.add(`${REQUIRES_PREFIX}${backend}`);
  for (const engine of f.engines ?? []) out.add(`${REQUIRES_PREFIX}${engine}`);
  if (f.local) out.add(`${REQUIRES_PREFIX}local`);
  return [...out].sort();
}

/** Where a host's profile lives unless named: `$XDG_CONFIG_HOME/charly/hive-capabilities.json`. */
export function defaultProfilePath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.XDG_CONFIG_HOME || join(env.HOME || "", ".config");
  return join(base, "charly", "hive-capabilities.json");
}

/** Read a profile file: `{"capabilities": [...]}` or a bare array of `requires:` labels. */
export function readProfile(path: string): string[] {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch (e: any) {
    throw new UsageError(`cannot read the capability profile ${path} (${e?.message ?? e}) — write one with 'profile --from-doctor --write'`);
  }
  let doc: any;
  try {
    doc = JSON.parse(raw);
  } catch (e: any) {
    throw new UsageError(`the capability profile ${path} is not JSON: ${e.message}`);
  }
  const caps = Array.isArray(doc) ? doc : doc?.capabilities;
  if (!Array.isArray(caps)) {
    throw new UsageError(`the capability profile ${path} must be {"capabilities": [...]} or an array`);
  }
  const values = caps.map(String);
  const bad = values.filter((c) => !c.startsWith(REQUIRES_PREFIX));
  if (bad.length) throw new UsageError(`the capability profile ${path} carries non-requires values: ${bad.join(", ")}`);
  return values;
}

/** Write a profile file, creating its directory. */
export function writeProfile(path: string, capabilities: string[]): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify({ capabilities }, null, 2) + "\n");
}

function execFileText(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: "utf8", maxBuffer: 8 << 20 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });
}

/** Run `charly doctor --json` and return its `hive` facts. */
export async function runCharlyDoctor(charly: string = process.env.CHARLY_BIN || "charly"): Promise<HiveFacts> {
  let text: string;
  try {
    text = await execFileText(charly, ["doctor", "--json"]);
  } catch (e: any) {
    throw new UsageError(`'${charly} doctor --json' failed (${e?.message ?? e}) — install charly, or pass an explicit profile with --profile <file>`);
  }
  let doc: any;
  try {
    doc = JSON.parse(text);
  } catch (e: any) {
    throw new UsageError(`'${charly} doctor --json' did not print JSON: ${e.message}`);
  }
  const hive = doc?.hive;
  if (!hive || typeof hive !== "object") {
    throw new UsageError(`'${charly} doctor --json' reports no hive block — the pinned charly's doctor predates it; pass an explicit profile with --profile <file>`);
  }
  return hive as HiveFacts;
}
