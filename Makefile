# SDKDue — developer commands. Docker-first.
# --env-file makes the root .env the single source of truth for Compose
# interpolation (build args + ${VAR} substitutions).
COMPOSE := docker compose -f docker/docker-compose.yml --env-file .env

# BuildKit + Bake: server and web build concurrently from one shared context
# upload, and the pnpm cache mounts in the Dockerfiles are honoured.
export DOCKER_BUILDKIT := 1
export COMPOSE_BAKE := true

# Prefix of every disposable QA project and image, so two checkouts on one machine do not share them.
export QA_PREFIX ?= sdkdue-qa

# Web checks (typecheck + every Vitest file) run in the Dockerfile.web `build`
# stage. Going through Compose keeps the VITE_* build args from .env. Plain
# `make build` / `make start` default to WEB_DIST_STAGE=assets (no checks).
WEB_CHECK := WEB_DIST_STAGE=build $(COMPOSE) build web

.PHONY: help setup start stop restart logs build build-checked deploy deploy-resume shell-server shell-web shell-postgres migrate generate rules-snapshot seed policy-rules-check policy-rules-apply typecheck lint test og-assets

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

setup: ## Create .env with fresh random secrets (never touches an existing .env)
	scripts/setup-env.sh

start: ## Build and start the full stack (postgres, server, web); returns when it answers
	$(COMPOSE) up -d --build --wait --wait-timeout 1200

stop: ## Stop the stack
	$(COMPOSE) down

restart: stop start ## Restart the stack

logs: ## Tail all service logs
	$(COMPOSE) logs -f

build: ## Build images without starting (web checks skipped; see build-checked)
	$(COMPOSE) build

build-checked: ## Build images with web typecheck + tests gating the web image
	WEB_DIST_STAGE=build $(COMPOSE) build

# Production path on the live host: no 502 window (ops/nginx/README.md). `make start`
# stays the first-start / development path.
deploy: ## Zero-downtime deploy: build, serve a standby, recreate the primary, swap back
	scripts/deploy.sh

deploy-resume: ## Finish a deploy that stopped while nginx pointed at the standby
	scripts/deploy.sh resume

shell-server: ## Shell into the server container
	$(COMPOSE) exec server sh

shell-web: ## Shell into the web container
	$(COMPOSE) exec web sh

shell-postgres: ## psql into the database
	$(COMPOSE) exec postgres sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

migrate: ## Apply schema to the database (drizzle-kit push), then add missing built-in policy rules
	$(COMPOSE) exec server pnpm --filter @sdkdue/db push
	$(COMPOSE) exec server pnpm --filter @sdkdue/server seed:policy

generate: ## Generate SQL migration files from the schema
	$(COMPOSE) build server
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro" -v "$(CURDIR)/packages/db/drizzle:/app/packages/db/drizzle" server --filter @sdkdue/db generate

rules-snapshot: ## Write the published/provisional rule set (policy.public.rules) to the web snapshot the public pages are prerendered from
	mkdir -p artifacts
	$(COMPOSE) run --rm -T --no-deps -v "$(CURDIR)/apps/server/src:/app/apps/server/src:ro" --entrypoint pnpm server --silent --filter @sdkdue/server exec tsx src/public-rules-snapshot.ts > artifacts/rules-snapshot.json
	grep -q '"rules"' artifacts/rules-snapshot.json
	cp artifacts/rules-snapshot.json apps/web/src/lib/public-rules/snapshot.json
	@echo "rules-snapshot: apps/web/src/lib/public-rules/snapshot.json updated"

policy-rules-check: ## Show what apps/server/policy-rules.json would change in the database (writes nothing)
	$(COMPOSE) exec -T server pnpm --silent --filter @sdkdue/server policy-rules check < apps/server/policy-rules.json

policy-rules-apply: ## Apply apps/server/policy-rules.json to the database
	$(COMPOSE) exec -T server pnpm --silent --filter @sdkdue/server policy-rules apply < apps/server/policy-rules.json

seed: ## Add a demo account with a sample portfolio (refused unless PUBLIC_WEB_URL is a local address)
	$(COMPOSE) exec server pnpm --filter @sdkdue/server seed

typecheck: ## Typecheck current images without replacing running services
	$(COMPOSE) build server
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm server --filter @sdkdue/server typecheck
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm server --filter @sdkdue/db typecheck
	$(WEB_CHECK)

