#!/usr/bin/env bash
set -e

echo "======================================================="
echo "  Installing Caption Positioner for AE & Premiere Pro"
echo "======================================================="

echo "[1/2] Enabling Adobe CEP Debug Mode..."
for v in 9 10 11 12 13 14 15; do
  defaults write "com.adobe.CSXS.${v}" PlayerDebugMode 1
done

TARGET_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/CaptionPositioner"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
SOURCE_DIR="$SCRIPT_DIR/packages/ae-extension"

echo "[2/2] Copying extension to:"
echo "      $TARGET_DIR"

mkdir -p "$HOME/Library/Application Support/Adobe/CEP/extensions"
rm -rf "$TARGET_DIR"
cp -R "$SOURCE_DIR" "$TARGET_DIR"

echo ""
echo "======================================================="
echo "  SUCCESS! Installation Complete."
echo "======================================================="
echo "1. Restart Premiere Pro or After Effects."
echo "2. Go to: Window > Extensions > Caption Positioner"
