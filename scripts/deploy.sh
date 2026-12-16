#!/bin/sh
# Zero-downtime deploy for the production host (`make deploy`).
#
#   scripts/deploy.sh          build, start a standby, swap, recreate the primary, swap back
#   scripts/deploy.sh resume   finish a deploy that stopped while nginx pointed at the standby
#
# `make build && docker compose up -d` stops each container before its replacement starts,
# and the new server runs its schema push before it listens, so the host nginx answered
# 502 for seconds (web) to minutes (server). Here the host nginx is never pointed at a
# container that is not ready:
#
#   1. build the images (the running containers keep serving), pinned as :deploy-<ts>
#   2. start a standby of the NEW images (docker/docker-compose.standby.yml, ports 3621/4621);
#      its server applies the schema while the old primary still serves
#   3. once it is healthy, point the nginx upstreams at it (graceful reload)
#   4. recreate the primary sdkdue-server / sdkdue-web from the same images; wait until healthy
#   5. point nginx back at the primary, then remove the standby
#
# A failure before step 3 removes the standby and leaves the old version serving. A failure
# after it leaves the site on the standby (new version) and says how to finish.
# Two server processes at once are safe: the scheduler is elected through a Postgres
# advisory lock and every other job is replica-safe.
#
# Settings (environment):
#   DEPLOY_HEALTH_TIMEOUT   seconds to wait for a server to answer /health (default 900:
#                           index builds in the schema push can take minutes)
#   DEPLOY_DRAIN_SECONDS    seconds between an nginx switch and stopping what it left (default 5)
#   STANDBY_WEB_PORT / STANDBY_SERVER_PORT   standby bind (default 127.0.0.1:3621 / :4621)
#   NGINX_UPSTREAM_SNIPPET  file holding the sdkdue_web / sdkdue_server upstreams
#                           (default /etc/nginx/snippets/sdkdue-upstreams.conf)
#   WEB_DIST_STAGE=build    gate the web image on typecheck + tests (as `make build-checked`)
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

COMPOSE="docker compose -f docker/docker-compose.yml --env-file .env"
STANDBY="docker compose -p sdkdue-standby -f docker/docker-compose.standby.yml --env-file .env"
NETWORK=sdkdue-standby
SNIPPET=${NGINX_UPSTREAM_SNIPPET:-/etc/nginx/snippets/sdkdue-upstreams.conf}
HEALTH_TIMEOUT=${DEPLOY_HEALTH_TIMEOUT:-900}
DRAIN=${DEPLOY_DRAIN_SECONDS:-5}
export STANDBY_WEB_PORT=${STANDBY_WEB_PORT:-127.0.0.1:3621}
export STANDBY_SERVER_PORT=${STANDBY_SERVER_PORT:-127.0.0.1:4621}

# Primary binds come from the root .env, exactly as Compose reads them.
env_value() { sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1 | tr -d '"'"'"; }
PRIMARY_WEB_PORT=$(env_value WEB_PORT); PRIMARY_WEB_PORT=${PRIMARY_WEB_PORT:-3620}
PRIMARY_SERVER_PORT=$(env_value SERVER_PORT); PRIMARY_SERVER_PORT=${PRIMARY_SERVER_PORT:-4620}

# "127.0.0.1:4620" or "4620" → "127.0.0.1:4620" (what nginx and curl dial).
addr() { case "$1" in *:*) printf '%s' "$1" ;; *) printf '127.0.0.1:%s' "$1" ;; esac; }
PW=$(addr "$PRIMARY_WEB_PORT"); PS=$(addr "$PRIMARY_SERVER_PORT")
SW=$(addr "$STANDBY_WEB_PORT"); SS=$(addr "$STANDBY_SERVER_PORT")

log() { printf '[deploy] %s\n' "$*"; }
die() { printf '[deploy] ERROR: %s\n' "$*" >&2; exit 1; }

phase=none

# --- nginx ---------------------------------------------------------------------------------

upstreams() {
	cat <<EOF
# Managed by scripts/deploy.sh (make deploy): rewritten to the standby ports during a
# deploy and back to the primary ports after it. Template: ops/nginx/sdkdue-upstreams.conf.
upstream sdkdue_web {
    server $1;
    keepalive 64;
}

upstream sdkdue_server {
    server $2;
    keepalive 64;
}
EOF
}

