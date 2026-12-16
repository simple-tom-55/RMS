#!/bin/sh
# Run in a terminal or double-click on a Mac.
PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
export PATH
cd "$(dirname "$0")"
exec sh scripts/local.sh
