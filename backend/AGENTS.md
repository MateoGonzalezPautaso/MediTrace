# Backend de MediTrace

Aplicar el `AGENTS.md` raíz y leer `../docs/ai-development-rules.md`. Inspeccionar el código antes de asumir que este documento está al día. Hay más detalle en `../docs/arquitectura.md`, `../docs/api.md` y `../docs/modelo-de-datos.md`.

## Capas

- `app/api/v1/endpoints/`: routers de FastAPI. Validan la entrada con schemas, resuelven dependencias y delegan. Sin lógica de negocio ni consultas.
- `app/services/`: reglas de negocio y acceso a datos con la `AsyncSession` de SQLAlchemy. No hay repositorios; no agregarlos.
- `app/models/` (tablas SQLAlchemy) y `app/schemas/` (Pydantic, entrada y salida de la API).
- `app/core/`: configuración (`config.py`), base de datos, seguridad, límites de intentos, zona horaria de la cuenta (`timezone.py`) y texto versionado de privacidad (`privacy.py`).
- Los módulos vacíos que dicen `# Planned: HUxx` son placeholders de historias pendientes; no importarlos hasta implementarlos.

## Código

- Type hints en todas las funciones (`AsyncSession`, schemas de Pydantic).
- Toda entrada y salida de la API pasa por schemas de Pydantic.
- `async`/`await` en endpoints y consultas.
- Las reglas de negocio y los controles de vencimiento se resuelven en el backend, no en el cliente.

## Dependencias (`app/api/deps.py`)

- `DbSession`: sesión async por request.
- `CurrentUser`: cuenta autenticada por el bearer token. La identidad sale siempre del token, nunca del body ni de la query.
- `ConsentedUser`: igual que `CurrentUser`, pero además exige consentimiento vigente y de la versión actual. Usarla en **todo endpoint que cree, modifique o borre datos de salud**. La lectura queda abierta con `CurrentUser` aunque el consentimiento esté revocado. **Excepción HU31:** eliminar la cuenta y todos sus datos usa `CurrentUser`, sin exigir reaceptar el consentimiento.
- `enforce_rate_limit(scope, key, rule)`: límite en memoria por proceso; responde 429 con `Retry-After`.
- Un recurso de otra cuenta responde 404, igual que uno inexistente, para no revelar que existe.

## Auditoría

- Toda acción que cree, modifique o borre datos de la cuenta registra un evento con `record_audit(db, AuditAction.X, user_id=..., resource_type=..., resource_id=...)` de `app/services/audit_service.py`, **antes** del `commit` y dentro de la misma transacción. **Excepción HU31:** el borrado total no deja un evento identificable de eliminación; devuelve su resultado tras el commit. Las historias nuevas (cuidadores, resúmenes, exportación) agregan su acción a `AuditAction` y su texto a `ACTION_LABELS` (`app/schemas/audit.py`); un test falla si falta el texto.
- Solo códigos e ids: nunca nombres de medicamentos, correos, texto libre, contraseñas, tokens ni IP.
- Los eventos no se editan ni se borran desde la app; los purga `purge_expired_audit_events` por antigüedad. **Excepción HU31:** `user_data_service.delete_account` borra físicamente los eventos propios y referencias identificables a sus recursos/vínculos, también en eventos de otras cuentas; conserva sus eventos no relacionados.

## Coordinación del borrado de cuenta

- Toda petición a la API usa `get_db` y los trabajos del scheduler usan `account_data_session`. PostgreSQL mantiene un advisory lock compartido en una conexión fija durante toda la operación, incluso entre commits y envíos. HU31 toma el bloqueo exclusivo. No agregar procesos que accedan a datos de cuenta o envíen avisos sin participar del mismo bloqueo.
- El gate es global para cubrir vínculos, invitaciones por correo y referencias cruzadas; la eliminación puede esperar operaciones en curso y frena brevemente las otras peticiones. No promete retirar mensajes ya entregados a proveedores.

## Fechas y zona horaria

- El servidor corre en UTC. Nunca usar `date.today()` ni `datetime.now()` sin zona para reglas de la persona: «hoy» es `account_today(user.timezone)` de `app/core/timezone.py`, y los instantes se guardan en UTC (`timestamptz`).
- Los horarios (`time_of_day`) y las fechas de un tratamiento son de calendario, sin zona; se convierten con `local_instant` y `start_of_day` en la zona de la cuenta.
- Antes de regenerar las tomas de un tratamiento o de cambiarle el medicamento o la cantidad (cambio de horarios y, con HU09, edición del tratamiento), leerlo con `get_owned_treatment(..., for_update=True)`. `dose_service.extend_doses` bloquea la misma fila: sin ese bloqueo, una consulta de la agenda en paralelo genera días con los horarios viejos. Del mismo modo, todo registro sobre una toma (realizada, pospuesta u omitida) la lee con `get_owned_dose(..., for_update=True)`, para que dos acciones simultáneas sobre la misma toma corran una después de la otra. Lo cubre `tests/integration/test_dose_concurrency.py`, que corre solo con PostgreSQL.

