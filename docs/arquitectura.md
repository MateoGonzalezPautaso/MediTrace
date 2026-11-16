# Arquitectura de MediTrace

Estado al 15/11/2026 (Sprint 4 en curso). Describe el código actual; lo planificado se marca como tal.

## Contenedores

En desarrollo todo corre con `docker compose` (ver [`docker-compose.yml`](../docker-compose.yml)). No hay un entorno de prueba desplegado: el equipo decidió el 09/11 hacer la demo al PO en local con Docker, y el ítem de la Definition of Done sobre el entorno de prueba queda pendiente.

```mermaid
flowchart LR
    browser["Navegador<br/>(SPA React)"]
    subgraph compose["docker compose (desarrollo)"]
        frontend["frontend<br/>Vite dev server<br/>127.0.0.1:5173"]
        backend["backend<br/>FastAPI + uvicorn --reload<br/>127.0.0.1:8000"]
        db[("db<br/>PostgreSQL 15<br/>127.0.0.1:5432")]
    end
    browser -- "HTML/JS" --> frontend
    browser -- "JSON /api/v1<br/>Bearer + cookie de refresh" --> backend
    backend -- "asyncpg" --> db
```

- El navegador llama directo al backend (`VITE_API_URL=http://localhost:8000/api/v1`); Vite no hace de proxy. CORS habilita solo `http://localhost:5173` con credenciales.
- Los tres servicios publican sus puertos solo en `127.0.0.1`. El backend espera a que la base esté sana (`pg_isready`).
- El esquema lo manejan las migraciones de Alembic (`backend/alembic/versions/`). Al arrancar, el contenedor corre `scripts/start.sh`, que aplica `alembic upgrade head` y después levanta uvicorn. `app/db/all_models.py` registra todos los modelos en `Base.metadata`, que es lo que comparan autogenerate y `alembic check`. `create_all` solo se usa en los tests.
- La imagen del backend corre sin root y sin `--reload`; Compose agrega `--reload` e instala las dependencias de desarrollo (`INSTALL_DEV=true`).

## Backend

```mermaid
flowchart TB
    subgraph api["app/api"]
        endpoints["v1/endpoints/*<br/>auth · consent · medications · treatments · schedules · doses · reminders"]
        deps["deps.py<br/>CurrentUser · ConsentedUser · enforce_rate_limit"]
        errors["errors.py<br/>422 en español con una sola forma · CodedHTTPException"]
    end
    services["app/services/*<br/>reglas de negocio + AsyncSession"]
    models["app/models/*<br/>tablas SQLAlchemy"]
    schemas["app/schemas/*<br/>Pydantic (entrada/salida)"]
    core["app/core/*<br/>config · security · rate_limit · privacy · database · timezone"]
    endpoints --> deps
    endpoints --> services
    endpoints --> schemas
    services --> models
    services --> schemas
    deps --> core
    services --> core
```

