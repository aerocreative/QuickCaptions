#!/bin/sh
# Builds one editor's Mac installer from the app that editors/pack.js put in dist/app:
# editors/pkg.sh blender Blender 1.0.0 arm64
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
pkgbuild --analyze --root dist/app "$work/parts.plist"
# Otherwise macOS updates a copy it finds somewhere else, such as in Downloads.
plutil -replace 0.BundleIsRelocatable -bool NO "$work/parts.plist"
case $4 in arm64) chip= ;; *) chip=-Intel ;; esac
file="QuickCaptions-$2-Mac$chip.pkg"
pkgbuild --root dist/app --component-plist "$work/parts.plist" --install-location /Applications \
    --identifier "com.aerocreative.quickcaptions.$1" --version "$3" "$work/app.pkg"
sed "s/EDITOR/$2/; s/CHIP/$4/" editors/distribution.xml > "$work/distribution.xml"
productbuild --distribution "$work/distribution.xml" --package-path "$work" "dist/$file"
cd dist
shasum -a 256 "$file" > "$file.sha256"
