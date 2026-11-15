"""HU27: temporary, read-only capabilities; SMTP never receives a snapshot.

HU29: every successful read keeps when and the name the reader typed, and the
owner can list them, read-only.
"""

from datetime import timedelta
from urllib.parse import urlsplit

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models.audit import AuditAction, AuditEvent
from app.models.summary import GeneratedSummary
from app.models.summary_share import SummaryShareAccess, SummaryShareLink
from app.models.user import User
from app.services import notifications, summary_share_service
from app.services.user_data_service import DELETION_POLICY_VERSION
from tests.integration.test_dose_api import FROZEN_NOW, register

OPEN = "/api/v1/shared-summaries/open"
PERSON = {
    "personal_data": True,
    "current_medications": False,
    "active_treatments": False,
    "recent_treatments": False,
    "dose_history": False,
}


@pytest.fixture(autouse=True)
def clock(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW)


async def prepare(client: AsyncClient, hours: int = 24) -> tuple[dict[str, str], dict, dict]:
    headers = await register(client)
    summary = await client.post("/api/v1/summaries", headers=headers, json={"categories": PERSON})
    assert summary.status_code == 201, summary.text
    shared = await client.post(
        f"/api/v1/summaries/{summary.json()['id']}/share-links",
        headers=headers,
        json={"expires_in_hours": hours},
    )
    assert shared.status_code == 201, shared.text
    return headers, summary.json(), shared.json()


def token(link: dict) -> str:
    return urlsplit(link["url"]).fragment


VIEWER = "Persona Sintética"


def opening(link: dict, name: str = VIEWER) -> dict[str, str]:
    return {"token": token(link), "viewer_name": name}


async def count_accesses(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(SummaryShareAccess)) or 0


