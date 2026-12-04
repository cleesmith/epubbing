#!/usr/bin/env bash
# From ~/epubbing: ./deploy.sh [commit message]
# Build Writer for its Pages project URL, publish from ../writer/main.
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
site_dir="$(dirname "$project_dir")/writer"
build_dir="$project_dir/apps/proselenos-app/out"
site_url="https://www.slipthetrap.com/writer/"
commit_message="${1:-Update Writer}"

cd "$project_dir"
if [ ! -f apps/proselenos-app/next.config.mjs ] || [ ! -e "$site_dir/.git" ]; then
  echo "Run deploy.sh from the epubbing checkout with the writer checkout beside it." >&2
  exit 1
fi

case "$(git -C "$site_dir" config --get remote.origin.url)" in
  https://github.com/cleesmith/writer|https://github.com/cleesmith/writer.git|git@github.com:cleesmith/writer|git@github.com:cleesmith/writer.git|ssh://git@github.com/cleesmith/writer.git) ;;
  *) echo "$site_dir must point to cleesmith/writer." >&2; exit 1 ;;
esac

if [ "$(git -C "$site_dir" branch --show-current)" != main ]; then
  echo "$site_dir must be on main before deploying." >&2
  exit 1
fi

git -C "$site_dir" pull --ff-only origin main
echo "Building for $site_url ..."
EPUBBING_BASE_PATH=/writer pnpm build

for page in index.html authors/index.html library/index.html; do
  if ! grep -q '"/writer/_next/' "$build_dir/$page" || grep -q '"/_next/' "$build_dir/$page"; then
    echo "Expected /writer/ asset paths in $page. Deployment stopped." >&2
    exit 1
  fi
done

# Mirror the generated chunks. Keep other files added to the Pages repository.
rsync -a --delete "$build_dir/_next/" "$site_dir/_next/"
rsync -a --exclude='/.git' --exclude='/CNAME' --exclude='/_next' --exclude='.DS_Store' "$build_dir/" "$site_dir/"
touch "$site_dir/.nojekyll"
# Project sites inherit the account site's domain. A separate CNAME overrides it.
rm -f "$site_dir/CNAME"

cd "$site_dir"
git add -A
if ! git diff --cached --quiet; then
  git commit -m "$commit_message"
fi
git push origin main
echo "Pushed Writer. GitHub Pages will publish at $site_url"
