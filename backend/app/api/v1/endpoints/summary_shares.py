import uuid

from fastapi import APIRouter, Request

from app.api.deps import ConsentedUser, CurrentUser, DbSession, client_ip, enforce_rate_limit
from app.core.rate_limit import RateLimitRule
from app.schemas.summary_share import (
    SharedSummaryOpen,
    SharedSummaryRead,
    ShareEmailResult,
    ShareLinkCreate,
    ShareLinkEmail,
    ShareLinkRead,
    ShareLinkRevoked,
    ShareLinkWithAccessesRead,
)
from app.services import summary_share_service

router = APIRouter(tags=["Enlaces temporales de resúmenes"])


@router.post("/summaries/{summary_id}/share-links", response_model=ShareLinkRead, status_code=201)
async def create_link(
    summary_id: uuid.UUID,
    payload: ShareLinkCreate,
    db: DbSession,
    user: ConsentedUser,
) -> ShareLinkRead:
    enforce_rate_limit("summary-link-create", str(user.id), RateLimitRule(20, 3600))
    return await summary_share_service.create_link(db, user, summary_id, payload.expires_in_hours)


@router.get(
    "/summaries/{summary_id}/share-links", response_model=list[ShareLinkWithAccessesRead]
)
async def list_links(
    summary_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
) -> list[ShareLinkWithAccessesRead]:
    """HU29: when each link of this version was opened, and the name the reader typed.

    Reading is open without current consent, like the rest of the summaries. There is
    no endpoint to edit or delete an access.
    """
    return await summary_share_service.list_links(db, user, summary_id)


@router.post("/summary-share-links/{link_id}/email", response_model=ShareEmailResult)
async def email_link(
    link_id: uuid.UUID,
    payload: ShareLinkEmail,
    db: DbSession,
    user: ConsentedUser,
) -> ShareEmailResult:
    enforce_rate_limit("summary-link-email", str(user.id), RateLimitRule(5, 600))
    await summary_share_service.email_link(
        db,
        user,
        link_id,
        payload.token.get_secret_value(),
        str(payload.recipient),
    )
    return ShareEmailResult(sent=True)


@router.post("/summary-share-links/{link_id}/revoke", response_model=ShareLinkRevoked)
async def revoke_link(
    link_id: uuid.UUID,
    db: DbSession,
    user: CurrentUser,
) -> ShareLinkRevoked:
    """HU28: the link stops giving access before it expires; nothing is deleted.

    Open without current consent, like cancelling a caregiver invitation: stopping
    sharing has to be always possible.
    """
    return await summary_share_service.revoke_link(db, user, link_id)


@router.post("/shared-summaries/open", response_model=SharedSummaryRead)
async def open_shared_summary(
    payload: SharedSummaryOpen, request: Request, db: DbSession
) -> SharedSummaryRead:
    # Capability is in the body, so neither HTTP paths nor access logs contain it.
    enforce_rate_limit("summary-link-open", client_ip(request), RateLimitRule(60, 60))
    return await summary_share_service.open_summary(
        db, payload.token.get_secret_value(), payload.viewer_name
    )
