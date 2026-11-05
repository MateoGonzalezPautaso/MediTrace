"""What a caregiver can see (HU22): the patient chooses it and can change it."""

from datetime import datetime, timedelta
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.audit import AuditEvent
from app.services import caregiver_service
from tests.integration.test_caregivers_api import (  # noqa: F401  no_email is a fixture
    CARED_URL,
    CAREGIVER_EMAIL,
    CAREGIVERS_URL,
    INVITE_URL,
    no_email,
    patient,
    register,
)
from tests.integration.test_dose_api import (  # noqa: F401  set_now is a fixture
    EVERY_8_HOURS,
    FROZEN_NOW,
    add_treatment,
    set_now,
)
from tests.integration.test_dose_registration_api import dose_at

NOTHING = {
    "active_treatments": False,
    "upcoming_doses": False,
    "skipped_doses": False,
    "stock": False,
    "dose_alerts": False,
}
EVERYTHING = {
    "active_treatments": True,
    "upcoming_doses": True,
    "skipped_doses": True,
    "stock": True,
    "dose_alerts": True,
}


pytestmark = pytest.mark.usefixtures("set_now")


@pytest.fixture(autouse=True)
def frozen_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    """21:30 of 12/10 in Buenos Aires, also for what the caregiver reads."""
    monkeypatch.setattr(caregiver_service, "utc_now", lambda: FROZEN_NOW)


def permissions_url(link_id: int) -> str:
    return f"{CAREGIVERS_URL}/{link_id}/permissions"


async def linked(
    client: AsyncClient, permissions: dict[str, bool] | None = None
) -> tuple[dict[str, str], dict[str, str], int]:
    """A patient with a treatment (08:00, 16:00, 00:00) and a caregiver who accepted."""
    caregiver = await register(client, CAREGIVER_EMAIL, "Cuidador Demo")
    headers = await patient(client)
    await add_treatment(client, headers, name="Enalapril", times=EVERY_8_HOURS)
    body: dict[str, Any] = {"email": CAREGIVER_EMAIL}
    if permissions is not None:
        body["permissions"] = permissions
    invitation = await client.post(INVITE_URL, headers=headers, json=body)
    assert invitation.status_code == 201, invitation.text
    link_id: int = invitation.json()["id"]
    accepted = await client.post(f"{INVITE_URL}/{link_id}/accept", headers=caregiver)
    assert accepted.status_code == 200
    return headers, caregiver, link_id


async def overview(client: AsyncClient, caregiver: dict[str, str], link_id: int) -> dict[str, Any]:
    response = await client.get(f"{CARED_URL}/{link_id}", headers=caregiver)
    assert response.status_code == 200, response.text
    body: dict[str, Any] = response.json()
    return body


async def patient_actions(db_session: AsyncSession) -> list[str]:
    events = await db_session.scalars(select(AuditEvent).order_by(AuditEvent.created_at))
    return [event.action for event in events if event.action.startswith("caregiver")]


async def test_nothing_is_shared_unless_the_patient_chooses_it(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client)

    listed = (await client.get(CAREGIVERS_URL, headers=headers)).json()
    body = await overview(client, caregiver, link_id)

    assert listed[0]["permissions"] == NOTHING
    assert body["permissions"] == NOTHING
    assert body["sharing_paused"] is False
    assert (
        body["active_treatments"],
        body["upcoming_doses"],
        body["skipped_doses"],
        body["stock"],
    ) == (None, None, None, None)


