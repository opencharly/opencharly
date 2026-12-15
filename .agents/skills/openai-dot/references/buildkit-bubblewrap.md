# BuildKit images in native Bubblewrap on Dot

## What is verified

| Path | Desktop | Managed cloud |
| --- | --- | --- |
| Sandboxed rootless BuildKit with a real COPY and RUN | Builds a standard OCI archive. | No worker started on the measured host. |
| That exact OCI archive, verified then unpacked rootlessly | Direct Bubblewrap launch passed. | Direct Bubblewrap launch passed. |
| StoreKit archive staging by immutable artifact key | Real BuildKit marker, read-only root, UID 1000. | Same image, same marker and exit 0. |
| Installed Charly build/deploy using this native driver | Not yet verified. | Not yet verified. |

The managed worker probe failed inside Bubblewrap at nested user namespaces.
Outside Bubblewrap it failed creating RootlessKit runtime state, including its
lock with the directory pre-created. A separate named Unix socket probe
returned EPERM before bind. A launched OCI payload is not proof the worker can
build. Do not use another room's socket, weaken process isolation or switch to
QEMU to report success. See the [paired run](https://github.com/opencharly/opencharly/issues/1953#issuecomment-7750037314)
and the [managed worker RCA](https://github.com/opencharly/plugin-build/issues/102#issuecomment-7749792046).

## Build the synthetic proof image on a supported host

Use a clean, disposable working directory. Prerequisites: Go, Python 3,
RootlessKit, BuildKit tools and a working unprivileged native OCI worker.
Keep the process sandbox enabled. There is no registry, network, credential or
container-engine import in this proof. Do not run it in an existing build tree.

```sh
set -eu
mkdir fixture
cat >fixture/main.go <<'GO'
package main

import (
    "errors"
    "fmt"
    "os"
    "syscall"
)

func main() {
    if len(os.Args) != 2 { panic("expected build or run") }
    if os.Args[1] == "build" {
        for _, d := range []string{"/proc", "/tmp"} {
            if err := os.MkdirAll(d, 0755); err != nil { panic(err) }
        }
        if err := os.WriteFile("/build-proof", []byte("made-by-buildkit-run"), 0444); err != nil { panic(err) }
        return
    }
    got, err := os.ReadFile("/build-proof")
    if err != nil || string(got) != "made-by-buildkit-run" { panic("missing BuildKit RUN marker") }
    f, err := os.OpenFile("/host-check", os.O_WRONLY|os.O_CREATE, 0600)
    if f != nil { _ = f.Close() }
    if !errors.Is(err, syscall.EROFS) || os.Getuid() != 1000 { panic("expected read-only root and UID 1000") }
    fmt.Println("Bubblewrap consumed exact BuildKit RUN marker; uid=1000 read-only=true")
}
GO
CGO_ENABLED=0 GOWORK=off go build -trimpath -o fixture/app fixture/main.go
rm fixture/main.go
cat >fixture/Dockerfile <<'DOCKER'
FROM scratch
COPY app /app
RUN ["/app","build"]
USER 1000:1000
ENTRYPOINT ["/app", "run"]
DOCKER
python3 - <<'PY'
import json, os, pathlib, signal, subprocess, time

p = pathlib.Path.cwd()
addr = "unix://" + str(p / "buildkit.sock")
with open("buildkitd.log", "w") as log:
    worker = subprocess.Popen([
        "rootlesskit", "--net=none", "--state-dir", str(p / "rk"),
        "buildkitd", "--root", str(p / "state"), "--addr", addr,
        "--oci-worker=true", "--containerd-worker=false", "--oci-worker-snapshotter=native", "--cdi-disabled",
    ], stdout=log, stderr=log, start_new_session=True)
try:
    cli = ["buildctl", "--addr", addr]
    last_status = "listener absent"
    for _ in range(40):
        if worker.poll() is not None:
            raise SystemExit("BuildKit did not start; read buildkitd.log")
        if (p / "buildkit.sock").is_socket():
            v = subprocess.run(cli + ["debug", "workers", "--format", "{{json .}}"], capture_output=True, text=True, timeout=5)
            last_status = "debug workers rc=" + str(v.returncode)
            if v.returncode == 0:
                break
        time.sleep(.25)
    else:
        raise SystemExit("BuildKit worker not ready (" + last_status + "); read buildkitd.log")
    labels = [w["labels"] for w in json.loads(v.stdout)]
    process_modes = [m.get("org.mobyproject.buildkit.worker.oci.process-mode") for m in labels]
    if process_modes != ["sandbox"]:
        raise SystemExit("Expected one sandboxed OCI worker")
    print("BuildKit OCI process-mode: sandbox", flush=True)
    subprocess.run(cli + [
        "build", "--frontend", "dockerfile.v0", "--progress", "plain",
        "--local", "context=fixture", "--local", "dockerfile=fixture",
        "--output", "type=oci,dest=image.oci",
    ], check=True, timeout=60)
finally:
    if worker.poll() is None:
        os.killpg(worker.pid, signal.SIGTERM)
        try:
            worker.wait(timeout=4)
        except subprocess.TimeoutExpired:
            os.killpg(worker.pid, signal.SIGKILL)
            worker.wait()
PY
sha256sum image.oci
```

Record the printed archive SHA256. If deploying elsewhere, transfer only this
synthetic archive via an authorized file transfer. Retain the original digest;
do not compare hashes of independent rebuilds as if they were the same image.

## Verify and run the exact proof archive on either host

In a second clean scratch directory, put the copied `image.oci` there. Set
`EXPECTED_ARCHIVE_SHA256` to the hash recorded **on the build host**, not a fresh
hash from the recipient. This fixture is single-platform and expects Linux
amd64 on the measured hosts. Run the proof as invoking UID 1000, which
`--map-current-user` preserves. Prerequisites: Python 3.12+, umoci, unshare and
Bubblewrap with `--assert-userns-disabled`. Use the tool version supplied and
approved for the current host. This script is for the known synthetic fixture,
not an unpacker for arbitrary foreign archives or VM disks.

```sh
set -eu
: "${EXPECTED_ARCHIVE_SHA256:?record the original build archive hash first}"
printf '%s  %s\n' "$EXPECTED_ARCHIVE_SHA256" image.oci | sha256sum -c
python3 - <<'PY'
import hashlib, json, pathlib, tarfile

with tarfile.open("image.oci") as blob:
    blob.extractall("layout", filter="data")
root = pathlib.Path("layout")
index_file = root / "index.json"
index = json.loads(index_file.read_text())
assert len(index["manifests"]) == 1
desc = index["manifests"][0]

def verify(d):
    algo, expected = d["digest"].split(":")
    assert algo == "sha256" and len(expected) == 64
    assert all(c in "0123456789abcdef" for c in expected)
    raw = (root / "blobs" / algo / expected).read_bytes()
    assert len(raw) == d["size"] and hashlib.sha256(raw).hexdigest() == expected
    return raw

manifest = json.loads(verify(desc))
cfg = json.loads(verify(manifest["config"]))
assert (cfg["os"], cfg["architecture"]) == ("linux", "amd64")
for layer in manifest["layers"]:
    verify(layer)
print("verified OCI manifest", desc["digest"])
desc.setdefault("annotations", {})["org.opencontainers.image.ref.name"] = "proof"
index_file.write_text(json.dumps(index))
PY
umoci unpack --rootless --image layout:proof bundle
timeout 12 unshare --user --map-current-user --net -- bwrap \
  --unshare-user --unshare-pid --disable-userns --assert-userns-disabled \
  --die-with-parent --clearenv --ro-bind "$PWD/bundle/rootfs" / \
  --proc /proc --tmpfs /tmp -- /app run
```

Expected: that exact OCI manifest passes verification, the marker line prints
with UID 1000 and a read-only root, and the command exits 0. Stop on a mismatch
or a denied namespace. Clean up only the disposable proof directories.

## Charly integration and stop conditions

The Charly image store's immutable artifact key identifies the stored OCI
index, **not** the child manifest or the archive hash. Read the published key
from the same producer operation; do not re-resolve a mutable tag after the
build or use a child manifest as an artifact key. Use a private unpack
selector only after verifying the graph, not to rewrite the stored artifact.
[Producer gap](https://github.com/opencharly/sdk/issues/880).

As of this measured result, [BuildKit output wiring](https://github.com/opencharly/plugin-build/issues/102)
and [keeper-selected Bubblewrap deployment](https://github.com/opencharly/opencharly/issues/1953)
are open. Do not give a nonexistent Charly flag, a private host setup, or a
standalone fixture as proof of an installed CLI. Product acceptance is a real
Charly build, OCI publish by digest, native deploy of that exact artifact,
marker read, readiness/access and owned teardown; record each on both hosts.
