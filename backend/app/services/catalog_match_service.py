"""Turn the text read from a medication box into catalog candidates.

The result is only a proposal: the person picks the right presentation and
confirms it, nothing is added to their medications from here.
"""

import re
from dataclasses import dataclass

from sqlalchemy import case, literal, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.catalog import CatalogMedication
from app.services.catalog_service import normalize_search

MAX_QUERY_TOKENS = 12
MIN_TOKEN_LENGTH = 4
PREFILTER_LIMIT = 50
MAX_CANDIDATES = 8
MIN_SCORE = 2.0
BARCODE_SCORE = 100.0
NAME_SCORE = 10.0

# Words printed on almost every box: they say nothing about which medication it is.
# Tune this list with real photos.
STOPWORDS = frozenset(
    """
    comprimido comprimidos recubierto recubiertos capsula capsulas tableta tabletas
    solucion jarabe gotas suspension crema pomada ampolla ampollas sobres
    venta bajo receta archivada prescripcion medica medico medicamento
    industria argentina laboratorio laboratorios elaborado elaborada
    contiene cada excipientes formula cantidad posologia indicaciones
    conservar temperatura ambiente mantener alcance ninos lugar fresco seco
    direccion tecnica director farmaceutico farmaceutica lote vencimiento
    certificado inscripto ministerio salud envase via oral uso adultos
    """.split()
)

_WORD = re.compile(r"[a-z]+")
_DIGITS = re.compile(r"\d{12,14}")


@dataclass(frozen=True)
class CatalogCandidate:
    item: CatalogMedication
    score: float
    matched_by_barcode: bool


def _words(text: str) -> list[str]:
    return _WORD.findall(text)


def _query_tokens(text: str) -> list[str]:
    """Distinctive words, longest first (brand names tend to be long)."""
    unique = dict.fromkeys(
        word
        for word in _words(text)
        if len(word) >= MIN_TOKEN_LENGTH and word not in STOPWORDS
    )
    return sorted(unique, key=len, reverse=True)[:MAX_QUERY_TOKENS]


def _barcodes(lines: list[str]) -> list[str]:
    """Barcodes are printed as "7 790001 123456": strip spaces per line, then look
    for 12-14 digits. The catalog stores 14 digits, so left-pad with zeros."""
    found: set[str] = set()
    for line in lines:
        for digits in _DIGITS.findall(line.replace(" ", "")):
            found.add(digits.zfill(14))
    return sorted(found)


async def find_candidates(db: AsyncSession, lines: list[str]) -> list[CatalogCandidate]:
    text = normalize_search(" ".join(lines))
    all_words = set(_words(text))
    tokens = _query_tokens(text)
    barcodes = _barcodes(lines)
    if not tokens and not barcodes:
        return []

    token_matches = [
        CatalogMedication.search_text.contains(token, autoescape=True) for token in tokens
    ]
    conditions = list(token_matches)
    order_by = []
    if barcodes:
        by_barcode = CatalogMedication.barcode.in_(barcodes)
        conditions.append(by_barcode)
        order_by.append(case((by_barcode, 1), else_=0).desc())  # never cut by the limit
    hits = sum((case((match, 1), else_=0) for match in token_matches), start=literal(0))
    order_by += [hits.desc(), CatalogMedication.name, CatalogMedication.id]

    rows = await db.scalars(
        select(CatalogMedication)
        .options(selectinload(CatalogMedication.import_batch))
        .where(CatalogMedication.is_listed.is_(True), or_(*conditions))
        .order_by(*order_by)
        .limit(PREFILTER_LIMIT)
    )

    candidates: list[CatalogCandidate] = []
    for item in rows:
        by_barcode = item.barcode is not None and item.barcode in barcodes
        name_words = set(_words(normalize_search(item.name)))
        name_share = len(name_words & all_words) / len(name_words) if name_words else 0.0
        shared = sum(token in item.search_text for token in tokens)
        score = (
            (BARCODE_SCORE if by_barcode else 0.0) + NAME_SCORE * name_share + float(shared)
        )
        if score >= MIN_SCORE:
            candidates.append(CatalogCandidate(item, score, by_barcode))
    candidates.sort(key=lambda c: (-c.score, c.item.name, c.item.id))
    return candidates[:MAX_CANDIDATES]
