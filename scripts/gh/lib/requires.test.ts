import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { hostCapabilities } from "./requires.ts";

// What a host can prove is read from its files and by running each program once. The tests give a
// root of their own and say which programs work, so they hold on any host.

const root = mkdtempSync(join(tmpdir(), "requires-"));
after(() => rmSync(root, { recursive: true, force: true }));
let hosts = 0;

/** A host with these files, where the named programs work. */
function host(files: Record<string, string>, programs: string[] = [], arch = "x64"): string[] {
  const dir = join(root, `host${hosts++}`);
  mkdirSync(dir);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return hostCapabilities(dir, ([program]) => programs.includes(program), arch).map((label) => label.replace("requires:", ""));
}

test("a bare host proves its architecture and local work", () => {
  assert.deepEqual(host({}), ["amd64", "local"]);
  assert.deepEqual(host({}, [], "arm64"), ["arm64", "local"]);
  assert.deepEqual(host({}, [], "riscv64"), ["local"]);
});

test("the distribution is the ID of os-release, with or without quotes", () => {
  assert.deepEqual(host({ "etc/os-release": 'NAME="Fedora Linux"\nID_LIKE=x\nVERSION_ID=44\nID=fedora\n' }), ["amd64", "distro-fedora", "local"]);
  assert.deepEqual(host({ "etc/os-release": 'ID="almalinux"\n' }), ["amd64", "distro-almalinux", "local"]);
});

test("a GPU counts when the driver of its vendor drives a device", () => {
  const device = (driver: string) => ({ [`sys/bus/pci/drivers/${driver}/0000:01:00.0`]: "" });
  assert.deepEqual(host(device("nvidia")), ["amd64", "gpu-nvidia", "local"]);
  assert.deepEqual(host(device("amdgpu")), ["amd64", "gpu-amd", "local"]);
  assert.deepEqual(host(device("i915")), ["amd64", "gpu-intel", "local"]);
  assert.deepEqual(host(device("xe")), ["amd64", "gpu-intel", "local"]);
  assert.deepEqual(host(device("vfio-pci")), ["amd64", "local"]);
  assert.deepEqual(host({ "sys/bus/pci/drivers/nvidia/bind": "" }), ["amd64", "local"]);
});

test("KVM is its device", () => {
  assert.deepEqual(host({ "dev/kvm": "" }), ["amd64", "kvm", "local"]);
});

test("an engine or a virtual machine backend counts when its program works", () => {
  assert.deepEqual(host({}, ["podman"]), ["amd64", "local", "podman"]);
  assert.deepEqual(host({}, ["docker"]), ["amd64", "docker", "local"]);
  assert.deepEqual(host({}, ["nerdctl"]), ["amd64", "containerd", "local"]);
  assert.deepEqual(host({}, ["virsh"]), ["amd64", "libvirt", "local", "vm"]);
  assert.deepEqual(host({}, ["qemu-img"]), ["amd64", "local", "qemu", "vm"]);
  assert.deepEqual(host({}, ["krun"]), ["amd64", "krun", "local", "vm"]);
});

test("a container is not a bare host", () => {
  assert.deepEqual(host({ "run/.containerenv": "" }), ["amd64"]);
  assert.deepEqual(host({ ".dockerenv": "" }), ["amd64"]);
});

test("a program that is missing or fails does not count", () => {
  const path = process.env.PATH;
  const dir = join(root, "bin");
  mkdirSync(dir);
  writeFileSync(join(dir, "podman"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  writeFileSync(join(dir, "docker"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  process.env.PATH = `${dir}`;
  try {
    const words = hostCapabilities(dir, undefined, "x64");
    assert.deepEqual(words, ["requires:amd64", "requires:docker", "requires:local"]);
  } finally {
    process.env.PATH = path;
  }
});
