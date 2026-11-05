"""Strengths read from a medication box: only synthetic text lines."""

import pytest

from app.services.strength_service import MAX_STRENGTHS, extract_strengths


def test_reads_the_strength_from_box_lines() -> None:
    lines = ["ALPERTAN 160", "Valsartan 160 mg", "28 comprimidos recubiertos"]
    assert extract_strengths(lines) == ["160 mg"]


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("500 mg", ["500 mg"]),
        ("500mg", ["500 mg"]),
        ("0,5 mg", ["0.5 mg"]),  # decimal comma becomes a point
        ("0.25 g", ["0.25 g"]),
        ("10 mcg", ["10 mcg"]),
        ("10 µg", ["10 mcg"]),  # micro sign
        ("10 μg", ["10 mcg"]),  # greek mu
        ("10 ug", ["10 mcg"]),
        ("1000 ui", ["1000 UI"]),
        ("1000 UI", ["1000 UI"]),
        ("0,9 %", ["0.9%"]),
        ("1%", ["1%"]),
    ],
)
def test_normalises_numbers_and_units(line: str, expected: list[str]) -> None:
    assert extract_strengths([line]) == expected


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("100 mg/5 ml", ["100 mg/5 ml"]),
        ("100 mg / 5 ml", ["100 mg/5 ml"]),
        ("5 mg/ml", ["5 mg/ml"]),
        ("5 g/100 g", ["5 g/100 g"]),
        ("2,5 mg/0,5 ml", ["2.5 mg/0.5 ml"]),
    ],
)
def test_reads_concentrations(line: str, expected: list[str]) -> None:
    assert extract_strengths([line]) == expected


@pytest.mark.parametrize(
    "line",
    [
        "28 comprimidos",
        "500 ml",  # ml alone is the box content, not a strength
        "Contenido neto 120 ml",
        "250 gramos",  # "g" followed by letters is not a unit
        "500 mgs",
        "Lote A500mg",  # glued to a word
        "",
    ],
)
def test_ignores_text_that_is_not_a_strength(line: str) -> None:
    assert extract_strengths([line]) == []


def test_keeps_first_seen_order_without_repeats() -> None:
    lines = ["Cada comprimido contiene 160 mg", "Valsartan 160 MG", "Amlodipina 5 mg"]
    assert extract_strengths(lines) == ["160 mg", "5 mg"]


def test_returns_several_strengths_from_one_line() -> None:
    assert extract_strengths(["Valsartan 160 mg + Amlodipina 5 mg"]) == ["160 mg", "5 mg"]


def test_caps_the_number_of_strengths() -> None:
    lines = [f"{amount} mg" for amount in range(10, 10 + MAX_STRENGTHS + 3)]
    found = extract_strengths(lines)
    assert len(found) == MAX_STRENGTHS
    assert found[0] == "10 mg"


def test_no_lines_means_no_strengths() -> None:
    assert extract_strengths([]) == []
