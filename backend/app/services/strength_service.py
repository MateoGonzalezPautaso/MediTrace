"""Pick the strengths ("500 mg", "100 mg/5 ml") out of the text read from a box.

The result is only a proposal for the "presentation" field. It never feeds the
amount per intake of a treatment.
"""

import re

MAX_STRENGTHS = 5

_NUM = r"\d{1,5}(?:[.,]\d{1,3})?"
# Only mass/units/% count as strength; "ml" alone is the box content, so it is
# accepted just as the denominator of a concentration ("100 mg/5 ml").
_STRENGTH = re.compile(
    rf"(?<![\w.,])({_NUM})\s*(mg|mcg|µg|μg|ug|g|ui|%)"
    rf"(?:\s*/\s*({_NUM})?\s*(ml|g))?(?![a-z0-9])",
    re.IGNORECASE,
)
_MICROGRAM = {"µg", "μg", "ug"}


def _number(raw: str) -> str:
    return raw.replace(",", ".")


def _unit(raw: str) -> str:
    unit = raw.lower()
    if unit in _MICROGRAM:
        return "mcg"
    return "UI" if unit == "ui" else unit


def extract_strengths(lines: list[str]) -> list[str]:
    """Strengths found in the text, first seen first, without repeats."""
    found: dict[str, None] = {}
    for line in lines:
        for amount, unit, per_amount, per_unit in _STRENGTH.findall(line):
            if unit == "%":
                text = f"{_number(amount)}%"
            else:
                text = f"{_number(amount)} {_unit(unit)}"
            if per_unit:
                denominator = f"{_number(per_amount)} " if per_amount else ""
                text += f"/{denominator}{per_unit.lower()}"
            found.setdefault(text)
    return list(found)[:MAX_STRENGTHS]
