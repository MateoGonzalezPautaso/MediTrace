"""HU27: a secret grants temporary read access to exactly one stored snapshot.

HU28: the owner can revoke a link before it expires. A revoked link answers like
an expired one, so whoever has it cannot tell the difference.
"""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta
from typing import Literal

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.timezone import as_utc, utc_now
from app.models.audit import AuditAction
from app.models.summary import GeneratedSummary
from app.models.summary_share import SummaryShareAccess, SummaryShareLink
from app.models.user import User
from app.schemas.summary import SummarySnapshot
from app.schemas.summary_share import (
    SharedSummaryRead,
    ShareLinkAccessRead,
    ShareLinkRead,
    ShareLinkRevoked,
    ShareLinkWithAccessesRead,
)
from app.services import notifications
from app.services.audit_service import record_audit
from app.services.consent_service import get_consent_status

UNAVAILABLE = "Este enlace no está disponible o ya venció."
STATUS_LABELS = {"active": "Vigente", "revoked": "Revocado", "expired": "Vencido"}


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


async def create_link(
    db: AsyncSession,
    user: User,
    summary_id: uuid.UUID,
    hours: int,
) -> ShareLinkRead:
    summary = await db.scalar(
        select(GeneratedSummary).where(
            GeneratedSummary.id == summary_id,
            GeneratedSummary.user_id == user.id,
        )
    )
    if summary is None:
        raise HTTPException(404, "Resumen no encontrado.")
    now = utc_now()
    token = secrets.token_urlsafe(32)
    link = SummaryShareLink(
        id=uuid.uuid4(),
        summary_id=summary.id,
        token_hash=token_hash(token),
        created_at=now,
        expires_at=now + timedelta(hours=hours),
    )
    db.add(link)
    record_audit(
        db,
        AuditAction.SUMMARY_LINK_CREATED,
        user_id=user.id,
        resource_type="summary_share_link",
        resource_id=link.id,
    )
    await db.commit()
    return ShareLinkRead(
        id=link.id,
        created_at=now,
        expires_at=as_utc(link.expires_at),
        url=notifications.app_link(f"/resumen-compartido#{token}"),
        email_available=get_settings().email_configured,
    )


async def _available_link(
    db: AsyncSession,
    token: str,
) -> tuple[SummaryShareLink, GeneratedSummary, User]:
    row = (
        await db.execute(
            select(SummaryShareLink, GeneratedSummary, User)
            .join(GeneratedSummary, SummaryShareLink.summary_id == GeneratedSummary.id)
            .join(User, GeneratedSummary.user_id == User.id)
            .where(SummaryShareLink.token_hash == token_hash(token), User.is_active.is_(True))
        )
    ).first()
    if (
        row is None
        or row.SummaryShareLink.revoked_at is not None
        or as_utc(row.SummaryShareLink.expires_at) <= utc_now()
    ):
        raise HTTPException(404, UNAVAILABLE)
    consent = await get_consent_status(db, row.User.id)
    if not (consent.granted and consent.is_current_version):
        raise HTTPException(404, UNAVAILABLE)
    return row.SummaryShareLink, row.GeneratedSummary, row.User


async def revoke_link(db: AsyncSession, user: User, link_id: uuid.UUID) -> ShareLinkRevoked:
    """Stop a link from giving access before it expires (HU28).

    Only ``revoked_at`` is set: the link and its accesses stay, so the history of
    what was shared is kept. Revoking again changes nothing and is not audited
    twice. An expired link no longer gives access, so there is nothing to revoke.
    Current consent is not required: stopping sharing has to be always possible.

    Raises:
        HTTPException: 404 when the link is missing or belongs to another account;
            409 when it already expired.
    """
    # Locked until the commit, so two revocations at once are audited only once.
    link = await db.scalar(
        select(SummaryShareLink)
        .join(GeneratedSummary)
        .where(SummaryShareLink.id == link_id, GeneratedSummary.user_id == user.id)
        .with_for_update(of=SummaryShareLink)
    )
    if link is None:
        raise HTTPException(404, "Enlace no encontrado.")
    if link.revoked_at is not None:
        return ShareLinkRevoked(id=link.id, revoked_at=as_utc(link.revoked_at))
    now = utc_now()
    if as_utc(link.expires_at) <= now:
        raise HTTPException(409, "El enlace ya venció: ya no da acceso al resumen.")
    link.revoked_at = now
    record_audit(
        db,
        AuditAction.SUMMARY_LINK_REVOKED,
        user_id=user.id,
        resource_type="summary_share_link",
        resource_id=link.id,
    )
    await db.commit()
    return ShareLinkRevoked(id=link.id, revoked_at=now)


