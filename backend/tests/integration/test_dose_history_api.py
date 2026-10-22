"""The account's dose history, selected by scheduled local dates (HU15)."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import consent_service, dose_service
from tests.integration.test_dose_api import (
    EVERY_8_HOURS,
    FROZEN_NOW,
    TODAY,
    SetNow,
    add_treatment,
    agenda,
    count_doses,
    register,
)
from tests.integration.test_dose_api import (
    set_now as set_now,
)

URL = "/api/v1/doses/history"
pytestmark = pytest.mark.usefixtures("set_now")


async def history(
    client: AsyncClient,
    headers: dict[str, str],
    start: date = TODAY,
    end: date = TODAY,
    **pagination: int,
) -> dict[str, Any]:
    response = await client.get(
        URL,
        headers=headers,
        params={"start_date": start.isoformat(), "end_date": end.isoformat(), **pagination},
    )
    assert response.status_code == 200
    return response.json()


async def test_period_is_inclusive_and_shows_the_newest_scheduled_doses_first(
    client: AsyncClient, set_now: SetNow,
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    set_now(FROZEN_NOW + timedelta(days=2))
    body = await history(client, headers, TODAY - timedelta(days=1), TODAY + timedelta(days=1))

    assert body["start_date"] == "2026-10-11"
    assert body["end_date"] == "2026-10-13"
    assert body["today"] == "2026-10-14"
    assert body["last_selectable_date"] == "2026-10-13"
    assert body["timezone"] == "America/Argentina/Buenos_Aires"
    assert body["available_until"] == (TODAY + timedelta(days=92)).isoformat()
    assert (body["limit"], body["offset"], body["has_more"]) == (50, 0, False)
    assert body["generation_limited_by_consent"] is False
    assert [dose["scheduled_at"] for dose in body["doses"]] == [
        "2026-10-13T19:00:00Z",
        "2026-10-13T11:00:00Z",
        "2026-10-13T03:00:00Z",
        "2026-10-12T19:00:00Z",
        "2026-10-12T11:00:00Z",
        "2026-10-12T03:00:00Z",
    ]
    assert {dose["medication"]["name"] for dose in body["doses"]} == {"Medicamento Demo"}
    assert {Decimal(dose["quantity"]) for dose in body["doses"]} == {Decimal("1")}


async def test_history_preserves_every_state_registration_and_optional_skip_reason(
    client: AsyncClient, set_now: SetNow,
) -> None:
    headers = await register(client)
    await add_treatment(
        client,
        headers,
        frequency_hours=4,
        times=["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"],
    )
    doses = {dose["local_time"]: dose for dose in (await agenda(client, headers, TODAY))["doses"]}
    actions = [
        ("00:00", "taken", None),
        ("04:00", "postpone", {"minutes": 30}),
        ("08:00", "skipped", {"reason": "forgot"}),
        ("12:00", "skipped", {"reason": "other", "note": "Motivo sintético de prueba"}),
        ("16:00", "skipped", None),
    ]
    for local_time, action, payload in actions:
        response = await client.post(
            f"/api/v1/doses/{doses[local_time]['id']}/{action}", headers=headers, json=payload
        )
        assert response.status_code == 200

    set_now(FROZEN_NOW + timedelta(days=1))
    body = await history(client, headers)
    assert body["summary"] == {"total": 6, "counts": {
        "taken": 1, "skipped": 3, "postponed": 1, "not_registered": 1,
    }}
    shown = {dose["local_time"]: dose for dose in body["doses"]}

    assert [(time, shown[time]["status"], shown[time]["status_label"]) for time in shown] == [
        ("20:00", "not_registered", "No registrada"),
        ("16:00", "skipped", "Omitida"),
        ("12:00", "skipped", "Omitida"),
        ("08:00", "skipped", "Omitida"),
        ("04:00", "postponed", "Pospuesta"),
        ("00:00", "taken", "Realizada"),
    ]
    assert shown["00:00"]["registered_at"] == "2026-10-13T00:30:00Z"
    assert shown["04:00"]["registered_at"] == "2026-10-13T00:30:00Z"
    assert shown["04:00"]["remind_at"] == "2026-10-13T01:00:00Z"
    assert (
        shown["08:00"]["skip_reason"],
        shown["08:00"]["skip_reason_label"],
        shown["08:00"]["skip_note"],
    ) == ("forgot", "Me la olvidé", None)
    assert (
        shown["12:00"]["skip_reason"],
        shown["12:00"]["skip_reason_label"],
        shown["12:00"]["skip_note"],
    ) == ("other", "Otro", "Motivo sintético de prueba")
    for time in ("16:00", "20:00"):
        assert all(
            shown[time][field] is None
            for field in ("skip_reason", "skip_reason_label", "skip_note")
        )
    assert shown["16:00"]["registered_at"] == "2026-10-13T00:30:00Z"
    assert shown["20:00"]["registered_at"] is None


async def test_filter_uses_the_scheduled_day_instead_of_registration_or_reminder_day(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, frequency_hours=12, times=["08:00", "20:00"])
    [early, late] = (await agenda(client, headers, TODAY))["doses"]
    postponed = await client.post(
        f"/api/v1/doses/{late['id']}/postpone", headers=headers, json={"minutes": 180}
    )
    assert postponed.status_code == 200
    assert postponed.json()["remind_at"] == "2026-10-13T03:30:00Z"
    set_now(FROZEN_NOW + timedelta(days=1))
    taken = await client.post(f"/api/v1/doses/{early['id']}/taken", headers=headers)
    assert taken.status_code == 200
    assert taken.json()["registered_at"] == "2026-10-14T00:30:00Z"

    set_now(FROZEN_NOW + timedelta(days=2))
    selected = await history(client, headers)
    next_day = await history(client, headers, TODAY + timedelta(days=1), TODAY + timedelta(days=1))

    assert [dose["id"] for dose in selected["doses"]] == [late["id"], early["id"]]
    assert not {early["id"], late["id"]} & {dose["id"] for dose in next_day["doses"]}


@pytest.mark.parametrize(
    ("day", "expected"),
    [
        (
            date(2026, 3, 29),
            ["2026-03-29T10:00:00Z", "2026-03-28T23:00:00Z"],
        ),
        (
            date(2026, 10, 25),
            ["2026-10-25T11:00:00Z", "2026-10-24T22:00:00Z"],
        ),
    ],
)
async def test_local_day_boundaries_include_midnight_on_both_dst_changes(
    client: AsyncClient, set_now: SetNow, day: date, expected: list[str]
) -> None:
    set_now(datetime.combine(day - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc))
    headers = await register(client, timezone="Europe/Madrid")
    await add_treatment(
        client,
        headers,
        frequency_hours=12,
        times=["00:00", "12:00"],
        start_date=day - timedelta(days=1),
    )

    set_now(datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc))
    body = await history(client, headers, day, day)

    assert body["timezone"] == "Europe/Madrid"
    assert [dose["scheduled_at"] for dose in body["doses"]] == expected
    assert [dose["local_time"] for dose in body["doses"]] == ["12:00", "00:00"]


async def test_pagination_is_stable_when_several_doses_share_the_same_time(
    client: AsyncClient, set_now: SetNow,
) -> None:
    headers = await register(client)
    for name in ("Medicamento Gamma", "Medicamento Alfa", "Medicamento Beta"):
        await add_treatment(client, headers, name=name, frequency_hours=24, times=["08:00"])
    end = TODAY + timedelta(days=1)
    set_now(FROZEN_NOW + timedelta(days=2))
    complete = await history(client, headers, TODAY, end)
    expected = sorted(
        complete["doses"], key=lambda dose: (dose["scheduled_at"], dose["id"]), reverse=True
    )

    pages = [
        await history(client, headers, TODAY, end, limit=2, offset=offset)
        for offset in (0, 2, 4, 6)
    ]

    assert complete["doses"] == expected
    assert [dose for page in pages for dose in page["doses"]] == expected
    assert [page["has_more"] for page in pages] == [True, True, False, False]
    assert [(page["limit"], page["offset"]) for page in pages] == [(2, 0), (2, 2), (2, 4), (2, 6)]
    assert pages[-1]["doses"] == []


async def test_default_page_size_and_generation_are_independent_of_the_page_size(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    end = TODAY + timedelta(days=20)

    set_now(FROZEN_NOW + timedelta(days=21))
    first = await history(client, headers, TODAY, end)
    stored = await count_doses(db_session)
    second = await history(client, headers, TODAY, end, offset=50)

    assert len(first["doses"]) == 50
    assert first["has_more"] is True
    assert len(second["doses"]) == 13
    assert second["has_more"] is False
    assert not {dose["id"] for dose in first["doses"]} & {dose["id"] for dose in second["doses"]}
    assert stored == await count_doses(db_session) == 63


async def test_large_valid_offsets_return_an_empty_page(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)

    set_now(FROZEN_NOW + timedelta(days=1))
    for offset in (2**31, 2**63 - 1):
        body = await history(client, headers, offset=offset)
        assert body["doses"] == []
        assert body["offset"] == offset
        assert body["has_more"] is False


async def test_read_fills_unvisited_days_once_without_marking_any_dose_skipped(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    set_now(FROZEN_NOW + timedelta(days=30))

    first = await history(client, headers, TODAY + timedelta(days=15), TODAY + timedelta(days=20))
    stored = await count_doses(db_session)
    repeated = await history(
        client, headers, TODAY + timedelta(days=15), TODAY + timedelta(days=20)
    )

    assert len(first["doses"]) == 18
    assert {dose["status"] for dose in first["doses"]} == {"not_registered"}
    assert {dose["registered_at"] for dose in first["doses"]} == {None}
    assert repeated == first
    assert await count_doses(db_session) == stored == 63


@pytest.mark.parametrize("delta", [0, 1, 120])
@pytest.mark.parametrize("field", ["start_date", "end_date"])
async def test_today_and_future_are_rejected_before_generating(
    client: AsyncClient, db_session: AsyncSession, field: str, delta: int
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    stored = await count_doses(db_session)
    yesterday = (TODAY - timedelta(days=1)).isoformat()
    value = (TODAY + timedelta(days=delta)).isoformat()
    params = {"start_date": yesterday, "end_date": value}
    if field == "start_date":
        params = {"start_date": value, "end_date": value}
    response = await client.get(URL, headers=headers, params=params)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", field]
    assert await count_doses(db_session) == stored


async def test_closed_day_limit_uses_the_account_zone_instead_of_utc(
    client: AsyncClient,
) -> None:
    headers = await register(client)
    body = await history(client, headers, TODAY - timedelta(days=1), TODAY - timedelta(days=1))
    assert body["today"] == "2026-10-12"
    assert body["last_selectable_date"] == "2026-10-11"
    assert body["summary"] == {"total": 0, "counts": {
        "taken": 0, "skipped": 0, "postponed": 0, "not_registered": 0,
    }}


async def test_revoked_consent_preserves_read_access_without_generating_more_doses(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    stored = await count_doses(db_session)
    revoked = await client.post("/api/v1/consent/revoke", headers=headers)
    assert revoked.status_code == 200

    set_now(FROZEN_NOW + timedelta(days=21))
    existing = await history(client, headers)
    absent = await history(client, headers, TODAY + timedelta(days=20), TODAY + timedelta(days=20))

    assert len(existing["doses"]) == 3
    assert existing["generation_limited_by_consent"] is True
    assert absent["doses"] == []
    assert absent["generation_limited_by_consent"] is True
    assert await count_doses(db_session) == stored


async def test_medication_and_quantity_survive_treatment_edits_and_catalog_deletion(
    client: AsyncClient, set_now: SetNow,
) -> None:
    headers = await register(client)
    treatment_id = await add_treatment(
        client, headers, name="Medicamento anterior", times=EVERY_8_HOURS
    )
    before = await agenda(client, headers, TODAY)
    old_medication = before["doses"][0]["medication"]["id"]
    replacement = await client.post(
        "/api/v1/medications",
        headers=headers,
        json={"name": "Medicamento nuevo", "presentation": "Comprimidos"},
    )
    assert replacement.status_code == 201
    changed = await client.patch(
        f"/api/v1/treatments/{treatment_id}",
        headers=headers,
        json={"medication_id": replacement.json()["id"], "quantity": "2"},
    )
    assert changed.status_code == 200
    deleted = await client.delete(f"/api/v1/medications/{old_medication}", headers=headers)
    assert deleted.status_code == 204

    set_now(FROZEN_NOW + timedelta(days=2))
    past = await history(client, headers)
    future = await history(client, headers, TODAY + timedelta(days=1), TODAY + timedelta(days=1))

    assert [dose["id"] for dose in past["doses"]] == [
        dose["id"] for dose in reversed(before["doses"])
    ]
    assert {dose["medication"]["name"] for dose in past["doses"]} == {"Medicamento anterior"}
    assert all(dose["medication"]["deleted_at"] is not None for dose in past["doses"])
    assert {Decimal(dose["quantity"]) for dose in past["doses"]} == {Decimal("1")}
    assert {dose["medication"]["name"] for dose in future["doses"]} == {"Medicamento nuevo"}
    assert {Decimal(dose["quantity"]) for dose in future["doses"]} == {Decimal("2")}


async def test_other_accounts_doses_are_never_listed_or_generated_for_the_reader(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow
) -> None:
    owner = await register(client)
    await add_treatment(client, owner, times=EVERY_8_HOURS)
    stored = await count_doses(db_session)
    other = await register(client, "synthetic.other@example.com")

    set_now(FROZEN_NOW + timedelta(days=41))
    body = await history(client, other, TODAY, TODAY + timedelta(days=40))

    assert body["doses"] == []
    assert body["has_more"] is False
    assert await count_doses(db_session) == stored


async def test_history_requires_authentication(client: AsyncClient) -> None:
    response = await client.get(
        URL, params={"start_date": TODAY.isoformat(), "end_date": TODAY.isoformat()}
    )
    assert response.status_code == 401


@pytest.mark.parametrize("day", [date(1900, 1, 1), date(2100, 12, 31)])
async def test_allowed_date_boundaries_and_an_empty_history(
    client: AsyncClient, day: date, set_now: SetNow
) -> None:
    headers = await register(client)

    set_now(
        datetime.combine(day + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
        + timedelta(hours=12)
    )
    body = await history(client, headers, day, day, limit=200)

    assert body["doses"] == []
    assert body["has_more"] is False
    assert body["limit"] == 200


@pytest.mark.parametrize(
    ("changes", "field"),
    [
        ({"start_date": None}, "start_date"),
        ({"end_date": None}, "end_date"),
        ({"start_date": "hoy"}, "start_date"),
        ({"end_date": "2026-13-01"}, "end_date"),
        ({"start_date": "1899-12-31"}, "start_date"),
        ({"end_date": "2101-01-01"}, "end_date"),
        ({"start_date": "2026-10-13"}, "end_date"),
        ({"limit": "0"}, "limit"),
        ({"limit": "201"}, "limit"),
        ({"limit": "1.5"}, "limit"),
        ({"offset": "-1"}, "offset"),
        ({"offset": "9223372036854775808"}, "offset"),
        ({"offset": "texto sintético"}, "offset"),
    ],
)
async def test_invalid_query_fields_have_safe_structured_errors(
    client: AsyncClient, changes: dict[str, str | None], field: str
) -> None:
    headers = await register(client)
    params = {"start_date": TODAY.isoformat(), "end_date": TODAY.isoformat(), **changes}
    response = await client.get(
        URL,
        headers=headers,
        params={key: value for key, value in params.items() if value is not None},
    )

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert ["query", field] in [error["loc"] for error in errors]
    assert all(set(error) == {"type", "loc", "msg"} for error in errors)


async def test_global_counts_include_more_than_200_doses_and_survive_an_empty_page(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    set_now(FROZEN_NOW + timedelta(days=81))
    end = TODAY + timedelta(days=79)
    expected = {"total": 240, "counts": {
        "taken": 0, "skipped": 0, "postponed": 0, "not_registered": 240,
    }}
    pages = [await history(client, headers, TODAY, end, limit=200, offset=offset)
             for offset in (0, 200, 400)]
    assert [page["summary"] for page in pages] == [expected] * 3
    assert [len(page["doses"]) for page in pages] == [200, 40, 0]
    assert [page["has_more"] for page in pages] == [True, False, False]
    assert len({dose["id"] for page in pages for dose in page["doses"]}) == 240


async def test_finished_treatments_are_included_in_summary_and_detail(
    client: AsyncClient, set_now: SetNow
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, frequency_hours=24, times=["08:00"], end_date=TODAY)
    set_now(FROZEN_NOW + timedelta(days=10))
    body = await history(client, headers)
    assert body["summary"]["total"] == len(body["doses"]) == 1
    assert body["summary"]["counts"]["not_registered"] == 1


async def test_outdated_consent_preserves_global_counts_without_generating_missing_days(
    client: AsyncClient, db_session: AsyncSession, set_now: SetNow,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = await register(client)
    await add_treatment(client, headers, times=EVERY_8_HOURS)
    stored = await count_doses(db_session)
    monkeypatch.setattr(consent_service, "POLICY_VERSION", "synthetic-new-policy")
    set_now(FROZEN_NOW + timedelta(days=30))
    existing = await history(client, headers)
    absent = await history(client, headers, TODAY + timedelta(days=20), TODAY + timedelta(days=20))
    assert existing["summary"]["total"] == len(existing["doses"]) == 3
    assert existing["generation_limited_by_consent"] is True
    assert absent["summary"]["total"] == len(absent["doses"]) == 0
    assert absent["generation_limited_by_consent"] is True
    assert await count_doses(db_session) == stored


async def test_history_metadata_uses_one_account_day_when_a_request_crosses_midnight(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    instants = iter([FROZEN_NOW, FROZEN_NOW + timedelta(days=1)])
    monkeypatch.setattr(dose_service, "utc_now", lambda: next(instants))
    yesterday = TODAY - timedelta(days=1)
    body = await history(client, headers, yesterday, yesterday)
    assert body["today"] == TODAY.isoformat()
    assert body["last_selectable_date"] == yesterday.isoformat()
    assert body["available_until"] == (TODAY + timedelta(days=90)).isoformat()
