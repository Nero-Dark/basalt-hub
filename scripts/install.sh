#!/usr/bin/env bash
#
# Basalt Hub — Linux one-liner installer.
#
#   curl -fsSL https://raw.githubusercontent.com/Nero-Dark/basalt-hub/main/scripts/install.sh | sh
#
# Installs the latest Basalt Hub release from GitHub (Nero-Dark/basalt-hub):
#   * prefers the .deb package when dpkg/apt is available
#     (sudo apt-get install ./file.deb, dpkg -i as fallback)
#   * otherwise installs the AppImage into ~/.local/bin (or /usr/local/bin
#     when that is writable) and adds a .desktop entry for the menu
#
# Environment overrides:
#   HUB_VERSION   install this exact version instead of the latest (1.0.3 or v1.0.3)
#   INSTALL_DIR   target directory for the AppImage (default: ~/.local/bin or /usr/local/bin)
#
# Re-running is safe and idempotent: the .deb is (re)installed over the old
# one, the AppImage is replaced in place, the .desktop entry is rewritten.
#
# The body is kept POSIX-sh compatible on purpose: `curl | sh` executes it
# under /bin/sh (dash on Debian/Ubuntu), not under the bash from the shebang.
#
set -eu

REPO="Nero-Dark/basalt-hub"
RELEASES_PAGE="https://github.com/$REPO/releases"

log() { printf '==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

# --- preflight ----------------------------------------------------------------

[ "$(uname -s)" = "Linux" ] ||
  die "this installer is for Linux (detected: $(uname -s)) — on Windows use the .exe installer from $RELEASES_PAGE"

case "$(uname -m)" in
  x86_64 | amd64) ;;
  *) die "unsupported architecture $(uname -m) — published assets are x86_64 only (see $RELEASES_PAGE)" ;;
esac

if command -v curl >/dev/null 2>&1; then
  DL=curl
elif command -v wget >/dev/null 2>&1; then
  DL=wget
else
  die "neither curl nor wget is installed — install one (e.g. sudo apt install curl) and re-run this script"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

# download <url> <dest-file>
download() {
  if [ "$DL" = curl ]; then
    curl -fL --retry 3 --connect-timeout 20 -o "$2" "$1" ||
      die "download failed: $1 — check your connection, or whether the file exists in the release"
  else
    wget -O "$2" "$1" ||
      die "download failed: $1 — check your connection, or whether the file exists in the release"
  fi
}

# api_json <url> — GitHub API endpoint, JSON on stdout (fails on HTTP errors)
api_json() {
  if [ "$DL" = curl ]; then
    curl -fsS --connect-timeout 20 -H 'Accept: application/vnd.github+json' "$1"
  else
    wget -q -O - "$1"
  fi
}

# --- resolve which release to install -----------------------------------------

if [ -n "${HUB_VERSION:-}" ]; then
  VER="${HUB_VERSION#v}"
  log "Resolving Basalt Hub v$VER…"
  RELEASE_JSON="$(api_json "https://api.github.com/repos/$REPO/releases/tags/v$VER")" ||
    die "release v$VER not found on GitHub — check $RELEASES_PAGE for the exact tag"
else
  VER=""
  log "Looking up the latest Basalt Hub release…"
  RELEASE_JSON="$(api_json "https://api.github.com/repos/$REPO/releases/latest")" ||
    die "could not reach the GitHub API (offline or rate-limited?) — try again later, or install a known version with HUB_VERSION=x.y.z"
fi

# Tag + asset URLs out of the release JSON (no jq needed: one key per line).
TAG="$(printf '%s\n' "$RELEASE_JSON" | grep -m1 -o '"tag_name": *"[^"]*"' | sed 's/.*"tag_name": *"\([^"]*\)".*/\1/')"
[ -n "$TAG" ] || die "could not parse the release tag from the GitHub API response"
[ -n "$VER" ] || VER="${TAG#v}"

ASSET_URLS="$(printf '%s\n' "$RELEASE_JSON" | grep -o '"browser_download_url": *"[^"]*"' | sed 's/.*"browser_download_url": *"\([^"]*\)".*/\1/')"

