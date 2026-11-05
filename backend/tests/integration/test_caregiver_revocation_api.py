"""HU23: revocation is an account-scoped, durable and repeatable operation."""

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.models.caregiver import CaregiverLink
from tests.integration.test_caregiver_permissions_api import (
    EVERYTHING,
    NOTHING,
    linked,
    permissions_url,
)
from tests.integration.test_caregivers_api import (
    CARED_URL,
    CAREGIVER_EMAIL,
    CAREGIVERS_URL,
    INVITE_URL,
    no_email,  # noqa: F401
    patient,
    register,
)
from tests.integration.test_dose_api import set_now  # noqa: F401

pytestmark = pytest.mark.usefixtures("set_now", "no_email")


def revoke_url(link_id: int) -> str:
    return f"{CAREGIVERS_URL}/{link_id}/revoke"


async def test_revocation_removes_every_permission_and_denies_the_existing_session(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner, caregiver, link_id = await linked(client, EVERYTHING)
    before = await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)
    assert before.status_code == 200
    initial = (await client.get(CAREGIVERS_URL, headers=owner)).json()[0]

    response = await client.post(revoke_url(link_id), headers=owner)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "revoked"
    assert body["revoked_at"] is not None
    assert body["permissions"] == NOTHING
    assert body["full_name"] == "Cuidador Demo"
    assert body["responded_at"] == initial["responded_at"]
    assert (await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)).status_code == 404
    assert (await client.get(CARED_URL, headers=caregiver)).json() == []
    assert (await client.get(CAREGIVERS_URL, headers=owner)).json()[0] == body

    repeated = await client.post(revoke_url(link_id), headers=owner)
    assert repeated.status_code == 200 and repeated.json() == body
    events = list(
        await db_session.scalars(
            select(AuditEvent).where(AuditEvent.action == "caregiver_access_revoked")
        )
    )
    assert len(events) == 1
    assert (events[0].resource_type, events[0].resource_id) == ("caregiver_link", str(link_id))
    activity = await client.get("/api/v1/auth/me/activity", headers=owner)
    assert any(e["action_label"] == "Revocación del acceso de un cuidador" for e in activity.json())


async def test_only_the_owner_can_revoke(client: AsyncClient) -> None:
    owner, caregiver, link_id = await linked(client, EVERYTHING)
    stranger = await register(client, "another.owner@example.com")
    for headers in [caregiver, stranger]:
        assert (await client.post(revoke_url(link_id), headers=headers)).status_code == 404
    assert (await client.post(revoke_url(987654), headers=owner)).status_code == 404
    assert (await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)).status_code == 200


async def test_revocation_needs_a_session_but_not_consent_or_existing_permissions(
    client: AsyncClient,
) -> None:
    owner, _caregiver, link_id = await linked(client, NOTHING)
    assert (await client.post(revoke_url(link_id))).status_code == 401
    assert (
        await client.post(f"{CAREGIVERS_URL}/not-an-id/revoke", headers=owner)
    ).status_code == 422
    assert (await client.post("/api/v1/consent/revoke", headers=owner)).status_code == 200
    assert (await client.post(revoke_url(link_id), headers=owner)).status_code == 200


@pytest.mark.parametrize("declined", [False, True])
async def test_pending_and_declined_invitations_are_not_revoked(
    client: AsyncClient,
    declined: bool,
) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    owner = await patient(client)
    response = await client.post(INVITE_URL, headers=owner, json={"email": CAREGIVER_EMAIL})
    link_id = response.json()["id"]
    if declined:
        await client.post(f"{INVITE_URL}/{link_id}/decline", headers=caregiver)
    assert (await client.post(revoke_url(link_id), headers=owner)).status_code == 409


async def test_a_revoked_link_cannot_be_reenabled_by_old_forms_or_deleted_as_an_invitation(
    client: AsyncClient,
) -> None:
    owner, caregiver, link_id = await linked(client, EVERYTHING)
    await client.post(revoke_url(link_id), headers=owner)
    assert (
        await client.put(permissions_url(link_id), headers=owner, json=EVERYTHING)
    ).status_code == 409
    assert (await client.delete(f"{INVITE_URL}/{link_id}", headers=owner)).status_code == 409
    assert (
        await client.post(f"{INVITE_URL}/{link_id}/accept", headers=caregiver)
    ).status_code == 409
    assert (await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)).status_code == 404


async def test_inviting_again_requires_acceptance_and_only_restores_the_new_choice(
    client: AsyncClient,
    db_session: AsyncSession,
) -> None:
    owner, caregiver, link_id = await linked(client, EVERYTHING)
    await client.post(revoke_url(link_id), headers=owner)
    chosen = {**NOTHING, "stock": True}
    response = await client.post(
        INVITE_URL,
        headers=owner,
        json={
            "email": CAREGIVER_EMAIL,
            "permissions": chosen,
        },
    )
    assert response.status_code == 201
    assert response.json()["id"] == link_id
    assert response.json()["status"] == "pending"
    assert response.json()["revoked_at"] is None
    assert response.json()["responded_at"] is None
    link = await db_session.get(CaregiverLink, link_id, populate_existing=True)
    assert link is not None and link.generation == 2 and link.caregiver_id is None
    assert (await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)).status_code == 404
    assert (
        await client.post(f"{INVITE_URL}/{link_id}/accept", headers=caregiver)
    ).status_code == 200
    body = (await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)).json()
    assert body["permissions"] == chosen
    assert body["stock"] is not None
    assert body["active_treatments"] is None and body["dose_alerts"] is None


async def test_revoking_one_relationship_preserves_the_other_ones(client: AsyncClient) -> None:
    owner, caregiver, link_id = await linked(client, EVERYTHING)
    second_owner = await register(client, "second.patient@example.com")
    second_caregiver = await register(client, "second.caregiver@example.com")
    invitation = await client.post(
        INVITE_URL,
        headers=second_owner,
        json={
            "email": CAREGIVER_EMAIL,
            "permissions": EVERYTHING,
        },
    )
    other_link = invitation.json()["id"]
    await client.post(f"{INVITE_URL}/{other_link}/accept", headers=caregiver)
    invitation = await client.post(
        INVITE_URL,
        headers=owner,
        json={
            "email": "second.caregiver@example.com",
            "permissions": EVERYTHING,
        },
    )
    other_caregiver_link = invitation.json()["id"]
    await client.post(f"{INVITE_URL}/{other_caregiver_link}/accept", headers=second_caregiver)
    await client.post(revoke_url(link_id), headers=owner)
    assert (await client.get(f"{CARED_URL}/{other_link}", headers=caregiver)).status_code == 200
    assert (
        await client.get(f"{CARED_URL}/{other_caregiver_link}", headers=second_caregiver)
    ).status_code == 200
