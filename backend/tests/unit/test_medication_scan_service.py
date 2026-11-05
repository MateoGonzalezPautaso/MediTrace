"""From the text read on a box to the proposal for the form. OCR is faked."""

import pytest
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.services import ocr_service
from app.services.medication_scan_service import (
    MAX_PRESENTATION,
    NOTHING_DETECTED_DETAIL,
    scan_photo,
)
from tests.catalog_helpers import add_catalog_item

LABEL = ["ZAFIROTAN 160", "Sustancia Ficticia 160 mg", "28 comprimidos recubiertos"]


def fake_ocr(monkeypatch: pytest.MonkeyPatch, lines: list[str]) -> list[bytes]:
    """Make the OCR return `lines`; the list collects the photos it was given."""
    received: list[bytes] = []

    async def fake(data: bytes) -> list[str]:
        received.append(data)
        return lines

    monkeypatch.setattr(ocr_service, "read_text_lines", fake)
    return received


async def test_proposes_the_best_catalog_match(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    best = await add_catalog_item(
                db_session, "Zafirotan", presentation="1 ENVASE por 28 COMPRIMIDOS"
            )
    other = await add_catalog_item(db_session, "Quimerol")
    received = fake_ocr(monkeypatch, LABEL)

    scan = await scan_photo(db_session, b"photo")

    assert received == [b"photo"]
    assert scan.proposal.name == "Zafirotan"
    assert scan.proposal.presentation == "1 ENVASE por 28 COMPRIMIDOS"
    assert scan.strengths == ["160 mg"]
    assert [candidate.catalog_medication_id for candidate in scan.candidates] == [best.id, other.id]
    assert scan.candidates[0].laboratory == "LabTest SA"
    assert scan.candidates[0].matched_by_barcode is False
    assert scan.missing_fields == []


async def test_the_proposal_respects_the_form_limits(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    long_presentation = "P" * 300  # the catalog allows 1000, the medication form 100
    await add_catalog_item(db_session, "Zafirotan", presentation=long_presentation)
    fake_ocr(monkeypatch, ["ZAFIROTAN"])

    scan = await scan_photo(db_session, b"photo")

    assert scan.proposal.presentation == "P" * MAX_PRESENTATION
    assert scan.candidates[0].presentation == long_presentation  # the list keeps the full text


async def test_without_a_catalog_match_the_strength_becomes_the_presentation(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake_ocr(monkeypatch, ["Sustancia Ficticia 160 mg"])  # the catalog is empty

    scan = await scan_photo(db_session, b"photo")

    assert scan.proposal.name is None
    assert scan.proposal.presentation == "160 mg"
    assert scan.strengths == ["160 mg"]
    assert scan.candidates == []
    assert scan.missing_fields == ["name"]


async def test_a_match_without_presentation_falls_back_to_the_strength(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    await add_catalog_item(db_session, "Zafirotan", presentation="")
    fake_ocr(monkeypatch, ["ZAFIROTAN", "160 mg"])

    scan = await scan_photo(db_session, b"photo")

    assert scan.proposal.name == "Zafirotan"
    assert scan.proposal.presentation == "160 mg"
    assert scan.missing_fields == []


async def test_reports_the_presentation_as_missing_when_nothing_gives_one(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    await add_catalog_item(db_session, "Zafirotan", presentation="")
    fake_ocr(monkeypatch, ["ZAFIROTAN"])  # no strength on the box either

    scan = await scan_photo(db_session, b"photo")

    assert scan.proposal.name == "Zafirotan"
    assert scan.proposal.presentation is None
    assert scan.missing_fields == ["presentation"]


@pytest.mark.parametrize(
    "lines",
    [[], ["28 comprimidos recubiertos", "Venta bajo receta"], ["Texto cualquiera sin datos"]],
    ids=["no-text", "only-generic-words", "unknown-text"],
)
async def test_nothing_recognised_is_a_422(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch, lines: list[str]
) -> None:
    await add_catalog_item(db_session, "Zafirotan")
    fake_ocr(monkeypatch, lines)

    with pytest.raises(HTTPException) as refused:
        await scan_photo(db_session, b"photo")

    assert refused.value.status_code == 422
    assert refused.value.detail == NOTHING_DETECTED_DETAIL


async def test_ocr_errors_reach_the_caller(
    db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def unavailable(data: bytes) -> list[str]:
        raise HTTPException(503, "La lectura de fotos no está disponible por ahora.")

    monkeypatch.setattr(ocr_service, "read_text_lines", unavailable)

    with pytest.raises(HTTPException) as refused:
        await scan_photo(db_session, b"photo")

    assert refused.value.status_code == 503