# pick_asset <extension-regex> — first linux x86_64/amd64/x64 match, if any.
# Matches by pattern instead of an exact file name, so both the
# "-linux-amd64.deb" and "-linux-x64.deb" naming conventions work.
pick_asset() {
  printf '%s\n' "$ASSET_URLS" | grep -i 'linux' | grep -E "$1" | grep -Ei 'amd64|x86_64|x64' | sed -n '1p'
}

DEB_URL="$(pick_asset '\.deb$')"
APPIMAGE_URL="$(pick_asset '\.AppImage$')"

# --- install -------------------------------------------------------------------

install_deb() {
  # root runs the package tools directly; everyone else needs sudo
  SUDO=""
  if [ "$(id -u)" != "0" ]; then
    command -v sudo >/dev/null 2>&1 ||
      die "not running as root and sudo is not installed — re-run as root or install sudo"
    SUDO=sudo
  fi

  DEB_FILE="$TMP_DIR/$(basename "$DEB_URL")"
  log "Downloading $TAG: $(basename "$DEB_URL")"
  download "$DEB_URL" "$DEB_FILE"

  log "Installing the package (you may be asked for your password)…"
  if command -v apt-get >/dev/null 2>&1; then
    # SUDO is deliberately unquoted: empty, or the single word "sudo"
    # shellcheck disable=SC2086
    $SUDO apt-get install -y "$DEB_FILE" ||
      die "apt-get install failed — try manually: $SUDO dpkg -i $DEB_FILE && $SUDO apt-get -f install -y"
  else
    # shellcheck disable=SC2086
    $SUDO dpkg -i "$DEB_FILE" ||
      die "dpkg install failed — dependencies may be missing: $SUDO apt-get -f install -y"
  fi
  log "Basalt Hub $VER installed — launch it with 'basalt-hub' or from your application menu."
}

install_appimage() {
  # target dir: INSTALL_DIR when set, /usr/local/bin when writable, else ~/.local/bin
  if [ -n "${INSTALL_DIR:-}" ]; then
    TARGET_DIR="$INSTALL_DIR"
  elif [ -w /usr/local/bin ]; then
    TARGET_DIR=/usr/local/bin
  else
    TARGET_DIR="$HOME/.local/bin"
  fi
  mkdir -p "$TARGET_DIR" || die "cannot create $TARGET_DIR — set INSTALL_DIR to a writable directory and re-run"

  SRC="$TMP_DIR/BasaltHub.AppImage"
  DEST="$TARGET_DIR/basalt-hub"
  log "Downloading $TAG: $(basename "$APPIMAGE_URL")"
  download "$APPIMAGE_URL" "$SRC"
  chmod +x "$SRC"
  # replace any previous install — re-runs are idempotent
  cp -f "$SRC" "$DEST"
  chmod +x "$DEST"

  # .desktop entry so the app shows up in the application menu (best effort)
  if [ -d "$HOME/.local/share/applications" ]; then
    cat >"$HOME/.local/share/applications/basalt-hub.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Basalt Hub
Comment=Desktop app for the Basalt local LLM engine
Exec="$DEST"
Terminal=false
Categories=Utility;
EOF
    if command -v update-desktop-database >/dev/null 2>&1; then
      update-desktop-database "$HOME/.local/share/applications" >/dev/null 2>&1 || true
    fi
  fi

  case ":$PATH:" in
    *":$TARGET_DIR:"*) ;;
    *) warn "$TARGET_DIR is not in your PATH — add it with: export PATH=\"$TARGET_DIR:\$PATH\"" ;;
  esac

  log "Basalt Hub $VER installed to $DEST"
  log "If it refuses to start, install FUSE 2 (e.g. sudo apt install libfuse2) and try again."
}

HAVE_DEB_TOOLS=0
if command -v dpkg >/dev/null 2>&1 || command -v apt-get >/dev/null 2>&1; then
  HAVE_DEB_TOOLS=1
fi

if [ "$HAVE_DEB_TOOLS" = 1 ] && [ -n "$DEB_URL" ]; then
  install_deb
elif [ -n "$APPIMAGE_URL" ]; then
  if [ "$HAVE_DEB_TOOLS" = 1 ]; then
    warn "this release has no .deb asset — falling back to the AppImage"
  fi
  install_appimage
else
  die "the release $TAG has no Linux x86_64 asset (.deb or .AppImage) — check $RELEASES_PAGE"
fi