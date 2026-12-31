# make check runs what CI runs. make dev runs the app on this computer.

# Whichever form of Compose is installed.
COMPOSE ?= $(shell docker compose version >/dev/null 2>&1 && echo docker compose || echo docker-compose)

export DB_PORT ?= 5434
export API_PORT ?= 8080
export WEB_PORT ?= 3000

LOCAL_DB = postgres://threadlink:threadlink@localhost:$(DB_PORT)/threadlink?sslmode=disable

.PHONY: check check-factory check-api check-web db dev up up-qa down

check: check-factory check-api check-web

# The commit hook, the scripts and the workflows. Needs shellcheck.
check-factory:
	bash scripts/test-commit-msg.sh
	bash scripts/test-factory.sh
	bash scripts/test-dev.sh
	shellcheck --severity=warning scripts/*.sh deploy/*.sh .githooks/commit-msg .github/factory/scripts/*.sh
	go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12

check-api: export TEST_DATABASE_URL ?= $(LOCAL_DB)
check-api:
	cd apps/api && golangci-lint run ./...
	cd apps/api && go vet ./...
	cd apps/api && go test -count=1 -race ./... # -count=1: never reuse old results, the database may be gone

check-web:
	cd apps/web && npm ci --no-audit --no-fund
	cd apps/web && npm run lint
	cd apps/web && npm run typecheck
	cd apps/web && npm test
	cd apps/web && npm run build

db:
	$(COMPOSE) up -d --wait db

dev: export DATABASE_URL = $(LOCAL_DB)
dev: db
	./scripts/dev.sh

up:
	$(COMPOSE) up -d --build --wait

# The same with the settings the QA agent needs.
up-qa:
	$(COMPOSE) -f docker-compose.yml -f docker-compose.qa.yml up -d --build --wait

down:
	$(COMPOSE) down
