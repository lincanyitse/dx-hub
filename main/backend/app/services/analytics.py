"""公开站浏览来源归一化：UTM 渠道优先，其次按外部 referrer 域名归类。

只保留来源标识与外部 origin，不记录外部完整路径、query 或搜索词。
"""

from __future__ import annotations

import re
from urllib.parse import urlsplit

UTM_SOURCE_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")

_SOURCE_ALIASES = {
    "xhs": "xiaohongshu",
    "redbook": "xiaohongshu",
    "weixin": "wechat",
    "gzh": "wechat",
    "mp": "wechat",
    "gh": "github",
}

_DOMAIN_SOURCES: tuple[tuple[str, str], ...] = (
    ("xiaohongshu.com", "xiaohongshu"),
    ("xhslink.com", "xiaohongshu"),
    ("weixin.qq.com", "wechat"),
    ("github.com", "github"),
    ("google.com", "google"),
    ("google.com.hk", "google"),
    ("google.com.tw", "google"),
    ("google.co.jp", "google"),
    ("google.co.uk", "google"),
    ("google.co.kr", "google"),
    ("google.de", "google"),
    ("google.fr", "google"),
    ("bing.com", "bing"),
    ("baidu.com", "baidu"),
    ("zhihu.com", "zhihu"),
    ("juejin.cn", "juejin"),
    ("csdn.net", "csdn"),
    ("x.com", "x"),
    ("twitter.com", "x"),
    ("t.co", "x"),
)

SOURCE_LABELS = {
    "direct": "直接访问 / 站内",
    "xiaohongshu": "小红书",
    "wechat": "微信公众号",
    "github": "GitHub",
    "google": "Google",
    "bing": "Bing",
    "baidu": "百度",
    "zhihu": "知乎",
    "juejin": "掘金",
    "csdn": "CSDN",
    "x": "X / Twitter",
}


def source_label(source: str) -> str:
    return SOURCE_LABELS.get(source, source)


def _matches_domain(host: str, domain: str) -> bool:
    return host == domain or host.endswith(f".{domain}")


def _self_hostname(self_host: str | None) -> str | None:
    if not self_host:
        return None
    try:
        return urlsplit(f"//{self_host.strip()}").hostname
    except ValueError:
        return None


def normalize_source(referrer: str | None, utm_source: str | None, self_host: str | None) -> tuple[str, str | None]:
    """返回 (source, origin_referrer)；同源或无法识别的来源归为 direct。"""
    campaign = (utm_source or "").strip().lower()
    if UTM_SOURCE_RE.fullmatch(campaign):
        return _SOURCE_ALIASES.get(campaign, campaign), None

    raw = (referrer or "").strip()
    if not raw:
        return "direct", None
    try:
        parts = urlsplit(raw)
    except ValueError:
        return "direct", None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return "direct", None

    host = parts.hostname.lower()
    if host == _self_hostname(self_host):
        return "direct", None

    origin = f"{parts.scheme}://{host}"[:512]
    for domain, source in _DOMAIN_SOURCES:
        if _matches_domain(host, domain):
            return source, origin
    clean_host = host.removeprefix("www.")
    return (clean_host[:80] or "direct"), origin
