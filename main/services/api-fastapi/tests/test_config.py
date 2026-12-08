"""配置模块在仓库里和在容器镜像里都要能工作。

镜像里只有 /app/app/...，没有 contracts/ 和仓库根；曾经按固定层数数 parents，在镜像里直接启动失败。
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

from app.core.config import find_repo_root

APP_DIR = Path(__file__).resolve().parents[1] / "app"
NO_SUCH_MARKER = Path("this-marker-does-not-exist.yaml")


def test_find_repo_root_inside_repository() -> None:
    root = find_repo_root()

    assert root is not None
    assert (root / "contracts" / "openapi.yaml").is_file()


def test_find_repo_root_walks_up_from_any_depth(tmp_path: Path) -> None:
    marker = Path("marker") / "here.yaml"
    (tmp_path / "marker").mkdir()
    (tmp_path / marker).write_text("x\n", encoding="utf-8")
    nested = tmp_path / "a" / "b" / "c" / "config.py"
    nested.parent.mkdir(parents=True)
    nested.write_text("", encoding="utf-8")

    assert find_repo_root(nested, marker) == tmp_path.resolve()


def test_find_repo_root_is_none_when_marker_is_missing(tmp_path: Path) -> None:
    lone = tmp_path / "app" / "core" / "config.py"
    lone.parent.mkdir(parents=True)
    lone.write_text("", encoding="utf-8")

    # 用一个不可能存在的标记文件，结果和临时目录落在哪里无关。
    assert find_repo_root(lone, NO_SUCH_MARKER) is None


def _run_like_container(workdir: Path, **env_extra: str) -> subprocess.CompletedProcess[str]:
    """把 app 包拷到没有仓库结构的目录里，在那里导入并读取配置，等同于镜像里的 /app。"""
    shutil.copytree(APP_DIR, workdir / "app", ignore=shutil.ignore_patterns("__pycache__"))
    env = {key: value for key, value in os.environ.items() if key not in {"UPLOAD_DIR", "APP_ENV", "JWT_SECRET"}}
    env.update(env_extra)
    # 报错信息是中文。两端都固定成 UTF-8，不依赖本机区域设置（Windows 中文环境默认是 GBK）。
    env["PYTHONUTF8"] = "1"
    env["PYTHONIOENCODING"] = "utf-8"
    code = "from app.core.config import get_settings; print(get_settings().upload_path)"
    return subprocess.run(
        [sys.executable, "-c", code],
        cwd=workdir,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


@pytest.fixture
def image_dir(tmp_path: Path) -> Path:
    """一个祖先目录里都没有 contracts/openapi.yaml 的目录。临时目录落在仓库里时没法模拟，跳过。"""
    workdir = tmp_path / "image"
    workdir.mkdir()
    if find_repo_root(workdir) is not None:
        pytest.skip("临时目录位于仓库内，无法模拟容器里没有仓库结构的情况")
    return workdir


def test_container_layout_starts_when_upload_dir_is_set(image_dir: Path) -> None:
    uploads = image_dir / "data" / "uploads"

    result = _run_like_container(image_dir, UPLOAD_DIR=str(uploads))

    assert result.returncode == 0, result.stderr
    assert Path(result.stdout.strip()) == uploads


def test_container_layout_fails_fast_without_upload_dir(image_dir: Path) -> None:
    result = _run_like_container(image_dir)

    assert result.returncode != 0
    assert "UPLOAD_DIR" in result.stderr
