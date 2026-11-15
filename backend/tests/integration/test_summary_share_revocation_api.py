"""HU28: revoking a shared summary link before it expires.

A revoked link stops giving access at once and answers like an expired one. The
link and its accesses stay, the revocation is audited, and the owner can tell
active, revoked and expired links apart.
"""

from datetime import datetime, timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditAction, AuditEvent
from app.models.summary_share import SummaryShareLink
from app.services import summary_share_service
from tests.integration.test_dose_api import FROZEN_NOW, register
from tests.integration.test_summary_shares_api import (
    OPEN,
    count_accesses,
    links_path,
    opening,
    prepare,
    token,
)


@pytest.fixture(autouse=True)
def clock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW)


def revoke_path(link: dict) -> str:
    return f"/api/v1/summary-share-links/{link['id']}/revoke"


def instant(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


async def revocations(db: AsyncSession) -> int:
    return (
        await db.scalar(
            select(func.count())
            .select_from(AuditEvent)
            .where(AuditEvent.action == AuditAction.SUMMARY_LINK_REVOKED)
        )
        or 0
    )


async def test_a_revoked_link_stops_giving_access_and_keeps_its_history(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, summary, link = await prepare(client)
    assert (await client.post(OPEN, json=opening(link))).status_code == 200

    response = await client.post(revoke_path(link), headers=headers)

    assert response.status_code == 200, response.text
    assert response.json()["id"] == link["id"]
    assert instant(response.json()["revoked_at"]) == FROZEN_NOW
    assert (await client.post(OPEN, json=opening(link))).status_code == 404
    # Nothing is deleted: the link, and the access before the revocation, stay.
    assert await count_accesses(db_session) == 1
    listed = (await client.get(links_path(summary), headers=headers)).json()
    assert [(item["id"], item["access_count"]) for item in listed] == [(link["id"], 1)]


async def test_a_revoked_link_answers_like_an_expired_one(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, summary, revoked = await prepare(client)
    expiring = await client.post(
        f"/api/v1/summaries/{summary['id']}/share-links",
        headers=headers,
        json={"expires_in_hours": 1},
    )
    assert (await client.post(revoke_path(revoked), headers=headers)).status_code == 200
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=1))

    revoked_answer = await client.post(OPEN, json=opening(revoked))
    expired_answer = await client.post(OPEN, json=opening(expiring.json()))

    assert revoked_answer.status_code == expired_answer.status_code == 404
    assert revoked_answer.json() == expired_answer.json()


async def test_a_revoked_link_cannot_be_emailed(client: AsyncClient) -> None:
    headers, _, link = await prepare(client)
    assert (await client.post(revoke_path(link), headers=headers)).status_code == 200

    response = await client.post(
        f"/api/v1/summary-share-links/{link['id']}/email",
        headers=headers,
        json={"token": token(link), "recipient": "synthetic.recipient@example.com"},
    )

    assert response.status_code == 404


async def test_the_revocation_is_audited_without_the_secret(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, _, link = await prepare(client)

    assert (await client.post(revoke_path(link), headers=headers)).status_code == 200

    event = await db_session.scalar(
        select(AuditEvent).where(AuditEvent.action == AuditAction.SUMMARY_LINK_REVOKED)
    )
    assert event is not None
    assert (event.resource_type, event.resource_id) == ("summary_share_link", link["id"])
    assert token(link) not in repr(event.__dict__)


async def test_revoking_again_keeps_the_first_date_and_one_event(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, _, link = await prepare(client)
    first = await client.post(revoke_path(link), headers=headers)
    monkeypatch.setattr(
        summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(minutes=10)
    )

    again = await client.post(revoke_path(link), headers=headers)

    assert again.status_code == 200
    assert again.json()["revoked_at"] == first.json()["revoked_at"]
    assert await revocations(db_session) == 1


async def test_an_expired_link_cannot_be_revoked(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, _, link = await prepare(client, hours=1)
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=1))

    response = await client.post(revoke_path(link), headers=headers)

    assert response.status_code == 409
    assert "venció" in response.json()["detail"]
    stored = await db_session.scalar(select(SummaryShareLink))
    assert stored is not None and stored.revoked_at is None
    assert await revocations(db_session) == 0


async def test_only_the_owner_revokes_even_without_current_consent(
    client: AsyncClient,
) -> None:
    headers, _, link = await prepare(client)
    other = await register(client, email="other.synthetic@example.com")
    missing = "/api/v1/summary-share-links/00000000-0000-4000-8000-000000000000/revoke"

    assert (await client.post(revoke_path(link))).status_code == 401
    assert (await client.post(revoke_path(link), headers=other)).status_code == 404
    assert (await client.post(missing, headers=headers)).status_code == 404
    invalid = "/api/v1/summary-share-links/x/revoke"
    assert (await client.post(invalid, headers=headers)).status_code == 422
    # Stopping sharing has to be possible also after revoking the consent.
    assert (
        await client.post("/api/v1/consent/revoke", headers=headers, json={})
    ).status_code == 200
    assert (await client.post(revoke_path(link), headers=headers)).status_code == 200


async def test_revoking_one_link_leaves_the_others_of_the_version_working(
    client: AsyncClient,
) -> None:
    headers, summary, revoked = await prepare(client)
    kept = await client.post(
        f"/api/v1/summaries/{summary['id']}/share-links",
        headers=headers,
        json={"expires_in_hours": 24},
    )
    assert kept.status_code == 201

    assert (await client.post(revoke_path(revoked), headers=headers)).status_code == 200

    assert (await client.post(OPEN, json=opening(revoked))).status_code == 404
    assert (await client.post(OPEN, json=opening(kept.json()))).status_code == 200


async def test_the_owner_tells_active_revoked_and_expired_links_apart(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers, summary, active = await prepare(client)
    revoked, expired = [
        (
            await client.post(links_path(summary), headers=headers, json={"expires_in_hours": 1})
        ).json()
        for _ in range(2)
    ]
    assert (await client.post(revoke_path(revoked), headers=headers)).status_code == 200
    # Both 1-hour links are past their expiry now; the revoked one stays revoked.
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=1))

    listed = (await client.get(links_path(summary), headers=headers)).json()

    by_id = {item["id"]: item for item in listed}
    assert {key: (item["status"], item["status_label"]) for key, item in by_id.items()} == {
        active["id"]: ("active", "Vigente"),
        revoked["id"]: ("revoked", "Revocado"),
        expired["id"]: ("expired", "Vencido"),
    }
    assert instant(by_id[revoked["id"]]["revoked_at"]) == FROZEN_NOW
    assert by_id[active["id"]]["revoked_at"] is None
    assert by_id[expired["id"]]["revoked_at"] is None
