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
