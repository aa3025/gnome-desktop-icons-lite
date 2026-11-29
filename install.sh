#!/usr/bin/env bash
# Desktop Icons Lite installer
# Usage:
#   ./install.sh                     # downloads & installs latest package
#   ./install.sh <path-or-url-to-zip> # installs from specified local zip or URL
set -euo pipefail

UUID="desktop-icons-lite@aa3025"
EXT_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/${UUID}"
REPO="aa3025/gnome-desktop-icons-lite"
ZIP_NAME="${UUID}.shell-extension.zip"
RELEASE_URL="https://github.com/${REPO}/releases/latest/download/${ZIP_NAME}"
ARCHIVE_URL="https://github.com/${REPO}/archive/refs/heads/main.zip"

echo "========================================="
echo " Installing Desktop Icons Lite for GNOME"
echo " UUID: ${UUID}"
echo "========================================="

TEMP_DIR="$(mktemp -d /tmp/desktop-icons-lite-install-XXXXXX)"
cleanup() {
    rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

ZIP_PATH=""

# 1. Determine zip source
if [ $# -ge 1 ] && [ -n "${1:-}" ]; then
    if [[ "$1" =~ ^https?:// ]]; then
        echo "--> Downloading extension package from: $1"
        ZIP_PATH="$TEMP_DIR/$ZIP_NAME"
        curl -fSL "$1" -o "$ZIP_PATH" || wget -qO "$ZIP_PATH" "$1"
    elif [ -f "$1" ]; then
        echo "--> Using local package: $1"
        ZIP_PATH="$1"
    else
        echo "Error: Specified file or URL '$1' not found!" >&2
        exit 1
    fi
elif [ -f "./$ZIP_NAME" ]; then
    echo "--> Using local bundle: ./$ZIP_NAME"
    ZIP_PATH="./$ZIP_NAME"
else
    echo "--> Fetching extension package from GitHub..."
    ZIP_PATH="$TEMP_DIR/$ZIP_NAME"
    if curl -fSL "$RELEASE_URL" -o "$ZIP_PATH" 2>/dev/null; then
        echo "    Downloaded release bundle from GitHub Releases."
    else
        echo "    Downloading repository archive from main branch..."
        ARCHIVE_PATH="$TEMP_DIR/archive.zip"
        curl -fSL "$ARCHIVE_URL" -o "$ARCHIVE_PATH" || wget -qO "$ARCHIVE_PATH" "$ARCHIVE_URL"
        
        echo "    Extracting archive and packaging extension..."
        unzip -q "$ARCHIVE_PATH" -d "$TEMP_DIR"
        REPO_DIR="$TEMP_DIR/gnome-desktop-icons-lite-main"
        
        (
            cd "$REPO_DIR"
            zip -q -r "$ZIP_PATH" \
                metadata.json \
                extension.js \
                prefs.js \
                stylesheet.css \
                launcher-editor.js \
                schemas/org.gnome.shell.extensions.desktop-icons-lite.gschema.xml
        )
    fi
fi

if [ ! -f "$ZIP_PATH" ]; then
    echo "Error: Failed to obtain extension zip package!" >&2
    exit 1
fi

echo "--> Installing extension to $EXT_DIR..."
if command -v gnome-extensions >/dev/null 2>&1; then
    gnome-extensions install --force "$ZIP_PATH"
else
    mkdir -p "$EXT_DIR"
    unzip -o -q "$ZIP_PATH" -d "$EXT_DIR"
fi

# Ensure launcher editor is executable
if [ -f "$EXT_DIR/launcher-editor.js" ]; then
    chmod +x "$EXT_DIR/launcher-editor.js"
fi

# Compile GSettings schemas locally
if [ -d "$EXT_DIR/schemas" ] && command -v glib-compile-schemas >/dev/null 2>&1; then
    echo "--> Compiling GSettings schemas..."
    glib-compile-schemas "$EXT_DIR/schemas"
fi

# Enable extension
if command -v gnome-extensions >/dev/null 2>&1; then
    echo "--> Enabling extension..."
    gnome-extensions enable "$UUID" 2>/dev/null || true
fi

echo ""
echo "========================================="
echo " Desktop Icons Lite installed successfully!"
echo "========================================="
echo ""
echo "Next steps:"
echo " • If upgrading on Wayland, log out and log back in to reload GNOME Shell."
echo " • If running on X11, press Alt+F2, type 'r', and press Enter."
echo " • Open extension preferences with: gnome-extensions prefs $UUID"
echo ""
