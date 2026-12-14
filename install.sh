#!/usr/bin/env sh
# mpi installer (Mozhi Package Init)
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh
#   curl -fsSL .../install.sh | sh -s -- --version v0.2.0
#
# Options:
#   --version vX.Y.Z   Install a specific version (default: latest)
#   --system           Install to /usr/local/bin (requires write permission)
#   --prefix DIR       Install to DIR/bin
#   --uninstall        Remove installed mpi binary
#   -h, --help         Show help
#
# Environment:
#   MPI_VERSION            Same as --version (MZIMPORT_VERSION also accepted)
#   MPI_INSTALL_DIR        Same as --prefix (MZIMPORT_INSTALL_DIR also accepted) (bin dir = $MZIMPORT_INSTALL_DIR/bin)
#   NO_COLOR               Disable colored output

set -eu

REPO="mozhi-cb/mzimport"
BINARY="mpi"

# --- colors ---
if [ "${NO_COLOR:-}" = "1" ] || [ "${NO_COLOR:-}" = "true" ] || [ ! -t 1 ]; then
  C_RESET=""; C_GREEN=""; C_RED=""; C_YELLOW=""; C_CYAN=""; C_DIM=""
else
  C_RESET="$(printf '\033[0m')"
  C_GREEN="$(printf '\033[32m')"
  C_RED="$(printf '\033[31m')"
  C_YELLOW="$(printf '\033[33m')"
  C_CYAN="$(printf '\033[36m')"
  C_DIM="$(printf '\033[2m')"
fi

info()  { printf "%s==>%s %s\n" "$C_CYAN" "$C_RESET" "$*"; }
ok()    { printf "%sok%s  %s\n" "$C_GREEN" "$C_RESET" "$*"; }
warn()  { printf "%swarn%s %s\n" "$C_YELLOW" "$C_RESET" "$*" >&2; }
err()   { printf "%serror%s %s\n" "$C_RED" "$C_RESET" "$*" >&2; }
die()   { err "$*"; exit 1; }

usage() {
  cat <<'EOF'
mpi installer

Usage:
  curl -fsSL https://raw.githubusercontent.com/mozhi-cb/mzimport/main/install.sh | sh
  curl -fsSL .../install.sh | sh -s -- [options]

Options:
  --version vX.Y.Z   Install a specific version (default: latest)
  --system           Install to /usr/local/bin
  --prefix DIR       Install to DIR/bin
  --uninstall        Remove installed mzimport
  -h, --help         Show this help

Environment:
  MPI_VERSION       Version to install (e.g. v0.2.0)
  MPI_INSTALL_DIR   Install prefix (bin dir = $MPI_INSTALL_DIR/bin)
  NO_COLOR          Disable colored output
EOF
}

need_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    die "required command not found: $1"
  fi
}

# --- args ---
VERSION="${MPI_VERSION:-${MZIMPORT_VERSION:-}}"
PREFIX="${MPI_INSTALL_DIR:-${MZIMPORT_INSTALL_DIR:-}}"
SYSTEM=0
UNINSTALL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --version)
      [ $# -ge 2 ] || die "--version requires a value"
      VERSION="$2"; shift 2 ;;
    --version=*)
      VERSION="${1#--version=}"; shift ;;
    --prefix)
      [ $# -ge 2 ] || die "--prefix requires a value"
      PREFIX="$2"; shift 2 ;;
    --prefix=*)
      PREFIX="${1#--prefix=}"; shift ;;
    --system)
      SYSTEM=1; shift ;;
    --uninstall)
      UNINSTALL=1; shift ;;
    -h|--help)
      usage; exit 0 ;;
    *)
      die "unknown option: $1 (try --help)" ;;
  esac
done

# --- install dir ---
if [ "$SYSTEM" = "1" ]; then
  BIN_DIR="/usr/local/bin"
elif [ -n "$PREFIX" ]; then
  BIN_DIR="$PREFIX/bin"
else
  BIN_DIR="${HOME}/.local/bin"
fi

if [ "$UNINSTALL" = "1" ]; then
  if [ -f "$BIN_DIR/$BINARY" ]; then
    rm -f "$BIN_DIR/$BINARY"
    ok "removed $BIN_DIR/$BINARY"
  else
    warn "$BIN_DIR/$BINARY not found"
  fi
  exit 0
fi

need_cmd curl
need_cmd uname
need_cmd mktemp

# --- detect platform ---
OS_RAW="$(uname -s)"
ARCH_RAW="$(uname -m)"

case "$OS_RAW" in
  Linux)  OS="linux" ;;
  Darwin) OS="darwin" ;;
  MINGW*|MSYS*|CYGWIN*) OS="windows" ;;
  *) die "unsupported OS: $OS_RAW" ;;