lint: ## Run ESLint prompt restrictions, regression checks and typechecks
	$(COMPOSE) build server
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm server lint
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm server --filter @sdkdue/server lint
	$(COMPOSE) run --rm --no-deps --entrypoint pnpm server --filter @sdkdue/db typecheck
	$(WEB_CHECK)

test: test-infrastructure ## Run server tests against an isolated DB and web tests during Docker build
	$(COMPOSE) build server
	$(COMPOSE) exec postgres sh -lc 'dropdb --if-exists --force -U "$$POSTGRES_USER" "$${POSTGRES_DB}_test" && createdb -U "$$POSTGRES_USER" "$${POSTGRES_DB}_test"'
	$(COMPOSE) run --rm --no-deps --entrypoint sh server -lc 'DATABASE_URL="postgres://$$POSTGRES_USER:$$POSTGRES_PASSWORD@postgres:5432/$${POSTGRES_DB}_test" pnpm --filter @sdkdue/server test'
	$(COMPOSE) run --rm --no-deps --entrypoint sh server -lc 'DATABASE_URL="postgres://$$POSTGRES_USER:$$POSTGRES_PASSWORD@postgres:5432/$${POSTGRES_DB}_test" pnpm --filter @sdkdue/db test'
	$(WEB_CHECK)

og-assets: ## Rasterize the social-preview PNG, square logo, maskable icon and email mark from their SVG sources
	$(COMPOSE) build server
	# librsvg cannot read woff2: the theme's own faces are converted to TTF (overwritten each run) in a
	# throwaway container with pinned fonttools, then mounted for fontconfig (scripts/og-fonts.conf).
	mkdir -p artifacts/og-fonts
	docker run --rm --user "$$(id -u):$$(id -g)" -e HOME=/tmp -e PIP_CACHE_DIR=/tmp/pip -v "$(CURDIR)/apps/web/public/fonts:/in:ro" -v "$(CURDIR)/artifacts/og-fonts:/out" -v "$(CURDIR)/scripts/woff2-to-ttf.py:/woff2-to-ttf.py:ro" python:3.12-slim sh -ec 'pip install -q --user fonttools==4.55.3 brotli==1.1.0; python /woff2-to-ttf.py /in /out'
	$(COMPOSE) run --rm --no-deps --entrypoint node \
		-v "$(CURDIR)/apps/web/public:/app/apps/web/public" \
		-v "$(CURDIR)/artifacts/og-fonts:/og-fonts:ro" \
		-v "$(CURDIR)/scripts/og-fonts.conf:/og-fonts.conf:ro" \
		-e FONTCONFIG_FILE=/og-fonts.conf \
		server scripts/render-og.mjs

SEO_COMPOSE := docker compose -p $(QA_PREFIX)-seo -f docker/docker-compose.seo.yml
SEO_LIVE_URL ?= $(shell sed -n 's/^VITE_APP_URL=//p' .env 2>/dev/null | tail -n 1)
.PHONY: seo-check seo-lab seo-check-live seo-audit-test
seo-check: ## SEO gate: build the web image from the working tree in the disposable sdkdue-qa-seo project and crawl its raw HTML
	mkdir -p artifacts/seo
	$(SEO_COMPOSE) down -v --remove-orphans >/dev/null 2>&1 || true
	$(SEO_COMPOSE) build web
	@set -eu; trap '$(SEO_COMPOSE) down -v --remove-orphans >/dev/null 2>&1' EXIT; \
	$(SEO_COMPOSE) up -d --wait web; \
	$(SEO_COMPOSE) run --rm crawler
seo-lab: ## Lab budgets (LCP/CLS/TBT, 4x CPU, Fast 4G) for the working-tree web image in the disposable sdkdue-qa-seo project
	mkdir -p artifacts/seo
	$(SEO_COMPOSE) build web lab
	@set -eu; trap '$(SEO_COMPOSE) down -v --remove-orphans >/dev/null 2>&1' EXIT; \
	$(SEO_COMPOSE) up -d --wait web; \
	$(SEO_COMPOSE) run --rm lab
seo-check-live: ## Run the SEO gate read-only against the deployed site (SEO_LIVE_URL, default VITE_APP_URL), with host-level checks
	@test -n "$(SEO_LIVE_URL)" || { echo "Set SEO_LIVE_URL=https://your-domain"; exit 1; }
	mkdir -p artifacts/seo
	docker run --rm -v "$(CURDIR)/scripts:/gate:ro" -v "$(CURDIR)/artifacts/seo:/evidence" node:22-slim node /gate/seo-audit.mjs --base "$(SEO_LIVE_URL)" --host-checks --rate 3 --concurrency 2 --out /evidence/seo-audit-live.json
