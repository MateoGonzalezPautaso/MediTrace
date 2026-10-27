import argparse
import asyncio
import json
import sys
from datetime import date
from pathlib import Path

from app.core.database import AsyncSessionLocal, engine
from app.services.catalog_import_service import (
    SOURCE_URL,
    CatalogImportError,
    import_catalog,
    prepare_catalog,
)


async def main() -> int:
    parser = argparse.ArgumentParser(description="Validar e importar el catálogo compartido.")
    parser.add_argument("path", type=Path)
    parser.add_argument("--source-url", default=SOURCE_URL)
    parser.add_argument("--extracted-on", type=date.fromisoformat)
    parser.add_argument(
        "--complete-snapshot",
        action="store_true",
        help="La descarga es completa: ocultar las presentaciones ausentes.",
    )
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--if-empty",
        action="store_true",
        help="Cargar solo si todavía no hubo ninguna importación.",
    )
    args = parser.parse_args()
    try:
        prepared = prepare_catalog(
            args.path,
            source_url=args.source_url,
            extracted_on=args.extracted_on,
            complete_snapshot=args.complete_snapshot,
        )
        async with AsyncSessionLocal() as db:
            result = await import_catalog(
                db,
                prepared,
                complete_snapshot=args.complete_snapshot,
                dry_run=args.dry_run,
                if_empty=args.if_empty,
            )
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (CatalogImportError, OSError) as error:
        # OSError paths may belong to operators; don't echo them in startup logs.
        print(
            str(error)
            if isinstance(error, CatalogImportError)
            else "No pudimos leer el archivo del catálogo.",
            file=sys.stderr,
        )
        return 1
    finally:
        await engine.dispose()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
