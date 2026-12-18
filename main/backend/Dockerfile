# 后端镜像：构建上下文为 main/backend。
ARG BASE_IMAGE=python:3.12-slim
ARG UV_IMAGE=ghcr.io/astral-sh/uv:0.13.14
FROM ${UV_IMAGE} AS uv
FROM ${BASE_IMAGE} AS base
COPY --from=uv /uv /uvx /bin/

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project

# 契约供 OpenAPI 错误响应对齐（运行时读取）。
COPY --from=contracts . ./contracts

COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./
COPY tools ./tools

ENV PATH="/app/.venv/bin:$PATH"
EXPOSE 8000

# 迁移或参考数据安装失败即退出，避免带着旧 schema / 缺失菜单提供服务。
CMD ["sh", "-c", "alembic upgrade head && python -m app.cli install-reference-data && python -m app.run --host 0.0.0.0 --port 8000"]
