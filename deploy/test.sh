#!/bin/sh
# Simulate the release on disk without starting Docker or contacting a registry.
set -eu
base=$(mktemp -d)
trap 'rm -rf "$base"' EXIT
mkdir "$base/bin" "$base/host"
export RMS_HOME="$base/host" PATH="$base/bin:$PATH" RMS_DEPLOY=true
export CI_REGISTRY=registry.example.test CI_REGISTRY_IMAGE=registry.example.test/project
export CI_REGISTRY_USER=fixture CI_REGISTRY_PASSWORD=fixture
export CI_DEFAULT_BRANCH=main CI_COMMIT_BRANCH=main CI_COMMIT_REF_PROTECTED=true
export CI_PIPELINE_SOURCE=push CI_COMMIT_SHA=abc123
export OLD="sha256:$(printf '%064d' 1)" NEW="sha256:$(printf '%064d' 2)"
log="$RMS_HOME/log"
cp compose.yaml "$RMS_HOME"
printf 'PUBLIC_ORIGIN=https://example.test\nRMS_IMAGE=%s@%s\n' "$CI_REGISTRY_IMAGE" "$OLD" > "$RMS_HOME/.env"
echo "$CI_REGISTRY_IMAGE@$OLD" > "$RMS_HOME/running"

cat > "$base/bin/git" <<'MOCK'
#!/bin/sh
printf '%s\trefs/heads/main\n' "${HEAD_SHA:-$CI_COMMIT_SHA}"
MOCK
cat > "$base/bin/flock" <<'MOCK'
#!/bin/sh
test -z "${LOCKED:-}"
MOCK
cat > "$base/bin/docker" <<'MOCK'
#!/bin/sh
set -eu
echo "$*" >> log
case "$*" in
  'compose -p rms -f compose.yaml --env-file .env config -q') ;;
  'compose '*" ps -q app") echo container ;;
  'inspect --format {{.Image}} container') cat running ;;
  'image inspect --format {{.Id}} '*) echo "$RMS_IMAGE" ;;
  'image inspect '*) ;;
  'pull '*)
    test -s "$DOCKER_CONFIG/config.json"
    echo "$DOCKER_CONFIG" > config-dir ;;
  'compose '*" exec -T app node server/cli.mjs backup") test -z "${NO_BACKUP:-}" ;;
  'compose '*" up -d --no-build --pull never --wait --wait-timeout 90 app")
    echo "$RMS_IMAGE" > running ;;
  *) echo "Unexpected Docker command: $*" >&2; exit 1 ;;
esac
MOCK
cat > "$base/bin/curl" <<'MOCK'
#!/bin/sh
test -z "${UNHEALTHY:-}" || test "$RMS_IMAGE" != "$CI_REGISTRY_IMAGE@$NEW"
MOCK
chmod +x "$base/bin/"*
release() { sh deploy/release.sh "$@"; }
reject() {
  if release "$@" >"$base/result" 2>&1; then echo 'Expected release to fail.' >&2; exit 1; fi
}
assert_current() {
  test "$(cat "$RMS_HOME/running")" = "$CI_REGISTRY_IMAGE@$1"
  grep -Fqx "RMS_IMAGE=$CI_REGISTRY_IMAGE@$1" "$RMS_HOME/.env"
  grep -Fqx 'PUBLIC_ORIGIN=https://example.test' "$RMS_HOME/.env"
}

(RMS_DEPLOY=false reject deploy "$NEW")
(CI_COMMIT_REF_PROTECTED=false reject deploy "$NEW")
(CI_COMMIT_BRANCH=other reject deploy "$NEW")
reject deploy latest
(LOCKED=1 reject deploy "$NEW")
test ! -e "$log"
(HEAD_SHA=other reject deploy "$NEW")
test ! -d "$(cat "$RMS_HOME/config-dir")"
! grep -q ' backup$' "$log" || exit 1
(NO_BACKUP=1 reject deploy "$NEW")
! grep -q ' up ' "$log" || exit 1
assert_current "$OLD"

(UNHEALTHY=1 reject deploy "$NEW")
grep -q 'Restored the previous image' "$base/result"
assert_current "$OLD"
test -e "$RMS_HOME/.paused"
reject deploy "$NEW"
rm "$RMS_HOME/.paused"
release deploy "$NEW"
assert_current "$NEW"
test ! -e "$RMS_HOME/.paused"
release deploy "$NEW"
release rollback
assert_current "$OLD"
test -e "$RMS_HOME/.paused"
reject deploy "$NEW"
echo 'Release checks passed.'
