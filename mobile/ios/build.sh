#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
npm run build:mobile
xcrun swift mobile/ios/icon.swift
xcodegen generate --spec mobile/ios/project.yml
# Local simulator only; no development team, provisioning, archive or upload.
xcodebuild -project mobile/ios/Orbit.xcodeproj -scheme Orbit -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$PWD/.build/ios" \
  -quiet build-for-testing
