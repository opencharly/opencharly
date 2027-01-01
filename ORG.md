# The OpenCharly org map

`opencharly/opencharly` is the org-level umbrella: it pins the OpenCharly repos as git
submodules — gitlinks — flat at its root, so the submodule path equals the repo name for all
but one alias: `.github` is pinned at the `dotgithub/` path. This file is the inventory of
those pins.

Every submodule is listed in this map, grouped by what it is. Each class has its placement rule,
stated in the repo's class or prefix where it has one, and any repo that takes none sits in the
product-and-tooling class where its row says so. The rule itself is stated once in
the rulebook ([AGENTS.md](AGENTS.md), the *Repo classes and naming* mandate); this map only *places* each class. A change
that adds, renames or retires a submodule changes its row here in the same commit.

The words the classes are described in — word, node, plugin, release, box,
check and copy — are taught in [GUIDANCE.md](GUIDANCE.md); [DESIGN.md](DESIGN.md) has
their exact definitions.

| class | prefix | repos | what that class holds |
|---|---|---|---|
| core and contract, with the shared plugin binary | bare names | 6 | the core binary, the shared plugin binary, the contract module, the SDK, the generated corpus, the site |
| distro image families | `distro-` | 5 | an operating system's image: its base and builder, the words only it serves, its `vm` nodes and their checks |
| package repositories | `charly-`, `pkg-` | 8 | the published native package repos, the packaging sources they are built from, and the plugin that generates them |
| product families | `layer-` | 107 | ONE product family, with its own files beside it, and its image, its `vm` node and their checks where it has them |
| plugins | `plugin-` | 128 | the plugin that serves one word, one command or one type of values, with what belongs to it, named after it (D-TEXT-4, D-CHARLY-1) |
| pods | `pod-` | 45 | ONE node whose word is `pod` — a box that runs something |
| virtual machines | `vm-` | 2 | nodes whose word is `vm` and that make the machines of a cluster; any other one lies with the image or product family to which it belongs |
| standalone boxes | `box-` | 0 | ONE node that is a box, and its checks, where it belongs to no distro or product family |
| cloud environments | `cloud-` | 0 | a cloud-environment family: the generic cloud word, one target word per cloud, what each plans and runs, and their checks |
| data | `asset-` | 1 | what one pipeline publishes, and nothing authored by hand |
| product and tooling | bare or product-specific | 11 | appliances, the org's shared workflows, the plugin for OpenClaw, vendored upstream forks |

Two repositories are deliberately **not** listed as their own-name submodules:

- `opencharly/opencharly` itself — the umbrella cannot pin itself; it *is* this repo.
- `opencharly/.github` — the org-wide community-health defaults and the reusable
  validation/merge workflows every repo inherits. It is pinned at the `dotgithub/` path, so
  this repo's own `.github/workflows/` stays free for its CI dispatchers.

`heroic-heroic` is archived and intentionally not a submodule. Two sections carry one member
each that does not share their prefix, and both are named after what they do rather than what
they were born as: `charly-registry/` sits with the plugins, because it *is* the `charly
registry` command plugin, and `plugin-generate-packages/` sits with the package repositories.

The small classes carry a `role` column. The three large ones — product families, plugins, pods —
are grouped by theme instead, so the heading answers "what is this group for?" and the rows stay
a scannable index. Their themes:

- **product families** — the OS and bootstrapping families, kubernetes, language runtimes, GPU/ML,
  AI agents, dev tooling, productivity CLIs, security and connectivity,
  desktops and terminals, desktop fixings, charly itself, the families for checks and fixtures,
  data and vector storage, and the documentation site's toolchain with the remote-execution client;
- **plugins** — boxes and authoring, places and engines, check and control words,
  host and service primitives, types of values, core plumbing, agents and terminals,
  service management;
- **pods** — desktops and compositors, desktop fixings, AI and ML services, data and
  infrastructure services, browsers and UI automation, charly's own tooling, and the fixtures of
  checks.

### Core and contract

6 repos — core, the shared plugin binary, the contract module, the SDK, the generated corpus and the site. Bare names are for core and contract repositories and appliances only; `charly-lib` shares the bare name of the core that it serves.

