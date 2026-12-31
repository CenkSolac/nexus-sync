#!/usr/bin/env bash
set -eu
cd apps
mkdir -p android/build
node android-fixture.cjs &
server=$!
trap 'kill "$server" || true' EXIT
for i in {1..25}; do
  if test -s android/build/test-invite.json; then break; fi
  sleep 1
done
cd android
invite="$(base64 -w0 build/test-invite.json)"
bash gradlew connectedDebugAndroidTest "-Pandroid.testInstrumentationRunnerArguments.invite=$invite" --max-workers=2 --console plain
