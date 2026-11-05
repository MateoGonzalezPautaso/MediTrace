"""Matching the text read from a box against the catalog: only synthetic products."""

import string

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.catalog_match_service import (
    BARCODE_SCORE,
    MAX_CANDIDATES,
    MAX_QUERY_TOKENS,
    MIN_SCORE,
    NAME_SCORE,
    _barcodes,
    _query_tokens,
    find_candidates,
)
from tests.catalog_helpers import add_catalog_item

LABEL = [
    "ZAFIROTAN 160",
    "Sustancia Ficticia 160 mg",
    "28 comprimidos recubiertos",
    "Industria Argentina",
    "Venta bajo receta",
]
BARCODE_LINE = "7 790000 123456"  # printed as the box shows it
BARCODE = "07790000123456"  # stored with 14 digits


# --- Query tokens -------------------------------------------------------------------


def test_query_tokens_keep_the_distinctive_words_longest_first() -> None:
    text = (
        "zafirotan 160 sustancia ficticia 160 mg 28 comprimidos recubiertos "
        "industria argentina venta bajo receta"
    )
    # Dropped: digits, "mg" (too short) and the words printed on almost every box.
    assert _query_tokens(text) == ["zafirotan", "sustancia", "ficticia"]


def test_query_tokens_do_not_repeat_words() -> None:
    assert _query_tokens("ficticia ficticia mg ibu") == ["ficticia"]


def test_query_tokens_are_capped() -> None:
    words = " ".join(f"{letter * 4}xyz" for letter in string.ascii_lowercase[:20])
    assert len(_query_tokens(words)) == MAX_QUERY_TOKENS


# --- Barcodes -----------------------------------------------------------------------


def test_barcodes_ignore_the_spaces_and_pad_to_14_digits() -> None:
    assert _barcodes([BARCODE_LINE]) == [BARCODE]
    assert _barcodes(["1234 5678 9012"]) == ["00123456789012"]  # 12 digits


def test_barcodes_are_unique_and_sorted() -> None:
    lines = [BARCODE_LINE, BARCODE, "7790000123456", "9 999999 999999"]
    assert _barcodes(lines) == [BARCODE, "09999999999999"]


@pytest.mark.parametrize("line", ["Lote 12345", "12345678901", "Venta bajo receta", ""])
def test_barcodes_ignore_short_numbers_and_text(line: str) -> None:
    assert _barcodes([line]) == []


# --- find_candidates ----------------------------------------------------------------


async def test_finds_the_product_by_name_and_shared_words(db_session: AsyncSession) -> None:
    zafirotan = await add_catalog_item(db_session, "Zafirotan")
    quimerol = await add_catalog_item(db_session, "Quimerol")  # same substance, other brand

    found = await find_candidates(db_session, LABEL)

    assert [candidate.item.id for candidate in found] == [zafirotan.id, quimerol.id]
    assert found[0].score == pytest.approx(NAME_SCORE + 3)  # whole name + 3 shared words
    assert found[1].score == pytest.approx(MIN_SCORE)  # only the 2 shared words of the substance
    assert not found[0].matched_by_barcode


async def test_discards_weak_matches(db_session: AsyncSession) -> None:
    zafirotan = await add_catalog_item(db_session, "Zafirotan")
    # Shares a single word with the box: below the minimum score.
    await add_catalog_item(db_session, "Otrofarmo", composition="SUSTANCIA RARA 5 MG")

    found = await find_candidates(db_session, LABEL)

    assert [candidate.item.id for candidate in found] == [zafirotan.id]


@pytest.mark.parametrize("lines", [["ÁCIDO NIMBAL 5 mg"], ["acido nimbal"], ["Ácido  Nimbal"]])
async def test_ignores_case_and_accents(db_session: AsyncSession, lines: list[str]) -> None:
    item = await add_catalog_item(db_session, "Ácido Nimbal", composition="SUSTANCIA X 5 MG")

    found = await find_candidates(db_session, lines)

    assert [candidate.item.id for candidate in found] == [item.id]


async def test_finds_the_product_by_barcode(db_session: AsyncSession) -> None:
    item = await add_catalog_item(db_session, "Barcodin", barcode=BARCODE)
    await add_catalog_item(db_session, "Otrofarmo", barcode="07790000999999")

    found = await find_candidates(db_session, [BARCODE_LINE])

    assert [candidate.item.id for candidate in found] == [item.id]
    assert found[0].matched_by_barcode
    assert found[0].score == pytest.approx(BARCODE_SCORE)


async def test_a_12_digit_barcode_is_left_padded(db_session: AsyncSession) -> None:
    item = await add_catalog_item(db_session, "Barcodin", barcode="00123456789012")

    found = await find_candidates(db_session, ["1234 5678 9012"])

    assert [candidate.item.id for candidate in found] == [item.id]


async def test_the_barcode_beats_a_name_match(db_session: AsyncSession) -> None:
    by_name = await add_catalog_item(db_session, "Zafirotan")
    by_barcode = await add_catalog_item(db_session, "Barcodin", barcode=BARCODE)

    found = await find_candidates(db_session, [*LABEL, BARCODE_LINE])

    assert [candidate.item.id for candidate in found] == [by_barcode.id, by_name.id]
    assert [candidate.matched_by_barcode for candidate in found] == [True, False]


async def test_products_out_of_the_current_catalog_are_not_proposed(
    db_session: AsyncSession,
) -> None:
    await add_catalog_item(db_session, "Zafirotan", is_listed=False)
    await add_catalog_item(db_session, "Barcodin", barcode=BARCODE, is_listed=False)

    assert await find_candidates(db_session, [*LABEL, BARCODE_LINE]) == []


async def test_returns_at_most_the_maximum_in_a_stable_order(db_session: AsyncSession) -> None:
    items = [await add_catalog_item(db_session, "Zafirotan") for _ in range(MAX_CANDIDATES + 2)]

    found = await find_candidates(db_session, ["ZAFIROTAN"])

    assert len(found) == MAX_CANDIDATES
    # Equal score and name: the oldest rows come first, so the answer does not shuffle.
    assert ([candidate.item.id for candidate in found] ==
            [item.id for item in items][:MAX_CANDIDATES])


@pytest.mark.parametrize(
    "lines",
    [[], [""], ["28 comprimidos recubiertos", "Venta bajo receta", "Industria Argentina"]],
    ids=["no-lines", "blank", "only-generic-words"],
)
async def test_text_without_distinctive_words_matches_nothing(
    db_session: AsyncSession, lines: list[str]
) -> None:
    await add_catalog_item(db_session, "Zafirotan")

    assert await find_candidates(db_session, lines) == []


async def test_an_empty_catalog_matches_nothing(db_session: AsyncSession) -> None:
    assert await find_candidates(db_session, LABEL) == []
