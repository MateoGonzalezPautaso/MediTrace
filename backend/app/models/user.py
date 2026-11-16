import uuid
from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.timezone import DEFAULT_TIMEZONE, MAX_TIMEZONE_LENGTH
from app.db.base import Base

# Colors the person can choose for the initials of their avatar. Only names: the
# frontend maps each one to its palette. None keeps the default color.
AVATAR_COLORS = ("teal", "blue", "green", "amber", "rose", "violet")
MAX_AVATAR_COLOR_LENGTH = 16


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "avatar_color IS NULL OR avatar_color IN ("
            + ", ".join(f"'{color}'" for color in AVATAR_COLORS)
            + ")",
            name="ck_users_avatar_color",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    email: Mapped[str] = mapped_column(
        String(255), unique=True, index=True, nullable=False
    )
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )
    # IANA zone in which the person reads their times and dates, captured from the
    # browser at registration (see app/core/timezone.py). Last, like in migration 0003.
    timezone: Mapped[str] = mapped_column(
        String(MAX_TIMEZONE_LENGTH),
        nullable=False,
        default=DEFAULT_TIMEZONE,
        server_default=DEFAULT_TIMEZONE,
    )
    avatar_color: Mapped[str | None] = mapped_column(
        String(MAX_AVATAR_COLOR_LENGTH), nullable=True
    )