seo-audit-test: ## The SEO gate's own tests and those of the app shell's security headers (node --test, in a container)
	docker run --rm -v "$(CURDIR)/scripts:/gate:ro" -v "$(CURDIR)/packages/db/src/schema:/packages/db/src/schema:ro" node:22-slim node --test /gate/seo-audit.test.mjs /gate/app-shell-headers.test.mjs

.PHONY: test-infrastructure
test-infrastructure: ## Start PostgreSQL for isolated test databases (CI bootstrap)
	$(COMPOSE) up -d --wait postgres

QA_WEB_FORKS ?= 1
QA_COMPOSE := docker compose --env-file .env -p $(QA_PREFIX) -f docker/docker-compose.qa.yml
.PHONY: qa-web-check
qa-web-check: ## Run focused web checks on current source in the Node Docker stage (TESTS=...)
	docker build -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source .
	docker run --rm -e VITEST_MAX_FORKS=$(QA_WEB_FORKS) -e VITEST_MIN_FORKS=1 $(QA_PREFIX)-source sh -ec 'pnpm --filter @sdkdue/web build; pnpm --filter @sdkdue/web test $(TESTS); pnpm --filter @sdkdue/web typecheck'
.PHONY: qa-web-test
qa-web-test: ## Iterate focused tests with current source mounted into the built Docker test image
	docker build -q -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source . >/dev/null
	docker run --rm -e VITEST_MAX_FORKS=$(QA_WEB_FORKS) -e VITEST_MIN_FORKS=1 -v "$(CURDIR)/apps/web/src:/app/apps/web/src:ro" -v "$(CURDIR)/apps/web/public:/app/apps/web/public:ro" -v "$(CURDIR)/docs:/app/docs:ro" -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro" $(QA_PREFIX)-source pnpm --filter @sdkdue/web test $(TESTS)
.PHONY: translations-check
translations-check: ## Check translation parity, plurals, untranslated text, digits and the pending ledger; verify the gate detects regressions
	docker build -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source .
	docker run --rm $(QA_PREFIX)-source sh -ec 'node scripts/check-translations.mjs; node --test scripts/check-translations.test.mjs'
.PHONY: qa-server-check
qa-server-check: test-infrastructure ## Focused server regressions on current source and an isolated database (TESTS=...)
	$(COMPOSE) build server
	$(COMPOSE) exec -T postgres sh -ec 'dropdb --if-exists --force -U "$$POSTGRES_USER" "$${POSTGRES_DB}_qa_test"; createdb -U "$$POSTGRES_USER" "$${POSTGRES_DB}_qa_test"'
	$(COMPOSE) run --rm --no-deps --entrypoint sh server -ec 'DATABASE_URL="postgres://$$POSTGRES_USER:$$POSTGRES_PASSWORD@postgres:5432/$${POSTGRES_DB}_qa_test" pnpm --filter @sdkdue/server exec vitest run $(TESTS); pnpm --filter @sdkdue/server typecheck'
.PHONY: qa-build qa-browser qa-run qa-stop
qa-build: ## Build current application and pinned Playwright images for isolated QA
	$(QA_COMPOSE) build
qa-browser: qa-build ## Browser acceptance (sign-in, shell, responsive, axe) on disposable Docker services
	$(MAKE) qa-run
.PHONY: qa-responsive
qa-responsive: ## Signed-in shell at 320-1440 px (LTR/RTL) and the keyboard path, on the disposable stack
	QA_WEB_TARGET=qa-runtime $(MAKE) qa-build
	QA_WEB_TARGET=qa-runtime QA_SCOPE=responsive $(MAKE) qa-run
.PHONY: qa-translations
qa-translations: ## Translated surfaces in ar/fr/de/es at 320/375 px on the disposable stack
	QA_WEB_TARGET=qa-runtime QA_SCOPE=translations $(MAKE) qa-build
	QA_WEB_TARGET=qa-runtime QA_SCOPE=translations $(MAKE) qa-run
.PHONY: qa-screens
qa-screens: ## Every signed-in route, light/dark, en/ar, 390 px/desktop; screenshots in artifacts/qa/acceptance/screens
	QA_WEB_TARGET=qa-runtime $(MAKE) qa-build
	QA_WEB_TARGET=qa-runtime QA_SCOPE=screens $(MAKE) qa-run
