#!/usr/bin/env bash
# Build, sign, notarize and package one macOS architecture of Kakko.
#
# Required env:
#   ARCH     arm64 | x86_64
#   VERSION  x.y.z (must match package.json / tauri.conf.json)
# Optional env (all five enable Developer ID signing + notarization):
#   APPLE_CERTIFICATE_BASE64, APPLE_CERTIFICATE_PASSWORD,
#   ASC_KEY_BASE64, ASC_KEY_ID, ASC_ISSUER_ID
#   REQUIRE_SIGNING=1  fail instead of falling back to ad-hoc signing
#
# Output: dist/release/Kakko-$VERSION-$ARCH.{dmg,zip}
set -euo pipefail
umask 077

: "${ARCH:?Set ARCH to arm64 or x86_64}" "${VERSION:?Set VERSION}"
case "$ARCH" in
  arm64) target=aarch64-apple-darwin ;;
  x86_64) target=x86_64-apple-darwin ;;
  *) echo "Unsupported ARCH: $ARCH" >&2; exit 1 ;;
esac

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
out="$root/dist/release"
work="$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/kakko.XXXXXXXX")"
keychain="$work/signing.keychain-db"
existing_keychains=()
while IFS= read -r line; do
  line="${line#"${line%%[![:space:]]*}"}"
  line="${line%\"}"
  line="${line#\"}"
  [[ -n "$line" ]] && existing_keychains+=("$line")
done < <(security list-keychains -d user)
original_default_keychain="$(security default-keychain -d user 2>/dev/null | sed -E 's/^[[:space:]]*"?//; s/"?[[:space:]]*$//' || true)"

cleanup() {
  if ((${#existing_keychains[@]} > 0)); then
    security list-keychains -d user -s "${existing_keychains[@]}" >/dev/null 2>&1 || true
  fi
  if [[ -n "$original_default_keychain" ]]; then
    security default-keychain -d user -s "$original_default_keychain" >/dev/null 2>&1 || true
  fi
  security delete-keychain "$keychain" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

signed=0
identity="-"
if [[ -n "${APPLE_CERTIFICATE_BASE64:-}" && -n "${ASC_KEY_BASE64:-}" ]]; then
  : "${APPLE_CERTIFICATE_PASSWORD:?}" "${ASC_KEY_ID:?}" "${ASC_ISSUER_ID:?}"
  printf '%s' "$APPLE_CERTIFICATE_BASE64" | base64 -D > "$work/signing.p12"
  asc_key="$work/AuthKey.p8"
  printf '%s' "$ASC_KEY_BASE64" | base64 -D > "$asc_key"
  unset APPLE_CERTIFICATE_BASE64 ASC_KEY_BASE64

  password="$(openssl rand -hex 32)"
  security create-keychain -p "$password" "$keychain"
  security set-keychain-settings -lut 7200 "$keychain"
  security unlock-keychain -p "$password" "$keychain"
  security import "$work/signing.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" \
    -T /usr/bin/codesign -T /usr/bin/security
  unset APPLE_CERTIFICATE_PASSWORD
  rm "$work/signing.p12"
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
  unset password
  if ((${#existing_keychains[@]} > 0)); then
    security list-keychains -d user -s "$keychain" "${existing_keychains[@]}"
  else
    security list-keychains -d user -s "$keychain"
  fi
  security default-keychain -d user -s "$keychain"

  identity="$(security find-identity -v -p codesigning "$keychain" \
    | sed -nE 's/.*"(Developer ID Application: [^"]+)".*/\1/p' | head -n 1)"
  [[ -n "$identity" ]] || { echo "No Developer ID Application identity in certificate" >&2; exit 1; }
  signed=1
  echo "Signing with: $identity"
elif [[ "${REQUIRE_SIGNING:-0}" == 1 ]]; then
  echo "::error::Signing secrets are missing. Configure them in the 'release' environment (see docs/RELEASING.md)." >&2
  exit 1
else
  echo "::warning::Signing secrets not configured; producing an ad-hoc signed build (users will see Gatekeeper warnings)."
fi

# Tauri signs the bundle (hardened runtime) with APPLE_SIGNING_IDENTITY; "-" means ad-hoc.
APPLE_SIGNING_IDENTITY="$identity" pnpm tauri build --target "$target" --bundles app

app="$(find "src-tauri/target/$target/release/bundle/macos" -maxdepth 1 -name '*.app' | head -n 1)"
[[ -d "$app" ]] || { echo "App bundle not found" >&2; exit 1; }
plist="$app/Contents/Info.plist"
app_version="$(plutil -extract CFBundleShortVersionString raw "$plist")"
[[ "$app_version" == "$VERSION" ]] || { echo "App version $app_version != $VERSION" >&2; exit 1; }
executable="$(plutil -extract CFBundleExecutable raw "$plist")"
archs="$(lipo -archs "$app/Contents/MacOS/$executable")"
[[ "$archs" == "$ARCH" ]] || { echo "Expected $ARCH binary, got $archs" >&2; exit 1; }
codesign --verify --deep --strict --verbose=2 "$app"

name="Kakko-$VERSION-$ARCH"
stage="$work/stage"
mkdir -p "$stage/image" "$out"
ditto "$app" "$stage/image/Kakko.app"
ln -s /Applications "$stage/image/Applications"
dmg="$work/$name.dmg"
hdiutil create -volname "Kakko" -srcfolder "$stage/image" -format UDZO "$dmg"
hdiutil verify "$dmg"

app_copy="$work/Kakko.app"
ditto "$app" "$app_copy"

if ((signed)); then
  codesign --force --timestamp --sign "$identity" --keychain "$keychain" "$dmg"
  auth=(--key "$asc_key" --key-id "$ASC_KEY_ID" --issuer "$ASC_ISSUER_ID")
  xcrun notarytool submit "$dmg" "${auth[@]}" --wait --timeout 45m --output-format json > "$work/result.json"
  cat "$work/result.json"
  if [[ "$(plutil -extract status raw "$work/result.json")" != Accepted ]]; then
    xcrun notarytool log "$(plutil -extract id raw "$work/result.json")" "${auth[@]}" || true
    exit 1
  fi
  # The ticket covers the DMG and the app inside it; staple both for the DMG and ZIP downloads.
  for item in "$dmg" "$app_copy"; do
    xcrun stapler staple "$item"
    xcrun stapler validate "$item"
  done
  spctl --assess --type execute --verbose=2 "$app_copy"
fi

ditto -c -k --keepParent "$app_copy" "$work/$name.zip"
mv "$dmg" "$work/$name.zip" "$out/"
echo "Packaged:"
ls -lh "$out"