## Errores

- `HTTPException` con códigos HTTP semánticos y `detail` siempre en español rioplatense, sin datos sensibles ni trazas.
- Las validaciones de Pydantic pasan por `app/api/errors.py`: se traducen y nunca devuelven el valor recibido (podría ser la contraseña).
- Si el frontend tiene que distinguir un error por algo más que el texto, usar `CodedHTTPException` con un `code` estable (por ejemplo `consent_required`).
- Todo 422 tiene la misma forma: `{"detail": [{"type", "loc", "msg"}]}`. Si una regla de negocio de un servicio rechaza la entrada, usar `raise validation_error(field_path, msg)` de `app/api/errors.py`, con el `loc` más específico posible y el mensaje en español. No devolver un 422 con `detail` de texto. Ejemplos:
  - Registro sin consentimiento: `("consent", "granted")` → `["body", "consent", "granted"]`.
  - Cantidad o separación de horarios: `("times",)` → `["body", "times"]`.
  - Duración del tratamiento: `["body", "end_date"]`.

## Base de datos

- El esquema lo manejan las migraciones de Alembic (`alembic/versions/`: base `0001_baseline.py`, después `0002_audit_events.py`, `0003_doses.py`, `0004_dose_registration.py`, `0005_dose_postponed_until.py`, `0006_dose_skip_reason.py`, `0007_reminders.py`, `0008_dose_fixed_medication.py`, `0009_as_needed_treatments_and_manual_doses.py`, `0010_shared_medication_catalog.py`, `0011_caregiver_links.py`, `0012_reminder_email_verification.py`, `0013_dose_indexes.py`, `0014_caregiver_permissions.py`, `0015_medication_stock.py`, `0016_low_stock_alerts.py`, `0017_caregiver_alerts.py`, `0018_dose_stock_deduction.py`, `0019_caregiver_access_revocation.py`, `0020_caregiver_invitation_code.py`, `0021_dose_treatment_same_user.py`, `0022_generated_summaries.py`, `0023_summary_share_links_and_access_records.py`, `0024_summary_share_access_viewer_name.py`, `0025_summary_share_link_revoked_at.py` y `0026_user_avatar_color.py`). El contenedor corre `scripts/start.sh`: `alembic upgrade head` y después uvicorn. La app no crea tablas al arrancar; `create_all` solo se usa en los tests.
- `app/db/all_models.py` importa todos los modelos para que `Base.metadata` describa el esquema completo. Un modelo nuevo tiene que importarse ahí, o autogenerate no ve su tabla.
- Si cambiás un modelo, en el mismo PR:
  1. Generá la migración con `alembic revision --autogenerate -m "descripción"`.
  2. Revisala a mano: autogenerate no detecta todo (renombres, datos, checks).
  3. Incluila en el PR.

  La CI corre `alembic upgrade head`, `alembic check` y `alembic downgrade base` (sobre SQLite y sobre PostgreSQL), y falla si un modelo cambió sin su migración.
- Las restricciones e índices sin nombre explícito toman nombres fijos por la convención de `app/db/base.py` (`pk_`, `fk_`, `uq_`, `ix_`). Los checks se nombran siempre en el modelo.
- **Bases de desarrollo creadas antes de Alembic:** hay que hacer un paso único. Lo recomendado es `docker compose down -v` y volver a levantar (borra los datos). Para conservar los datos existe `docker compose run --rm backend alembic stamp head`: marca la base como migrada sin tocarla. Va con `run` porque, con una base vieja, el contenedor no llega a arrancar. Solo sirve si la base ya tiene el esquema de los modelos actuales, y los nombres de las restricciones pueden no coincidir con la convención.
- Las restricciones importantes también van en la base (checks, FK, índices únicos), no solo en el servicio.

## Tests y lint

- Desde `backend/`: `ruff check .` y `pytest` (los mismos que la CI).
- Los tests usan SQLite en memoria (`tests/conftest.py`, con claves foráneas activadas) y el fixture autouse `reset_rate_limiter` limpia los contadores de intentos entre tests. Si se define `TEST_DATABASE_URL`, la misma suite corre contra esa base de PostgreSQL, que debe estar vacía y ser descartable: cada test crea y borra las tablas. La CI lo hace en cada PR y en cada push a `main`.
- Los tests no dependen de SQLite: nada de `PRAGMA`, SQL crudo con tipos propios de un motor ni ids de usuario inventados (las filas necesitan su usuario real por la clave foránea).
- Integración en `tests/integration/` (contra la app con `httpx`), unitarios en `tests/unit/`.
- Datos sintéticos en fixtures, logs y capturas: correos `@example.com` y nombres inventados.

## Alcance

- No cambiar contratos de la API sin actualizar `../docs/api.md` y avisar al frontend.
- No agregar dependencias sin justificarlo; las versiones están fijadas en `requirements.txt` y `requirements-dev.txt`.