.PHONY: qa-public-shots
qa-public-shots: ## Every public page, light/dark, en/ar, 390 px/desktop, JavaScript off; screenshots in artifacts/qa/acceptance/public-shots
	QA_WEB_TARGET=qa-runtime $(MAKE) qa-build
	QA_WEB_TARGET=qa-runtime QA_SCOPE=public-shots $(MAKE) qa-run
.PHONY: qa-public-pages
qa-public-pages: ## Public pages: SEO head (also after JavaScript), single h1, skip link, 44 px targets, lab budgets, no request to another host
	QA_WEB_TARGET=qa-runtime QA_SCOPE=public-pages $(MAKE) qa-build
	QA_WEB_TARGET=qa-runtime QA_SCOPE=public-pages $(MAKE) qa-run
qa-run: ## Run built QA images; preserve redacted diagnostics and remove disposable data
	mkdir -p artifacts/qa
	$(QA_COMPOSE) down -v --remove-orphans
	@set -eu; trap 'result=$$?; if test $$result -ne 0; then $(QA_COMPOSE) logs --tail=40 server | $(QA_COMPOSE) run --rm -T --no-deps -v "$(CURDIR)/tests/qa/redaction.mjs:/qa-redaction.mjs:ro" --entrypoint node server /qa-redaction.mjs > artifacts/qa/service-failure.log; fi; $(QA_COMPOSE) down -v --remove-orphans >/dev/null' EXIT; \
	$(QA_COMPOSE) up -d postgres server web; \
	$(QA_COMPOSE) run --rm browser
.PHONY: register-pdf-check
REGISTER_PDF_OUT := artifacts/register-pdf
register-pdf-check: ## Render the exception register PDF (en, ar), check its text, fonts and page numbers in a container, save page images to artifacts/register-pdf
	docker build -q -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source . >/dev/null
	docker build -q -f docker/Dockerfile.pdftools -t $(QA_PREFIX)-pdftools docker >/dev/null
	mkdir -p $(REGISTER_PDF_OUT)
	docker run --rm -u "$$(id -u):$$(id -g)" -w /app/apps/server -v "$(CURDIR)/apps/server/src:/app/apps/server/src:ro" -v "$(CURDIR)/apps/server/assets:/app/apps/server/assets:ro" -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro" -v "$(CURDIR)/tests/qa/register-pdf.ts:/app/apps/server/qa-register-pdf.ts:ro" -v "$(CURDIR)/$(REGISTER_PDF_OUT):/out" -e PUBLIC_WEB_URL=https://app.sdkdue.test -e DATABASE_URL=postgres://render:only@127.0.0.1:1/none -e BETTER_AUTH_SECRET=register-pdf-render-only-0123456789 $(QA_PREFIX)-source node_modules/.bin/tsx qa-register-pdf.ts
	docker run --rm -u "$$(id -u):$$(id -g)" -v "$(CURDIR)/$(REGISTER_PDF_OUT):/out" -v "$(CURDIR)/tests/qa/register-pdf-check.sh:/check.sh:ro" $(QA_PREFIX)-pdftools sh /check.sh

.PHONY: qa-reminders
QA_REMINDERS_COMPOSE := docker compose -p $(QA_PREFIX)-reminders -f docker/docker-compose.qa-reminders.yml
qa-reminders: ## Reminders E2E: three simulated stage days, a crash mid-send and two runners, against the QA sinks on a disposable stack
	$(QA_REMINDERS_COMPOSE) build server
	@set -eu; trap '$(QA_REMINDERS_COMPOSE) down -v --remove-orphans >/dev/null 2>&1' EXIT; \
	$(QA_REMINDERS_COMPOSE) up -d postgres sinks; \
	$(QA_REMINDERS_COMPOSE) run --rm server

