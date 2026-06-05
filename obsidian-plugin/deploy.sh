#!/bin/bash
# Build and deploy Paper Connector plugin to the Obsidian vault

set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
VAULT_PLUGINS="/mnt/d/yyw/documents/Obsidian/.obsidian/plugins/paper-connector"

cd "$SCRIPT_DIR"

echo "Building Paper Connector plugin..."
node esbuild.config.mjs production

echo "Deploying to vault..."
mkdir -p "$VAULT_PLUGINS"
cp dist/main.js "$VAULT_PLUGINS/"
cp manifest.json "$VAULT_PLUGINS/"
cp styles.css "$VAULT_PLUGINS/"

echo "Done. Plugin deployed to: $VAULT_PLUGINS"
ls -la "$VAULT_PLUGINS"