async def test_the_categories_are_chosen_when_inviting(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    chosen = {**NOTHING, "upcoming_doses": True}

    response = await client.post(
        INVITE_URL,
        headers=headers,
        json={"email": CAREGIVER_EMAIL, "permissions": {"upcoming_doses": True}},
    )

    assert response.status_code == 201
    assert response.json()["permissions"] == chosen
    # The invited person knows what they would see before accepting.
    received = (await client.get(CARED_URL, headers=caregiver)).json()
    assert received[0]["permissions"] == chosen


async def test_the_caregiver_sees_every_shared_category(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, EVERYTHING)
    skipped = await dose_at(client, headers, "16:00")
    await client.post(
        f"/api/v1/doses/{skipped['id']}/skipped",
        headers=headers,
        json={"reason": "other", "note": "Algo privado"},
    )

    body = await overview(client, caregiver, link_id)

    assert body["full_name"] == "Paciente Demo"
    assert (body["timezone"], body["today"]) == ("America/Argentina/Buenos_Aires", "2026-10-12")
    assert body["active_treatments"] == [
        {
            "medication_name": "Enalapril",
            "presentation": "Comprimidos",
            "quantity": "1.000",
            "schedule_type": "fixed",
            "frequency_hours": 8,
            "times": ["00:00", "08:00", "16:00"],
            "start_date": "2026-10-07",
            "end_date": None,
            "is_continuous": True,
        }
    ]
    upcoming = body["upcoming_doses"]
    # From 21:30 of 12/10 to 21:30 of 19/10: three doses a day for seven days.
    assert len(upcoming) == 21
    assert (upcoming[0]["local_date"], upcoming[0]["local_time"]) == ("2026-10-13", "00:00")
    assert (upcoming[-1]["local_date"], upcoming[-1]["local_time"]) == ("2026-10-19", "16:00")
    assert {dose["status"] for dose in upcoming} == {"not_registered"}
    assert body["skipped_doses"] == [
        {
            "scheduled_at": "2026-10-12T19:00:00Z",
            "local_date": "2026-10-12",
            "local_time": "16:00",
            "medication_name": "Enalapril",
            "presentation": "Comprimidos",
            "quantity": "1.000",
            "status": "skipped",
            "status_label": "Omitida",
            "remind_at": None,
            # The reason, never the text the person wrote for «Otro».
            "skip_reason_label": "Otro",
        }
    ]
    assert "Algo privado" not in str(body)


async def test_the_caregiver_only_gets_the_authorized_categories(client: AsyncClient) -> None:
    _, caregiver, link_id = await linked(client, {**NOTHING, "upcoming_doses": True})

    body = await overview(client, caregiver, link_id)

    assert body["upcoming_doses"]
    assert body["active_treatments"] is None
    assert body["skipped_doses"] is None
    assert body["stock"] is None


async def test_the_caregiver_sees_the_stock_of_each_medication(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "stock": True})
    medications = (await client.get("/api/v1/medications", headers=headers)).json()
    response = await client.patch(
        f"/api/v1/medications/{medications[0]['id']}",
        headers=headers,
        json={"stock_quantity": "12.5"},
    )
    assert response.status_code == 200, response.text
    uninformed = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": "Amoxicilina", "presentation": "Cápsulas"},
    )
    assert uninformed.status_code == 201

    body = await overview(client, caregiver, link_id)

    informed_at = datetime.fromisoformat(body["stock"][1].pop("stock_updated_at"))
    assert body["stock"] == [
        {
            "medication_name": "Amoxicilina",
            "presentation": "Cápsulas",
            "stock_quantity": None,
            "stock_updated_at": None,
        },
        {"medication_name": "Enalapril", "presentation": "Comprimidos", "stock_quantity": "12.500"},
    ]
    # In UTC, the instant the person informed it.
    assert informed_at.utcoffset() == timedelta(0)
    patched_at = datetime.fromisoformat(response.json()["stock_updated_at"])
    assert informed_at.replace(tzinfo=None) == patched_at.replace(tzinfo=None)
    assert (body["active_treatments"], body["upcoming_doses"], body["skipped_doses"]) == (
        None,
        None,
        None,
    )


async def test_a_deleted_medication_is_not_in_the_shared_stock(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "stock": True})
    unused = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": "Amoxicilina", "presentation": "Cápsulas"},
    )
    deleted = await client.delete(f"/api/v1/medications/{unused.json()['id']}", headers=headers)
    assert deleted.status_code == 204

    body = await overview(client, caregiver, link_id)

    assert [item["medication_name"] for item in body["stock"]] == ["Enalapril"]