# Which pair nginx points at now: primary, standby or unknown.
current_target() {
	if grep -q "server $SS;" "$SNIPPET" 2>/dev/null; then echo standby
	elif grep -q "server $PS;" "$SNIPPET" 2>/dev/null; then echo primary
	else echo unknown; fi
}

point_nginx() { # primary|standby
	case "$1" in
		primary) web=$PW; server=$PS ;;
		standby) web=$SW; server=$SS ;;
	esac
	previous=$(mktemp); sudo cat "$SNIPPET" > "$previous"
	upstreams "$web" "$server" | sudo tee "$SNIPPET" > /dev/null
	if ! sudo nginx -t > /dev/null 2>&1; then
		sudo tee "$SNIPPET" < "$previous" > /dev/null; rm -f "$previous"
		sudo nginx -t || true
		die "nginx rejected the $1 upstreams; the previous file is restored"
	fi
	rm -f "$previous"
	sudo nginx -s reload
	log "nginx now sends traffic to the $1 containers ($web, $server)"
}

# --- containers ----------------------------------------------------------------------------

running() { [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>/dev/null || echo false)" = true ]; }

# Waits for 200 from <url>; fails early when <container> stops (shows its last lines).
wait_ready() { # name url container
	log "waiting for $1 ($2), up to ${HEALTH_TIMEOUT}s"
	start=$(date +%s)
	while :; do
		if curl -fsS -o /dev/null --max-time 5 "$2" 2>/dev/null; then
			log "$1 is ready after $(( $(date +%s) - start ))s"; return 0
		fi
		if ! running "$3"; then
			docker logs --tail 40 "$3" 2>&1 | sed 's/^/    /' >&2 || true
			log "$3 stopped before it was ready"; return 1
		fi
		[ $(( $(date +%s) - start )) -lt "$HEALTH_TIMEOUT" ] || { log "$1 not ready after ${HEALTH_TIMEOUT}s"; return 1; }
		sleep 2
	done
}

standby_up() { # server-image web-image
	docker network inspect "$NETWORK" > /dev/null 2>&1 || docker network create "$NETWORK" > /dev/null
	# The standby server reaches the live database as `postgres` on its own network.
	docker network connect --alias postgres "$NETWORK" sdkdue-postgres 2>/dev/null || true
	SDKDUE_SERVER_IMAGE=$1 SDKDUE_WEB_IMAGE=$2 $STANDBY up -d --no-build
}

standby_down() {
	SDKDUE_SERVER_IMAGE=unused SDKDUE_WEB_IMAGE=unused $STANDBY down --timeout 30 > /dev/null 2>&1 || true
	docker network disconnect "$NETWORK" sdkdue-postgres > /dev/null 2>&1 || true
	docker network rm "$NETWORK" > /dev/null 2>&1 || true
}

on_exit() {
	status=$?
	[ "$status" -eq 0 ] && return 0
	case "$phase" in
		standby)
			log "deploy stopped; removing the standby. The previous version is still serving."
			standby_down ;;
		switched)
			log "deploy stopped while nginx points at the standby (the new version)."
			log "The site is up. Fix the cause (docker logs sdkdue-server), then run: make deploy-resume" ;;
	esac
	return 0
}
trap on_exit EXIT
trap 'exit 130' INT TERM HUP

# Steps 4–5: recreate the primary from <images>, swap back, remove the standby.
finish() { # server-image web-image
	log "recreating sdkdue-server and sdkdue-web from $1 / $2"
	SDKDUE_SERVER_IMAGE=$1 SDKDUE_WEB_IMAGE=$2 $COMPOSE up -d --no-build --no-deps --force-recreate server web
	# /health through the web container also proves its nginx reaches the new server.
	wait_ready "primary server" "http://$PS/health" sdkdue-server
	wait_ready "primary web" "http://$PW/health" sdkdue-web

	point_nginx primary
	phase=finished
	sleep "$DRAIN"
	log "removing the standby"
	standby_down

	# Plain `docker compose up` (no --build) and `make start` then match what runs.
	docker tag "$1" sdkdue-server:latest; docker tag "$2" sdkdue-web:latest
	# Keep only the deploy tag in use; older ones are untagged (images still used stay).
	for repo in sdkdue-server sdkdue-web; do
		docker image ls "$repo" --format '{{.Repository}}:{{.Tag}}' | grep ":deploy-" \
			| grep -v -e ":${1#*:}\$" -e ":${2#*:}\$" | xargs -r docker rmi > /dev/null 2>&1 || true
	done
	log "done: $1, $2"
}

