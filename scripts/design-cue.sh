#!/usr/bin/env bash
# design-cue.sh — print the path of a CUE v0.18.1 binary (design/checks.md).
#
# Uses `cue` from PATH only when `cue version` reports exactly v0.18.1. Otherwise fetches the
# release archive into $XDG_CACHE_HOME/charly/tool/cue/v0.18.1/, verifies its sha256 against the
# pinned table below (the digests GitHub publishes for the release assets), and unpacks it.
# Any mismatch fails; there is no fallback to another version.
set -euo pipefail

readonly VERSION=v0.18.1
declare -A SHA256=(
	[linux_amd64]=94ea726212617b7bcfaca76d93f4750828c5f4998e52f787d04f14ac159dde39
	[linux_arm64]=a1bf67ed18efb1d8ba1d76c15246bd8e948765860add6067b0bab383b1380be1
	[darwin_amd64]=157a2c72234f8442eed708dd78c4494c51cab497fcf9fc93413c3fde2e41e8ae
	[darwin_arm64]=c12ca54c1badddea1422e14c5a1276abc38b107e1cf32b4aeb2df57403f78347
)

die() { echo "design-cue: $*" >&2; exit 1; }

case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) die "unsupported OS $(uname -s)" ;; esac
case "$(uname -m)" in x86_64 | amd64) arch=amd64 ;; aarch64 | arm64) arch=arm64 ;; *) die "unsupported CPU $(uname -m)" ;; esac
platform="${os}_${arch}"
dir="${XDG_CACHE_HOME:-$HOME/.cache}/charly/tool/cue/$VERSION"
mkdir -p "$dir/$platform"

if command -v cue >/dev/null 2>&1 && [[ "$(cue version 2>/dev/null | sed -n '1s/^cue version //p')" == "$VERSION" ]]; then
	command -v cue
	exit 0
fi

want="${SHA256[$platform]:-}"
[[ -n "$want" ]] || die "no pinned digest for $platform"
bin="$dir/$platform/cue"
if [[ ! -x "$bin" ]]; then
	archive="cue_${VERSION}_${platform}.tar.gz"
	tmp="$(mktemp -d "$dir/.fetch.XXXXXX")"
	trap 'rm -rf "$tmp"' EXIT
	curl -fsSL -o "$tmp/$archive" "https://github.com/cue-lang/cue/releases/download/$VERSION/$archive" ||
		die "download of $archive failed"
	got="$(sha256sum "$tmp/$archive" 2>/dev/null || shasum -a 256 "$tmp/$archive")"
	got="${got%% *}"
	[[ "$got" == "$want" ]] || die "$archive: sha256 $got, want $want"
	tar -xzf "$tmp/$archive" -C "$tmp" cue
	[[ "$("$tmp/cue" version | sed -n '1s/^cue version //p')" == "$VERSION" ]] ||
		die "unpacked binary does not report $VERSION"
	mv "$tmp/cue" "$bin" # atomic publish into the cache
fi
echo "$bin"
