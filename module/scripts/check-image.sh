#!/usr/bin/env bash
# Starts the module's image as the server would and asks for its files: scripts/check-image.sh <image>
set -euo pipefail
image=$1
work=$(mktemp -d)
id=$(docker run -d --read-only --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1::8080 "$image")
trap 'docker rm -fv "$id" >/dev/null; rm -rf "$work"' EXIT
base="http://$(docker port "$id" 8080 | head -1)"
curl -fsS --retry 20 --retry-connrefused --retry-delay 1 -o /dev/null "$base/health"

fail() { echo "check-image: $1" >&2; exit 1; }
# expect <path> <status> <header line>...
expect() {
  local path=$1 status=$2 head got
  shift 2
  head=$(curl -sS -o "$work/body" -D - "$base$path" | tr -d '\r')
  got=$(awk 'NR==1 {print $2}' <<<"$head")
  [[ $got == "$status" ]] || fail "$path answered $got, not $status"
  for line in "$@"; do
    grep -qixF -- "$line" <<<"$head" || fail "$path has no header \"$line\":"$'\n'"$head"
  done
}

docker cp -q "$id:/modul.json" "$work/modul.json"
cat "$work/modul.json"
entry=$(jq -r .entry "$work/modul.json")
version=$(jq -r .version "$work/modul.json")
[[ $entry == "/_mf/notify/$version/remoteEntry.js" ]] || fail "the entry is $entry"
always=('X-Content-Type-Options: nosniff' 'Cross-Origin-Resource-Policy: same-origin')
kept='Cache-Control: public, max-age=31536000, immutable'

expect "$entry" 200 "$kept" 'Content-Type: text/javascript' "${always[@]}"
[[ "sha384-$(openssl dgst -sha384 -binary "$work/body" | base64 -w0)" == "$(jq -r .integrity "$work/modul.json")" ]] ||
  fail 'the entry served is not the one modul.json names'
expect "/_mf/notify/$version/LICENSES.txt" 200 "$kept" "${always[@]}"
# What a mail is drawn in has no origin, and to such a page this server is another one
expect "/_mf/notify/$version/mail-frame.html" 200 "$kept" "${always[@]}" 'Content-Security-Policy: sandbox allow-scripts'
opaque=('X-Content-Type-Options: nosniff' 'Content-Security-Policy: sandbox allow-scripts' 'Cross-Origin-Resource-Policy: cross-origin')
expect "/_mf/notify/$version/render-sandbox/index.html" 200 "$kept" "${opaque[@]}"
scripts=$(grep -oE '(frame|worker)\.[0-9a-f]{16}\.js' "$work/body" || true)
[[ $(wc -w <<<"$scripts") -eq 2 ]] || fail "the render sandbox's page names other scripts: $scripts"
for script in $scripts; do
  expect "/_mf/notify/$version/render-sandbox/$script" 200 "$kept" 'Content-Type: text/javascript' "${opaque[@]}"
done
expect "/_mf/notify/$version/render-sandbox/samples.json" 200 "$kept" 'Content-Type: application/json'
# Another build's file, the folders and what lies beside the files
expect /_mf/notify/sha-0000000/remoteEntry.js 404 'Cache-Control: no-cache' "${always[@]}"
for path in / /_mf/ "/_mf/notify/$version/" /modul.json /sws.toml /../modul.json /%2e%2e/modul.json; do
  expect "$path" 404
done
[[ $(docker inspect -f '{{.Config.User}}' "$id") == 65532:65532 ]] || fail 'runs as another user'
if docker exec "$id" /bin/sh -c true 2>/dev/null; then fail 'there is a shell in the image'; fi
echo 'check-image: passed'
