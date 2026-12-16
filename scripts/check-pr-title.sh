#!/bin/sh
# Checks a pull request title against Conventional Commits. The title comes from the environment, never from the command line:
#   PR_TITLE="fix(reminders): send once" scripts/check-pr-title.sh
set -eu

types='feat|fix|docs|refactor|perf|test|build|ci|chore|revert'
title=${PR_TITLE:?set PR_TITLE}

if printf '%s' "$title" | grep -Eq "^($types)(\([a-z0-9 ,/_-]+\))?!?: [^ ].*[^ .]$" && [ "$(printf '%s\n' "$title" | wc -l)" -eq 1 ]; then
	echo "The title is a Conventional Commit."
	exit 0
fi

echo "The title must look like \"fix(reminders): send the overdue reminder once\", without a full stop at the end." >&2
echo "Types: $(printf '%s' "$types" | tr '|' ' ')" >&2
exit 1
