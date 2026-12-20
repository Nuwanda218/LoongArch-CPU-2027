#!/usr/bin/env bash
# Inspect the WSL side without building or running a program.
set -eu
failed=0
need() { printf '[required] %s\n' "$1"; failed=1; }
info() { printf '[info] %s\n' "$1"; }
optional() { printf '[build only] %s\n' "$1"; }
info "Linux $(uname -r) / ${WSL_DISTRO_NAME:-native}"
if [[ -n "${1:-}" ]]; then
  shared=$(wslpath -u "$1")
else
  shared=$(cd "$(dirname "$0")/.." && pwd)
fi
repo=${3:-${TEMU_REPO:-}}
mode=auto
if [[ -n "$repo" ]]; then mode=fixed; fi
[[ -x /usr/bin/stdbuf ]] || need "Install coreutils"
if [[ -x /usr/bin/python3 ]] && /usr/bin/python3 -c 'import sys;sys.exit(sys.version_info < (3,8))'; then
  /usr/bin/python3 --version
  /usr/bin/python3 -I -B "$shared/TEMU/gui/src/main/temu/launch.py" \
    "${repo:-$shared}" check "" "$mode" "${2:-auto}" || failed=1
else
  need "Install python3 >= 3.8 at /usr/bin/python3"
fi
for tool in gcc make; do
  if command -v "$tool" >/dev/null; then "$tool" --version | head -n 1; else optional "Install build-essential ($tool)"; fi
done
if [[ -f /usr/include/readline/readline.h ]]; then info "readline headers available"; else optional "Install libreadline-dev"; fi
for tool in gcc ld objdump objcopy; do
  exe="${CROSS_COMPILE:-loongarch32r-linux-gnusf-}$tool"
  if command -v "$exe" >/dev/null; then info "$(command -v "$exe")"; else optional "Add $exe to PATH in the compilation shell"; fi
done
exit "$failed"