- **Endpoints** validan con schemas, resuelven dependencias y delegan en servicios. No hay repositorios: los servicios usan la sesión async directamente.
- **Propiedad de los datos:** cada consulta filtra por `user_id` de la cuenta autenticada. Un recurso ajeno responde 404, igual que uno inexistente.
- **Resúmenes:** HU25 agrega `POST /summaries/preview`. HU26 agrega `POST /summaries`, `GET /summaries` y `GET /summaries/{id}`, que guardan y consultan versiones inmutables en `generated_summaries`; la generación no modifica tratamientos ni historial y no completa tomas faltantes. HU27 agrega los enlaces temporales, HU29 la consulta de sus accesos y HU28 su revocación (ver más abajo). Ver [`estado-historias.md`](estado-historias.md).
- **Exportación (HU30):** `POST /user-data/export` vuelve a pedir la contraseña, permite 3 pedidos cada 10 minutos y devuelve un PDF armado en el servidor con WeasyPrint (`app/services/export_pdf_service.py`), en variante PDF/UA-1 (etiquetado, en español) y con `Cache-Control: no-store`. El PDF no se guarda en el servidor.
- **Auditoría:** los servicios llaman a `record_audit` (`app/services/audit_service.py`) en cada inicio de sesión y en cada cambio de datos de la cuenta. El evento entra en la misma transacción que el cambio. Ver la tabla `audit_events` en [`modelo-de-datos.md`](modelo-de-datos.md).
- **Tareas:** `app/tasks/expiration_cleaner.py` purga los refresh tokens vencidos hace más de `REFRESH_TOKEN_RETENTION_DAYS` y los eventos de auditoría de más de `AUDIT_RETENTION_DAYS`. Se ejecuta de forma oportunista en cada login.
- **Recordatorios (HU11):** `app/tasks/scheduler.py` arranca un APScheduler dentro del proceso de la API (ciclo de vida de `app/main.py`; `REMINDERS_ENABLED=false` lo apaga). Cada `REMINDER_CHECK_SECONDS` (30) `reminder_service.dispatch_due_reminders` busca las tomas que llegaron a su horario o a la hora a la que se pospusieron (HU13), reclama cada una en `dose_reminders` y la envía por `app/services/notifications.py`: Web Push con `pywebpush` (claves VAPID) y correo por SMTP. Cada hora genera las tomas que vienen de las cuentas con recordatorios, para que sigan llegando aunque la persona no abra la app. En el frontend, `public/sw.js` muestra la notificación y al tocarla abre `/agenda?fecha=…&toma=…`.
- **Alertas al cuidador (HU24):** el mismo scheduler corre `caregiver_alert_service.dispatch_caregiver_alerts` cada `REMINDER_CHECK_SECONDS`. Busca las tomas que siguen sin registrar `CAREGIVER_ALERT_AFTER_MINUTES` (60) después de su horario o de la hora pospuesta, de las personas que comparten las alertas con un cuidador; reclama cada una en `caregiver_alerts` y la manda por los canales de recordatorios del cuidador. La notificación abre `/personas-que-cuido/{id}`.
- **Alertas de stock bajo (HU20):** cada 15 minutos `stock_service.sync_all` recalcula las alertas de todas las cuentas (también se recalculan dentro de la transacción al cambiar el stock o el umbral, al crear o editar un tratamiento y al registrar una toma). Cada `REMINDER_CHECK_SECONDS`, `stock_service.dispatch_pending_alerts` reclama cada alerta nueva en `stock_alerts` y la manda una vez por los canales de recordatorios de la persona. Solo informa: no compra nada ni cambia el stock.
- **Foto del envase (HU32):** `POST /medications/scan-photo` lee la foto con Tesseract (`spa+eng`) dentro del backend, en un hilo aparte y con hasta 2 lecturas a la vez (`app/services/ocr_service.py`), y busca candidatos en el catálogo compartido (`catalog_match_service.py`). La foto no se guarda ni sale del servidor. La imagen del backend instala `tesseract-ocr` con español e inglés; sin el binario, el endpoint responde `503`.

## Frontend

```text
frontend/src/
├── App.tsx                 rutas (react-router)
├── main.tsx                bootstrap
├── context/                AuthProvider, AuthContext (useAuth) y sessionController
├── services/               api.ts (cliente Axios + interceptores), accessTokenStore, refreshLock,
│                           errors.ts y un servicio por recurso
├── hooks/                  lógica de formularios y datos (useMedications, useTreatmentForm, …)
├── features/               pantallas por dominio: auth, home, agenda, doses, medications, treatments, privacy, caregivers,
│                           summary (selección, vista previa, generación y detalle de resúmenes, HU25–HU26; el registro de tomas vive en agenda)
├── components/accessibility/ reservada (.gitkeep)
├── components/layout/      MainLayout, ProtectedRoute
├── components/ui/          Button, TextField, TimeField, Alert, ConsentCheckbox
├── types/                  contratos de la API
└── utils/                  utilidades (authNavigation, credentials, date, …)
```

