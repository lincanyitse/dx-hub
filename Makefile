.PHONY: install dev-deps dev gen-api lint test build up down

install:
	pnpm --dir main/ui install
	cd main/services/api-fastapi && uv sync

dev-deps:
	docker compose up -d db

dev:
	bash scripts/dev.sh

gen-api:
	bash scripts/gen-api-client.sh

site-build:
	bash scripts/site-build.sh

lint:
	pnpm --dir main/ui lint
	cd main/services/api-fastapi && uv run ruff check .
	cd main/services/api-fastapi && uv run mypy

test:
	pnpm --dir main/ui test
	cd main/services/api-fastapi && uv run pytest

build:
	pnpm --dir main/ui build

up:
	docker compose up --build

down:
	docker compose down

remote-sync:
	bash scripts/remote.sh sync

remote-up:
	bash scripts/remote.sh up

remote-site-build:
	bash scripts/remote.sh site-build

remote-down:
	bash scripts/remote.sh down
