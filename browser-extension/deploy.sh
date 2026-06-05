#!/bin/bash
# Build and deploy browser extension to Windows-accessible path

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TARGET="/mnt/d/yyw/paper-connector/browser-extension/dist"

cd "$SCRIPT_DIR"

echo "Cleaning..."
rm -rf dist "$TARGET"

echo "Compiling TypeScript..."
npx tsc

echo "Copying static files..."
mkdir -p dist/icons
cp manifest.json dist/
cp src/popup/popup.html dist/popup/
cp src/popup/popup.css dist/popup/
cp src/options/options.html dist/options/
cp src/options/options.css dist/options/
cp icons/*.png dist/icons/

echo "Deploying to $TARGET..."
cp -r dist "$TARGET"

echo ""
echo "Done. Files deployed:"
find "$TARGET" -type f | sort
echo ""
echo "To install in Edge:"
echo "  1. Open edge://extensions/"
echo "  2. Enable Developer mode"
echo "  3. Click 'Load unpacked'"
echo "  4. Select: D:\\yyw\\paper-connector\\browser-extension\\dist"
echo "  5. IMPORTANT: Remove the old extension first if it's already loaded"
