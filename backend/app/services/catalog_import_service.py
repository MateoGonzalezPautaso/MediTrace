"""Validate a whole CSV before atomically applying its product snapshot."""

import csv
import hashlib
import io
import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from sqlalchemy import insert, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.catalog import CatalogImport, CatalogMedication
from app.services.catalog_service import normalize_search

SOURCE_URL = "https://servicios.pami.org.ar/vademecum/views/consultaPublica/listado.zul"
FIELD_MAP = {
    "codigo": ("source_code", 100),
    "laboratorio": ("laboratory", 200),
    "nombre_comercial": ("name", 150),
    "forma_farmaceutica": ("pharmaceutical_form", 200),
    "presentacion": ("presentation", 1000),
    "codigo_barras": ("barcode", 14),
    "composicion": ("composition", 2000),
}


class CatalogImportError(ValueError):
    """Reports locations and field names, never CSV values."""


@dataclass(frozen=True)
class PreparedCatalog:
    file_sha256: str
    source_url: str
    extracted_on: date | None
    fingerprint: str
    rows: list[dict[str, object]]
    duplicate_count: int


def _hash(value: object) -> str:
    return hashlib.sha256(
        json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def prepare_catalog(
    path: Path,
    *,
    source_url: str = SOURCE_URL,
    extracted_on: date | None = None,
    complete_snapshot: bool = False,
) -> PreparedCatalog:
    if not source_url.startswith("https://") or len(source_url) > 500:
        raise CatalogImportError("La fuente debe ser una URL HTTPS de hasta 500 caracteres.")
    try:
        content = path.read_bytes()
        reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig"), newline=""), strict=True)
        if reader.fieldnames is None or len(reader.fieldnames) != len(set(reader.fieldnames)):
            raise CatalogImportError("El CSV no tiene encabezados válidos.")
        if not set(FIELD_MAP).issubset(reader.fieldnames):
            raise CatalogImportError("Al CSV le faltan columnas obligatorias.")
        rows: dict[str, dict[str, object]] = {}
        duplicates = 0
        for index, raw in enumerate(reader, start=2):
            if None in raw or any(value is None for value in raw.values()):
                raise CatalogImportError(f"Fila {index}: cantidad de columnas incorrecta.")
            row: dict[str, object] = {}
            identity: list[str] = []
            for source, (target, maximum) in FIELD_MAP.items():
                value = raw[source].strip()
                if len(value) > maximum or (not value and target != "barcode"):
                    raise CatalogImportError(f"Fila {index}: revisá el campo {source}.")
                if (
                    target == "barcode"
                    and value
                    and (not value.isascii() or not value.isdigit() or len(value) != 14)
                ):
                    raise CatalogImportError(f"Fila {index}: código de barras inválido.")
                row[target] = value or None
                identity.append(value)
            row["identity_key"] = _hash(identity)
            row["composition_is_truncated"] = str(row["composition"]).endswith(("...", "…"))
            row["search_text"] = normalize_search(" ".join(identity))
            row["is_listed"] = True
            key = str(row["identity_key"])
            if key in rows:
                duplicates += 1
            rows[key] = row
    except (UnicodeError, csv.Error) as error:
        raise CatalogImportError("El CSV debe ser UTF-8 y tener una estructura válida.") from error
    if not rows:
        raise CatalogImportError("El catálogo está vacío; no se modificó la base.")
    checksum = hashlib.sha256(content).hexdigest()
    return PreparedCatalog(
        file_sha256=checksum,
        source_url=source_url,
        extracted_on=extracted_on,
        fingerprint=_hash([checksum, source_url, str(extracted_on), complete_snapshot]),
        rows=list(rows.values()),
        duplicate_count=duplicates,
    )


async def import_catalog(
    db: AsyncSession,
    catalog: PreparedCatalog,
    *,
    complete_snapshot: bool = False,
    dry_run: bool = False,
    if_empty: bool = False,
) -> dict[str, int | bool]:
    # Serialize startup/administrative imports across API replicas on PostgreSQL.
    # SQLite serializes writes itself; no database extension is required.
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        await db.execute(text("SELECT pg_advisory_xact_lock(73186015)"))
    latest = await db.scalar(select(CatalogImport).order_by(CatalogImport.id.desc()).limit(1))
    existing = await db.scalar(
        select(CatalogImport).where(CatalogImport.fingerprint == catalog.fingerprint)
    )
    if (if_empty and latest is not None) or existing is not None:
        await db.rollback()
        return {
            "unchanged": True,
            "rows": len(catalog.rows),
            "created": 0,
            "retained": 0,
            "removed_from_search": 0,
            "duplicates": catalog.duplicate_count,
        }
    current_rows = (
        await db.execute(select(CatalogMedication.identity_key, CatalogMedication.is_listed))
    ).all()
    previous = dict(current_rows)
    incoming = {str(row["identity_key"]) for row in catalog.rows}
    created = len(incoming - previous.keys())
    removed = sum(listed and key not in incoming for key, listed in previous.items())
    report: dict[str, int | bool] = {
        "unchanged": False,
        "rows": len(catalog.rows),
        "created": created,
        "retained": len(incoming & previous.keys()),
        "removed_from_search": removed if complete_snapshot else 0,
        "duplicates": catalog.duplicate_count,
    }
    if dry_run:
        await db.rollback()
        return report
    batch = CatalogImport(
        fingerprint=catalog.fingerprint,
        file_sha256=catalog.file_sha256,
        source_url=catalog.source_url,
        extracted_on=catalog.extracted_on,
        row_count=len(catalog.rows),
    )
    db.add(batch)
    try:
        await db.flush()
        # A complete snapshot is promoted in this same transaction. A failed or
        # partial export cannot hide earlier entries unless explicitly requested.
        if complete_snapshot:
            await db.execute(update(CatalogMedication).values(is_listed=False))
        retained_keys = sorted(incoming & previous.keys())
        for offset in range(0, len(retained_keys), 500):
            await db.execute(
                update(CatalogMedication)
                .where(CatalogMedication.identity_key.in_(retained_keys[offset : offset + 500]))
                .values(is_listed=True, import_batch_id=batch.id)
            )
        new_rows = [
            dict(row, import_batch_id=batch.id)
            for row in catalog.rows
            if str(row["identity_key"]) not in previous
        ]
        for offset in range(0, len(new_rows), 500):
            await db.execute(insert(CatalogMedication), new_rows[offset : offset + 500])
        await db.commit()
    except Exception:
        await db.rollback()
        raise
    return report
