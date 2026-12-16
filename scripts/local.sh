#!/bin/sh
# Local single-process pilot. For shared hosting use docs/operations.md.
set -eu
umask 077
cd "$(dirname "$0")/.."
: "${DATA_DIR:=$HOME/.local/share/rms}"
export DATA_DIR HOST=127.0.0.1 PORT=4310
unset PUBLIC_ORIGIN ADMIN_PASSWORD ADMIN_PASSWORD_FILE
command -v node >/dev/null || { echo 'Install Node.js 24.14 or later first.' >&2; exit 1; }
node --input-type=module -e 'import { DatabaseSync } from "node:sqlite"; new DatabaseSync(":memory:").close();'
if [ ! -f "$DATA_DIR/rms.sqlite" ]; then
  echo 'First start. Create a local administrator. No email will be sent.'
  printf 'Email address: '
  IFS= read -r ADMIN_EMAIL
  printf 'Name: '
  IFS= read -r ADMIN_NAME
  echo 'Use a password with 14 or more characters.'
  saved=$(stty -g)
  trap 'stty "$saved"' EXIT
  trap 'exit 1' HUP INT TERM
  stty -echo
  printf 'Password: '
  IFS= read -r ADMIN_PASSWORD
  printf '\nRepeat password: '
  IFS= read -r repeat
  printf '\n'
  stty "$saved"
  trap - EXIT HUP INT TERM
  [ "$ADMIN_PASSWORD" = "$repeat" ] || { echo 'Passwords did not match.' >&2; exit 1; }
  ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_NAME="$ADMIN_NAME" ADMIN_PASSWORD="$ADMIN_PASSWORD" node server/cli.mjs init
  unset ADMIN_PASSWORD repeat
fi
echo 'When ready, open http://127.0.0.1:4310/ in a browser. Press Ctrl+C to stop.'
exec node server/cli.mjs serve
