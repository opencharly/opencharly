/**
 * requires.ts — the `requires:` label axis in the coordination tools.
 *
 * The axis and its VALUES are owned by opencharly/.github (`labels/taxonomy.json`); this module
 * never restates the value list. It owns three things:
 *
 *   - which issue labels ARE requirements (`requiresLabels`), and whether a member's declared
 *     capabilities satisfy them (`satisfied`, a subset test in which `requires:none` is always
 *     satisfiable);
 *   - which labels this host can prove (`hostCapabilities`), read from the host itself; `cli.ts
 *     profile` keeps those the taxonomy has;
 *   - the per-host profile file (`readProfile` / `writeProfile` / `defaultProfilePath`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { UsageError } from "./watch.ts";

export const REQUIRES_AXIS = "requires";
export const REQUIRES_PREFIX = `${REQUIRES_AXIS}:`;
export const REQUIRES_NONE = `${REQUIRES_AXIS}:none`;
export const PROFILE_ENV = "CHARLY_HIVE_PROFILE";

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

/** The engine and virtual machine words, each with the command that shows it can be used here. */
const PROGRAMS: Record<string, string[]> = {
  podman: ["podman", "info"],
  docker: ["docker", "info"],
  containerd: ["nerdctl", "info"], // the engine word containerd drives nerdctl
  libvirt: ["virsh", "--version"],
  qemu: ["qemu-img", "--version"],
  krun: ["krun", "--version"],
};
const VM_WORDS = ["libvirt", "qemu", "krun"];
/** The kernel driver that makes a GPU of each vendor usable. */
const GPU_DRIVERS: Record<string, string[]> = { nvidia: ["nvidia"], amd: ["amdgpu"], intel: ["i915", "xe"] };

/**
 * The `requires:` labels this host can prove. `root` is where its files are read, and `works` says
 * whether a command ends well.
 */
export function hostCapabilities(root = "/", works: (argv: string[]) => boolean = endsWell, arch: string = process.arch): string[] {
  const at = (path: string) => join(root, path);
  const words: string[] = [];
  const cpu = { x64: "amd64", arm64: "arm64" }[arch];
  if (cpu) words.push(cpu);
  const id = existsSync(at("etc/os-release")) && /^ID="?([a-z0-9._-]+)"?$/m.exec(readFileSync(at("etc/os-release"), "utf8"));
  if (id) words.push(`distro-${id[1]}`);
  for (const [vendor, drivers] of Object.entries(GPU_DRIVERS)) {
    if (drivers.some((d) => hasDevice(at(`sys/bus/pci/drivers/${d}`)))) words.push(`gpu-${vendor}`);
  }
  if (existsSync(at("dev/kvm"))) words.push("kvm");
  const programs = Object.keys(PROGRAMS).filter((word) => works(PROGRAMS[word]));
  words.push(...programs);
  if (programs.some((word) => VM_WORDS.includes(word))) words.push("vm");
  if (!existsSync(at("run/.containerenv")) && !existsSync(at(".dockerenv"))) words.push("local");
  return words.map((word) => REQUIRES_PREFIX + word).sort();
}

/** Whether a PCI driver of the kernel drives a device: its directory links to each by its address. */
function hasDevice(driver: string): boolean {
  return existsSync(driver) && readdirSync(driver).some((name) => /^[0-9a-f]{4,}:/.test(name));
}

function endsWell([program, ...args]: string[]): boolean {
  return spawnSync(program, args, { stdio: "ignore" }).status === 0;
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
    throw new UsageError(`cannot read the capability profile ${path} (${e?.message ?? e}) — write one with 'profile --write'`);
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
