#!/bin/sh
# CI runs "deploy <digest>" from the checkout. Operators can run "rollback" locally.
set -eu
umask 077

fail() { echo "$*" >&2; exit 1; }
check_digest() {
  [ "${#1}" = 71 ] && printf '%s\n' "$1" | grep -Eq '^sha256:[0-9a-f]{64}$' ||
    fail 'Expected an immutable SHA-256 digest.'
}
compose() { docker compose -p rms -f compose.yaml --env-file .env "$@"; }
healthy() { curl --noproxy '*' -fsS --max-time 5 http://127.0.0.1:4310/healthz >/dev/null; }
start_image() {
  export RMS_IMAGE="$1"
  compose up -d --no-build --pull never --wait --wait-timeout 90 app && healthy
}

mode=${1:-}
checkout=$PWD
case "$mode" in
  deploy)
    [ "${RMS_DEPLOY:-}" = true ] && [ "${CI_PIPELINE_SOURCE:-}" = push ] &&
      [ "${CI_COMMIT_REF_PROTECTED:-}" = true ] && [ "${CI_COMMIT_BRANCH:-}" = "${CI_DEFAULT_BRANCH:?}" ] ||
      fail 'Deployments require an enabled, protected default-branch push.'
    check_digest "${2:-}"
    . ./deploy/registry.sh
    ;;
  rollback) ;;
  *) fail 'Usage: sh deploy/release.sh deploy <digest> | rollback' ;;
esac

cd "${RMS_HOME:-/srv/rms}"
exec 9>.release.lock
flock -n 9 || fail 'Another release is in progress.'
unset RMS_IMAGE PUBLIC_ORIGIN
[ -f compose.yaml ] && [ -f .env ] || fail 'Initialize the host first. See docs/gitlab.md.'
current=$(sed -n 's/^RMS_IMAGE=//p' .env)
repository=${current%@*}
check_digest "${current##*@}"
[ "$repository" != "$current" ] || fail 'The host image must be pinned by digest.'
export RMS_IMAGE="$current"
compose config -q
id=$(compose ps -q app)
[ -n "$id" ] || fail 'Start the initialized application first.'
running=$(docker inspect --format '{{.Image}}' "$id")
local_image=$(docker image inspect --format '{{.Id}}' "$current")
[ "$running" = "$local_image" ] || fail 'The container differs from the pinned host release.'

if [ "$mode" = deploy ]; then
  [ ! -e .paused ] || fail 'Automatic updates are paused on this host.'
  [ "$repository" = "${CI_REGISTRY_IMAGE:?}" ] || fail 'Registry differs from the host setup.'
  cmp -s "$checkout/compose.yaml" compose.yaml || fail 'Review and install the new host compose.yaml first.'
  next="$repository@$2"
  docker pull "$next"
  # A slow older pipeline may have acquired the resource group after a newer one.
  head=$(git -C "$checkout" ls-remote --exit-code origin "refs/heads/$CI_DEFAULT_BRANCH" 2>/dev/null) ||
    fail 'Could not verify the current default branch.'
  [ "${head%%[[:space:]]*}" = "${CI_COMMIT_SHA:?}" ] || fail 'A newer commit supersedes this deployment.'
else
  touch .paused
  next=$(cat .previous-image)
  [ "${next%@*}" = "$repository" ] || fail 'Unexpected rollback repository.'
  check_digest "${next##*@}"
  docker image inspect "$next" >/dev/null || fail 'Pull the previous digest locally before rollback.'
fi

if [ "$current" = "$next" ]; then
  healthy || fail 'The requested release is already active but unhealthy.'
  echo 'The requested release is already healthy.'
  exit 0
fi

# Run the old image's backup command against the live data volume before swapping.
compose exec -T app node server/cli.mjs backup
touch .paused
if [ "$mode" = deploy ]; then
  printf '%s\n' "$current" > .previous-image.tmp
  mv .previous-image.tmp .previous-image
fi
awk -v image="$next" '/^RMS_IMAGE=/{print "RMS_IMAGE=" image; next} {print}' .env > .env.next
if start_image "$next"; then
  mv .env.next .env
  if [ "$mode" = deploy ]; then rm -f .paused; fi
  echo "Healthy release: $next"
  exit 0
fi

echo 'Release failed. Attempting to restart the previous image.' >&2
start_image "$current" || fail 'Recovery failed too. Updates are paused. Inspect the host immediately.'
rm -f .env.next
fail 'Restored the previous image. Automatic updates remain paused.'
