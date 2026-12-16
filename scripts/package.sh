#!/bin/sh
# Builds dist/Bob the Notchling.app (Apple Silicon) and, with --install, puts it in /Applications.
# Signed ad hoc: fine on this Mac; a release needs a Developer ID signature and notarization.
set -e
cd "$(dirname "$0")/.."
mkdir -p native/.build && swiftc -O native/hands.swift -o native/.build/bob-hands   # ship the helper built
npx --yes @electron/packager . "Bob the Notchling" --platform=darwin --arch=arm64 --out=dist --overwrite \
  --icon=assets/icon/bob.icns --app-bundle-id=com.notchling.bob --app-category-type=public.app-category.productivity \
  --extend-info=scripts/Info.extra.plist --no-prune --no-asar \
  --ignore='^/(dist|test|docs|\.git|\.claude|rig-work)($|/)' --ignore='\.log$' --ignore='^/node_modules/(electron|typescript|vitest|@vitest|@types)($|/)'
APP="dist/Bob the Notchling-darwin-arm64/Bob the Notchling.app"
codesign --force --deep --sign - "$APP"
if [ "$1" = "--install" ]; then
  osascript -e 'quit app "Bob the Notchling"' 2>/dev/null || true
  rm -rf "/Applications/Bob the Notchling.app"
  ditto "$APP" "/Applications/Bob the Notchling.app"
  echo "Installed: /Applications/Bob the Notchling.app"
fi
