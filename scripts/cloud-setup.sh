#!/usr/bin/env bash
# cloud-setup.sh — prepare a Claude Code cloud machine for hive work on charly.
#
#   bash opencharly/scripts/cloud-setup.sh          prepare the machine: the environment's setup script
#   bash opencharly/scripts/cloud-setup.sh start    what belongs to the running session: the Docker daemon,
#                                                   device modes, the proxy settings and the GitHub token
#                                                   for the user ubuntu, git's author, the plugin override
#
# The first mode installs the second as a SessionStart hook in root's own Claude Code settings. Both run as
# root on Ubuntu and are safe to repeat. What the environment needs beside this script, and what does not work
# in it: .agents/skills/harness/references/cloud-session.md.
set -euo pipefail

CA=/etc/ssl/certs/cloud-ca.pem
LOG=/var/log/cloud-setup.log
START_LOG=/var/log/cloud-setup-start.log

# podman and the user ubuntu
machine() {
  apt-get update -qq
  # No runc here: Ubuntu's package replaces containerd.io, which ships runc and which Docker needs.
  apt-get install -y -qq podman uidmap passt slirp4netns fuse-overlayfs acl jq >/dev/null
  local f
  for f in /etc/subuid /etc/subgid; do
    grep -q '^ubuntu:' "$f" || echo ubuntu:100000:65536 >> "$f"
  done

  # runc accepts the machine's hybrid cgroup layout, crun does not. A container cannot reach the session's
  # proxy, which listens on the host's loopback: it connects directly, and has to trust the network's CA.
  # A build applies `volumes` but not `env`, so the CA is also where ca-certificates picks it up.
  mkdir -p /etc/containers/containers.conf.d
  cat > /etc/containers/containers.conf.d/50-cloud.conf <<F
[engine]
runtime = "runc"
[containers]
http_proxy = false
env = ["SSL_CERT_FILE=/etc/cloud-ca.pem", "CURL_CA_BUNDLE=/etc/cloud-ca.pem", "GIT_SSL_CAINFO=/etc/cloud-ca.pem",
  "REQUESTS_CA_BUNDLE=/etc/cloud-ca.pem", "NODE_EXTRA_CA_CERTS=/etc/cloud-ca.pem"]
volumes = ["$CA:/etc/cloud-ca.pem:ro",
  "/usr/local/share/ca-certificates/egress-gateway-ca-production.crt:/usr/local/share/ca-certificates/cloud.crt:ro"]
F
  cat > /usr/local/bin/podman <<'F'
#!/bin/sh
# podman build does not read http_proxy from containers.conf.
[ "${1:-}" != build ] || { shift; set -- build --http-proxy=false "$@"; }
exec /usr/bin/podman "$@"
F

  # ubuntu: sudo, Docker, and write access to the checkouts, which belong to root
  echo 'ubuntu ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/50-cloud
  usermod -aG docker ubuntu
  git config --system --replace-all safe.directory '*'
  setfacl -R -m u:ubuntu:rwX,d:u:ubuntu:rwX "$ROOT/.."
  cat > /etc/profile.d/zz-cloud.sh <<'F'
if [ "$(id -u)" != 0 ] && [ -r /run/cloud.env ]; then
  set -a; . /run/cloud.env; set +a
  PATH=$HOME/go/bin:/opt/node22/bin:/usr/local/go/bin:$PATH
fi
F

  install -m 755 "$ROOT/scripts/cloud-setup.sh" /usr/local/bin/cloud-setup
  chmod 755 /usr/local/bin/podman
  local settings=/root/.claude/settings.json hook='cloud-setup start' json
  mkdir -p /root/.claude
  [ -s "$settings" ] || echo '{}' > "$settings"
  json=$(jq --arg c "$hook" '.hooks.SessionStart = ((.hooks.SessionStart // [])
    | map(select(any(.hooks[]?; .command == $c) | not))) + [{hooks: [{type: "command", command: $c, timeout: 60}]}]' "$settings")
  printf '%s\n' "$json" > "$settings"
}

