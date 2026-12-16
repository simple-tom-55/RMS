# Sourced by a single CI job. Keep credentials out of both checkouts and HOME.
umask 077
: "${CI_REGISTRY_USER:?}" "${CI_REGISTRY_PASSWORD:?}" "${CI_REGISTRY:?}"
registry_dir=$(mktemp -d /tmp/rms.XXXXXXXXXX)
trap 'rm -rf "$registry_dir"' EXIT
export DOCKER_CONFIG="$registry_dir"
auth=$(printf '%s:%s' "$CI_REGISTRY_USER" "$CI_REGISTRY_PASSWORD" | base64 | tr -d '\n')
printf '{"auths":{"%s":{"auth":"%s"}}}\n' "${CI_REGISTRY:?}" "$auth" > "$registry_dir/config.json"
unset auth