async def test_sharing_only_the_stock_is_recorded_as_a_look(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    _, caregiver, link_id = await linked(client, {**NOTHING, "stock": True})

    await overview(client, caregiver, link_id)

    assert "caregiver_data_viewed" in await patient_actions(db_session)


async def test_a_postponed_dose_shows_when_it_is_due_again(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "upcoming_doses": True})
    first = (await overview(client, caregiver, link_id))["upcoming_doses"][0]
    dose = await dose_at(client, headers, "00:00", day=datetime(2026, 10, 13).date())
    response = await client.post(
        f"/api/v1/doses/{dose['id']}/postpone", headers=headers, json={"minutes": 15}
    )
    assert response.status_code == 200

    shown = (await overview(client, caregiver, link_id))["upcoming_doses"][0]

    assert shown["scheduled_at"] == first["scheduled_at"]
    assert (shown["status"], shown["status_label"]) == ("postponed", "Pospuesta")
    assert shown["remind_at"] == response.json()["remind_at"]


async def test_a_change_applies_to_the_next_access(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "upcoming_doses": True})
    assert (await overview(client, caregiver, link_id))["upcoming_doses"]

    changed = {**NOTHING, "active_treatments": True}
    response = await client.put(permissions_url(link_id), headers=headers, json=changed)

    assert response.status_code == 200
    assert response.json()["permissions"] == changed
    assert response.json()["full_name"] == "Cuidador Demo"
    body = await overview(client, caregiver, link_id)
    assert body["permissions"] == changed
    assert body["upcoming_doses"] is None
    assert body["active_treatments"]
    assert "caregiver_permissions_updated" in await patient_actions(db_session)


async def test_missing_categories_stop_being_shared(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, EVERYTHING)

    response = await client.put(permissions_url(link_id), headers=headers, json={"stock": True})

    assert response.json()["permissions"] == {**NOTHING, "stock": True}
    body = await overview(client, caregiver, link_id)
    assert (body["active_treatments"], body["upcoming_doses"], body["skipped_doses"]) == (
        None,
        None,
        None,
    )
    assert body["stock"] is not None


async def test_the_permissions_of_a_pending_invitation_can_be_changed(client: AsyncClient) -> None:
    headers = await patient(client)
    link_id = (
        await client.post(INVITE_URL, headers=headers, json={"email": CAREGIVER_EMAIL})
    ).json()["id"]

    response = await client.put(permissions_url(link_id), headers=headers, json=EVERYTHING)

    assert response.status_code == 200
    assert (response.json()["status"], response.json()["permissions"]) == ("pending", EVERYTHING)


async def test_a_declined_invitation_cannot_get_permissions(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    link_id = (
        await client.post(INVITE_URL, headers=headers, json={"email": CAREGIVER_EMAIL})
    ).json()["id"]
    await client.post(f"{INVITE_URL}/{link_id}/decline", headers=caregiver)

    response = await client.put(permissions_url(link_id), headers=headers, json=EVERYTHING)

    assert response.status_code == 409


async def test_inviting_again_after_a_decline_takes_the_new_choice(client: AsyncClient) -> None:
    caregiver = await register(client, CAREGIVER_EMAIL)
    headers = await patient(client)
    first = await client.post(
        INVITE_URL, headers=headers, json={"email": CAREGIVER_EMAIL, "permissions": EVERYTHING}
    )
    await client.post(f"{INVITE_URL}/{first.json()['id']}/decline", headers=caregiver)

    again = await client.post(
        INVITE_URL,
        headers=headers,
        json={"email": CAREGIVER_EMAIL, "permissions": {"skipped_doses": True}},
    )

    assert again.json()["permissions"] == {**NOTHING, "skipped_doses": True}


async def test_only_the_patient_can_change_the_permissions(client: AsyncClient) -> None:
    _, caregiver, link_id = await linked(client)
    stranger = await register(client, "otra.persona@example.com")

    for headers in (caregiver, stranger):
        response = await client.put(permissions_url(link_id), headers=headers, json=EVERYTHING)
        assert response.status_code == 404


async def test_an_unchanged_choice_is_not_recorded_again(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, _, link_id = await linked(client, EVERYTHING)

    response = await client.put(permissions_url(link_id), headers=headers, json=EVERYTHING)

    assert response.status_code == 200
    assert "caregiver_permissions_updated" not in await patient_actions(db_session)


@pytest.mark.parametrize(
    "body",
    [
        {"stock": "yes"},
        {"stock": 1},
        {"stock": None},
        {"medications": True},
    ],
)
async def test_the_permissions_must_be_true_or_false(
    client: AsyncClient, body: dict[str, Any]
) -> None:
    headers, _, link_id = await linked(client)

    response = await client.put(permissions_url(link_id), headers=headers, json=body)

    assert response.status_code == 422


async def test_without_consent_the_patient_can_share_less_but_not_more(
    client: AsyncClient,
) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "upcoming_doses": True})
    await client.post("/api/v1/consent/revoke", headers=headers)

    more = await client.put(permissions_url(link_id), headers=headers, json=EVERYTHING)
    less = await client.put(permissions_url(link_id), headers=headers, json=NOTHING)

    assert more.status_code == 403
    assert more.json()["code"] == "consent_required"
    assert less.status_code == 200
    assert less.json()["permissions"] == NOTHING