async def open_summary(db: AsyncSession, token: str, viewer_name: str) -> SharedSummaryRead:
    link, summary, _ = await _available_link(db, token)
    now = utc_now()
    try:
        content = SummarySnapshot.model_validate(summary.content)
    except ValidationError:
        # ValidationError includes input values in its repr. Never let a corrupt
        # snapshot put health data into the unexpected-error logger.
        raise HTTPException(500, "No pudimos leer este resumen. Pedí una nueva versión.") from None
    # Only successful reads are accesses. No IP, recipient, user agent or token: just
    # the instant and the name the reader typed (HU29), which is never verified.
    result = SharedSummaryRead(
        **content.model_dump(),
        version=summary.version,
        generated_at=as_utc(summary.generated_at),
        expires_at=as_utc(link.expires_at),
        accessed_at=now,
    )
    db.add(SummaryShareAccess(link_id=link.id, accessed_at=now, viewer_name=viewer_name))
    await db.commit()
    return result


def _status(link: SummaryShareLink, now: datetime) -> Literal["active", "revoked", "expired"]:
    if link.revoked_at is not None:
        return "revoked"
    return "active" if as_utc(link.expires_at) > now else "expired"


async def list_links(
    db: AsyncSession, user: User, summary_id: uuid.UUID
) -> list[ShareLinkWithAccessesRead]:
    """The links of one owned version with their accesses, newest first (HU29).

    Read-only: nothing in the API edits or deletes an access. A version of another
    account is 404, like one that does not exist. Each link says whether it is
    active, revoked or expired (HU28); a link can only be revoked before it
    expires, so a revoked one stays revoked after its expiry passes.
    """
    owned = await db.scalar(
        select(GeneratedSummary.id).where(
            GeneratedSummary.id == summary_id,
            GeneratedSummary.user_id == user.id,
        )
    )
    if owned is None:
        raise HTTPException(404, "Resumen no encontrado.")
    links = list(
        await db.scalars(
            select(SummaryShareLink)
            .where(SummaryShareLink.summary_id == summary_id)
            .order_by(SummaryShareLink.created_at.desc(), SummaryShareLink.id)
        )
    )
    accesses: dict[uuid.UUID, list[ShareLinkAccessRead]] = {link.id: [] for link in links}
    if links:
        rows = await db.scalars(
            select(SummaryShareAccess)
            .where(SummaryShareAccess.link_id.in_(accesses))
            .order_by(SummaryShareAccess.accessed_at.desc(), SummaryShareAccess.id)
        )
        for access in rows:
            accesses[access.link_id].append(
                ShareLinkAccessRead(
                    accessed_at=as_utc(access.accessed_at), viewer_name=access.viewer_name
                )
            )
    now = utc_now()
    result = []
    for link in links:
        status = _status(link, now)
        result.append(
            ShareLinkWithAccessesRead(
                id=link.id,
                created_at=as_utc(link.created_at),
                expires_at=as_utc(link.expires_at),
                revoked_at=as_utc(link.revoked_at) if link.revoked_at is not None else None,
                status=status,
                status_label=STATUS_LABELS[status],
                access_count=len(accesses[link.id]),
                accesses=accesses[link.id],
            )
        )
    return result


async def email_link(
    db: AsyncSession,
    user: User,
    link_id: uuid.UUID,
    token: str,
    recipient: str,
) -> None:
    # Check ownership before resolving the capability; foreign resources are 404.
    owned = await db.scalar(
        select(SummaryShareLink.id)
        .join(GeneratedSummary)
        .where(SummaryShareLink.id == link_id, GeneratedSummary.user_id == user.id)
    )
    if owned is None:
        raise HTTPException(404, UNAVAILABLE)
    link, _, _ = await _available_link(db, token)
    if link.id != link_id:
        raise HTTPException(404, UNAVAILABLE)
    if not get_settings().email_configured:
        raise HTTPException(503, "El envío de correo no está configurado. Podés copiar el enlace.")
    message = notifications.ReminderMessage(
        title="Te compartieron un resumen de MediTrace",
        body="",
        tag="summary-share",
        path=f"/resumen-compartido#{token}",
        email_subject="Enlace temporal a un resumen de MediTrace",
        email_paragraphs=(
            "Podés consultar este resumen de solo lectura mediante el enlace.",
            f"El enlace vence el {as_utc(link.expires_at):%d/%m/%Y a las %H:%M UTC}.",
        ),
        email_link_text="Consultar resumen",
        email_footer="Este correo contiene solo el enlace, sin una copia del resumen.",
    )
    # get_db holds HU31's shared gate during SMTP, including across commits.
    sent = await notifications.send_email(recipient, message)
    if not sent:
        raise HTTPException(
            502, "No pudimos enviar el correo. Podés reintentar o copiar el enlace."
        )
    record_audit(
        db,
        AuditAction.SUMMARY_LINK_EMAILED,
        user_id=user.id,
        resource_type="summary_share_link",
        resource_id=link.id,
    )
    await db.commit()