preflight() {
	mkdir -p "$root/.runtime"
	exec 9> "$root/.runtime/deploy.lock"
	flock -n 9 || die "another deploy is running"
	sudo -n true 2>/dev/null || die "needs passwordless sudo for nginx (reload + $SNIPPET)"
	sudo test -f "$SNIPPET" || die "$SNIPPET is missing: install ops/nginx/sdkdue-upstreams.conf (see ops/nginx/README.md)"
	sudo nginx -T 2>/dev/null | grep -q "include $SNIPPET;" \
		|| die "nginx does not include $SNIPPET; replace the inline upstreams (see ops/nginx/README.md)"
	running sdkdue-postgres || die "sdkdue-postgres is not running (a first start is make start, not make deploy)"
}

# The images carry the operator's details in the legal pages. Building without them would silently publish Terms
# that name nobody, so a deploy stops before any build. Names only, never values.
require_settings() {
	missing=""
	for name in PUBLIC_WEB_URL VITE_OPERATOR_NAME VITE_OPERATOR_ADDRESS VITE_OPERATOR_COUNTRY VITE_HOSTING_PROVIDER VITE_SUPPORT_EMAIL; do
		[ -n "$(env_value "$name")" ] || missing="$missing $name"
	done
	if [ -n "$(env_value RESEND_API_KEY)" ] && [ -z "$(env_value EMAIL_FROM)" ]; then missing="$missing EMAIL_FROM"; fi
	[ -z "$missing" ] || die "not set in .env:$missing (see .env.example)"
}

# --- commands ------------------------------------------------------------------------------

deploy() {
	require_settings
	preflight
	[ "$(current_target)" = primary ] || die "nginx does not point at the primary ($PW, $PS); if a deploy stopped half way, run make deploy-resume"
	if running sdkdue-server-standby || running sdkdue-web-standby; then
		log "removing a leftover standby (nginx points at the primary)"; standby_down
	fi

	# Manual rollback target: what runs now.
	for c in server web; do
		id=$(docker inspect -f '{{.Image}}' "sdkdue-$c" 2>/dev/null || true)
		[ -z "$id" ] || docker tag "$id" "sdkdue-$c:pre-deploy"
	done

	ts=$(date -u +%Y%m%d%H%M%S)
	server_image=sdkdue-server:deploy-$ts
	web_image=sdkdue-web:deploy-$ts
	log "building $server_image and $web_image (running containers keep serving)"
	SDKDUE_SERVER_IMAGE=$server_image SDKDUE_WEB_IMAGE=$web_image $COMPOSE build server web

	phase=standby
	log "starting the standby on $SW / $SS"
	standby_up "$server_image" "$web_image"
	wait_ready "standby server" "http://$SS/health" sdkdue-server-standby
	wait_ready "standby web" "http://$SW/health" sdkdue-web-standby

	point_nginx standby
	phase=switched
	sleep "$DRAIN"
	finish "$server_image" "$web_image"
}

resume() {
	preflight
	if ! running sdkdue-server-standby || ! running sdkdue-web-standby; then die "no standby is running; nothing to resume"; fi
	server_image=$(docker inspect -f '{{.Config.Image}}' sdkdue-server-standby)
	web_image=$(docker inspect -f '{{.Config.Image}}' sdkdue-web-standby)
	if [ "$(current_target)" != standby ]; then
		wait_ready "standby server" "http://$SS/health" sdkdue-server-standby
		wait_ready "standby web" "http://$SW/health" sdkdue-web-standby
		point_nginx standby
		sleep "$DRAIN"
	fi
	phase=switched
	finish "$server_image" "$web_image"
}

case "${1:-deploy}" in
	deploy) deploy ;;
	resume) resume ;;
	*) echo "usage: scripts/deploy.sh [deploy|resume]" >&2; exit 64 ;;
esac
