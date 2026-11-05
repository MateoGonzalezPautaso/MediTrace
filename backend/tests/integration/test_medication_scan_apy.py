"""POST /medications/scan-photo: access rules, upload limits and the proposal."""

import pytest
from httpx import AsyncClient
from pytesseract import TesseractNotFoundError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.privacy import POLICY_VERSION
from app.models.catalog import CatalogMedication
from app.models.medication import Medication
from app.services import ocr_service
from app.services.medication_scan_service import NOTHING_DETECTED_DETAIL
from tests.catalog_helpers import add_catalog_item
from tests.image_helpers import blank, encode, png_bytes, render_label, tesseract_has_spanish

URL = "/api/v1/medications/scan-photo"
LABEL = ["ZAFIROTAN 160", "Sustancia Ficticia 160 mg", "28 comprimidos recubiertos"]
CONSENT_REQUIRED_BODY = {
    "detail": (
        "Para cargar o modificar datos de salud necesitás aceptar las condiciones de "
        "privacidad vigentes."
    ),
    "code": "consent_required",
}


async def register(client: AsyncClient, address: str = "synthetic.owner@example.com") -> dict:
    response = await client.post(
        "/api/v1/auth/register",
        json={
            "email": address,
            "full_name": "Synthetic Test User",
            "password": "Synthetic#2026",
            "consent": {"granted": True, "policy_version": POLICY_VERSION},
        },
    )
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['token']['access_token']}"}


def photo(data: bytes | None = None, content_type: str = "image/png") -> dict:
    return {"photo": ("envase.png", png_bytes() if data is None else data, content_type)}


def fake_ocr(monkeypatch: pytest.MonkeyPatch, lines: list[str]) -> None:
    async def fake(data: bytes) -> list[str]:
        return lines

    monkeypatch.setattr(ocr_service, "read_text_lines", fake)


# --- Access -------------------------------------------------------------------------


async def test_requires_a_token(client: AsyncClient) -> None:
    response = await client.post(URL, files=photo())
    assert response.status_code == 401