.PHONY: qa-journeys qa-journey-1 qa-journey-2 qa-journey-3 qa-journey-4 qa-journey-5 qa-journey-6 qa-journey-7 qa-journey-8
QA_JOURNEYS_COMPOSE := docker compose --env-file .env -p $(QA_PREFIX)-journeys -f docker/docker-compose.qa.yml -f docker/docker-compose.qa-journeys.yml
qa-journeys: ## Whole-product journeys 1-8 (JOURNEYS=1,4 picks some): en light desktop + ar dark 390 px each, with a mail double and a test clock, disposable project
	QA_WEB_TARGET=qa-runtime QA_SCOPE=journeys $(MAKE) qa-build QA_COMPOSE='$(QA_JOURNEYS_COMPOSE)'
	QA_WEB_TARGET=qa-runtime QA_SCOPE=journeys QA_JOURNEYS='$(JOURNEYS)' $(MAKE) qa-run QA_COMPOSE='$(QA_JOURNEYS_COMPOSE)'
qa-journey-%: ## One journey (qa-journey-4 = reminders)
	$(MAKE) qa-journeys JOURNEYS=$*

# Dashboard QA (tests/qa/dashboard-qa.mjs): the layout/launcher/sidebar matrix (en/ar, light/dark, 1280/1094 expanded and collapsed, 768, 375), Portfolio layout shift, "Show me", the controls that
# write, and every window, with the mail double.
.PHONY: qa-dashboard
QA_DASHBOARD_COMPOSE := docker compose --env-file .env -p $(QA_PREFIX)-dashboard -f docker/docker-compose.qa.yml -f docker/docker-compose.qa-journeys.yml -f docker/docker-compose.qa-dashboard.yml
qa-dashboard: ## Dashboard matrix, controls and windows (mail double only), disposable project sdkdue-qa-dashboard
	QA_WEB_TARGET=qa-runtime QA_SCOPE=dashboard $(MAKE) qa-build QA_COMPOSE='$(QA_DASHBOARD_COMPOSE)'
	QA_WEB_TARGET=qa-runtime QA_SCOPE=dashboard $(MAKE) qa-run QA_COMPOSE='$(QA_DASHBOARD_COMPOSE)'

qa-stop: ## Stop only the disposable QA project
	$(QA_COMPOSE) down -v --remove-orphans

.PHONY: qa-db-test
qa-db-test: ## Run pure database schema regressions in Docker (TESTS=...)
	docker build -q -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source . >/dev/null
	docker run --rm -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro" -v "$(CURDIR)/packages/db/vitest.unit.config.ts:/app/packages/db/vitest.unit.config.ts:ro" $(QA_PREFIX)-source pnpm --filter @sdkdue/db exec vitest run --config vitest.unit.config.ts $(TESTS)

.PHONY: qa-web-typecheck
qa-web-typecheck: ## Generate routes and typecheck current web source in Docker
	docker build -q -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source . >/dev/null
	docker run --rm -v "$(CURDIR)/apps/web/src:/current-web:ro" -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro" $(QA_PREFIX)-source sh -ec 'cp -a /current-web/. /app/apps/web/src/; pnpm --filter @sdkdue/web build; pnpm --filter @sdkdue/web typecheck'

QA_GUIDE_COMPOSE := docker compose --env-file .env -p $(QA_PREFIX)-guide -f docker/docker-compose.qa.yml

.PHONY: qa-guide
qa-guide: ## Live guides: the launcher, and every guide walked through its card with real presses (en/ar at 1440, 1094, 390 px; fr/de/es at 1440), failing on the nine rules; disposable project
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide $(MAKE) qa-build QA_COMPOSE='$(QA_GUIDE_COMPOSE)'
	$(MAKE) guide-plan
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide $(MAKE) qa-run QA_COMPOSE='$(QA_GUIDE_COMPOSE)'

.PHONY: guide-plan guide-shots guide-check
GUIDE_SHOTS_WORK := artifacts/qa/guide-shots
GUIDE_SOURCE_MOUNTS := -v "$(CURDIR)/apps/web/src:/app/apps/web/src:ro" -v "$(CURDIR)/apps/web/public:/app/apps/web/public:ro" -v "$(CURDIR)/packages/db/src:/app/packages/db/src:ro"
GUIDE_SHOTS_TOOL := docker run --rm --user "$$(id -u):$$(id -g)" -e HOME=/tmp -v "$(CURDIR)/$(GUIDE_SHOTS_WORK):/app/$(GUIDE_SHOTS_WORK):ro" -v "$(CURDIR)/scripts/guide-shots.mjs:/app/scripts/guide-shots.mjs:ro"
guide-plan: ## Write the screenshot walk plan (topics, pictured steps, control labels per language) from the current source
	docker build -q -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source . >/dev/null
	mkdir -p $(GUIDE_SHOTS_WORK)
	docker run --rm $(GUIDE_SOURCE_MOUNTS) -v "$(CURDIR)/$(GUIDE_SHOTS_WORK):/out" -e GUIDE_PLAN_OUT=/out/plan.json -e GUIDE_PLAN_OWNER="$$(id -u):$$(id -g)" $(QA_PREFIX)-source sh -ec 'pnpm --filter @sdkdue/web exec vitest run src/lib/guide/shots-plan.test.ts; chown "$$GUIDE_PLAN_OWNER" /out/plan.json'
