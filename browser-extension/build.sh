#!/bin/bash
# Build the browser extension: compile TS, copy static files to dist/

set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "Building Paper Connector browser extension..."

# Clean
rm -rf dist
mkdir -p dist/popup dist/options dist/content dist/icons

# Compile TypeScript
npx tsc

# Copy static files
cp manifest.json dist/
cp src/popup/popup.html dist/popup/
cp src/popup/popup.css dist/popup/
cp src/options/options.html dist/options/
cp src/options/options.css dist/options/
cp icons/*.png dist/icons/

echo "Build complete: dist/"
ls -la dist/