async def test_requires_a_current_consent(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    fake_ocr(monkeypatch, LABEL)
    assert (await client.post("/api/v1/consent/revoke", headers=headers)).status_code == 200

    response = await client.post(URL, headers=headers, files=photo())

    assert response.status_code == 403
    assert response.json() == CONSENT_REQUIRED_BODY


# --- The proposal -------------------------------------------------------------------


async def test_proposes_the_name_and_presentation_from_the_photo(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    best = await add_catalog_item(
            db_session, "Zafirotan", presentation="1 ENVASE por 28 COMPRIMIDOS"
        )
    other = await add_catalog_item(db_session, "Quimerol")
    fake_ocr(monkeypatch, LABEL)

    response = await client.post(URL, headers=headers, files=photo())

    assert response.status_code == 200
    body = response.json()
    assert body["proposal"] == {"name": "Zafirotan", "presentation": "1 ENVASE por 28 COMPRIMIDOS"}
    assert body["strengths"] == ["160 mg"]
    assert body["missing_fields"] == []
    assert body["candidates"][0] == {
        "catalog_medication_id": best.id,
        "name": "Zafirotan",
        "presentation": "1 ENVASE por 28 COMPRIMIDOS",
        "laboratory": "LabTest SA",
        "matched_by_barcode": False,
    }
    assert [item["catalog_medication_id"] for item in body["candidates"]] == [best.id, other.id]


async def test_a_photo_with_only_a_strength_still_helps(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    fake_ocr(monkeypatch, ["Sustancia Ficticia 160 mg"])

    response = await client.post(URL, headers=headers, files=photo())

    assert response.status_code == 200
    assert response.json() == {
        "proposal": {"name": None, "presentation": "160 mg"},
        "strengths": ["160 mg"],
        "candidates": [],
        "missing_fields": ["name"],
    }


async def test_scanning_a_photo_saves_nothing(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    await add_catalog_item(db_session, "Zafirotan")
    fake_ocr(monkeypatch, LABEL)

    assert (await client.post(URL, headers=headers, files=photo())).status_code == 200

    assert (await client.get("/api/v1/medications", headers=headers)).json() == []
    assert await db_session.scalar(select(func.count()).select_from(Medication)) == 0
    assert await db_session.scalar(select(func.count()).select_from(CatalogMedication)) == 1


async def test_nothing_recognised_is_a_422_with_the_contract(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)
    fake_ocr(monkeypatch, ["28 comprimidos recubiertos", "Venta bajo receta"])

    response = await client.post(URL, headers=headers, files=photo())

    assert response.status_code == 422
    assert response.json() == {"detail": NOTHING_DETECTED_DETAIL}


# --- The upload ---------------------------------------------------------------------


async def test_the_photo_field_is_required(client: AsyncClient) -> None:
    headers = await register(client)

    response = await client.post(URL, headers=headers)

    assert response.status_code == 422


async def test_a_photo_over_5_mb_is_a_413(client: AsyncClient) -> None:
    headers = await register(client)
    too_big = b"0" * (ocr_service.MAX_IMAGE_BYTES + 1)

    response = await client.post(URL, headers=headers, files=photo(too_big))

    assert response.status_code == 413
    assert response.json() == {"detail": "La foto es muy pesada. Probá con una de hasta 5 MB."}


async def test_other_image_formats_are_a_415(client: AsyncClient) -> None:
    headers = await register(client)
    gif = encode(blank(), "GIF")

    response = await client.post(URL, headers=headers, files=photo(gif, "image/gif"))

    assert response.status_code == 415
    assert response.json() == {"detail": "Formato no soportado. Usá una foto JPG, PNG o WEBP."}


async def test_a_file_that_is_not_an_image_is_a_422(client: AsyncClient) -> None:
    headers = await register(client)

    # It says it is a PNG, but the content decides, not the declared type.
    response = await client.post(URL, headers=headers, files=photo(b"no es una imagen"))

    assert response.status_code == 422
    assert response.json() == {"detail": "No pudimos leer la imagen."}


async def test_a_missing_tesseract_is_a_503(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = await register(client)

    def missing(*args: object, **kwargs: object) -> None:
        raise TesseractNotFoundError()

    monkeypatch.setattr(ocr_service.pytesseract, "image_to_data", missing)

    response = await client.post(URL, headers=headers, files=photo())

    assert response.status_code == 503
    assert response.json() == {
        "detail": "La lectura de fotos no está disponible por ahora. Cargá el medicamento a mano."
    }


# --- Rate limit ---------------------------------------------------------------------


async def test_scans_are_limited_per_person(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    first = await register(client)
    second = await register(client, "synthetic.second@example.com")
    fake_ocr(monkeypatch, [])  # every scan answers 422, which still counts as an attempt

    for _ in range(settings.ocr_rate_limit):
        assert (await client.post(URL, headers=first, files=photo())).status_code == 422

    blocked = await client.post(URL, headers=first, files=photo())
    assert blocked.status_code == 429
    assert blocked.json() == {
            "detail": "Demasiados intentos. Esperá unos minutos y volvé a intentar."
            }
    assert 1 <= int(blocked.headers["retry-after"]) <= settings.ocr_rate_window_seconds

    # Another person is not affected by the first one's attempts.
    assert (await client.post(URL, headers=second, files=photo())).status_code == 422


# --- Real OCR (skipped where Tesseract is not installed with Spanish) ----------------


@pytest.mark.skipif(
    not tesseract_has_spanish(), reason="Tesseract with the spa language is not installed"
)
@pytest.mark.parametrize("angle", [0, 90, 270, 180], ids=lambda angle: f"turned-{angle}")
async def test_reads_a_photo_taken_in_any_orientation(client: AsyncClient, angle: int) -> None:
    headers = await register(client)

    response = await client.post(URL, headers=headers, files=photo(render_label(angle)))

    assert response.status_code == 200
    assert response.json()["strengths"] == ["160 mg"]
