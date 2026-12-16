#!/bin/sh
# Optional local copy for a Mac. Only committed source is transferred.
set -eu
cd "$(dirname "$0")/.."
project="$(pwd -P)"
destination="$HOME/git_repos/RMS"
if [ -e "$destination" ] || [ -L "$destination" ]; then
  echo "Nothing changed. $destination already exists."
  exit 1
fi
if [ ! -d .git ] || ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo 'Run this from the RMS Git repository with at least one commit.'
  exit 1
fi
if [ -n "$(git status --porcelain)" ]; then
  echo 'The repository has uncommitted changes. Commit your work before making a copy.'
  exit 1
fi
mkdir -p "$HOME/git_repos"
git clone --no-local --single-branch --no-tags -- "$project" "$destination"
git -C "$destination" remote remove origin
echo "RMS is ready at $destination. The copy has no remote."
echo 'Open demo.html for the offline demo. See README.md for the private GitLab setup.'
