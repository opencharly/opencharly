// toolchain.cue — the current release of each toolchain and module the org pins. It is the one
// manifest scripts/check-toolchain.mjs holds every pinned Go module and toolchain file to
// (AGENTS.md, "Forward-only toolchains and dependencies"). `charly task toolchain --param
// MODE=advance` rewrites `current` from upstream; a change to it is a reviewed change like any other.
package toolchain

#Release: =~"^v[0-9]+\\.[0-9]+\\.[0-9]+$"
#Toolchain: {
	go!:            =~"^1\\.[0-9]+\\.[0-9]+$" // the `go` directive of every Go module, and every pinned Go toolchain
	cue!:           #Release                  // the CUE CLI, cuelang.org/go, and the CUE language version
	yaml!:          #Module                   // the one YAML library every Go module imports
	golangci_lint!: #Release                  // the Go linter every lint job runs
}
#Module: {
	path!:    =~"^[a-z0-9.-]+(/[A-Za-z0-9._-]+)+$"
	version!: #Release
}

current: #Toolchain & {
	go:            "1.27.5"
	cue:           "v0.18.0"
	yaml:          {path: "go.yaml.in/yaml/v4", version: "v4.0.0"}
	golangci_lint: "v2.16.0"
}
