"""Only synthetic products: imports, search, ownership and historical snapshots."""

import csv
from datetime import date
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.privacy import POLICY_VERSION
from app.models.catalog import CatalogImport, CatalogMedication
from app.models.medication import Medication
from app.services.catalog_import_service import (
    FIELD_MAP,
    CatalogImportError,
    import_catalog,
    prepare_catalog,
)

SYNTHETIC = {
    "codigo": "00001",
    "laboratorio": "Laboratorio Sintético",
    "nombre_comercial": "Producto Inventado Alfa",
    "forma_farmaceutica": "COMPRIMIDO",
    "presentacion": "1 ENVASE por 20 UNIDADES",
    "codigo_barras": "00000000000017",
    "composicion": "SUSTANCIA FICTICIA 100 MG",
}
URL = "/api/v1/medication-catalog"
PERSONAL = "/api/v1/medications"


def write_csv(path: Path, rows: list[dict[str, str]]) -> Path:
    with path.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=list(FIELD_MAP))
        writer.writeheader()
        writer.writerows(rows)
    return path


async def load(
    db: AsyncSession,
    path: Path,
    rows: list[dict[str, str]],
    *,
    complete: bool = True,
    dry_run: bool = False,
    if_empty: bool = False,
) -> dict[str, int | bool]:
    prepared = prepare_catalog(
        write_csv(path, rows), extracted_on=date(2026, 10, 15), complete_snapshot=complete
    )
    return await import_catalog(
        db, prepared, complete_snapshot=complete, dry_run=dry_run, if_empty=if_empty
    )


async def register(client: AsyncClient, address: str = "synthetic.owner@example.com") -> dict:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": address,
            "full_name": "Synthetic User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


