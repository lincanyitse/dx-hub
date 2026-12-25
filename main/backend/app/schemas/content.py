"""内容域 schema：分类、标签、作品、文章、简历、询盘。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.schemas.common import ContentStatus, InquiryStatus, Page, ResumeLanguage

SLUG_PATTERN = r"^[a-z0-9]+(?:-[a-z0-9]+)*$"


class Category(BaseModel):
    id: int
    slug: str
    name: str
    sort_order: int


class CategoryInput(BaseModel):
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)
    name: str = Field(min_length=1, max_length=50)
    sort_order: int | None = None


class Tag(BaseModel):
    id: int
    slug: str
    name: str
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class TagInput(BaseModel):
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)
    name: str = Field(min_length=1, max_length=50)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class Neighbor(BaseModel):
    slug: str
    title: str


class SeriesRef(BaseModel):
    slug: str
    title: str


class PostSeriesOut(BaseModel):
    id: int
    slug: str
    title: str
    summary: str | None = None
    cover_url: str | None = None
    status: Literal["ongoing", "completed"]
    sort_order: int
    post_count: int = 0
    created_at: datetime
    updated_at: datetime


class PostSeriesInput(BaseModel):
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)
    title: str = Field(min_length=1, max_length=120)
    summary: str | None = None
    cover_url: str | None = None
    status: Literal["ongoing", "completed"] = "ongoing"
    sort_order: int = 0


class PostSeriesUpdate(BaseModel):
    slug: str | None = Field(default=None, min_length=2, max_length=80, pattern=SLUG_PATTERN)
    title: str | None = Field(default=None, min_length=1, max_length=120)
    summary: str | None = None
    cover_url: str | None = None
    status: Literal["ongoing", "completed"] | None = None
    sort_order: int | None = None


class WorkSummary(BaseModel):
    id: int
    slug: str
    title: str
    summary: str | None = None
    year: int | None = None
    cover_url: str | None = None
    status: ContentStatus
    sort_order: int
    tags: list[Tag]
    published_at: datetime | None = None
    created_at: datetime = None  # type: ignore[assignment]
    updated_at: datetime


class WorkGalleryItem(BaseModel):
    url: str = Field(min_length=1, max_length=1000)
    alt: str = Field(default="", max_length=200)


class WorkDetail(WorkSummary):
    body_md: str | None
    role: str | None = None
    tech_stack: list[str]
    gallery: list[WorkGalleryItem]
    period: str | None = None
    external_url: str | None = None
    seo_title: str | None = None
    seo_description: str | None = None


class WorkInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: str | None = Field(default=None, min_length=2, max_length=80, pattern=SLUG_PATTERN)
    summary: str | None = None
    body_md: str | None = None
    cover_url: str | None = None
    year: int | None = Field(default=None, ge=1900, le=2100)
    role: str | None = None
    tech_stack: list[str] | None = None
    gallery: list[WorkGalleryItem] | None = Field(default=None, max_length=20)
    period: str | None = None
    external_url: str | None = None
    status: ContentStatus | None = None
    sort_order: int | None = None
    published_at: datetime | None = None
    seo_title: str | None = Field(default=None, max_length=70)
    seo_description: str | None = Field(default=None, max_length=160)
    tag_ids: list[int] | None = None


class WorkCreate(WorkInput):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)


class WorkUpdate(WorkInput):
    pass


class WorkList(Page[WorkSummary]):
    pass


class PublicWorkDetail(WorkDetail):
    prev: Neighbor | None = None
    next: Neighbor | None = None


class PostSummary(BaseModel):
    id: int
    slug: str
    title: str
    status: ContentStatus
    category: Category | None
    tags: list[Tag]
    series_id: int | None = None
    series_order: int | None = None
    series: SeriesRef | None = None
    published_at: datetime | None = None
    created_at: datetime = None  # type: ignore[assignment]
    updated_at: datetime


class PostDetail(PostSummary):
    body_md: str | None = None
    cover_url: str | None = None
    seo_title: str | None = None
    seo_description: str | None = None


class PostInput(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    slug: str | None = Field(default=None, min_length=2, max_length=80, pattern=SLUG_PATTERN)
    body_md: str | None = None
    cover_url: str | None = None
    category_id: int | None = None
    series_id: int | None = None
    series_order: int | None = None
    status: ContentStatus | None = None
    published_at: datetime | None = None
    seo_title: str | None = Field(default=None, max_length=70)
    seo_description: str | None = Field(default=None, max_length=160)
    tag_ids: list[int] | None = None


class PostCreate(PostInput):
    title: str = Field(min_length=1, max_length=200)
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)


class PostImportItem(BaseModel):
    path: str | None = None
    filename: str = Field(min_length=1)
    body_md: str


class PostImportRequest(BaseModel):
    items: list[PostImportItem] = Field(min_length=1)
    category_name: str = Field(default="小说", min_length=1, max_length=50)
    category_slug: str = Field(default="novel", min_length=2, max_length=80, pattern=SLUG_PATTERN)
    schedule_start: datetime
    interval_minutes: int = Field(default=1440, ge=0, le=525600)
    status: ContentStatus = ContentStatus.published
    reschedule: bool = False
    # 可选：导入为指定专栏的连续章节（按排序自动编 1..N）。
    series_id: int | None = None
    # 导入到专栏时的起始章节序号（默认 1），方便向已有专栏追加新批次章节。
    start_order: int = Field(default=1, ge=1, le=100000)


class PostImportResult(BaseModel):
    created: int
    updated: int
    items: list[PostSummary]


class PostBatchUpdateItem(BaseModel):
    """批量更新单篇文章的专栏关联或章节序号；通过 model_fields_set 区分未传与显式 null。"""

    id: int
    series_id: int | None = None
    series_order: int | None = Field(default=None, ge=1)


class PostBatchUpdateRequest(BaseModel):
    items: list[PostBatchUpdateItem] = Field(min_length=1, max_length=200)


class PostBatchUpdateResult(BaseModel):
    updated: int
    items: list[PostSummary]


class PostUpdate(PostInput):
    pass


class PostList(Page[PostSummary]):
    pass


class PublicPostDetail(PostDetail):
    prev: Neighbor | None = None
    next: Neighbor | None = None
    chapters: list[Neighbor] = Field(default_factory=list)


class PublicSeriesDetail(PostSeriesOut):
    chapters: list[PostSummary] = Field(default_factory=list)
    latest: Neighbor | None = None


class ResumeExperience(BaseModel):
    period: str
    role: str
    org: str | None = None
    highlights: list[str] = Field(default_factory=list)


class ResumeEducation(BaseModel):
    period: str
    degree: str
    school: str | None = None


class ResumeContent(BaseModel):
    experiences: list[ResumeExperience] = Field(default_factory=list)
    education: list[ResumeEducation] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)


class ResumeSummary(BaseModel):
    id: int
    slug: str
    name: str
    full_name: str
    headline: str
    language: ResumeLanguage
    is_default: bool
    updated_at: datetime


class ResumeDetail(ResumeSummary):
    email: str
    location: str | None = None
    summary: str | None = None
    content: ResumeContent
    pdf_url: str | None = None
    created_at: datetime = None  # type: ignore[assignment]


class PublicResume(ResumeDetail):
    is_site_default: bool = None  # type: ignore[assignment]


class ResumeInput(BaseModel):
    slug: str | None = Field(default=None, min_length=2, max_length=80, pattern=SLUG_PATTERN)
    name: str | None = Field(default=None, min_length=1, max_length=80)
    full_name: str | None = Field(default=None, min_length=1, max_length=80)
    headline: str | None = Field(default=None, min_length=1, max_length=160)
    language: ResumeLanguage | None = None
    email: str | None = None
    location: str | None = None
    summary: str | None = None
    content: ResumeContent | None = None
    pdf_url: str | None = None


class ResumeCreate(ResumeInput):
    slug: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)
    name: str = Field(min_length=1, max_length=80)
    full_name: str = Field(min_length=1, max_length=80)
    headline: str = Field(min_length=1, max_length=160)
    language: ResumeLanguage
    email: str


class ResumeUpdate(ResumeInput):
    pass


class ResumeList(BaseModel):
    items: list[ResumeSummary]


class InquirySummary(BaseModel):
    id: int
    name: str
    email: str
    project_type: str
    budget: str
    status: InquiryStatus
    created_at: datetime
    updated_at: datetime = None  # type: ignore[assignment]


class InquiryCounts(BaseModel):
    all: int
    new: int
    following: int
    won: int
    closed: int


class InquiryNote(BaseModel):
    id: int
    body: str
    created_at: datetime


class InquiryDetail(InquirySummary):
    message: str
    notes: list[InquiryNote]


class InquiryUpdate(BaseModel):
    status: InquiryStatus


class InquiryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: EmailStr
    project_type: str = Field(min_length=1, max_length=50)
    budget: str = Field(min_length=1, max_length=50)
    message: str = Field(min_length=1, max_length=5000)
    website: str = Field(default="", max_length=200)


class InquiryCreated(BaseModel):
    id: int
    created_at: datetime


class InquiryNoteCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


class InquiryList(Page[InquirySummary]):
    counts: InquiryCounts
