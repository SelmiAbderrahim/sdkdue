#!/bin/sh
# Creates .env from .env.example with fresh random secrets (`make setup`). An existing .env is never changed.
set -eu
cd "$(dirname -- "$0")/.."

if [ -e .env ]; then
	echo ".env exists already; nothing changed."
	exit 0
fi

# 32 random bytes as hex.
secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }

umask 077
sed -e "s/^POSTGRES_PASSWORD=\$/POSTGRES_PASSWORD=$(secret)/" \
	-e "s/^ENCRYPTION_KEY=\$/ENCRYPTION_KEY=$(secret)/" \
	-e "s/^BETTER_AUTH_SECRET=\$/BETTER_AUTH_SECRET=$(secret)/" .env.example > .env.new
mv .env.new .env
echo "Created .env with new secrets. Keep a copy of ENCRYPTION_KEY: stored channel secrets cannot be read without it."
