#!/bin/sh
# Builds dist/QuickCaptions.pkg on a Mac: mac/build.sh 3.0.0
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
mkdir -p dist "$work/resources"
cp -R mac/scripts "$work/scripts"
cp -R fonts "$work/scripts/fonts"
cp mac/done.txt "$work/resources"
pkgbuild --root plugin --identifier com.aerocreative.quickcaptions --version "$1" --ownership recommended \
    --install-location "/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins/com.aerocreative.quickcaptions" \
    --scripts "$work/scripts" "$work/plugin.pkg"
productbuild --distribution mac/distribution.xml --package-path "$work" --resources "$work/resources" --version "$1" dist/QuickCaptions.pkg
cd dist
shasum -a 256 QuickCaptions.pkg > QuickCaptions.pkg.sha256
