#!/usr/bin/env bash
# design-cue.sh — print the path of a CUE v0.18.0 binary (DESIGN.md Appendix A).
#
# Uses `cue` from PATH only when `cue version` reports exactly v0.18.0. Otherwise fetches the
# release archive into $XDG_CACHE_HOME/charly/tool/cue/v0.18.0/, verifies its sha256 against the
# pinned table below (the digests GitHub publishes for the release assets), and unpacks it.
# Any mismatch fails; there is no fallback to another version.
set -euo pipefail

readonly VERSION=v0.18.0
declare -A SHA256=(
	[linux_amd64]=6f763cc20c42174344fbead70737714d63a50c3fa7ec71179e67974c4f9c5f81
	[linux_arm64]=20b99a70821f358413318d80c956d36214aa98f61307af19130d31c3490b8451
	[darwin_amd64]=d122cb6717bc6b80240882a3a85ae5d364e5483e57829c185d58214bd93206e9
	[darwin_arm64]=9f8959a8a8bee82db08facd890b138f285c0b850b8b18125086761c0fded58a5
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