async def test_without_the_patient_consent_the_caregiver_sees_nothing(
    client: AsyncClient,
) -> None:
    headers, caregiver, link_id = await linked(client, EVERYTHING)
    await client.post("/api/v1/consent/revoke", headers=headers)

    body = await overview(client, caregiver, link_id)

    assert body["sharing_paused"] is True
    assert body["permissions"] == EVERYTHING
    assert (
        body["active_treatments"],
        body["upcoming_doses"],
        body["skipped_doses"],
        body["stock"],
    ) == (None, None, None, None)


async def test_each_look_of_the_caregiver_is_in_the_patient_activity(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    headers, caregiver, link_id = await linked(client, {**NOTHING, "active_treatments": True})

    await overview(client, caregiver, link_id)

    events = list(
        await db_session.scalars(
            select(AuditEvent).where(AuditEvent.action == "caregiver_data_viewed")
        )
    )
    assert len(events) == 1
    me = (await client.get("/api/v1/auth/me", headers=headers)).json()
    assert str(events[0].user_id) == me["id"]
    assert (events[0].resource_type, events[0].resource_id) == ("caregiver_link", str(link_id))


async def test_nothing_shared_is_not_recorded_as_a_look(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    _, caregiver, link_id = await linked(client)

    await overview(client, caregiver, link_id)

    assert "caregiver_data_viewed" not in await patient_actions(db_session)


async def test_only_the_accepted_caregiver_can_look(client: AsyncClient) -> None:
    headers, caregiver, link_id = await linked(client, EVERYTHING)
    stranger = await register(client, "otra.persona@example.com")
    pending_id = (
        await client.post(INVITE_URL, headers=headers, json={"email": "otra.persona@example.com"})
    ).json()["id"]

    for who, link in ((stranger, link_id), (headers, link_id), (stranger, pending_id)):
        response = await client.get(f"{CARED_URL}/{link}", headers=who)
        assert response.status_code == 404


async def test_the_caregiver_does_not_see_other_people_data(client: AsyncClient) -> None:
    _, caregiver, link_id = await linked(client, EVERYTHING)
    other = await register(client, "otra.persona@example.com")
    await add_treatment(
        client, other, name="Medicamento Ajeno", frequency_hours=24, times=["10:00"]
    )

    body = await overview(client, caregiver, link_id)

    assert "Medicamento Ajeno" not in str(body)
    assert {dose["medication_name"] for dose in body["upcoming_doses"]} == {"Enalapril"}


async def test_the_new_endpoints_need_a_session(client: AsyncClient) -> None:
    assert (await client.put(permissions_url(1), json=NOTHING)).status_code == 401
    assert (await client.get(f"{CARED_URL}/1")).status_code == 401