# the linter, the skills, the submodules, charly and the git hooks
checkout() {
  set -x
  cd "$ROOT"
  local v t u p rc=0
  v=$(sed -n 's/.*golangci_lint: *"v\(.*\)"/\1/p' toolchain.cue)
  t=$(mktemp -d)
  u=https://github.com/golangci/golangci-lint/releases/download/v$v/golangci-lint-$v
  curl -fsSL --output-dir "$t" -O "$u-linux-amd64.tar.gz" -O "$u-checksums.txt"
  (cd "$t"; sha256sum -c --ignore-missing ./*.txt; tar -xzf ./*.gz --strip-components=1)
  install "$t/golangci-lint" /usr/local/bin/
  rm -r "$t"
  GOBIN=/usr/local/bin go install golang.org/x/tools/gopls@latest
  claude plugin marketplace add opencharly/marketplace
  for p in $(jq -r '.enabledPlugins | to_entries[] | select(.value).key' .claude/settings.json); do
    claude plugin install "$p" --scope project </dev/null
  done
  bash scripts/init-submodules.sh
  # README.md's block for a fresh clone, without its last line, which runs the bootstrap: that stops at the
  # first step that fails, and here the stores fail when a private repository is not attached.
  mkdir -p ../overrides
  # shellcheck disable=SC1090
  . <(sed -n '/^ov=""$/,/^\. ..\/overrides/p' README.md)
  # Each login reads it from here, and each command of a session by session().
  ln -sf "$ROOT/../overrides/env.sh" /etc/profile.d/zz-charly.sh
  ./charly/scripts/bootstrap-charly.sh
  ln -sf "$ROOT/charly/bin/charly" /usr/local/bin/charly
  bash scripts/init-submodules.sh --stores || rc=$?
  bash scripts/install-hooks.sh || { echo 'FAIL: the git hooks are not installed'; exit 1; }
  exit "$rc"
}

session() {
  chmod 666 /dev/net/tun /dev/fuse
  mount --make-rshared /
  install -d -o ubuntu -g ubuntu -m 700 /run/user/1000
  install -m 644 /root/.ccr/ca-bundle.crt "$CA"
  # Only ubuntu may read it: the GitHub token stands in it.
  install -m 600 -o ubuntu -g ubuntu /dev/null /run/cloud.env
  {
    env | grep -E '^(HTTPS_PROXY|https_proxy|NO_PROXY|no_proxy|GH_TOKEN|GITHUB_TOKEN)='
    echo XDG_RUNTIME_DIR=/run/user/1000
    printf "%s=$CA\n" SSL_CERT_FILE CURL_CA_BUNDLE GIT_SSL_CAINFO REQUESTS_CA_BUNDLE NODE_EXTRA_CA_CERTS
  } > /run/cloud.env
  # Claude Code runs what stands in this file before each command of the session.
  if [ -n "${CLAUDE_ENV_FILE:-}" ] && [ -r /etc/profile.d/zz-charly.sh ]; then
    cat /etc/profile.d/zz-charly.sh >> "$CLAUDE_ENV_FILE"
  fi
  # The author of a commit has the address that GitHub gives the account's squash commits
  # (cloud-session.md, The author of a commit).
  local login noreply address
  if { read -r login && read -r noreply; } < <(gh api user --jq '.login, "\(.id)+\(.login)@users.noreply.github.com"') &&
    address=$(gh api "repos/opencharly/opencharly/commits?author=$login&per_page=100" \
      --jq 'map(select(.committer.login == "web-flow"))[0].commit.author.email // ""'); then
    git config --global user.name "$login"
    git config --global user.email "${address:-$noreply}"
  else
    echo "cloud-setup: GitHub did not name the account's address, so git's author is NOT set"
  fi
  if ! docker info >/dev/null 2>&1; then
    setsid dockerd >/var/log/dockerd.log 2>&1 </dev/null &
  fi
  if timeout 30 sh -c 'until docker info >/dev/null 2>&1; do sleep 1; done'; then
    echo "cloud-setup: the session is ready"
  else
    echo "cloud-setup: Docker did NOT start, read /var/log/dockerd.log"
  fi
  # Say it at every start: a session without charly or its skills looks healthy otherwise.
  if [ -s "$LOG.failed" ]; then cat "$LOG.failed"; fi
}

[ "$(id -u)" = 0 ] || { echo "cloud-setup: run it as root" >&2; exit 1; }
case "${1:-}" in
  start)
    # Claude Code gives a session only the standard output of a hook that succeeds, so a failure is told there.
    set +e; (set -e; session) 2>"$START_LOG"; rc=$?; set -e
    [ "$rc" = 0 ] || { echo "cloud-setup: preparing the session FAILED, read $START_LOG"; tail -n 3 "$START_LOG"; }
    ;;
  "")
    ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
    [ -f "$ROOT/toolchain.cue" ] || { echo "cloud-setup: run the copy in the checkout" >&2; exit 1; }
    machine
    : > "$LOG.failed"
    # The environment does not start a session when its setup script fails, and the machine is usable without
    # this part, so the failure is reported here and at every session start.
    # A subshell on the left of || would run without errexit, so its status is taken separately.
    set +e; (set -e; checkout) >"$LOG" 2>&1; rc=$?; set -e
    [ "$rc" = 0 ] || {
      echo "cloud-setup: preparing the checkout FAILED, read $LOG"
      grep FAIL "$LOG" | tail -n 3 || tail -n 3 "$LOG"
    } | tee "$LOG.failed"
    ;;
  *) echo "usage: cloud-setup.sh [start]" >&2; exit 2 ;;
esac
