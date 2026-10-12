# Backend de MediTrace

Aplicar el `AGENTS.md` raíz y leer `../docs/ai-development-rules.md`. Inspeccionar el código antes de asumir que este documento está al día. Hay más detalle en `../docs/arquitectura.md`, `../docs/api.md` y `../docs/modelo-de-datos.md`.

## Capas

- `app/api/v1/endpoints/`: routers de FastAPI. Validan la entrada con schemas, resuelven dependencias y delegan. Sin lógica de negocio ni consultas.
- `app/services/`: reglas de negocio y acceso a datos con la `AsyncSession` de SQLAlchemy. No hay repositorios; no agregarlos.
- `app/models/` (tablas SQLAlchemy) y `app/schemas/` (Pydantic, entrada y salida de la API).
- `app/core/`: configuración (`config.py`), base de datos, seguridad, límites de intentos y texto versionado de privacidad (`privacy.py`).
- Los módulos vacíos que dicen `# Planned: HUxx` son placeholders de historias pendientes; no importarlos hasta implementarlos.

## Dependencias (`app/api/deps.py`)

- `DbSession`: sesión async por request.
- `CurrentUser`: cuenta autenticada por el bearer token. La identidad sale siempre del token, nunca del body ni de la query.
- `ConsentedUser`: igual que `CurrentUser`, pero además exige consentimiento vigente y de la versión actual. Usarla en **todo endpoint que cree, modifique o borre datos de salud**. La lectura queda abierta con `CurrentUser` aunque el consentimiento esté revocado.
- `enforce_rate_limit(scope, key, rule)`: límite en memoria por proceso; responde 429 con `Retry-After`.
- Un recurso de otra cuenta responde 404, igual que uno inexistente, para no revelar que existe.

## Errores

- `detail` siempre en español rioplatense, sin datos sensibles ni trazas.
- Las validaciones de Pydantic pasan por `app/api/errors.py`: se traducen y nunca devuelven el valor recibido (podría ser la contraseña).
- Si el frontend tiene que distinguir un error por algo más que el texto, usar `CodedHTTPException` con un `code` estable (por ejemplo `consent_required`).
- Hoy un 422 tiene dos formas: lista de `{type, loc, msg}` (validación de schemas) o texto (reglas de negocio en servicios). Unificarlas está pendiente; no agregar una tercera.

## Base de datos

- No hay migraciones: el esquema se crea con `create_all` al arrancar (`app/db/init_db.py`). `create_all` no altera tablas existentes, así que **si cambiás un modelo, avisá en el PR que hay que recrear la base** (`docker compose down -v`).
- Un modelo nuevo tiene que importarse en `app/db/init_db.py` para que se cree su tabla.
- Las restricciones importantes también van en la base (checks, FK, índices únicos), no solo en el servicio.

## Tests y lint

- Desde `backend/`: `ruff check .` y `pytest` (los mismos que la CI).
- Los tests usan SQLite en memoria (`tests/conftest.py`) y el fixture autouse `reset_rate_limiter` limpia los contadores de intentos entre tests.
- Integración en `tests/integration/` (contra la app con `httpx`), unitarios en `tests/unit/`.
- Solo datos sintéticos (`@example.com`, nombres inventados). Nunca datos reales, contraseñas reales ni tokens en fixtures, logs o capturas.

## Exclusiones clínicas

- MediTrace organiza lo que indicó un profesional: no diagnostica, no sugiere ni modifica dosis, no infiere causalidad ni hace juicios clínicos.
- Una toma no registrada **nunca** se marca automáticamente como «omitida»: omitirla es una acción explícita de la persona (HU14). El sistema puede mostrar estados operativos (por ejemplo, «sin registrar») sin interpretación médica.

## Alcance

- No cambiar contratos de la API sin actualizar `../docs/api.md` y avisar al frontend.
- No agregar dependencias sin justificarlo; las versiones están fijadas en `requirements.txt` y `requirements-dev.txt`.