Rutas públicas: `/`, `/login`, `/registro`, `/invitacion-cuidador`, `/confirmar-correo`, `/resumen-compartido`. Privadas (bajo `ProtectedRoute`): `/agenda`, `/historial`, `/tratamientos`, `/tratamientos/nuevo`, `/tratamientos/:id`, `/tratamientos/:id/editar`, `/tratamientos/:treatmentId/horarios`, `/medicamentos`, `/stock`, `/privacidad`, `/cuidadores`, `/personas-que-cuido`, `/personas-que-cuido/:id`, `/resumenes`, `/resumenes/:id`. Cualquier otra ruta redirige a `/`. El comportamiento de navegación vigente está resumido en [`ui-decisions.md`](ui-decisions.md#estado-vigente-22102026).

HU15 y HU16 comparten `/historial` y una respuesta de `GET /doses/history`, mediante `services/doseService.ts` y `hooks/useDoseHistory.ts`. El servidor valida días cerrados en la zona de la cuenta y obtiene recuentos globales y página del detalle en una sentencia SQL. La pantalla de `features/doses/` conserva el borrador del calendario separado del período confirmado y agrupa la timeline por fecha/hora programadas en la zona de la cuenta. «Cargar más» acumula diez tomas por pedido, une horarios e IDs repetidos y conserva lo visible ante fallos de carga adicional. Las revisiones de período/pedido descartan respuestas tardías; confirmar un período reinicia juntos resumen y detalle. El calendario de Agenda incorpora un modo rango con máximo configurable; Día/Semana conservan futuro. El resumen representa los cuatro estados guardados, sin evaluación clínica ni entidades de resumen compartible. Ver [Historial y seguimiento](../frontend/src/features/doses/README.md).

HU17 agrega tratamientos «según necesidad» (`schedule_type=as_needed`, sin frecuencia ni horarios). No generan tomas ni recordatorios: la persona registra cada toma desde Agenda (`features/agenda/AsNeededSection.tsx`) con `POST /doses/as-needed`, y la toma se guarda en la misma tabla `doses` con `occurred_at` en lugar de `scheduled_at`. Agenda e historial la muestran por su hora declarada. La decisión está en [`decisiones/0001-hu17-segun-necesidad.md`](decisiones/0001-hu17-segun-necesidad.md).

## Sesión

- **Access token:** JWT HS256 de 15 minutos (configurable), con `sub` y `exp` obligatorios. Viaja en el cuerpo de login, registro y refresh, y el frontend lo guarda **solo en memoria** (`accessTokenStore.ts`), nunca en `localStorage`.
- **Refresh token:** valor opaco aleatorio, guardado en la base solo como hash SHA-256. Viaja en la cookie `meditrace_refresh`, `httpOnly`, `SameSite=strict` por defecto, con `path` limitado a `/api/v1/auth` y `Secure` obligatorio fuera de `development`.
- **Rotación:** cada `POST /auth/refresh` consume el token con un único `UPDATE … RETURNING` condicional y emite otro de la misma familia (`family_id`). Login y registro empiezan una familia nueva.
- **Detección de reutilización:** si llega un refresh token ya revocado (rotado, cerrado o que perdió una carrera), se revoca toda la familia y la sesión termina.
- **Logout:** revoca la familia y borra la cookie. El access token emitido antes sigue siendo válido hasta su vencimiento (no hay lista de revocación); el frontend lo descarta de memoria.

```mermaid
sequenceDiagram
    participant UI as Pantalla
    participant API as api.ts (interceptores)
    participant SC as sessionController
    participant BE as Backend
    UI->>API: GET /treatments
    API->>SC: ensureAccessToken()
    alt token vigente
        SC-->>API: token en memoria
    else vencido o por vencer
        SC->>BE: POST /auth/refresh (cookie, bajo Web Lock)
        BE-->>SC: access token nuevo + cookie rotada
        SC-->>API: token nuevo
    end
    API->>BE: GET /treatments (Authorization: Bearer)
    alt 401
        API->>SC: refreshAfterUnauthorized(token rechazado)
        SC->>BE: POST /auth/refresh
        BE-->>SC: token nuevo
        API->>BE: reintento único
    end
    BE-->>UI: respuesta
```

En el frontend:

- `sessionController.ts` vive fuera de React y es la única fuente de la sesión. Al cargar intenta restaurarla con la cookie (`status: 'restoring'`), programa la renovación 30 s antes del vencimiento y deduplica renovaciones simultáneas.
- **Fallas transitorias** (sin respuesta, 5xx o 429) no cierran la sesión: se reintenta con espera creciente (1 s, 2 s, … hasta 60 s). Durante la restauración, después de dos reintentos se muestra la app sin sesión. Un 401/403 del refresh sí cierra la sesión.
- **Épocas:** cada login o logout incrementa una época; una renovación que termina después de un logout se descarta y no revive la sesión.
- **Candado entre pestañas:** la renovación corre bajo el Web Lock `meditrace-refresh` (`refreshLock.ts`), porque dos pestañas mandando la misma cookie dispararían la detección de reutilización. Sin la API de Web Locks se ejecuta directo.
- **Interceptor 401:** ante un 401 en un endpoint que no es de sesión, renueva y reintenta la petición **una sola vez**. Si la renovación falla, la sesión termina y `ProtectedRoute` lleva a `/login` conservando el destino.

## Consentimiento

- El registro exige `consent: {granted: true, policy_version}` con la versión vigente (`app/core/privacy.py`, hoy `1.1`). Cuenta, consentimiento y refresh token se guardan en la misma transacción.
- `consent_records` es un registro de **solo agregado**: aceptar o revocar agrega una fila; nunca se modifica ni se borra. El estado actual es la última fila. Las escrituras de una cuenta se serializan con `SELECT … FOR UPDATE` sobre el usuario.
- **Aplicación:** todo endpoint que crea, modifica o borra medicamentos, tratamientos u horarios, o que registra una toma, depende de `ConsentedUser`. Sin consentimiento vigente de la versión actual responde `403` con `code: "consent_required"`. La lectura sigue disponible después de revocar, porque el aviso de revocación lo promete.
- El frontend detecta ese código con `isConsentRequiredError` y muestra un enlace a `/privacidad`; aceptar sigue siendo una acción explícita.
- **Revocación (HU03):** el aviso público (`GET /consent/notice`) incluye `revocation_consequences` y `revocation_options`. `/privacidad` muestra las consecuencias y las opciones antes de confirmar la revocación, y la respuesta de `POST /consent/revoke` las repite.

## Stock automático (HU19)

`dose_stock_service` aplica los movimientos de inventario dentro de la transacción
de registro de toma. La toma conserva la cantidad descontada para revertir solo
ese movimiento al corregirla a omitida. El medicamento se bloquea y refresca
antes de calcular el saldo; dos tomas del mismo medicamento y una corrección
manual se serializan sobre esa fila. Stock, auditoría y alerta de reposición
se confirman juntos, sin descuentos durante las lecturas o los recordatorios.
Contrato y decisiones: [HU19](hu19-stock-automatico.md).

## Límite de intentos

- Ventana deslizante en memoria (`app/core/rate_limit.py`), por proceso: con varios workers o réplicas el límite se multiplica y habría que pasar a un almacén compartido.
- Valores por defecto: login 5 por minuto por IP + correo, y 30 por minuto por IP sea cual sea la cuenta; registro 5 cada 10 minutos por IP; refresh 30 por minuto por IP; invitaciones a cuidadores 10 por hora por cuenta; prueba de recordatorios 3 cada 10 minutos por cuenta (`REMINDER_TEST_RATE_LIMIT`, `REMINDER_TEST_RATE_WINDOW_SECONDS`); enlaces de confirmación del correo de recordatorios 3 por hora por cuenta. Configurables por variables de entorno y desactivables con `RATE_LIMIT_ENABLED=false`.
- Al superar el límite: `429` con encabezado `Retry-After` (segundos). Un intento rechazado no se cuenta.
- La clave usa `request.client.host`: detrás de un proxy hay que reenviar la IP real (`--proxy-headers`).

## Guarda de entorno

`Settings.check_environment_safety()` (`app/core/config.py`) se ejecuta al cargar la configuración. Si `ENVIRONMENT` no es `development` y `SECRET_KEY` sigue siendo la de ejemplo, `REFRESH_COOKIE_SECURE` es `false` o hay `SMTP_HOST` con `SMTP_SECURITY=none`, el backend no arranca. El mensaje nombra las variables, nunca sus valores.

## Eliminación de cuenta (HU31)

`user_data_service.delete_account` elimina el grafo personal y la auditoría identificable dentro de una transacción. `get_db` fija la conexión y mantiene un advisory lock PostgreSQL compartido durante toda la petición. `delete_own_account` arranca sin el lock y, recién después de validar el pedido y la contraseña, toma el exclusivo con `pg_try_advisory_lock` cada 50 ms: así esperar no hace esperar a nadie más (un lock exclusivo en cola sí lo haría) y, si en 15 s no se libera, responde `503`. `POST /medications/scan-photo` es la excepción (`UNPINNED_ROUTES`): solo lee el catálogo después de autenticar, así que no toma el lock y devuelve la conexión al pool (`release_connection`) mientras espera y corre el OCR, que puede tardar decenas de segundos. El scheduler usa el mismo `account_data_session`, de modo que los commits de reclamo no liberan la protección durante los envíos. La cuenta desaparece físicamente: bearer y refresh dejan de autorizar. El frontend descarta renovaciones tardías, limpia la sesión/push local y notifica otras pestañas sin persistir identificadores. Ver [HU31](hu31-eliminar-mis-datos.md).


## Compartir una versión generada (HU27)

`summary_share_service` crea capacidades temporales de lectura sobre HU26, sin
regenerar el contenido. El router autentica al propietario al crear o enviar;
la lectura pública valida el token, plazo, cuenta y consentimiento antes de
registrar su acceso y retornar el snapshot. Usa el gate compartido de `get_db`,
incluido el envío SMTP, para coordinarse con HU31. La auditoría conserva ids;
el destinatario y el token en claro son transitorios.

En frontend, `SummarySharePanel` y `useSummarySharing` manejan creación, copia y
correo. `/resumen-compartido#TOKEN` usa `SharedSummaryPage`, `useSharedSummary` y
un cliente HTTP sin interceptores de sesión. `SummarySections` conserva su uso
privado y permite un título neutral para el nombre en la lectura pública.
`MainLayout` solo agrega el título de la ruta pública; no cambia el encuadre de
otras pantallas. Contrato y verificación: [HU27](hu27-enlace-temporal.md).

HU29 pide el nombre en `SharedSummaryPage` antes del POST público y lo guarda con
el acceso. `summary_share_service.list_links` arma, para la dueña, los enlaces de
una versión con sus accesos y el estado calculado en el servidor; en frontend lo
leen `useSummaryShareAccesses` y `SummaryShareAccesses`, en `/resumenes/:id`.
Contrato: [HU29](hu29-consultar-accesos.md).