esac

case "$ARCH_RAW" in
  x86_64|amd64)   ARCH="x64" ;;
  aarch64|arm64)  ARCH="arm64" ;;
  *) die "unsupported architecture: $ARCH_RAW" ;;
esac

if [ "$OS" = "windows" ]; then
  ASSET="${BINARY}-${OS}-${ARCH}.exe"
  LEGACY_ASSET="mzimport-${OS}-${ARCH}.exe"
else
  ASSET="${BINARY}-${OS}-${ARCH}"
  LEGACY_ASSET="mzimport-${OS}-${ARCH}"
fi

# --- resolve version ---
if [ -z "$VERSION" ]; then
  info "Resolving latest release..."
  # Use GitHub API (no auth required for public repos). Falls back to redirect.
  LATEST_URL="https://api.github.com/repos/${REPO}/releases/latest"
  VERSION="$(curl -fsSL "$LATEST_URL" | grep '"tag_name"' | head -1 | sed 's/.*"tag_name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/')" || true
  if [ -z "$VERSION" ]; then
    die "could not resolve latest version (set --version vX.Y.Z)"
  fi
fi

# Normalize: allow 0.1.0 or v0.1.0
case "$VERSION" in
  v*) ;;
  *) VERSION="v$VERSION" ;;
esac

BASE_URL="https://github.com/${REPO}/releases/download/${VERSION}"
ASSET_URL="${BASE_URL}/${ASSET}"
SUMS_URL="${BASE_URL}/SHA256SUMS"

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT INT TERM

info "Installing ${BINARY} ${VERSION} (${OS}/${ARCH})"
info "Downloading ${ASSET}..."
if ! curl -fL --progress-bar -o "$TMP/$ASSET" "$ASSET_URL" 2>/dev/null; then
  # Fallback for older releases that used the mzimport-* name.
  if [ "$ASSET" != "$LEGACY_ASSET" ]; then
    warn " ${ASSET} not found, trying ${LEGACY_ASSET}..."
    ASSET="$LEGACY_ASSET"
    ASSET_URL="${BASE_URL}/${ASSET}"
    curl -fL --progress-bar -o "$TMP/$ASSET" "$ASSET_URL" || die "download failed: $ASSET_URL"
  else
    die "download failed: $ASSET_URL"
  fi
fi

# --- verify checksum (best effort but fail if checksums file exists) ---
if curl -fsSL -o "$TMP/SHA256SUMS" "$SUMS_URL" 2>/dev/null; then
  info "Verifying SHA-256 checksum..."
  EXPECTED="$(grep "  ${ASSET}\$" "$TMP/SHA256SUMS" | awk '{print $1}' | head -1)"
  if [ -z "$EXPECTED" ]; then
    die "checksum entry not found for ${ASSET} in SHA256SUMS"
  fi
  if command -v sha256sum >/dev/null 2>&1; then
    ACTUAL="$(sha256sum "$TMP/$ASSET" | awk '{print $1}')"
  elif command -v shasum >/dev/null 2>&1; then
    ACTUAL="$(shasum -a 256 "$TMP/$ASSET" | awk '{print $1}')"
  else
    die "no sha256sum/shasum found; cannot verify checksum"
  fi
  if [ "$EXPECTED" != "$ACTUAL" ]; then
    die "checksum mismatch for ${ASSET}\n  expected: $EXPECTED\n  actual:   $ACTUAL"
  fi
  ok "checksum verified"
else
  warn "SHA256SUMS not found for ${VERSION}; skipping checksum verification"
fi

# --- install ---
mkdir -p "$BIN_DIR"
DEST="$BIN_DIR/$BINARY"
# Atomic-ish replace
cp "$TMP/$ASSET" "$DEST.tmp"
chmod +x "$DEST.tmp"
mv -f "$DEST.tmp" "$DEST"

ok "installed $DEST"

# --- smoke test ---
if "$DEST" --version >/dev/null 2>&1; then
  INSTALLED_VER="$("$DEST" --version 2>/dev/null || true)"
  ok "smoke test passed (${INSTALLED_VER})"
else
  warn "installed but smoke test failed (is this the right binary for your platform?)"
fi

# --- PATH hint ---
case ":${PATH}:" in
  *":${BIN_DIR}:"*) ;;
  *)
    warn "${BIN_DIR} is not on PATH"
    printf "    Add it:\n"
    printf "      export PATH=\"%s:\$PATH\"\n" "$BIN_DIR"
    ;;
esac

printf "\n%sReady.%s Run: %s --help\n" "$C_GREEN" "$C_RESET" "$BINARY"
