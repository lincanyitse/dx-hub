"""业务表，与 docs/api/data-model.md 对应。"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, TimestampMixin


class AdminUser(TimestampMixin, Base):
    __tablename__ = "admin_users"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    display_name: Mapped[str] = mapped_column(String(80))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(16), default="enabled")
    roles: Mapped[list[Role]] = relationship(secondary="user_roles", lazy="selectin")


class Role(TimestampMixin, Base):
    __tablename__ = "roles"
    __table_args__ = (CheckConstraint("status IN ('enabled','disabled')", name="roles_status_check"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="enabled")
    permissions: Mapped[list[Permission]] = relationship(secondary="role_permissions", lazy="selectin")
    users: Mapped[list[AdminUser]] = relationship(secondary="user_roles", viewonly=True)


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[int] = mapped_column(ForeignKey("admin_users.id", ondelete="CASCADE"), primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"), primary_key=True, index=True)


class Permission(Base):
    __tablename__ = "permissions"

    code: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    group_code: Mapped[str] = mapped_column(String(40))
    group_name: Mapped[str] = mapped_column(String(50))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True)
    permission_code: Mapped[str] = mapped_column(ForeignKey("permissions.code", ondelete="CASCADE"), primary_key=True)


class Menu(TimestampMixin, Base):
    __tablename__ = "menus"
    __table_args__ = (
        CheckConstraint("menu_type IN ('module','group','service','button')", name="menus_type_check"),
        Index("ix_menus_parent_sort", "parent_id", "sort_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("menus.id", ondelete="RESTRICT"), index=True)
    code: Mapped[str] = mapped_column(String(50), unique=True)
    menu_type: Mapped[str] = mapped_column(String(16))
    label: Mapped[str] = mapped_column(String(50))
    path: Mapped[str | None] = mapped_column(String(120))
    icon: Mapped[str | None] = mapped_column(String(50))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    permission_code: Mapped[str | None] = mapped_column(ForeignKey("permissions.code", ondelete="SET NULL"))
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Tag(Base):
    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(50), unique=True)
    color: Mapped[str | None] = mapped_column(String(7))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Work(TimestampMixin, Base):
    __tablename__ = "works"
    __table_args__ = (
        CheckConstraint("status IN ('draft','published')", name="works_status_check"),
        Index("ix_works_status_published", "status", "published_at"),
        Index("ix_works_sort", "sort_order", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    summary: Mapped[str | None] = mapped_column(Text)
    body_md: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)
    year: Mapped[int | None] = mapped_column(Integer)
    role: Mapped[str | None] = mapped_column(Text)
    tech_stack: Mapped[list[str]] = mapped_column(JSON, default=list, server_default=text("'[]'::json"))
    gallery: Mapped[list[dict]] = mapped_column(JSON, default=list, server_default=text("'[]'::json"))
    period: Mapped[str | None] = mapped_column(Text)
    external_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="draft")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seo_title: Mapped[str | None] = mapped_column(String(70))
    seo_description: Mapped[str | None] = mapped_column(String(160))
    tags: Mapped[list[Tag]] = relationship(secondary="work_tags", lazy="selectin")


class WorkTag(Base):
    __tablename__ = "work_tags"

    work_id: Mapped[int] = mapped_column(ForeignKey("works.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[int] = mapped_column(ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True)


class PostSeries(TimestampMixin, Base):
    __tablename__ = "post_series"
    __table_args__ = (CheckConstraint("status IN ('ongoing','completed')", name="post_series_status_check"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(120))
    summary: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="ongoing", server_default=text("'ongoing'"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))


class Post(TimestampMixin, Base):
    __tablename__ = "posts"
    __table_args__ = (
        CheckConstraint("status IN ('draft','published')", name="posts_status_check"),
        Index("ix_posts_status_published", "status", "published_at"),
        Index("ix_posts_category", "category_id"),
        Index("ix_posts_series", "series_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    body_md: Mapped[str | None] = mapped_column(Text)
    cover_url: Mapped[str | None] = mapped_column(Text)
    category_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id", ondelete="RESTRICT"))
    series_id: Mapped[int | None] = mapped_column(ForeignKey("post_series.id", ondelete="SET NULL"))
    series_order: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="draft")
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    seo_title: Mapped[str | None] = mapped_column(String(70))
    seo_description: Mapped[str | None] = mapped_column(String(160))
    category: Mapped[Category | None] = relationship(lazy="selectin")
    series: Mapped[PostSeries | None] = relationship(lazy="selectin")
    tags: Mapped[list[Tag]] = relationship(secondary="post_tags", lazy="selectin")


class PostTag(Base):
    __tablename__ = "post_tags"

    post_id: Mapped[int] = mapped_column(ForeignKey("posts.id", ondelete="CASCADE"), primary_key=True)
    tag_id: Mapped[int] = mapped_column(ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True, index=True)


class Resume(TimestampMixin, Base):
    __tablename__ = "resumes"
    __table_args__ = (
        CheckConstraint("language IN ('zh-CN','en')", name="resumes_language_check"),
        Index("ix_resumes_updated", "updated_at"),
        Index(
            "ux_resumes_default",
            "is_default",
            unique=True,
            postgresql_where=text("is_default"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    full_name: Mapped[str] = mapped_column(String(80))
    headline: Mapped[str] = mapped_column(String(160))
    language: Mapped[str] = mapped_column(String(8))
    email: Mapped[str] = mapped_column(String(255))
    location: Mapped[str | None] = mapped_column(Text)
    summary: Mapped[str | None] = mapped_column(Text)
    content: Mapped[dict] = mapped_column(JSON, default=dict, server_default=text("'{}'::json"))
    pdf_url: Mapped[str | None] = mapped_column(Text)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)


class Inquiry(TimestampMixin, Base):
    __tablename__ = "inquiries"
    __table_args__ = (
        CheckConstraint("status IN ('new','following','won','closed')", name="inquiries_status_check"),
        Index("ix_inquiries_status_created", "status", "created_at"),
        Index("ix_inquiries_email_lower", text("lower(email)")),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    email: Mapped[str] = mapped_column(String(255))
    project_type: Mapped[str] = mapped_column(String(50))
    budget: Mapped[str] = mapped_column(String(50))
    message: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="new")
    notes: Mapped[list[InquiryNote]] = relationship(
        back_populates="inquiry", cascade="all, delete-orphan", lazy="selectin", order_by="InquiryNote.created_at"
    )


class InquiryNote(Base):
    __tablename__ = "inquiry_notes"
    __table_args__ = (Index("ix_inquiry_notes_inquiry_created", "inquiry_id", "created_at"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    inquiry_id: Mapped[int] = mapped_column(ForeignKey("inquiries.id", ondelete="CASCADE"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    inquiry: Mapped[Inquiry] = relationship(back_populates="notes")


class DictType(TimestampMixin, Base):
    __tablename__ = "dict_types"
    __table_args__ = (CheckConstraint("status IN ('enabled','disabled')", name="dict_types_status_check"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(51), unique=True)
    name: Mapped[str] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text)
    is_system: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="enabled")
    items: Mapped[list[DictItem]] = relationship(
        back_populates="type", cascade="all, delete-orphan", lazy="selectin", order_by="DictItem.sort_order"
    )


class DictItem(TimestampMixin, Base):
    __tablename__ = "dict_items"
    __table_args__ = (
        UniqueConstraint("type_id", "value", name="ux_dict_items_type_value"),
        Index("ux_dict_items_default", "type_id", unique=True, postgresql_where=text("is_default")),
        CheckConstraint("status IN ('enabled','disabled')", name="dict_items_status_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    type_id: Mapped[int] = mapped_column(ForeignKey("dict_types.id", ondelete="CASCADE"))
    value: Mapped[str] = mapped_column(String(50))
    label: Mapped[str] = mapped_column(String(50))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    status: Mapped[str] = mapped_column(String(16), default="enabled")
    type: Mapped[DictType] = relationship(back_populates="items")


class SystemVar(TimestampMixin, Base):
    __tablename__ = "system_vars"
    __table_args__ = (
        CheckConstraint("value_type IN ('text','textarea','url','email','number','boolean')", name="system_vars_value_type_check"),
        CheckConstraint("status IN ('enabled','disabled')", name="system_vars_status_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(80), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    value: Mapped[str] = mapped_column(Text, default="")
    value_type: Mapped[str] = mapped_column(String(16), default="text")
    group_code: Mapped[str] = mapped_column(String(32), default="site", index=True)
    description: Mapped[str | None] = mapped_column(String(255))
    is_public: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    is_system: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    status: Mapped[str] = mapped_column(String(16), default="enabled")
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class OperationLog(Base):
    __tablename__ = "operation_logs"
    __table_args__ = (
        Index("ix_logs_created", "created_at"),
        Index("ix_logs_user_created", "user_id", "created_at"),
        Index("ix_logs_action_created", "action", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("admin_users.id", ondelete="SET NULL"))
    user_email: Mapped[str] = mapped_column(String(255))
    action: Mapped[str] = mapped_column(String(40))
    target_type: Mapped[str | None] = mapped_column(String(40))
    target_id: Mapped[str | None] = mapped_column(String(40))
    summary: Mapped[str] = mapped_column(Text)
    ip: Mapped[str | None] = mapped_column(INET)
    user_agent: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Media(Base):
    __tablename__ = "media"

    id: Mapped[int] = mapped_column(primary_key=True)
    stored_name: Mapped[str] = mapped_column(String(80), unique=True)
    original_name: Mapped[str] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(80))
    size_bytes: Mapped[int] = mapped_column(Integer)
    storage: Mapped[str] = mapped_column(String(16), server_default="local")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LayoutPreference(Base):
    __tablename__ = "layout_preferences"
    __table_args__ = (CheckConstraint("layout IN ('sidebar','topnav')", name="layout_preferences_layout_check"),)

    user_id: Mapped[int] = mapped_column(ForeignKey("admin_users.id", ondelete="CASCADE"), primary_key=True)
    layout: Mapped[str] = mapped_column(String(16))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class SiteBuilderSettings(Base):
    __tablename__ = "site_builder_settings"
    __table_args__ = (
        CheckConstraint("interval_minutes BETWEEN 1 AND 1440", name="site_builder_settings_interval_check"),
        CheckConstraint("max_retries BETWEEN 0 AND 5", name="site_builder_settings_retries_check"),
        CheckConstraint("build_timeout_minutes BETWEEN 1 AND 60", name="site_builder_settings_timeout_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    site_enabled: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    schedule_enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    interval_minutes: Mapped[int] = mapped_column(Integer, default=10)
    skip_unchanged: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    max_retries: Mapped[int] = mapped_column(Integer, default=1, server_default=text("1"))
    build_timeout_minutes: Mapped[int] = mapped_column(Integer, default=10, server_default=text("10"))
    schedule_days: Mapped[list[int]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    schedule_start: Mapped[str] = mapped_column(String(5), default="00:00", server_default=text("'00:00'"))
    schedule_end: Mapped[str] = mapped_column(String(5), default="23:59", server_default=text("'23:59'"))
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Shanghai", server_default=text("'Asia/Shanghai'"))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class StorageSettings(TimestampMixin, Base):
    __tablename__ = "storage_settings"
    __table_args__ = (
        CheckConstraint("backend IN ('local','s3')", name="storage_settings_backend_check"),
        CheckConstraint("access_policy IN ('public','private')", name="storage_settings_policy_check"),
        CheckConstraint("max_upload_mb BETWEEN 1 AND 1024", name="storage_settings_max_upload_check"),
        CheckConstraint("presign_ttl_seconds BETWEEN 60 AND 3600", name="storage_settings_presign_ttl_check"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    backend: Mapped[str] = mapped_column(String(16), default="local", server_default=text("'local'"))
    max_upload_mb: Mapped[int] = mapped_column(Integer, default=10, server_default=text("10"))
    s3_endpoint: Mapped[str] = mapped_column(String(255), default="", server_default=text("''"))
    s3_bucket: Mapped[str] = mapped_column(String(128), default="", server_default=text("''"))
    s3_region: Mapped[str] = mapped_column(String(64), default="auto", server_default=text("'auto'"))
    s3_access_key: Mapped[str] = mapped_column(String(255), default="", server_default=text("''"))
    s3_secret_key: Mapped[str] = mapped_column(String(255), default="", server_default=text("''"))
    s3_prefix: Mapped[str] = mapped_column(String(128), default="uploads", server_default=text("'uploads'"))
    s3_public_url: Mapped[str] = mapped_column(String(512), default="", server_default=text("''"))
    s3_force_path_style: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    access_policy: Mapped[str] = mapped_column(String(16), default="public", server_default=text("'public'"))
    presign_ttl_seconds: Mapped[int] = mapped_column(Integer, default=300, server_default=text("300"))


class PageView(Base):
    __tablename__ = "page_views"
    __table_args__ = (
        CheckConstraint("target_type IN ('post','work')", name="page_views_target_type_check"),
        Index("ix_page_views_target_created", "target_type", "target_id", "created_at"),
        Index("ix_page_views_created", "created_at"),
        Index("ix_page_views_source_created", "source", "created_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    target_type: Mapped[str] = mapped_column(String(16))
    target_id: Mapped[int] = mapped_column(Integer)
    slug: Mapped[str] = mapped_column(String(80))
    title: Mapped[str] = mapped_column(String(200))
    path: Mapped[str] = mapped_column(String(255))
    source: Mapped[str] = mapped_column(String(80), default="direct", server_default=text("'direct'"))
    referrer: Mapped[str | None] = mapped_column(String(512))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class SiteBuildRun(Base):
    __tablename__ = "site_build_runs"
    __table_args__ = (
        CheckConstraint("result IN ('running','success','failed','skipped')", name="site_build_runs_result_check"),
        CheckConstraint("trigger IN ('scheduled','manual')", name="site_build_runs_trigger_check"),
        Index("ix_site_build_runs_started", "started_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    result: Mapped[str] = mapped_column(String(16), default="running")
    trigger: Mapped[str] = mapped_column(String(16))
    attempt: Mapped[int] = mapped_column(Integer, default=1, server_default=text("1"))
    duration_ms: Mapped[int | None] = mapped_column(Integer)
    error: Mapped[str | None] = mapped_column(Text)
    triggered_by: Mapped[str | None] = mapped_column(String(255))
    fingerprint: Mapped[str | None] = mapped_column(String(64))


class PageTemplate(TimestampMixin, Base):
    __tablename__ = "page_templates"
    __table_args__ = (
        CheckConstraint("page_key IN ('home','blog')", name="page_templates_page_key_check"),
        Index("ux_page_templates_active", "page_key", unique=True, postgresql_where=text("is_active")),
        Index("ix_page_templates_page_sort", "page_key", "sort_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    code: Mapped[str] = mapped_column(String(80), unique=True)
    page_key: Mapped[str] = mapped_column(String(16))
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class PageColumn(TimestampMixin, Base):
    __tablename__ = "page_columns"
    __table_args__ = (
        CheckConstraint("layout_type IN ('list','grid','hero','nav_cards','post_timeline')", name="page_columns_layout_check"),
        Index("ix_page_columns_template_sort", "template_id", "sort_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("page_templates.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(80))
    layout_type: Mapped[str] = mapped_column(String(32))
    description: Mapped[str | None] = mapped_column(String(300))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    config: Mapped[dict] = mapped_column(JSON, default=dict, server_default=text("'{}'::json"))


class PageColumnItem(TimestampMixin, Base):
    __tablename__ = "page_column_items"
    __table_args__ = (
        UniqueConstraint("column_id", "target_type", "target_id", name="ux_page_column_items_target"),
        CheckConstraint("target_type IN ('post','work','series')", name="page_column_items_type_check"),
        Index("ix_page_column_items_column_sort", "column_id", "sort_order"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    column_id: Mapped[int] = mapped_column(ForeignKey("page_columns.id", ondelete="CASCADE"), index=True)
    target_type: Mapped[str] = mapped_column(String(16))
    target_id: Mapped[int] = mapped_column(Integer)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))


class SiteNavItem(TimestampMixin, Base):
    __tablename__ = "site_nav_items"
    __table_args__ = (
        CheckConstraint(
            "(template_id IS NOT NULL AND url IS NULL) OR (template_id IS NULL AND url IS NOT NULL)",
            name="site_nav_target_check",
        ),
        Index("ix_site_nav_items_sort", "sort_order", "id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(String(40))
    template_id: Mapped[int | None] = mapped_column(ForeignKey("page_templates.id", ondelete="CASCADE"), index=True)
    url: Mapped[str | None] = mapped_column(String(300))
    target_blank: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text("false"))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, server_default=text("true"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
