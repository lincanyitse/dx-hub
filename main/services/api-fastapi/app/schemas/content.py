"""契约里的内容类响应模型（app/schemas/content.py）。"""

from __future__ import annotations

from datetime import datetime

from app.schemas.base import APIModel


class LinkItem(APIModel):
    label: str
    url: str


class AdminImage(APIModel):
    id: int
    url: str
    content_type: str


class AdminTag(APIModel):
    id: int
    name: str
    slug: str


class AdminCategory(APIModel):
    id: int
    name: str
    slug: str


class AdminSkill(APIModel):
    id: int
    name: str
    group_name: str
    featured: bool
    sort_order: int


class AdminExperience(APIModel):
    id: int
    company: str
    title: str
    start_date: str
    end_date: str
    summary: str
    sort_order: int


class AdminEducation(APIModel):
    id: int
    school: str
    degree: str
    start_date: str
    end_date: str
    summary: str
    sort_order: int


class AdminWork(APIModel):
    id: int
    slug: str
    title: str
    summary: str
    role: str
    process_md: str
    result_md: str
    links: list[LinkItem]
    cover: AdminImage | None
    featured: bool
    sort_order: int
    status: str
    published_at: datetime | None
    meta_description: str
    tags: list[AdminTag]


class AdminPost(APIModel):
    id: int
    slug: str
    title: str
    summary: str
    meta_description: str
    body_md: str
    cover: AdminImage | None
    category: AdminCategory | None
    status: str
    published_at: datetime | None
    tags: list[AdminTag]


class AdminResumeFile(APIModel):
    id: int
    label: str
    is_current: bool
    file: AdminImage | None


class AdminInquiry(APIModel):
    id: int
    name: str
    email: str
    project_type: str
    budget: str
    message: str
    status: str
    note: str
    created_at: datetime


class AdminInquiryPatch(APIModel):
    id: int
    status: str
    note: str


class AdminInquiryPage(APIModel):
    items: list[AdminInquiry]
    total: int
    page: int
    page_size: int


class AdminId(APIModel):
    id: int


class PublicTag(APIModel):
    slug: str
    name: str


class PublicCategory(APIModel):
    slug: str
    name: str


class PublicImage(APIModel):
    id: int
    url: str
    content_type: str


class PublicSkill(APIModel):
    id: int
    name: str
    group_name: str
    featured: bool


class PublicProfile(APIModel):
    name: str
    headline: str
    bio: str
    location: str
    email: str
    skills: list[PublicSkill]


class PublicExperience(APIModel):
    id: int
    company: str
    title: str
    start_date: str
    end_date: str
    summary: str


class PublicEducation(APIModel):
    id: int
    school: str
    degree: str
    start_date: str
    end_date: str
    summary: str


class PublicWorkSummary(APIModel):
    slug: str
    title: str
    summary: str
    featured: bool
    cover: PublicImage | None
    tags: list[PublicTag]


class PublicWorkDetail(APIModel):
    slug: str
    title: str
    summary: str
    role: str
    process_md: str
    result_md: str
    links: list[LinkItem]
    meta_description: str
    cover: PublicImage | None
    tags: list[PublicTag]


class PublicPostSummary(APIModel):
    slug: str
    title: str
    summary: str
    published_at: datetime | None
    category: PublicCategory | None
    tags: list[PublicTag]


class PublicPostDetail(APIModel):
    slug: str
    title: str
    summary: str
    meta_description: str
    body_md: str
    published_at: datetime | None
    cover: PublicImage | None
    category: PublicCategory | None
    tags: list[PublicTag]


class PublicWorkPage(APIModel):
    items: list[PublicWorkSummary]
    total: int
    page: int
    page_size: int


class PublicPostPage(APIModel):
    items: list[PublicPostSummary]
    total: int
    page: int
    page_size: int


class PublicHomeItem(APIModel):
    slug: str
    title: str
    summary: str


class PublicHome(APIModel):
    profile: PublicProfile
    works: list[PublicHomeItem]
    posts: list[PublicHomeItem]


class PublicResumePdf(APIModel):
    label: str
    url: str


class PublicResume(APIModel):
    profile: PublicProfile
    skills: list[PublicSkill]
    experiences: list[PublicExperience]
    educations: list[PublicEducation]
    pdf: PublicResumePdf | None


class OkResponse(APIModel):
    ok: bool