| path | repo | role |
|---|---|---|
| `charly/` | [charly](https://github.com/opencharly/charly) | Core — the one binary `charly`: it reads documents, asks words, compares, runs and records; core serves no word (D-CHARLY-1). |
| `charly-lib/` | [charly-lib](https://github.com/opencharly/charly-lib) | The shared multi-call binary: ONE program of the released charly that serves every plugin packed with the binary (`opencharly/sdk/charlylib`). |
| `docs/` | [docs](https://github.com/opencharly/docs) | The documentation site (Astro/Starlight), published at opencharly.ai; generated trees, never hand-edited. |
| `marketplace/` | [marketplace](https://github.com/opencharly/marketplace) | The GENERATED skill/agent/workflow corpus; every supported harness loads it natively. |
| `sdk/` | [sdk](https://github.com/opencharly/sdk) | The plugin SDK of the released core — the Go libraries a plugin's program builds on. |
| `spec/` | [spec](https://github.com/opencharly/spec) | The contract module — the CUE schema `DESIGN.cue` and the Go types generated from it, which core uses (D-TEXT-3) and which a plugin's `plugin.cue` may import (D-PLUGIN-3). |

### Distro image families

5 repos — each maps to a `box/<distro>` inside `charly`; their pins follow charly's own gitlinks (the pin contract's edge).

| path | repo | role |
|---|---|---|
| `distro-arch/` | [distro-arch](https://github.com/opencharly/distro-arch) | The Arch Linux image family — base, builder, the words only it serves, its `vm` nodes and their checks. |
| `distro-cachyos/` | [distro-cachyos](https://github.com/opencharly/distro-cachyos) | The CachyOS image family — the x86_64-v3 Arch derivative that every workstation-class image builds on. |
| `distro-debian/` | [distro-debian](https://github.com/opencharly/distro-debian) | The Debian 13 image family. |
| `distro-fedora/` | [distro-fedora](https://github.com/opencharly/distro-fedora) | The Fedora image family, including the RPM-Fusion nonfree base and the NVIDIA GPU base. |
| `distro-ubuntu/` | [distro-ubuntu](https://github.com/opencharly/distro-ubuntu) | The Ubuntu 24.04 image family. |

### Package repositories

8 repos — the published native package repos, the packaging sources they are built from, and the plugin that generates packaging material from a project.

| path | repo | role |
|---|---|---|
| `charly-arch/` | [charly-arch](https://github.com/opencharly/charly-arch) | Published native package repo (Arch). |
| `charly-debian/` | [charly-debian](https://github.com/opencharly/charly-debian) | Published native package repo (Debian). |
| `charly-fedora/` | [charly-fedora](https://github.com/opencharly/charly-fedora) | Published native package repo (Fedora). |
| `charly-ubuntu/` | [charly-ubuntu](https://github.com/opencharly/charly-ubuntu) | Published native package repo (Ubuntu). |
| `pkg-arch/` | [pkg-arch](https://github.com/opencharly/pkg-arch) | Arch PKGBUILD source for the `charly` binary. |
| `pkg-debian/` | [pkg-debian](https://github.com/opencharly/pkg-debian) | Debian/Ubuntu packaging source for the `charly` binary. |
| `pkg-fedora/` | [pkg-fedora](https://github.com/opencharly/pkg-fedora) | Fedora RPM packaging source for the `charly` binary. |
| `plugin-generate-packages/` | [plugin-generate-packages](https://github.com/opencharly/plugin-generate-packages) | The `generate-packages` plugin — turns a project into distro packaging material. |

### Product and tooling

11 repos — appliances, the org's shared workflows, the plugin for OpenClaw, and the vendored upstream forks.

| path | repo | role |
|---|---|---|
| `Qwen3-TTS/` | [Qwen3-TTS](https://github.com/opencharly/Qwen3-TTS) | Vendored fork of QwenLM/Qwen3-TTS: the speech library the `qwen3-tts` pod serves (patched: honest 0.6B `instruct` handling, a real `__version__`, a PEP-440 post-release). |
| `charly-streamer/` | [charly-streamer](https://github.com/opencharly/charly-streamer) | cstream — Hyprland desktops streamed to a browser over WebRTC (Rust streamer + leader). |
| `clawsweeper/` | [clawsweeper](https://github.com/opencharly/clawsweeper) | Vendored fork of openclaw/clawsweeper: scans the org's issues and PRs and proposes what to close. |
| `crabbox/` | [crabbox](https://github.com/opencharly/crabbox) | Vendored fork of openclaw/crabbox: warm a box, sync the diff, run the suite (remote execution). |
| `crabhelm/` | [crabhelm](https://github.com/opencharly/crabhelm) | Vendored fork of openclaw/crabhelm: the OpenClaw meta orchestrator. |
| `dotgithub/` | [.github](https://github.com/opencharly/.github) | opencharly/.github — the org-wide community-health defaults and the reusable validation/merge workflows. |
| `gst-wayland-display/` | [gst-wayland-display](https://github.com/opencharly/gst-wayland-display) | A micro Wayland compositor usable as a GStreamer plugin (the streaming capture path). |
| `openclaw/` | [openclaw](https://github.com/opencharly/openclaw) | Vendored fork of openclaw/openclaw: the agent gateway the `layer-openclaw` family packages. |
| `openclaw-enterprise/` | [openclaw-enterprise](https://github.com/opencharly/openclaw-enterprise) | Vendored fork of openclaw/openclaw-enterprise: the enterprise control plane for that gateway family. |
| `openclaw-plugin/` | [openclaw-plugin](https://github.com/opencharly/openclaw-plugin) | The plugin an OpenClaw Gateway installs to give its agent charly's tools. `plugin-openclaw` is the other direction: the word that checks a Gateway. |
| `pixelflux/` | [pixelflux](https://github.com/opencharly/pixelflux) | Patched pixelflux wl-screenshot/record library; its `pixelflux-screenshot` binary is one of the capture tools the `wl` word uses. |

The vendored forks are gated like every other landing repo: the org's fork ruleset
runs the same required `charly/pr-validator`, native auto-merge arms on PASS, and a
merge mints a CalVer tag at its squash commit. Upstream sync runs through
`opencharly/.github`'s `sync-forks.yml` (the App token), never a user-token
`gh repo sync`.

### Virtual machines

2 repos — the `vm` nodes that make the machines of a k3s cluster, plus their skills.

| path | repo | role |
|---|---|---|
| `vm-k3s-agent/` | [vm-k3s-agent](https://github.com/opencharly/vm-k3s-agent) | A `vm` node for the k3s worker. |
| `vm-k3s-server/` | [vm-k3s-server](https://github.com/opencharly/vm-k3s-server) | A `vm` node for the k3s control-plane. |

### Data

1 repo — what one pipeline publishes, and nothing authored by hand.

| path | repo | role |
|---|---|---|
| `asset-dgm-data/` | [asset-dgm-data](https://github.com/opencharly/asset-dgm-data) | The DGM record and each wave's read, as the `dgm` pipeline publishes them. |

### Product families: OS bases, bootstrapping and packaging

8 repos — the distro bases' own build machinery, package sources and the pacstrap/debootstrap builders.

| path | repo |
|---|---|
| `layer-cachyos-extras/` | [opencharly/layer-cachyos-extras](https://github.com/opencharly/layer-cachyos-extras) |
| `layer-container-nesting/` | [opencharly/layer-container-nesting](https://github.com/opencharly/layer-container-nesting) |
| `layer-debootstrap-builder/` | [opencharly/layer-debootstrap-builder](https://github.com/opencharly/layer-debootstrap-builder) |
| `layer-docker-ce/` | [opencharly/layer-docker-ce](https://github.com/opencharly/layer-docker-ce) |
| `layer-nerdctl/` | [opencharly/layer-nerdctl](https://github.com/opencharly/layer-nerdctl) |
| `layer-pacstrap-builder/` | [opencharly/layer-pacstrap-builder](https://github.com/opencharly/layer-pacstrap-builder) |
| `layer-rpmfusion/` | [opencharly/layer-rpmfusion](https://github.com/opencharly/layer-rpmfusion) |
| `layer-yay/` | [opencharly/layer-yay](https://github.com/opencharly/layer-yay) |

### Product families: Kubernetes

7 repos — k3s, kind, kubevirt and the cluster-side words a `kubernetes` node rides.

| path | repo |
|---|---|
| `layer-helm-chart/` | [opencharly/layer-helm-chart](https://github.com/opencharly/layer-helm-chart) |
| `layer-k3s/` | [opencharly/layer-k3s](https://github.com/opencharly/layer-k3s) |
| `layer-k3s-kernel/` | [opencharly/layer-k3s-kernel](https://github.com/opencharly/layer-k3s-kernel) |
| `layer-kind/` | [opencharly/layer-kind](https://github.com/opencharly/layer-kind) |
| `layer-kubernetes/` | [opencharly/layer-kubernetes](https://github.com/opencharly/layer-kubernetes) |
| `layer-kubevirt/` | [opencharly/layer-kubevirt](https://github.com/opencharly/layer-kubevirt) |
| `layer-kubevirt-operator/` | [opencharly/layer-kubevirt-operator](https://github.com/opencharly/layer-kubevirt-operator) |

### Product families: Language runtimes and build toolchains

11 repos — the compilers, interpreters and package managers a product family builds with.

| path | repo |
|---|---|
| `layer-build-toolchain/` | [opencharly/layer-build-toolchain](https://github.com/opencharly/layer-build-toolchain) |
| `layer-golang/` | [opencharly/layer-golang](https://github.com/opencharly/layer-golang) |
| `layer-java-openjdk/` | [opencharly/layer-java-openjdk](https://github.com/opencharly/layer-java-openjdk) |
| `layer-language-runtimes/` | [opencharly/layer-language-runtimes](https://github.com/opencharly/layer-language-runtimes) |
| `layer-nodejs/` | [opencharly/layer-nodejs](https://github.com/opencharly/layer-nodejs) |
| `layer-pixi/` | [opencharly/layer-pixi](https://github.com/opencharly/layer-pixi) |
| `layer-pre-commit/` | [opencharly/layer-pre-commit](https://github.com/opencharly/layer-pre-commit) |
| `layer-python/` | [opencharly/layer-python](https://github.com/opencharly/layer-python) |
| `layer-rust/` | [opencharly/layer-rust](https://github.com/opencharly/layer-rust) |
| `layer-supervisord/` | [opencharly/layer-supervisord](https://github.com/opencharly/layer-supervisord) |
| `layer-uv/` | [opencharly/layer-uv](https://github.com/opencharly/layer-uv) |

### Product families: GPU and ML runtimes

11 repos — CUDA/ROCm, the GPU base families and the inference stacks that ride them.

| path | repo |
|---|---|
| `layer-cdi/` | [opencharly/layer-cdi](https://github.com/opencharly/layer-cdi) |
| `layer-cuda/` | [opencharly/layer-cuda](https://github.com/opencharly/layer-cuda) |
| `layer-llama-cpp/` | [opencharly/layer-llama-cpp](https://github.com/opencharly/layer-llama-cpp) |
| `layer-nvenc-headers/` | [opencharly/layer-nvenc-headers](https://github.com/opencharly/layer-nvenc-headers) |
| `layer-nvidia/` | [opencharly/layer-nvidia](https://github.com/opencharly/layer-nvidia) |
| `layer-ollama-cuda/` | [opencharly/layer-ollama-cuda](https://github.com/opencharly/layer-ollama-cuda) |
| `layer-ollama-rocm/` | [opencharly/layer-ollama-rocm](https://github.com/opencharly/layer-ollama-rocm) |
| `layer-python-ml/` | [opencharly/layer-python-ml](https://github.com/opencharly/layer-python-ml) |
| `layer-rocm/` | [opencharly/layer-rocm](https://github.com/opencharly/layer-rocm) |
| `layer-sherpa-onnx/` | [opencharly/layer-sherpa-onnx](https://github.com/opencharly/layer-sherpa-onnx) |
| `layer-whisper/` | [opencharly/layer-whisper](https://github.com/opencharly/layer-whisper) |

### Product families: Data and vector storage

3 repos — the vector-search and embedded database families.

| path | repo |
|---|---|
| `layer-qdrant/` | [opencharly/layer-qdrant](https://github.com/opencharly/layer-qdrant) |
| `layer-sqlite/` | [opencharly/layer-sqlite](https://github.com/opencharly/layer-sqlite) |
| `layer-vectorchord/` | [opencharly/layer-vectorchord](https://github.com/opencharly/layer-vectorchord) |

### Product families: AI agents and assistant CLIs

10 repos — the coding agents, gateways and agent-side tooling a box can include.

| path | repo |
|---|---|
| `layer-claude-code/` | [opencharly/layer-claude-code](https://github.com/opencharly/layer-claude-code) |
| `layer-clawhub/` | [opencharly/layer-clawhub](https://github.com/opencharly/layer-clawhub) |
| `layer-codex/` | [opencharly/layer-codex](https://github.com/opencharly/layer-codex) |
| `layer-hermes-playwright/` | [opencharly/layer-hermes-playwright](https://github.com/opencharly/layer-hermes-playwright) |
| `layer-mcporter/` | [opencharly/layer-mcporter](https://github.com/opencharly/layer-mcporter) |
| `layer-openclaw/` | [opencharly/layer-openclaw](https://github.com/opencharly/layer-openclaw) |
| `layer-pi-agent/` | [opencharly/layer-pi-agent](https://github.com/opencharly/layer-pi-agent) |
| `layer-playwright/` | [opencharly/layer-playwright](https://github.com/opencharly/layer-playwright) |
| `layer-strata/` | [opencharly/layer-strata](https://github.com/opencharly/layer-strata) |
| `layer-summarize/` | [opencharly/layer-summarize](https://github.com/opencharly/layer-summarize) |

### Product families: Developer and ops tooling

16 repos — the everyday CLI surface: git/gh, editors, search, tmux, cloud SDKs, observability, and the example family the docs import.

| path | repo |
|---|---|
| `layer-asciinema/` | [opencharly/layer-asciinema](https://github.com/opencharly/layer-asciinema) |
| `layer-dev-tools/` | [opencharly/layer-dev-tools](https://github.com/opencharly/layer-dev-tools) |
| `layer-devops-tools/` | [opencharly/layer-devops-tools](https://github.com/opencharly/layer-devops-tools) |
| `layer-direnv/` | [opencharly/layer-direnv](https://github.com/opencharly/layer-direnv) |
| `layer-example/` | [opencharly/layer-example](https://github.com/opencharly/layer-example) |
| `layer-gh/` | [opencharly/layer-gh](https://github.com/opencharly/layer-gh) |
| `layer-github-actions/` | [opencharly/layer-github-actions](https://github.com/opencharly/layer-github-actions) |
| `layer-google-cloud/` | [opencharly/layer-google-cloud](https://github.com/opencharly/layer-google-cloud) |
| `layer-google-cloud-npm/` | [opencharly/layer-google-cloud-npm](https://github.com/opencharly/layer-google-cloud-npm) |
| `layer-grafana-tools/` | [opencharly/layer-grafana-tools](https://github.com/opencharly/layer-grafana-tools) |
| `layer-nano-pdf/` | [opencharly/layer-nano-pdf](https://github.com/opencharly/layer-nano-pdf) |
| `layer-ripgrep/` | [opencharly/layer-ripgrep](https://github.com/opencharly/layer-ripgrep) |
| `layer-socat/` | [opencharly/layer-socat](https://github.com/opencharly/layer-socat) |
| `layer-ssh-client/` | [opencharly/layer-ssh-client](https://github.com/opencharly/layer-ssh-client) |
| `layer-tmux/` | [opencharly/layer-tmux](https://github.com/opencharly/layer-tmux) |
| `layer-typst/` | [opencharly/layer-typst](https://github.com/opencharly/layer-typst) |

### Product families: Personal and productivity CLIs

4 repos — the single-binary services and accounts an agent drives over HTTP.

| path | repo |
|---|---|
| `layer-camsnap/` | [opencharly/layer-camsnap](https://github.com/opencharly/layer-camsnap) |
| `layer-gifgrep/` | [opencharly/layer-gifgrep](https://github.com/opencharly/layer-gifgrep) |
| `layer-goplaces/` | [opencharly/layer-goplaces](https://github.com/opencharly/layer-goplaces) |
| `layer-xurl/` | [opencharly/layer-xurl](https://github.com/opencharly/layer-xurl) |

### Product families: Security, secrets and connectivity

6 repos — keys, encrypted volumes, agent forwarding and the mesh VPN.

| path | repo |
|---|---|
| `layer-agent-forwarding/` | [opencharly/layer-agent-forwarding](https://github.com/opencharly/layer-agent-forwarding) |
| `layer-gnupg/` | [opencharly/layer-gnupg](https://github.com/opencharly/layer-gnupg) |
| `layer-gocryptfs/` | [opencharly/layer-gocryptfs](https://github.com/opencharly/layer-gocryptfs) |
| `layer-keepassxc/` | [opencharly/layer-keepassxc](https://github.com/opencharly/layer-keepassxc) |
| `layer-tailscale/` | [opencharly/layer-tailscale](https://github.com/opencharly/layer-tailscale) |
| `layer-tailscale-up/` | [opencharly/layer-tailscale-up](https://github.com/opencharly/layer-tailscale-up) |

### Product families: Desktops and terminals

4 repos — the browser, the KDE shell, the editors and the terminals an image ships.

| path | repo |
|---|---|
| `layer-chrome/` | [opencharly/layer-chrome](https://github.com/opencharly/layer-chrome) |
| `layer-kde-shell/` | [opencharly/layer-kde-shell](https://github.com/opencharly/layer-kde-shell) |
| `layer-vscode/` | [opencharly/layer-vscode](https://github.com/opencharly/layer-vscode) |
| `layer-xterm/` | [opencharly/layer-xterm](https://github.com/opencharly/layer-xterm) |

### Product families: Desktop fixings

6 repos — fonts, audio, codecs, notifications and the workspace mount.

| path | repo |
|---|---|
| `layer-desktop-fonts/` | [opencharly/layer-desktop-fonts](https://github.com/opencharly/layer-desktop-fonts) |
| `layer-desktop-media/` | [opencharly/layer-desktop-media](https://github.com/opencharly/layer-desktop-media) |
| `layer-ffmpeg/` | [opencharly/layer-ffmpeg](https://github.com/opencharly/layer-ffmpeg) |
| `layer-fonts-extended/` | [opencharly/layer-fonts-extended](https://github.com/opencharly/layer-fonts-extended) |
| `layer-libnotify/` | [opencharly/layer-libnotify](https://github.com/opencharly/layer-libnotify) |
| `layer-workspace-mount/` | [opencharly/layer-workspace-mount](https://github.com/opencharly/layer-workspace-mount) |

### Product families: The charly toolchain itself

5 repos — the families that put charly — or a fixture of it — inside an image.

| path | repo |
|---|---|
| `layer-charly/` | [opencharly/layer-charly](https://github.com/opencharly/layer-charly) |
| `layer-charly-check/` | [opencharly/layer-charly-check](https://github.com/opencharly/layer-charly-check) |
| `layer-charly-tools/` | [opencharly/layer-charly-tools](https://github.com/opencharly/layer-charly-tools) |
| `layer-cue/` | [opencharly/layer-cue](https://github.com/opencharly/layer-cue) |
| `layer-pod-addcandy-marker/` | [opencharly/layer-pod-addcandy-marker](https://github.com/opencharly/layer-pod-addcandy-marker) |

### Product families: Checks and fixtures

14 repos — the fixture families of the checks and the plugin-execution consumers.

| path | repo |
|---|---|
| `layer-check-base-layer/` | [opencharly/layer-check-base-layer](https://github.com/opencharly/layer-check-base-layer) |
| `layer-check-builder-npm/` | [opencharly/layer-check-builder-npm](https://github.com/opencharly/layer-check-builder-npm) |
| `layer-check-composition-layer/` | [opencharly/layer-check-composition-layer](https://github.com/opencharly/layer-check-composition-layer) |
| `layer-check-cross-local-driver-layer/` | [opencharly/layer-check-cross-local-driver-layer](https://github.com/opencharly/layer-check-cross-local-driver-layer) |
| `layer-check-group-layer/` | [opencharly/layer-check-group-layer](https://github.com/opencharly/layer-check-group-layer) |
| `layer-check-local-layer/` | [opencharly/layer-check-local-layer](https://github.com/opencharly/layer-check-local-layer) |
| `layer-check-retention-fixture/` | [opencharly/layer-check-retention-fixture](https://github.com/opencharly/layer-check-retention-fixture) |
| `layer-check-stack-layer/` | [opencharly/layer-check-stack-layer](https://github.com/opencharly/layer-check-stack-layer) |
| `layer-check-structkind-layer/` | [opencharly/layer-check-structkind-layer](https://github.com/opencharly/layer-check-structkind-layer) |
| `layer-check-substrate-layer/` | [opencharly/layer-check-substrate-layer](https://github.com/opencharly/layer-check-substrate-layer) |
| `layer-examplebuilder-consumer/` | [opencharly/layer-examplebuilder-consumer](https://github.com/opencharly/layer-examplebuilder-consumer) |
| `layer-examplestep-consumer/` | [opencharly/layer-examplestep-consumer](https://github.com/opencharly/layer-examplestep-consumer) |
| `layer-examplestep-deploy-consumer/` | [opencharly/layer-examplestep-deploy-consumer](https://github.com/opencharly/layer-examplestep-deploy-consumer) |
| `layer-stepkind-build-consumer/` | [opencharly/layer-stepkind-build-consumer](https://github.com/opencharly/layer-stepkind-build-consumer) |

### Product families: Docs and remote execution

2 repos — the docs-site toolchain and the crabbox remote-execution client.

| path | repo |
|---|---|
| `layer-crabbox/` | [opencharly/layer-crabbox](https://github.com/opencharly/layer-crabbox) |
| `layer-docs-site/` | [opencharly/layer-docs-site](https://github.com/opencharly/layer-docs-site) |

### Plugins: Boxes, nodes and authoring

21 repos — the words that BUILD a project: boxes, nodes, builders, files, packages, the operating systems and
sources they start from, and the hooks, skills and documentation that a repository gives.

| path | repo |
|---|---|
| `plugin-authoring/` | [opencharly/plugin-authoring](https://github.com/opencharly/plugin-authoring) |
| `plugin-box/` | [opencharly/plugin-box](https://github.com/opencharly/plugin-box) |
| `plugin-build/` | [opencharly/plugin-build](https://github.com/opencharly/plugin-build) |
| `plugin-builder/` | [opencharly/plugin-builder](https://github.com/opencharly/plugin-builder) |
| `plugin-builder-aur/` | [opencharly/plugin-builder-aur](https://github.com/opencharly/plugin-builder-aur) |
| `plugin-builder-cargo/` | [opencharly/plugin-builder-cargo](https://github.com/opencharly/plugin-builder-cargo) |
| `plugin-builder-npm/` | [opencharly/plugin-builder-npm](https://github.com/opencharly/plugin-builder-npm) |
| `plugin-builder-pixi/` | [opencharly/plugin-builder-pixi](https://github.com/opencharly/plugin-builder-pixi) |
| `plugin-candy/` | [opencharly/plugin-candy](https://github.com/opencharly/plugin-candy) |
| `plugin-candy-kind/` | [opencharly/plugin-candy-kind](https://github.com/opencharly/plugin-candy-kind) |
| `plugin-doc/` | [opencharly/plugin-doc](https://github.com/opencharly/plugin-doc) |
| `plugin-docs/` | [opencharly/plugin-docs](https://github.com/opencharly/plugin-docs) |
| `plugin-file/` | [opencharly/plugin-file](https://github.com/opencharly/plugin-file) |
| `plugin-hook/` | [opencharly/plugin-hook](https://github.com/opencharly/plugin-hook) |
| `plugin-http/` | [opencharly/plugin-http](https://github.com/opencharly/plugin-http) |
| `plugin-installstep/` | [opencharly/plugin-installstep](https://github.com/opencharly/plugin-installstep) |
| `plugin-mount/` | [opencharly/plugin-mount](https://github.com/opencharly/plugin-mount) |
| `plugin-os/` | [opencharly/plugin-os](https://github.com/opencharly/plugin-os) |
| `plugin-package/` | [opencharly/plugin-package](https://github.com/opencharly/plugin-package) |
| `plugin-skill/` | [opencharly/plugin-skill](https://github.com/opencharly/plugin-skill) |
| `plugin-source/` | [opencharly/plugin-source](https://github.com/opencharly/plugin-source) |

### Plugins: Places and engines

18 repos — the places where content is done: a pod, a VM, kubernetes, the machine itself; the engines that make them, and what these share, such as volumes.

| path | repo |
|---|---|
| `plugin-boot-kind/` | [opencharly/plugin-boot-kind](https://github.com/opencharly/plugin-boot-kind) |
| `plugin-containerd/` | [opencharly/plugin-containerd](https://github.com/opencharly/plugin-containerd) |
| `plugin-deploy-local/` | [opencharly/plugin-deploy-local](https://github.com/opencharly/plugin-deploy-local) |
| `plugin-deploy-pod/` | [opencharly/plugin-deploy-pod](https://github.com/opencharly/plugin-deploy-pod) |
| `plugin-deploy-vm/` | [opencharly/plugin-deploy-vm](https://github.com/opencharly/plugin-deploy-vm) |
| `plugin-deploy/` | [opencharly/plugin-deploy](https://github.com/opencharly/plugin-deploy) |
| `plugin-desktop-kind/` | [opencharly/plugin-desktop-kind](https://github.com/opencharly/plugin-desktop-kind) |
| `plugin-distro/` | [opencharly/plugin-distro](https://github.com/opencharly/plugin-distro) |
| `plugin-fleet/` | [opencharly/plugin-fleet](https://github.com/opencharly/plugin-fleet) |
| `plugin-harness-kind/` | [opencharly/plugin-harness-kind](https://github.com/opencharly/plugin-harness-kind) |
| `plugin-k8sgen/` | [opencharly/plugin-k8sgen](https://github.com/opencharly/plugin-k8sgen) |
| `plugin-kubevirt/` | [opencharly/plugin-kubevirt](https://github.com/opencharly/plugin-kubevirt) |
| `plugin-pod/` | [opencharly/plugin-pod](https://github.com/opencharly/plugin-pod) |
| `plugin-podman/` | [opencharly/plugin-podman](https://github.com/opencharly/plugin-podman) |
| `plugin-preempt/` | [opencharly/plugin-preempt](https://github.com/opencharly/plugin-preempt) |
| `plugin-substrate/` | [opencharly/plugin-substrate](https://github.com/opencharly/plugin-substrate) |
| `plugin-vm/` | [opencharly/plugin-vm](https://github.com/opencharly/plugin-vm) |
| `plugin-volume/` | [opencharly/plugin-volume](https://github.com/opencharly/plugin-volume) |

### Plugins: Check and control words

16 repos — the live probes and control surfaces a check, a plan step or a command speaks.
`plugin-display` is the check of a desktop: its picture, windows, surfaces, screens and clipboard. `plugin-wl`,
`plugin-vnc` and `plugin-spice` are the older words that it replaces in checks.

| path | repo |
|---|---|
| `plugin-bpf/` | [opencharly/plugin-bpf](https://github.com/opencharly/plugin-bpf) |
| `plugin-cardwire/` | [opencharly/plugin-cardwire](https://github.com/opencharly/plugin-cardwire) |
| `plugin-cdp/` | [opencharly/plugin-cdp](https://github.com/opencharly/plugin-cdp) |
| `plugin-check/` | [opencharly/plugin-check](https://github.com/opencharly/plugin-check) |
| `plugin-cstream/` | [opencharly/plugin-cstream](https://github.com/opencharly/plugin-cstream) |
| `plugin-dbus/` | [opencharly/plugin-dbus](https://github.com/opencharly/plugin-dbus) |
| `plugin-display/` | [opencharly/plugin-display](https://github.com/opencharly/plugin-display) |
| `plugin-helm/` | [opencharly/plugin-helm](https://github.com/opencharly/plugin-helm) |
| `plugin-kube/` | [opencharly/plugin-kube](https://github.com/opencharly/plugin-kube) |
| `plugin-media/` | [opencharly/plugin-media](https://github.com/opencharly/plugin-media) |
| `plugin-mise/` | [opencharly/plugin-mise](https://github.com/opencharly/plugin-mise) |
| `plugin-quickshell/` | [opencharly/plugin-quickshell](https://github.com/opencharly/plugin-quickshell) |
| `plugin-record/` | [opencharly/plugin-record](https://github.com/opencharly/plugin-record) |
| `plugin-spice/` | [opencharly/plugin-spice](https://github.com/opencharly/plugin-spice) |
| `plugin-vnc/` | [opencharly/plugin-vnc](https://github.com/opencharly/plugin-vnc) |
| `plugin-wl/` | [opencharly/plugin-wl](https://github.com/opencharly/plugin-wl) |

### Plugins: Host and service primitives

21 repos — the small declarative units a run installs in a place, or a check looks for there: services, users, groups,
udev, crypto, ssh. `plugin-group` is the check of a user group; `plugin-unix-group` is the older word that it replaces.

| path | repo |
|---|---|
| `plugin-addr/` | [opencharly/plugin-addr](https://github.com/opencharly/plugin-addr) |
| `plugin-alias/` | [opencharly/plugin-alias](https://github.com/opencharly/plugin-alias) |
| `plugin-cmd/` | [opencharly/plugin-cmd](https://github.com/opencharly/plugin-cmd) |
| `plugin-dns/` | [opencharly/plugin-dns](https://github.com/opencharly/plugin-dns) |
| `plugin-enc/` | [opencharly/plugin-enc](https://github.com/opencharly/plugin-enc) |
| `plugin-group/` | [opencharly/plugin-group](https://github.com/opencharly/plugin-group) |
| `plugin-init/` | [opencharly/plugin-init](https://github.com/opencharly/plugin-init) |
| `plugin-kernel-param/` | [opencharly/plugin-kernel-param](https://github.com/opencharly/plugin-kernel-param) |
| `plugin-port/` | [opencharly/plugin-port](https://github.com/opencharly/plugin-port) |
| `plugin-process/` | [opencharly/plugin-process](https://github.com/opencharly/plugin-process) |
| `plugin-resource/` | [opencharly/plugin-resource](https://github.com/opencharly/plugin-resource) |
| `plugin-secret/` | [opencharly/plugin-secret](https://github.com/opencharly/plugin-secret) |
| `plugin-secret-service/` | [opencharly/plugin-secret-service](https://github.com/opencharly/plugin-secret-service) |
| `plugin-service/` | [opencharly/plugin-service](https://github.com/opencharly/plugin-service) |
| `plugin-sidecar/` | [opencharly/plugin-sidecar](https://github.com/opencharly/plugin-sidecar) |
| `plugin-ssh/` | [opencharly/plugin-ssh](https://github.com/opencharly/plugin-ssh) |
| `plugin-tunnel/` | [opencharly/plugin-tunnel](https://github.com/opencharly/plugin-tunnel) |
| `plugin-udev/` | [opencharly/plugin-udev](https://github.com/opencharly/plugin-udev) |
| `plugin-unit/` | [opencharly/plugin-unit](https://github.com/opencharly/plugin-unit) |
| `plugin-unix-group/` | [opencharly/plugin-unix-group](https://github.com/opencharly/plugin-unix-group) |
| `plugin-user/` | [opencharly/plugin-user](https://github.com/opencharly/plugin-user) |

### Plugins: Types of values

12 repos — the types of values a node asks of the machine or of another node, and what it offers to others: hardware, memory,
storage, networks, endpoints, rights, and the values it is set up with.

| path | repo |
|---|---|
| `plugin-cpu/` | [opencharly/plugin-cpu](https://github.com/opencharly/plugin-cpu) |
| `plugin-device/` | [opencharly/plugin-device](https://github.com/opencharly/plugin-device) |
| `plugin-driver-api/` | [opencharly/plugin-driver-api](https://github.com/opencharly/plugin-driver-api) |
| `plugin-endpoint/` | [opencharly/plugin-endpoint](https://github.com/opencharly/plugin-endpoint) |
| `plugin-env/` | [opencharly/plugin-env](https://github.com/opencharly/plugin-env) |
| `plugin-gpu/` | [opencharly/plugin-gpu](https://github.com/opencharly/plugin-gpu) |
| `plugin-isolation/` | [opencharly/plugin-isolation](https://github.com/opencharly/plugin-isolation) |
| `plugin-memory/` | [opencharly/plugin-memory](https://github.com/opencharly/plugin-memory) |
| `plugin-network/` | [opencharly/plugin-network](https://github.com/opencharly/plugin-network) |
| `plugin-parameter/` | [opencharly/plugin-parameter](https://github.com/opencharly/plugin-parameter) |
| `plugin-privilege/` | [opencharly/plugin-privilege](https://github.com/opencharly/plugin-privilege) |
| `plugin-storage/` | [opencharly/plugin-storage](https://github.com/opencharly/plugin-storage) |

### Plugins: Core plumbing

21 repos — what belongs to the core's own work: loading, matching, the OCI cache, refs, settings, and the commands that start, stop and restart a node, copy files to and from it, print its log and hold a terminal on its console.

| path | repo |
|---|---|
| `charly-registry/` | [opencharly/charly-registry](https://github.com/opencharly/charly-registry) |
| `plugin-cache/` | [opencharly/plugin-cache](https://github.com/opencharly/plugin-cache) |
| `plugin-clean/` | [opencharly/plugin-clean](https://github.com/opencharly/plugin-clean) |
| `plugin-command/` | [opencharly/plugin-command](https://github.com/opencharly/plugin-command) |
| `plugin-console/` | [opencharly/plugin-console](https://github.com/opencharly/plugin-console) |
| `plugin-cp/` | [opencharly/plugin-cp](https://github.com/opencharly/plugin-cp) |
| `plugin-doctor/` | [opencharly/plugin-doctor](https://github.com/opencharly/plugin-doctor) |
| `plugin-egress/` | [opencharly/plugin-egress](https://github.com/opencharly/plugin-egress) |
| `plugin-interface/` | [opencharly/plugin-interface](https://github.com/opencharly/plugin-interface) |
| `plugin-loader/` | [opencharly/plugin-loader](https://github.com/opencharly/plugin-loader) |
| `plugin-log/` | [opencharly/plugin-log](https://github.com/opencharly/plugin-log) |
| `plugin-marketplace/` | [opencharly/plugin-marketplace](https://github.com/opencharly/plugin-marketplace) |
| `plugin-matching/` | [opencharly/plugin-matching](https://github.com/opencharly/plugin-matching) |
| `plugin-migrate/` | [opencharly/plugin-migrate](https://github.com/opencharly/plugin-migrate) |
| `plugin-oci/` | [opencharly/plugin-oci](https://github.com/opencharly/plugin-oci) |
| `plugin-refs/` | [opencharly/plugin-refs](https://github.com/opencharly/plugin-refs) |
| `plugin-restart/` | [opencharly/plugin-restart](https://github.com/opencharly/plugin-restart) |
| `plugin-settings/` | [opencharly/plugin-settings](https://github.com/opencharly/plugin-settings) |
| `plugin-start/` | [opencharly/plugin-start](https://github.com/opencharly/plugin-start) |
| `plugin-status/` | [opencharly/plugin-status](https://github.com/opencharly/plugin-status) |
| `plugin-stop/` | [opencharly/plugin-stop](https://github.com/opencharly/plugin-stop) |

### Plugins: Agents, terminals and automation

14 repos — agent runtimes, terminal channels, workflow engines and the review/pipeline front-ends.

| path | repo |
|---|---|
| `plugin-agent/` | [opencharly/plugin-agent](https://github.com/opencharly/plugin-agent) |
| `plugin-agent-pi/` | [opencharly/plugin-agent-pi](https://github.com/opencharly/plugin-agent-pi) |
| `plugin-agentteams/` | [opencharly/plugin-agentteams](https://github.com/opencharly/plugin-agentteams) |
| `plugin-crabbox/` | [opencharly/plugin-crabbox](https://github.com/opencharly/plugin-crabbox) |
| `plugin-dsh/` | [opencharly/plugin-dsh](https://github.com/opencharly/plugin-dsh) |
| `plugin-feature/` | [opencharly/plugin-feature](https://github.com/opencharly/plugin-feature) |
| `plugin-harness/` | [opencharly/plugin-harness](https://github.com/opencharly/plugin-harness) |
| `plugin-herdr/` | [opencharly/plugin-herdr](https://github.com/opencharly/plugin-herdr) |
| `plugin-openclaw/` | [opencharly/plugin-openclaw](https://github.com/opencharly/plugin-openclaw) |
| `plugin-pipeline/` | [opencharly/plugin-pipeline](https://github.com/opencharly/plugin-pipeline) |
| `plugin-review/` | [opencharly/plugin-review](https://github.com/opencharly/plugin-review) |
| `plugin-task/` | [opencharly/plugin-task](https://github.com/opencharly/plugin-task) |
| `plugin-tmux/` | [opencharly/plugin-tmux](https://github.com/opencharly/plugin-tmux) |
| `plugin-vision/` | [opencharly/plugin-vision](https://github.com/opencharly/plugin-vision) |

### Plugins: Service management commands

5 repos — the `charly <service>` commands that drive a running node, plus the MCP gateway.

| path | repo |
|---|---|
| `plugin-gh/` | [opencharly/plugin-gh](https://github.com/opencharly/plugin-gh) |
| `plugin-mcp/` | [opencharly/plugin-mcp](https://github.com/opencharly/plugin-mcp) |
| `plugin-ollama/` | [opencharly/plugin-ollama](https://github.com/opencharly/plugin-ollama) |
| `plugin-qdrant/` | [opencharly/plugin-qdrant](https://github.com/opencharly/plugin-qdrant) |
| `plugin-strata/` | [opencharly/plugin-strata](https://github.com/opencharly/plugin-strata) |

### Pods: Browsers and UI automation

1 repos — the CDP browser toolkit a desktop pod supervises.

| path | repo |
|---|---|
| `pod-chrome-cdp/` | [opencharly/pod-chrome-cdp](https://github.com/opencharly/pod-chrome-cdp) |

### Pods: Desktops and compositors

6 repos — the KDE Plasma desktop, its wlroots compositor, its VNC transport, the shared nested session, the KDE-over-VNC pod and the same desktop carrying the full CDP surface.

| path | repo |
|---|---|
| `pod-kde-desktop/` | [opencharly/pod-kde-desktop](https://github.com/opencharly/pod-kde-desktop) |
| `pod-kde-nested/` | [opencharly/pod-kde-nested](https://github.com/opencharly/pod-kde-nested) |
| `pod-kde-vnc/` | [opencharly/pod-kde-vnc](https://github.com/opencharly/pod-kde-vnc) |
| `pod-kde-vnc-cdp/` | [opencharly/pod-kde-vnc-cdp](https://github.com/opencharly/pod-kde-vnc-cdp) |
| `pod-sway/` | [opencharly/pod-sway](https://github.com/opencharly/pod-sway) |
| `pod-wayvnc/` | [opencharly/pod-wayvnc](https://github.com/opencharly/pod-wayvnc) |

### Pods: Desktop fixings

2 repos — the session bus and the audio server a desktop needs.

| path | repo |
|---|---|
| `pod-dbus/` | [opencharly/pod-dbus](https://github.com/opencharly/pod-dbus) |
| `pod-pipewire/` | [opencharly/pod-pipewire](https://github.com/opencharly/pod-pipewire) |

### Pods: AI and ML services

11 repos — the CDI GPU pod base box, inference servers, the photo library with its ML backend, the model trainers, and the agent front-ends that talk to them.

| path | repo |
|---|---|
| `pod-ai-toolkit/` | [opencharly/pod-ai-toolkit](https://github.com/opencharly/pod-ai-toolkit) |
| `pod-cdi/` | [opencharly/pod-cdi](https://github.com/opencharly/pod-cdi) |
| `pod-comfyui/` | [opencharly/pod-comfyui](https://github.com/opencharly/pod-comfyui) |
| `pod-hermes/` | [opencharly/pod-hermes](https://github.com/opencharly/pod-hermes) |
| `pod-immich/` | [opencharly/pod-immich](https://github.com/opencharly/pod-immich) |
| `pod-ollama/` | [opencharly/pod-ollama](https://github.com/opencharly/pod-ollama) |
| `pod-openwebui/` | [opencharly/pod-openwebui](https://github.com/opencharly/pod-openwebui) |
| `pod-qdrant/` | [opencharly/pod-qdrant](https://github.com/opencharly/pod-qdrant) |
| `pod-qwen3-tts/` | [opencharly/pod-qwen3-tts](https://github.com/opencharly/pod-qwen3-tts) |
| `pod-strata/` | [opencharly/pod-strata](https://github.com/opencharly/pod-strata) |
| `pod-whisper/` | [opencharly/pod-whisper](https://github.com/opencharly/pod-whisper) |

### Pods: Data and infrastructure services

12 repos — databases, caches, the reverse proxy and the VM/ssh plumbing.

| path | repo |
|---|---|
| `pod-cloud-init/` | [opencharly/pod-cloud-init](https://github.com/opencharly/pod-cloud-init) |
| `pod-nested-podman-socket/` | [opencharly/pod-nested-podman-socket](https://github.com/opencharly/pod-nested-podman-socket) |
| `pod-postgresql/` | [opencharly/pod-postgresql](https://github.com/opencharly/pod-postgresql) |
| `pod-qemu-guest-agent/` | [opencharly/pod-qemu-guest-agent](https://github.com/opencharly/pod-qemu-guest-agent) |
| `pod-redis/` | [opencharly/pod-redis](https://github.com/opencharly/pod-redis) |
| `pod-redis-client-layer/` | [opencharly/pod-redis-client-layer](https://github.com/opencharly/pod-redis-client-layer) |
| `pod-redis-server-layer/` | [opencharly/pod-redis-server-layer](https://github.com/opencharly/pod-redis-server-layer) |
| `pod-sshd/` | [opencharly/pod-sshd](https://github.com/opencharly/pod-sshd) |
| `pod-testapi/` | [opencharly/pod-testapi](https://github.com/opencharly/pod-testapi) |
| `pod-traefik/` | [opencharly/pod-traefik](https://github.com/opencharly/pod-traefik) |
| `pod-valkey/` | [opencharly/pod-valkey](https://github.com/opencharly/pod-valkey) |
| `pod-virtualization/` | [opencharly/pod-virtualization](https://github.com/opencharly/pod-virtualization) |

### Pods: charly and its own tooling

6 repos — charly packaged as a service: the MCP gateway, the hooks pod, the runner and the coordinators.

| path | repo |
|---|---|
| `pod-charly-hooks/` | [opencharly/pod-charly-hooks](https://github.com/opencharly/pod-charly-hooks) |
| `pod-charly-mcp/` | [opencharly/pod-charly-mcp](https://github.com/opencharly/pod-charly-mcp) |
| `pod-crabbox-coordinator/` | [opencharly/pod-crabbox-coordinator](https://github.com/opencharly/pod-crabbox-coordinator) |
| `pod-dsh/` | [opencharly/pod-dsh](https://github.com/opencharly/pod-dsh) |
| `pod-github-runner/` | [opencharly/pod-github-runner](https://github.com/opencharly/pod-github-runner) |
| `pod-herdr/` | [opencharly/pod-herdr](https://github.com/opencharly/pod-herdr) |

### Pods: Check fixtures and composition bases

7 repos — the thin pods the checks compose.

| path | repo |
|---|---|
| `pod-check-keepalive/` | [opencharly/pod-check-keepalive](https://github.com/opencharly/pod-check-keepalive) |
| `pod-check-redis-init-layer/` | [opencharly/pod-check-redis-init-layer](https://github.com/opencharly/pod-check-redis-init-layer) |
| `pod-check-tier23-layer/` | [opencharly/pod-check-tier23-layer](https://github.com/opencharly/pod-check-tier23-layer) |
| `pod-k8s-layer/` | [opencharly/pod-k8s-layer](https://github.com/opencharly/pod-k8s-layer) |
| `pod-mcp-layer/` | [opencharly/pod-mcp-layer](https://github.com/opencharly/pod-mcp-layer) |
| `pod-os-layer/` | [opencharly/pod-os-layer](https://github.com/opencharly/pod-os-layer) |
| `pod-web-layer/` | [opencharly/pod-web-layer](https://github.com/opencharly/pod-web-layer) |

## Census

`git config -f .gitmodules --get-regexp '\.path$' | wc -l` counts the pinned repos. Whether
every repo of the org is pinned is a separate question: read `gh repo list opencharly --limit
2000 --json name,isFork,isArchived` against `.gitmodules`.