async def test_catalog_is_shared_but_selection_is_personal(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    await load(db_session, tmp_path / "catalog.csv", [SYNTHETIC])
    first = await register(client)
    second = await register(client, "synthetic.second@example.com")
    assert (await client.get(URL)).status_code == 401
    page = (await client.get(URL, headers=first)).json()
    assert page == (await client.get(URL, headers=second)).json()
    assert page["source"]["extracted_on"] == "2026-10-15"
    assert page["total"] == 1
    item = page["items"][0]
    assert item["barcode"] == "00000000000017"
    assert (await client.get(f"{URL}/{item['id']}", headers=first)).json() == item
    assert (await client.get(PERSONAL, headers=first)).json() == []
    selected = await client.post(
        f"{PERSONAL}/from-catalog", headers=first, json={"catalog_medication_id": item["id"]}
    )
    assert selected.status_code == 201
    medication = selected.json()
    assert medication["catalog_snapshot"]["laboratory"] == SYNTHETIC["laboratorio"]
    assert medication["catalog_snapshot"]["extracted_on"] == "2026-10-15"
    assert "100 MG" in medication["presentation"]
    assert (await client.get(PERSONAL, headers=second)).json() == []
    assert (await client.get(f"{PERSONAL}/{medication['id']}", headers=second)).status_code == 404
    again = await client.post(
        f"{PERSONAL}/from-catalog", headers=first, json={"catalog_medication_id": item["id"]}
    )
    assert again.status_code == 200
    assert again.json() == medication
    assert await db_session.scalar(select(func.count()).select_from(Medication)) == 1


async def test_search_is_accent_insensitive_paginated_and_escapes_wildcards(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    await load(
        db_session,
        tmp_path / "catalog.csv",
        [
            SYNTHETIC,
            {
                **SYNTHETIC,
                "codigo_barras": "",
                "composicion": "SUSTANCIA FICTICIA 250 MG",
            },
        ],
    )
    headers = await register(client)
    page = (
        await client.get(URL, headers=headers, params={"q": "SINTETICO ficticia", "limit": 1})
    ).json()
    assert page["total"] == 2
    assert len(page["items"]) == 1
    assert page["next_offset"] == 1
    next_page = (
        await client.get(URL, headers=headers, params={"q": "sintetico ficticia", "offset": 1})
    ).json()
    assert next_page["items"][0]["id"] != page["items"][0]["id"]
    assert next_page["next_offset"] is None
    assert (await client.get(URL, headers=headers, params={"q": "%"})).json()["total"] == 0
    assert (await client.get(URL, headers=headers, params={"q": "00000000000017"})).json()[
        "total"
    ] == 1
    assert (await client.get(URL, headers=headers, params={"limit": 51})).status_code == 422


async def test_import_is_atomic_idempotent_and_preserves_snapshots(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    path = tmp_path / "catalog.csv"
    rows = [SYNTHETIC, {**SYNTHETIC, "codigo_barras": "", "composicion": "FICTICIA 250 MG..."}]
    report = await load(db_session, path, rows, dry_run=True)
    assert report["created"] == 2
    assert await db_session.scalar(select(func.count()).select_from(CatalogImport)) == 0
    await load(db_session, path, rows)
    assert (await load(db_session, path, rows))["unchanged"] is True
    headers = await register(client)
    items = (await client.get(URL, headers=headers)).json()["items"]
    saved = []
    for item in items:
        result = await client.post(
            f"{PERSONAL}/from-catalog", headers=headers, json={"catalog_medication_id": item["id"]}
        )
        assert result.status_code == 201
        saved.append(result.json())
    assert len({entry["id"] for entry in saved}) == 2
    assert items[1]["composition_is_truncated"] is True
    treatment = await client.post(
        "/api/v1/treatments",
        headers=headers,
        json={
            "medication_id": saved[0]["id"],
            "quantity": "1",
            "frequency_hours": 24,
            "start_date": "2026-10-01",
            "end_date": None,
            "is_continuous": True,
        },
    )
    assert treatment.status_code == 201
    before = treatment.json()
    assert (
        await client.patch(
            f"{PERSONAL}/{saved[0]['id']}", headers=headers, json={"name": "Otro nombre sintético"}
        )
    ).status_code == 409
    changed = {**SYNTHETIC, "composicion": "NUEVA SUSTANCIA FICTICIA 500 MG"}
    assert (await load(db_session, path, [changed]))["removed_from_search"] == 2
    assert (
        await client.get(f"/api/v1/treatments/{before['id']}", headers=headers)
    ).json() == before
    assert (await client.get(f"{PERSONAL}/{saved[0]['id']}", headers=headers)).json() == saved[0]
    assert (
        await client.post(
            f"{PERSONAL}/from-catalog",
            headers=headers,
            json={"catalog_medication_id": items[0]["id"]},
        )
    ).status_code == 404
    assert (await client.get(URL, headers=headers)).json()["total"] == 1
    # The bundled startup seed never rolls back a later administrative import.
    assert (await load(db_session, path, rows, if_empty=True))["unchanged"] is True
    assert (await client.get(URL, headers=headers)).json()["total"] == 1


async def test_partial_import_keeps_previous_entries_and_consent_is_enforced(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    path = tmp_path / "catalog.csv"
    await load(db_session, path, [SYNTHETIC])
    await load(
        db_session,
        path,
        [{**SYNTHETIC, "nombre_comercial": "Producto Inventado Beta"}],
        complete=False,
    )
    headers = await register(client)
    await client.post("/api/v1/consent/revoke", headers=headers)
    page = (await client.get(URL, headers=headers)).json()
    assert page["total"] == 2
    response = await client.post(
        f"{PERSONAL}/from-catalog",
        headers=headers,
        json={"catalog_medication_id": page["items"][0]["id"]},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "consent_required"
    assert await db_session.scalar(select(func.count()).select_from(Medication)) == 0


async def test_deleting_selection_preserves_shared_catalog_and_can_be_readded(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    await load(db_session, tmp_path / "catalog.csv", [SYNTHETIC])
    headers = await register(client)
    item = (await client.get(URL, headers=headers)).json()["items"][0]
    body = {"catalog_medication_id": item["id"]}
    first = (await client.post(f"{PERSONAL}/from-catalog", headers=headers, json=body)).json()
    assert (await client.delete(f"{PERSONAL}/{first['id']}", headers=headers)).status_code == 204
    assert (await client.get(URL, headers=headers)).json()["total"] == 1
    assert (
        await client.post(f"{PERSONAL}/from-catalog", headers=headers, json=body)
    ).status_code == 201


async def test_bad_file_leaves_previous_catalog_untouched(
    db_session: AsyncSession, tmp_path: Path
) -> None:
    path = tmp_path / "catalog.csv"
    await load(db_session, path, [SYNTHETIC])
    with pytest.raises(CatalogImportError, match="código de barras inválido"):
        prepare_catalog(write_csv(path, [{**SYNTHETIC, "codigo_barras": "malformed"}]))
    with pytest.raises(CatalogImportError, match="vacío"):
        prepare_catalog(write_csv(path, []))
    assert await db_session.scalar(select(func.count()).select_from(CatalogMedication)) == 1


async def test_long_presentations_and_manual_medications_can_coexist(
    client: AsyncClient, db_session: AsyncSession, tmp_path: Path
) -> None:
    long_presentation = "ENVASE SINTÉTICO " * 30
    await load(
        db_session,
        tmp_path / "catalog.csv",
        [
            {
                **SYNTHETIC,
                "presentacion": long_presentation,
            }
        ],
    )
    headers = await register(client)
    item = (await client.get(URL, headers=headers)).json()["items"][0]
    result = await client.post(
        f"{PERSONAL}/from-catalog", headers=headers, json={"catalog_medication_id": item["id"]}
    )
    assert result.status_code == 201
    assert result.json()["catalog_snapshot"]["presentation"] == long_presentation.strip()
    assert (
        await client.post(
            PERSONAL,
            headers=headers,
            json={"name": SYNTHETIC["nombre_comercial"], "presentation": "Presentación manual"},
        )
    ).status_code == 201