async def test_unique_secrets_are_hashed_and_returned_only_on_creation(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    headers, summary, link = await prepare(client, 72)
    second = await client.post(
        f"/api/v1/summaries/{summary['id']}/share-links",
        headers=headers,
        json={"expires_in_hours": 1},
    )
    assert second.status_code == 201
    assert second.json()["url"] != link["url"]
    assert len(token(link)) == 43
    assert urlsplit(link["url"]).path == "/resumen-compartido"
    assert urlsplit(link["url"]).query == ""
    stored = (await db_session.scalars(select(SummaryShareLink))).all()
    assert stored[0].token_hash == summary_share_service.token_hash(token(link))
    assert all(item.token_hash != token(link) for item in stored)
    assert link["expires_at"] == (FROZEN_NOW + timedelta(hours=72)).isoformat().replace(
        "+00:00", "Z"
    )
    audits = (
        await db_session.scalars(
            select(AuditEvent).where(
                AuditEvent.action == AuditAction.SUMMARY_LINK_CREATED,
            )
        )
    ).all()
    assert len(audits) == 2
    assert token(link) not in repr([event.__dict__ for event in audits])


@pytest.mark.parametrize("hours", [0, -1, 73, True, 1.5, "24", None])
async def test_expiration_must_be_an_integer_between_one_and_72(
    client: AsyncClient,
    hours: object,
) -> None:
    headers, summary, _ = await prepare(client)
    response = await client.post(
        f"/api/v1/summaries/{summary['id']}/share-links",
        headers=headers,
        json={"expires_in_hours": hours},
    )
    assert response.status_code == 422


async def test_public_read_returns_only_the_immutable_snapshot_and_records_access(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    _, summary, link = await prepare(client)
    await db_session.execute(update(User).values(full_name="Nombre sintético modificado"))
    await db_session.commit()
    response = await client.post(OPEN, json=opening(link))
    assert response.status_code == 200
    data = response.json()
    assert data["personal_data"] == summary["personal_data"]
    assert "id" not in data and "selection" not in data and "user_id" not in data
    assert data["version"] == summary["version"]
    assert data["accessed_at"] == FROZEN_NOW.isoformat().replace("+00:00", "Z")
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "noindex" in response.headers["x-robots-tag"]
    assert await count_accesses(db_session) == 1
    assert (await client.post(OPEN, json=opening(link))).status_code == 200
    assert await count_accesses(db_session) == 2
    failed = await client.post(OPEN, json={"token": "x" * 43, "viewer_name": VIEWER})
    assert failed.status_code == 404
    assert await count_accesses(db_session) == 2
    assert (await client.put(OPEN, json=opening(link))).status_code == 405
    assert (
        await client.post(OPEN, json={**opening(link), "personal_data": {}})
    ).status_code == 422


async def test_exact_expiry_is_enforced_on_the_server(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, _, link = await prepare(client, 1)
    monkeypatch.setattr(
        summary_share_service,
        "utc_now",
        lambda: FROZEN_NOW + timedelta(hours=1) - timedelta(microseconds=1),
    )
    assert (await client.post(OPEN, json=opening(link))).status_code == 200
    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=1))
    response = await client.post(OPEN, json=opening(link))
    assert response.status_code == 404
    assert await count_accesses(db_session) == 1


async def test_ownership_authentication_and_current_consent(client: AsyncClient) -> None:
    headers, summary, link = await prepare(client)
    other = await register(client, email="other.synthetic@example.com")
    path = f"/api/v1/summaries/{summary['id']}/share-links"
    assert (await client.post(path, json={"expires_in_hours": 1})).status_code == 401
    assert (await client.post(path, headers=other, json={"expires_in_hours": 1})).status_code == 404
    response = await client.post(
        f"/api/v1/summary-share-links/{link['id']}/email",
        headers=other,
        json={"token": token(link), "recipient": "synthetic@example.com"},
    )
    assert response.status_code == 404
    assert (
        await client.post("/api/v1/consent/revoke", headers=headers, json={})
    ).status_code == 200
    assert (
        await client.post(path, headers=headers, json={"expires_in_hours": 1})
    ).status_code == 403
    assert (await client.post(OPEN, json=opening(link))).status_code == 404


async def test_email_sends_only_the_link_and_records_no_recipient(
    client: AsyncClient,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "synthetic.local")
    monkeypatch.setattr(settings, "mail_from", "synthetic.sender@example.com")
    captured = []

    async def send(recipient: str, message: notifications.ReminderMessage) -> bool:
        captured.append((recipient, notifications.build_email(recipient, message)))
        return True

    monkeypatch.setattr(notifications, "send_email", send)
    headers, summary, link = await prepare(client)
    assert link["email_available"] is True
    response = await client.post(
        f"/api/v1/summary-share-links/{link['id']}/email",
        headers=headers,
        json={"token": token(link), "recipient": "synthetic.recipient@example.com"},
    )
    assert response.status_code == 200 and response.json()["sent"] is True
    assert len(captured) == 1
    email = captured[0][1]
    plain = email.get_body(preferencelist=("plain",)).get_content()
    html = email.get_body(preferencelist=("html",)).get_content()
    assert link["url"] in plain and token(link) in html
    assert summary["personal_data"]["full_name"] not in plain + html
    assert not list(email.iter_attachments())
    assert await count_accesses(db_session) == 0
    event = await db_session.scalar(
        select(AuditEvent).where(AuditEvent.action == AuditAction.SUMMARY_LINK_EMAILED)
    )
    assert event is not None
    assert "synthetic.recipient" not in repr(event.__dict__)
    assert token(link) not in repr(event.__dict__)


@pytest.mark.parametrize("configured", [False, True])
async def test_unconfigured_or_failed_smtp_keeps_the_link_usable(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
    configured: bool,
) -> None:
    monkeypatch.setattr(get_settings(), "smtp_host", "synthetic.local" if configured else "")
    monkeypatch.setattr(get_settings(), "mail_from", "sender@example.com")

    async def failed(recipient: str, message: notifications.ReminderMessage) -> bool:
        return False

    monkeypatch.setattr(notifications, "send_email", failed)
    headers, _, link = await prepare(client)
    response = await client.post(
        f"/api/v1/summary-share-links/{link['id']}/email",
        headers=headers,
        json={"token": token(link), "recipient": "synthetic.recipient@example.com"},
    )
    assert response.status_code == (502 if configured else 503)
    assert (await client.post(OPEN, json=opening(link))).status_code == 200


async def test_deleting_the_account_removes_links_and_accesses(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    headers, _, link = await prepare(client)
    assert (await client.post(OPEN, json=opening(link))).status_code == 200
    response = await client.post(
        "/api/v1/user-data/deletion",
        headers=headers,
        json={
            "password": "Synthetic#2026",
            "confirmed": True,
            "policy_version": DELETION_POLICY_VERSION,
        },
    )
    assert response.status_code == 200, response.text
    assert await count_accesses(db_session) == 0
    assert await db_session.scalar(select(func.count()).select_from(SummaryShareLink)) == 0
    assert await db_session.scalar(select(func.count()).select_from(GeneratedSummary)) == 0
    assert (await client.post(OPEN, json=opening(link))).status_code == 404


async def test_a_corrupt_snapshot_never_leaks_values_to_logs_or_registers_access(
    client: AsyncClient,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _, _, link = await prepare(client)
    await db_session.execute(
        update(GeneratedSummary).values(content={"today": "SYNTHETIC_PRIVATE_VALUE"})
    )
    await db_session.commit()
    response = await client.post(OPEN, json=opening(link))
    assert response.status_code == 500
    assert "SYNTHETIC_PRIVATE_VALUE" not in response.text + caplog.text
    assert await count_accesses(db_session) == 0


def links_path(summary: dict) -> str:
    return f"/api/v1/summaries/{summary['id']}/share-links"


@pytest.mark.parametrize(
    "name",
    [None, "", "   ", "A", "x" * 81, "Ana\u0000Ruiz", "Ana‮Ruiz", 12, ["Ana"]],
)
async def test_opening_asks_for_a_valid_name_and_records_nothing_without_it(
    client: AsyncClient,
    db_session: AsyncSession,
    name: object,
) -> None:
    _, _, link = await prepare(client)
    body: dict[str, object] = {"token": token(link)}
    if name is not None:
        body["viewer_name"] = name
    response = await client.post(OPEN, json=body)
    assert response.status_code == 422
    issue = response.json()["detail"][0]
    assert issue["loc"] == ["body", "viewer_name"]
    if isinstance(name, str) and len(name) > 2:
        assert name not in response.text
    assert await count_accesses(db_session) == 0


async def test_the_name_is_normalized_and_kept_with_the_access(
    client: AsyncClient,
    db_session: AsyncSession,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _, _, link = await prepare(client)
    response = await client.post(OPEN, json=opening(link, "  Dra.   Ana\tRuiz \n"))
    assert response.status_code == 200, response.text
    assert "viewer_name" not in response.json()
    access = await db_session.scalar(select(SummaryShareAccess))
    assert access is not None and access.viewer_name == "Dra. Ana Ruiz"
    assert (await client.post(OPEN, json=opening(link, "x" * 80))).status_code == 200
    events = (await db_session.scalars(select(AuditEvent))).all()
    assert "Ana Ruiz" not in repr([event.__dict__ for event in events]) + caplog.text


async def test_the_owner_sees_each_link_with_its_accesses_newest_first(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers, summary, first = await prepare(client, 2)
    monkeypatch.setattr(
        summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(minutes=10)
    )
    second = (
        await client.post(links_path(summary), headers=headers, json={"expires_in_hours": 72})
    ).json()
    for minutes, name in ((20, "Dra. Ana Ruiz"), (50, "Juan Pérez")):
        monkeypatch.setattr(
            summary_share_service,
            "utc_now",
            lambda minutes=minutes: FROZEN_NOW + timedelta(minutes=minutes),
        )
        assert (await client.post(OPEN, json=opening(first, name))).status_code == 200

    response = await client.get(links_path(summary), headers=headers)
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "no-store"
    listed = response.json()
    assert [item["id"] for item in listed] == [second["id"], first["id"]]
    assert set(listed[0]) == {
        "id",
        "created_at",
        "expires_at",
        "revoked_at",
        "status",
        "status_label",
        "access_count",
        "accesses",
    }
    assert listed[0]["access_count"] == 0 and listed[0]["accesses"] == []
    assert listed[1]["status"] == "active" and listed[1]["status_label"] == "Vigente"
    assert listed[1]["revoked_at"] is None
    assert listed[1]["access_count"] == 2
    assert listed[1]["accesses"] == [
        {
            "accessed_at": (FROZEN_NOW + timedelta(minutes=50)).isoformat().replace("+00:00", "Z"),
            "viewer_name": "Juan Pérez",
        },
        {
            "accessed_at": (FROZEN_NOW + timedelta(minutes=20)).isoformat().replace("+00:00", "Z"),
            "viewer_name": "Dra. Ana Ruiz",
        },
    ]
    assert token(first) not in response.text and token(second) not in response.text

    monkeypatch.setattr(summary_share_service, "utc_now", lambda: FROZEN_NOW + timedelta(hours=2))
    expired = (await client.get(links_path(summary), headers=headers)).json()
    assert expired[1]["status"] == "expired" and expired[1]["status_label"] == "Vencido"
    assert expired[1]["access_count"] == 2
    assert expired[0]["status"] == "active"


async def test_accesses_recorded_before_names_were_asked_are_listed_without_one(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    headers, summary, link = await prepare(client)
    stored = await db_session.scalar(select(SummaryShareLink))
    assert stored is not None
    db_session.add(SummaryShareAccess(link_id=stored.id, accessed_at=FROZEN_NOW))
    await db_session.commit()
    listed = (await client.get(links_path(summary), headers=headers)).json()
    assert listed[0]["accesses"][0]["viewer_name"] is None


async def test_only_the_owner_reads_the_accesses_even_without_current_consent(
    client: AsyncClient,
) -> None:
    headers, summary, link = await prepare(client)
    assert (await client.post(OPEN, json=opening(link))).status_code == 200
    other = await register(client, email="other.synthetic@example.com")
    path = links_path(summary)
    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers=other)).status_code == 404
    missing = "/api/v1/summaries/00000000-0000-4000-8000-000000000000/share-links"
    assert (await client.get(missing, headers=headers)).status_code == 404
    assert (await client.get("/api/v1/summaries/x/share-links", headers=headers)).status_code == 422
    assert (
        await client.post("/api/v1/consent/revoke", headers=headers, json={})
    ).status_code == 200
    response = await client.get(path, headers=headers)
    assert response.status_code == 200
    assert response.json()[0]["access_count"] == 1


async def test_the_owner_cannot_edit_or_delete_the_accesses(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    headers, summary, link = await prepare(client)
    assert (await client.post(OPEN, json=opening(link))).status_code == 200
    path = links_path(summary)
    for method in ("PUT", "PATCH", "DELETE"):
        response = await client.request(method, path, headers=headers, json=[])
        assert response.status_code == 405, method
    for method in ("PUT", "PATCH", "DELETE"):
        response = await client.request(
            method, f"/api/v1/summary-share-links/{link['id']}", headers=headers, json={}
        )
        assert response.status_code in (404, 405), method
    access = await db_session.scalar(select(SummaryShareAccess))
    assert access is not None and access.viewer_name == VIEWER
    assert await count_accesses(db_session) == 1