guide-shots: ## How-to guide screenshots: walk every topic in five languages on the disposable project, write WebP files + manifest
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide-shots $(MAKE) qa-build QA_COMPOSE='$(QA_GUIDE_COMPOSE)'
	$(MAKE) guide-plan
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide-shots $(MAKE) qa-run QA_COMPOSE='$(QA_GUIDE_COMPOSE)'
	mkdir -p apps/web/public/guide-shots
	@if [ -d $(GUIDE_SHOTS_WORK)/raw ]; then $(GUIDE_SHOTS_TOOL) -v "$(CURDIR)/apps/web/public/guide-shots:/app/apps/web/public/guide-shots" -v "$(CURDIR)/apps/web/src/lib/guide:/app/apps/web/src/lib/guide" $(QA_PREFIX)-source node scripts/guide-shots.mjs convert; else echo "guide-shots: no pictured steps in the guide registry"; fi
guide-check: ## Fail on a missing/changed/oversized screenshot or a control a step names that is not on screen (disposable project)
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide-check $(MAKE) qa-build QA_COMPOSE='$(QA_GUIDE_COMPOSE)'
	$(MAKE) guide-plan
	QA_WEB_TARGET=qa-runtime QA_SCOPE=guide-check $(MAKE) qa-run QA_COMPOSE='$(QA_GUIDE_COMPOSE)'
	mkdir -p apps/web/public/guide-shots
	$(GUIDE_SHOTS_TOOL) -v "$(CURDIR)/apps/web/public/guide-shots:/app/apps/web/public/guide-shots:ro" -v "$(CURDIR)/apps/web/src/lib/guide/shots.manifest.json:/app/apps/web/src/lib/guide/shots.manifest.json:ro" $(QA_PREFIX)-source node scripts/guide-shots.mjs check

.PHONY: docs-check dependencies-check secrets-check
docs-check: ## Check links, headings, make targets and paths in the Markdown files
	docker run --rm --network none -v "$(CURDIR):/repo:ro" node:22-slim node /repo/scripts/check-docs.mjs /repo

dependencies-check: ## Fail on a high or critical advisory or a license that THIRD_PARTY_NOTICES.md does not list (needs the network)
	docker build -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source .
	docker run --rm -v "$(CURDIR)/THIRD_PARTY_NOTICES.md:/app/THIRD_PARTY_NOTICES.md:ro" $(QA_PREFIX)-source sh -ec 'pnpm audit --prod --audit-level=high; node scripts/check-licenses.mjs'

secrets-check: ## Scan the files that Git would publish for secrets
	rm -rf artifacts/secrets-check && mkdir -p artifacts/secrets-check
	git ls-files -co --exclude-standard -z | xargs -0 sh -c 'for f; do [ ! -f "$$f" ] || printf "%s\0" "$$f"; done' sh | tar --null -cf - -T - | tar -xf - -C artifacts/secrets-check
	docker run --rm --network none -v "$(CURDIR)/artifacts/secrets-check:/repo:ro" zricethezav/gitleaks:v8.28.0 dir /repo --no-banner --redact
	rm -rf artifacts/secrets-check

.PHONY: eslint-check
eslint-check: ## Run actual ESLint and test all native-dialog restrictions in Docker
	docker build -f docker/Dockerfile.web --target source -t $(QA_PREFIX)-source .
	docker run --rm $(QA_PREFIX)-source pnpm lint

.PHONY: qa-evidence-check
QA_EVIDENCE_DIR ?= artifacts/qa
qa-evidence-check: ## Verify browser and service diagnostic redaction
	docker run --rm -e QA_PASSWORD -v "$(CURDIR)/tests/qa:/qa:ro" -v "$(CURDIR)/$(QA_EVIDENCE_DIR):/evidence:ro" node:22-slim sh -ec 'node --test /qa/redaction.test.mjs /qa/evidence-check.test.mjs; node /qa/evidence-check.mjs /evidence'
