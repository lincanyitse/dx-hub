# syntax=docker/dockerfile:1
# 后端镜像：构建上下文为 main/backend。
FROM python:3.12-slim AS base

COPY --from=ghcr.io/astral-sh/uv:0.13.14 /uv /uvx /bin/

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# 契约供 OpenAPI 错误响应对齐（运行时读取）。
COPY --from=contracts contracts ./contracts

COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./
COPY tools ./tools

ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 8000

# 迁移失败即退出，避免带着旧 schema 提供服务。
CMD ["sh", "-c", "alembic upgrade head && python -m app.run --host 0.0.0.0 --port 8000"]
