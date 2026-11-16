# API de MediTrace

## Enlaces temporales de resúmenes (HU27)

| Método | Ruta | Acceso | Resultado |
|---|---|---|---|
| POST | `/summaries/{id}/share-links` | Propietario, consentimiento vigente | `201` con `{id, created_at, expires_at, url, email_available}` |
| POST | `/summary-share-links/{id}/email` | Propietario, consentimiento vigente | `200` `{sent: true}` tras aceptación SMTP |
| POST | `/shared-summaries/open` | Público con token y nombre | `200` snapshot de solo lectura, versión, `generated_at`, `expires_at`, `accessed_at` |
| GET | `/summaries/{id}/share-links` | Propietario, sin exigir consentimiento | `200` enlaces de la versión con sus accesos (HU29) |
| POST | `/summary-share-links/{id}/revoke` | Propietario, sin exigir consentimiento | `200` `{id, revoked_at}` (HU28) |

Creación: `{expires_in_hours: 24}`, entero de 1 a 72. Correo: `{token, recipient}`.
Lectura: `{token, viewer_name}`. El secreto va en el fragmento de `/resumen-compartido#TOKEN`
y en cuerpos POST, nunca en rutas API. Se devuelve una sola vez en la creación.
No se adjunta ni incluye una copia del resumen en el correo.

Rechazos: `401` sin sesión en creación/correo; `403 consent_required`; `404` por
recurso ajeno, token desconocido/vencido/revocado o cuenta no disponible; `422` de campos;
`429` por límite de intentos; `503` sin SMTP y `502` ante fallo de envío. Los
errores de correo conservan el enlace. Todas estas respuestas llevan `no-store`.
La lectura pública registra solo fecha/hora de peticiones autorizadas y retorna
la versión guardada de HU26. No devuelve selección ni ids de cuenta/resumen.
Contrato, límites, consentimiento y trazabilidad: [HU27](hu27-enlace-temporal.md).

**Accesos (HU29).** `viewer_name` es obligatorio al abrir: el servidor quita los
espacios de los extremos, deja uno solo entre palabras y exige de 2 a 80
caracteres, sin caracteres de control ni de formato invisibles. Un nombre inválido
responde `422` en `["body", "viewer_name"]` y no registra el acceso. Se guarda junto
a `accessed_at`; no se verifica, no se devuelve en la lectura pública y no va a la
auditoría ni a los logs.

`GET /summaries/{id}/share-links` devuelve los enlaces de una versión propia, el
más nuevo primero: `{id, created_at, expires_at, revoked_at, status, status_label,
access_count, accesses}`. `status` es `active` («Vigente»), `revoked`
(«Revocado», HU28) o `expired` («Vencido»), calculado en el servidor; un enlace
revocado sigue siendo `revoked` después de su vencimiento. `revoked_at` es `null`
si nunca se revocó. `accesses` lista `{accessed_at,
viewer_name}`, el más reciente primero; `viewer_name` es `null` en los accesos
registrados antes de HU29. No devuelve la URL, el token ni su huella: el enlace
completo se muestra una sola vez, al crearlo. Una versión ajena o inexistente
responde `404`. Leer no exige consentimiento vigente, como el resto de los
resúmenes. No existe ningún endpoint para editar o borrar accesos: solo los borra
la eliminación de la cuenta (HU31). Guía: [HU29](hu29-consultar-accesos.md).

**Revocación (HU28).** `POST /summary-share-links/{id}/revoke`, sin cuerpo, hace
que el enlace deje de abrir antes de vencer. Solo marca `revoked_at`: no borra el
enlace, sus accesos ni la versión. Desde ese momento la lectura pública y el envío
por correo responden `404` con el mismo texto que un enlace vencido. Revocar otra
vez devuelve la misma fecha y no registra otro evento; un enlace vencido responde
`409`. Un enlace ajeno o inexistente responde `404`. No exige consentimiento
vigente: dejar de compartir tiene que ser siempre posible. Auditoría
`summary_link_revoked`. Guía: [HU28](hu28-revocar-resumen.md).

Base: `/api/v1` (en desarrollo, `http://localhost:8000/api/v1`). El detalle de cada schema, con ejemplos, está en Swagger: http://localhost:8000/docs (con el backend levantado; `/docs`, `/redoc` y `/openapi.json` solo se publican con `ENVIRONMENT=development`). Este documento resume el contrato al 05/11/2026; la fuente de verdad es el código de `backend/app/api/v1/endpoints/`.

## Convenciones

- **Autenticación:** `Authorization: Bearer <access_token>`. El token se obtiene en registro, login o refresh. El refresh token viaja solo en la cookie httpOnly `meditrace_refresh` (path `/api/v1/auth`), así que el cliente tiene que mandar credenciales (`withCredentials`).
- **Consentimiento:** las escrituras de datos de salud exigen consentimiento vigente de la versión actual (ver [403 `consent_required`](#403-consent_required)).
- **Propiedad:** un recurso de otra cuenta responde `404`, igual que uno inexistente o un medicamento eliminado.
- **Mensajes:** `detail` siempre en español, también en el 404 y el 405 de una ruta o un método que no existen. Las respuestas de error nunca devuelven el valor recibido.
- **Ids:** un id de la ruta, o un `medication_id` del cuerpo, mayor que 2147483647 (el máximo de la columna) responde `422` «Debe ser menor o igual a 2147483647.».
- **Encabezados:** todas las respuestas llevan `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY` y `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (salvo la documentación interactiva).
- **401:** cualquier endpoint con Bearer responde `401` con `WWW-Authenticate: Bearer` y `{"detail": "Necesita iniciar sesión para acceder a este recurso."}` si falta el token, está vencido o es inválido, o la cuenta está deshabilitada.

## Endpoints

Leyenda: **Auth** = requiere Bearer; **Consent.** = requiere consentimiento vigente. Los `401` de los endpoints con Bearer no se repiten en la tabla.

### Autenticación (`/auth`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| POST | `/auth/register` | No | Se envía en el body | `201` `{user, token}` + cookie. Acepta `timezone` (zona IANA del navegador); si falta o no se reconoce, usa `America/Argentina/Buenos_Aires`. `user.timezone` la devuelve | `409` correo ya registrado o versión de condiciones desactualizada · `422` validación o consentimiento no otorgado · `429` |
| POST | `/auth/login` | No | — | `200` `{user, token}` + cookie | `401` credenciales inválidas (mismo mensaje para correo inexistente) · `403` cuenta deshabilitada · `422` · `429` (5 por minuto por IP y cuenta, y 30 por minuto por IP para cualquier cuenta) |
| POST | `/auth/refresh` | Cookie | — | `200` `{user, token}` + cookie rotada | `401` sin cookie, token desconocido, vencido o reutilizado (revoca la familia) · `429` |
| POST | `/auth/logout` | Cookie (opcional) | — | `200` `{message}` y borra la cookie | Idempotente: sin cookie o con cookie desconocida también responde `200` |
| GET | `/auth/me` | Sí | — | `200` `UserRead` | — |
| PATCH | `/auth/me` | Sí | No | `200` `UserRead` | `422` sin campos, nombre vacío, color fuera de la paleta o campo desconocido |
| POST | `/auth/password` | Sí + cookie | No | `200` `{message, closed_sessions}` | `422` en `current_password` (no coincide) o en `new_password` (corta, larga o igual a la actual) · `429` (mismo límite que el login, por cuenta) |
| GET | `/auth/sessions` | Sí + cookie | No | `200` `{other_sessions}` | — |
| POST | `/auth/sessions/close-others` | Sí + cookie | No | `200` `{message, closed_sessions}` | — |
| GET | `/auth/me/activity` | Sí | No | `200` lista de `AuditEventRead`, más reciente primero | `422` paginación inválida |

`token` es `{access_token, token_type: "bearer", expires_in}` (segundos).

`UserRead` es `{id, email, full_name, is_active, timezone, created_at, avatar_color}`. `avatar_color` es `null` (color de siempre) o uno de `teal`, `blue`, `green`, `amber`, `rose` y `violet`; el frontend define los colores de cada nombre.

`PATCH /auth/me` cambia solo los campos enviados: `full_name` (2 a 120 caracteres, sin espacios a los costados) y `avatar_color` (`null` vuelve al color de siempre). El correo y la zona horaria no se cambian por acá. Registra `account_updated`.

`POST /auth/password` recibe `{current_password, new_password}`, con las mismas reglas de largo que el registro. Si la contraseña actual no coincide responde `422` y registra `password_changed` con `outcome: failure` y `reason: invalid_credentials`. Si se cambia, revoca la renovación de todas las sesiones salvo la que hace el pedido (se la reconoce por la cookie de refresh, que viaja porque la ruta está bajo `/auth`) y registra `password_changed`. `closed_sessions` cuenta las sesiones cerradas (una por inicio de sesión).

`GET /auth/sessions` cuenta las sesiones abiertas además de la actual y `POST /auth/sessions/close-others` las cierra (registra `other_sessions_closed`). No se guardan dispositivos ni direcciones, así que solo se informa la cantidad. Sin cookie no se puede distinguir la sesión actual: se cuentan y cierran todas. En los dos casos los tokens de acceso ya emitidos siguen valiendo hasta vencer (`ACCESS_TOKEN_EXPIRE_MINUTES`).

`/auth/me/activity` devuelve los inicios de sesión (también los fallidos) y las acciones sobre la cuenta: `{id, action, action_label, outcome, reason, resource_type, resource_id, created_at}`. `action_label` es el texto en español para mostrar, `outcome` es `success` o `failure` y `reason` es un código como `invalid_credentials`. Acepta `limit` (1 a 200, por defecto 50) y `offset`. Funciona aunque el consentimiento esté revocado.

### Consentimiento (`/consent`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/consent/notice` | No | — | `200` aviso con versión, vigencia, resumen, categorías de datos, `revocation_consequences` y `revocation_options` | — |
| GET | `/consent/me` | Sí | — | `200` estado (`granted`, `policy_version`, `granted_at`, `revoked_at`, `is_current_version`, …) | — |
| GET | `/consent/history` | Sí | — | `200` historial completo, más reciente primero | — |
| POST | `/consent/grant` | Sí | — | `200` estado nuevo | `409` versión ya aceptada o desactualizada · `422` `granted` distinto de `true` o validación |
| POST | `/consent/revoke` | Sí | — | `200` mensaje, fecha, consecuencias y opciones disponibles | `404` sin consentimiento registrado · `409` ya revocado · `422` (motivo opcional de hasta 255 caracteres) |

`revocation_consequences` es una lista de textos y `revocation_options` una lista de `{code, label, description, available}`. `available` es `false` cuando la opción todavía no está implementada. Están en el aviso público para que `/privacidad` muestre qué implica revocar **antes** de confirmar (HU03). `/consent/revoke` vuelve a devolverlas en su respuesta, como `consequences` y `available_options`.

### Exportación y eliminación de datos (`/user-data`, HU30 y HU31)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| POST | `/user-data/export` | Sí | No | `200` PDF (`application/pdf`, `Content-Disposition: attachment; filename="meditrace-datos-AAAA-MM-DD.pdf"`) | `401` sin sesión · `422` contraseña incorrecta o cuerpo inválido · `429` con `Retry-After` |
| GET | `/user-data/deletion-info` | Sí | No | `200` `{policy_version, consequences}` | `401` |
| POST | `/user-data/deletion` | Sí | No | `200` `{message, completed_at}` | `401` sin sesión · `409` consecuencias desactualizadas (`deletion_policy_changed`) · `422` confirmación/contraseña/cuerpo · `429` con `Retry-After` · `500` rollback · `503` `account_deletion_busy` otras operaciones no terminaron en 15 s |

**Exportación (HU30).** El POST exige `{password}` (la contraseña actual, hasta 72 bytes; sin campos adicionales): volver a pedirla protege los datos si alguien usa una sesión abierta que no es suya. No exige consentimiento vigente, como la eliminación. Límite de 3 pedidos por cuenta cada 600 segundos. El servidor arma un PDF accesible (PDF/UA-1, etiquetado, en español) con WeasyPrint y lo devuelve con `Cache-Control: no-store`; no lo guarda. Incluye cuenta, historial de consentimientos, medicamentos, tratamientos y horarios, tomas, alertas de stock, configuración de recordatorios, suscripciones push (sin claves), invitaciones a cuidadores que hizo la cuenta y su registro de actividad, siempre filtrado por la cuenta del token. Deja la exportación registrada en la auditoría, sin contenido.

**Qué no incluye la exportación:** contraseñas, tokens ni claves; los vínculos en los que la cuenta es la cuidadora ni nada que pertenezca a otra persona; y los resúmenes generados (HU26) con sus enlaces temporales y accesos (HU27–HU29). Los resúmenes son copias de datos que ya están en la exportación, y los nombres que escribió quien abrió un enlace son datos de otras personas. Es una decisión del equipo (15/11/2026), no un olvido.

**Eliminación (HU31).** El POST exige `{confirmed: true, policy_version, password}`: `confirmed` es un booleano estricto sin valor por defecto; la contraseña actual respeta el límite de 72 bytes de bcrypt. No acepta ids ni campos adicionales. La identidad sale del bearer token y no exige consentimiento vigente. Límite de 5 intentos válidos de esquema por cuenta cada 300 segundos, en memoria por proceso.

Borra físicamente cuenta, medicamentos (también borrados lógicamente), tratamientos, horarios, tomas y sus notas, stock, alertas, resúmenes generados con sus enlaces temporales y los accesos registrados, recordatorios, correos y enlaces de verificación, push, sesiones y consentimientos. Quita vínculos en ambos roles e invitaciones existentes dirigidas al correo de la cuenta. Borra auditoría propia y referencias identificables cruzadas, incluidas referencias históricas a vínculos cancelados; preserva datos y eventos no relacionados de otras cuentas y el catálogo general. No agrega un comprobante persistido ni mecanismos de recuperación.

El resultado solo se devuelve tras el commit de una transacción atómica, con `completed_at` UTC, `Cache-Control: no-store` y la cookie de refresh expirada con su path original. Access y refresh existentes dejan de autorizar. El gate PostgreSQL de toda petición/job espera operaciones en curso y evita nuevos envíos después del éxito; no retira mensajes ya entregados a proveedores. Un timeout o un 401 posterior no prueban éxito: el cliente no reintenta automáticamente el POST ni muestra confirmación sin respuesta exitosa.

### Medicamentos (`/medications`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| POST | `/medications` | Sí | Sí | `201` `MedicationRead` | `403` · `409` ya existe con ese nombre y presentación (sin distinguir mayúsculas) · `422` |
| POST | `/medications/from-catalog` | Sí | Sí | `201` `MedicationRead` al agregar; `200` si ya estaba agregado | `403` · `404` presentación ausente del catálogo actual · `422` |
| GET | `/medications` | Sí | No | `200` lista (sin eliminados), por nombre | `422` paginación inválida |
| GET | `/medications/{id}` | Sí | No | `200` `MedicationRead` | `404` |
| PATCH | `/medications/{id}` | Sí | Sí | `200` `MedicationRead` | `403` · `404` · `409` nombre o presentación con un tratamiento activo, o quedaría duplicado · `422` sin cambios, valores nulos o stock inválido |
| DELETE | `/medications/{id}` | Sí | Sí | `204` | `403` · `404` · `409` usado en un tratamiento activo |
| POST | `/medications/scan-photo` | Sí | Sí | `200` `MedicationScanRead` (HU32): una propuesta, no guarda nada | `403` · `413` más de 5 MB · `415` formato distinto de JPG, PNG o WEBP · `422` foto ilegible o sin datos reconocibles · `429` más de `OCR_RATE_LIMIT` (10) lecturas por `OCR_RATE_WINDOW_SECONDS` (60) · `503` OCR no disponible en el servidor |

`MedicationRead` incluye el stock (HU18): `stock_quantity` es la cantidad de unidades disponible, con hasta 3 decimales y mínimo 0, o `null` si la persona todavía no la indicó; `stock_updated_at` es cuándo se indicó o modificó por última vez, en UTC, o `null` si no hay stock informado. `0` significa que no le queda ninguna unidad y no es lo mismo que `null`. El valor es el actual: la API no guarda un historial de ajustes.

El stock se puede mandar en el alta (`stock_quantity`, opcional) y en el PATCH. En el PATCH, `stock_quantity: null` vuelve a dejarlo «sin informar». Cambiar solo el stock se permite aunque el medicamento esté en un tratamiento activo; cambiar nombre o presentación sigue respondiendo `409` en ese caso, y si el cuerpo trae las dos cosas se rechaza entero. Desde HU19, registrar una toma realizada descuenta sus unidades disponibles, con mínimo cero; el stock sin informar permanece nulo. `stock_updated_at` incluye cambios manuales y automáticos.

```json
{
  "name": "Medicamento Demo",
  "presentation": "Comprimidos 500 mg",
  "stock_quantity": "20.5"
}
```

**Umbral de stock bajo (HU20):** `low_stock_threshold` es la cantidad de tomas restantes a partir de la cual se avisa, un entero de 1 a 365, o `null` (sin aviso). Se manda en el alta y en el PATCH, y `MedicationRead` lo devuelve. Las tomas restantes son el stock dividido por la cantidad de una toma, redondeado hacia abajo; si varios tratamientos activos usan el medicamento, se toma la cantidad más grande. Sin stock informado, sin umbral o sin un tratamiento activo no hay alerta. Las alertas se consultan en `GET /stock-alerts`.

**Foto del envase (HU32):** `POST /medications/scan-photo` recibe la foto como `multipart/form-data` en el campo `photo`. La lee con OCR en el servidor, no la guarda y responde `{proposal: {name, presentation}, strengths, candidates, missing_fields}`. `proposal` es lo que se propone para el formulario (cada campo `null` si no se reconoció); `strengths` son las potencias leídas, solo informativas; `candidates` son hasta 8 presentaciones del catálogo compartido (primero la que coincide por código de barras) `{catalog_medication_id, name, presentation, laboratory, matched_by_barcode}`; `missing_fields` dice qué completar a mano. La persona revisa y recién ahí crea el medicamento con `POST /medications` o `POST /medications/from-catalog`. Lo leído nunca define la cantidad por toma ni el stock. Necesita `tesseract-ocr` con español en el servidor; sin él responde `503`. Antes de leer el cuerpo, `UploadLimitMiddleware` (`app/api/upload_limits.py`) responde `401` si no hay un access token válido y `413` si el cuerpo pasa de 5 MB más 64 KB (por `Content-Length` o mientras llega), así nadie puede subir archivos sin sesión ni llenar el disco. La foto queda en memoria, nunca en un archivo temporal.

Un stock negativo, con más de 3 decimales o fuera de la precisión `numeric(12,3)` responde `422` en `["body", "stock_quantity"]`, con el mismo formato que el resto de las validaciones.

Al borrar: si ningún tratamiento lo usa, se elimina; si lo usan tratamientos finalizados (o lo nombra el historial de una toma), se marca `deleted_at` y sigue apareciendo dentro de esos tratamientos. En el borrado lógico la fila conserva el stock, pero deja de mostrarse en el catálogo.

`POST /medications/from-catalog` recibe `{catalog_medication_id}` (entero positivo).
La cuenta sale del token y los datos se copian en el servidor, sin aceptar nombres
ni composiciones del cliente. La incorporación es idempotente por cuenta y
presentación; registra `medication_created` únicamente al crear una selección.

`MedicationRead` agrega `catalog_medication_id` y `catalog_snapshot`, ambos nulos
para la carga manual. El snapshot contiene `source_code`, `laboratory`,
`pharmaceutical_form`, `presentation`, `composition`, `composition_is_truncated`,
`barcode`, `source_url`, `extracted_on` e `import_batch_id`. Es la copia guardada
al seleccionar y no cambia al actualizar el catálogo. `presentation` combina
forma, composición y envase en las selecciones del catálogo (hasta 4000
caracteres); la carga y edición manual conservan sus límites de nombre 150 y
presentación 100. Las presentaciones distintas del catálogo pueden coexistir
con el mismo nombre y envase. Los registros manuales conservan la unicidad
previa; no se vinculan automáticamente con productos compartidos.

### Catálogo compartido (`/medication-catalog`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/medication-catalog` | Sí | No | `200` `{items, total, next_offset, source}` | `422` búsqueda o paginación inválida |
| GET | `/medication-catalog/{id}` | Sí | No | `200` `CatalogMedicationRead` | `404` no está en el catálogo actual |

La búsqueda recibe `q` (hasta 150 caracteres), `limit` (1–50, por defecto 20) y
`offset` (desde 0). Busca todas las palabras, sin distinguir mayúsculas ni
acentos; los caracteres `%` y `_` se tratan literalmente. Se puede buscar por
nombre, composición, forma, envase, laboratorio o código. Prioriza una
coincidencia exacta del código de barras y después ordena por nombre e id.
`total` cuenta todas las coincidencias y `next_offset` es nulo al finalizar.

Cada item devuelve `{id, source_code, name, laboratory, pharmaceutical_form,
presentation, composition, composition_is_truncated, barcode, import_batch}`.
`import_batch` y `source` contienen `{id, source_url, extracted_on, imported_at,
row_count}`. `source` es la última importación y puede ser nulo si aún no hubo
ninguna; cada item conserva el lote en que se observó. `extracted_on` puede ser
nulo y `barcode` es texto opcional, con ceros iniciales. El catálogo no devuelve
información de otras cuentas ni permite escrituras desde la API. Su presencia
no informa stock o disponibilidad actual. [Importación y actualizaciones](catalogo-medicamentos.md).

### Alertas de stock (`/stock-alerts`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/stock-alerts` | Sí | No | `200` lista de `StockAlertRead` abiertas, de la más nueva a la más vieja | — |

`StockAlertRead` es `{id, medication_id, medication_name, presentation, remaining_doses, threshold_doses, created_at}` (HU20). Hay como máximo una alerta abierta por medicamento: se abre cuando las tomas restantes llegan al umbral o bajan de él, y se cierra sola cuando el stock vuelve a superarlo, se quita el umbral o ningún tratamiento activo usa el medicamento. Una nueva bajada abre otra. Se recalcula al cambiar el stock o el umbral, al crear o editar un tratamiento (cantidad por toma, medicamento o fechas; con cambio de medicamento, para el anterior y el nuevo), al registrar una toma (HU19) y cada 15 minutos desde el scheduler. Cada alerta nueva se manda una vez por los canales de recordatorios de la persona (navegadores con notificaciones y correo confirmado); la notificación y el correo llevan a «Stock y reposición» (`/stock`). Solo informa: no compra nada ni cambia el stock.

### Tratamientos (`/treatments`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| POST | `/treatments` | Sí | Sí | `201` `TreatmentDetailRead` | `403` · `404` medicamento inexistente, ajeno o eliminado · `422` |
| GET | `/treatments` | Sí | No | `200` lista, activos primero y luego por nombre de medicamento | `422` filtro o paginación inválidos |
| GET | `/treatments/{id}` | Sí | No | `200` `TreatmentDetailRead` | `404` |
| PATCH | `/treatments/{id}` | Sí | Sí | `200` `TreatmentDetailRead` | `403` · `404` tratamiento o medicamento inexistente/ajeno · `409` tratamiento finalizado · `422` sin cambios, valores nulos, duración incoherente, u horarios que no cierran con la frecuencia |

`GET /treatments` acepta `status=all|active|finished` (por defecto `all`). `TreatmentDetailRead` incluye el medicamento embebido, `is_active`, `status` (`active`/`finished`) y `status_label` («Activo»/«Finalizado»).

`PATCH /treatments/{id}` (HU09) modifica solo los campos enviados: `medication_id`, `quantity`, `frequency_hours`, `start_date`, `end_date`, `is_continuous` y, opcionalmente, `times`. Las reglas de duración (continuo vs. con fecha, orden de las fechas) se validan contra el estado resultante, no solo contra lo enviado, y se reportan en `["body", "end_date"]`. Enviar `times` (mismo formato que el horario) edita los horarios en el mismo paso; se validan contra la frecuencia resultante, así que se puede cambiar frecuencia y horarios juntos. Si cambia la frecuencia o los horarios sin mandar `times`, y la cantidad de horarios guardados ya no corresponde, responde `422` en `["body", "times"]`. La modificación alcanza a las tomas futuras que nadie registró como realizadas u omitidas; las pasadas y las registradas quedan intactas, con el medicamento y la cantidad que tenían (ver Horarios).

### Horarios (`/treatments/{treatment_id}/schedule`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/treatments/{id}/schedule` | Sí | No | `200` `{treatment_id, frequency_hours, times, required_times}` | `404` |
| PUT | `/treatments/{id}/schedule` | Sí | Sí | `200` mismo formato | `403` · `404` · `409` tratamiento finalizado · `422` horarios vacíos, repetidos, más de 24, cantidad o separación incorrectas |

`times` se envía y se devuelve como `"HH:MM"`, ordenados. Si la frecuencia divide 24 h, la cantidad tiene que ser `24 / frecuencia` y la separación pareja, con una tolerancia de un cuarto del intervalo (máximo 60 minutos). Si no la divide (cada 5 h) o es de un día o más (cada 24 o 48 h), se pide un solo horario: el de la primera toma (`required_times = 1`).

Guardar los horarios genera las tomas de hoy y de los próximos 14 días (HU08). Cambiarlos reemplaza solo las tomas futuras sin registrar o pospuestas (la hora pospuesta ya no corresponde al horario nuevo); las pasadas y las registradas como realizadas u omitidas no se tocan.

### Tomas (`/doses`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/doses?date=AAAA-MM-DD` | Sí | No | `200` `{date, today, timezone, available_until, doses}` | `422` fecha inválida o fuera de 1900–2100 |
| GET | `/doses/history?start_date=AAAA-MM-DD&end_date=AAAA-MM-DD` | Sí | No | `200` `HistoryDosesRead`, resumen global y detalle paginado de días cerrados | `422` fechas inválidas, fuera de 1900–2100 o posteriores a ayer en la cuenta, inicio posterior al fin o paginación inválida |
| POST | `/doses/as-needed` | Sí | Sí | `201` la toma manual (HU17) | `404` tratamiento inexistente o ajeno; `409` `client_request_id` repetido con otro contenido; `422` tratamiento que no es según necesidad, hora futura o fuera del período, cantidad inválida. Ver [HU17](#hu17-tratamientos-y-tomas-según-necesidad) |
| POST | `/doses/{id}/taken` | Sí | Sí | `200` la toma | `404` no existe o es de otra cuenta; `409` ya estaba registrada como realizada o todavía falta más de una hora para su horario |
| POST | `/doses/{id}/postpone` | Sí | Sí | `200` la toma | `404` no existe o es de otra cuenta; `409` ya estaba registrada como realizada u omitida; `422` el recordatorio no es posterior a la toma y a este momento, pasa de 24 horas (también un instante que no entra en UTC, como el año 1 a +14:00), o el cuerpo no trae exactamente uno de `minutes` y `remind_at` |
| POST | `/doses/{id}/skipped` | Sí | Sí | `200` la toma | `404` no existe o es de otra cuenta; `409` ya estaba registrada como omitida o todavía falta más de una hora para su horario; `422` motivo inválido |

`GET /doses` devuelve las tomas de un día del calendario de la cuenta, en orden cronológico. Sin `date`, muestra hoy en la zona de la cuenta; `today` dice qué día es hoy en esa zona. Cada toma (`DoseRead`, compartido con el historial) trae `id`, `treatment_id`, `scheduled_at` (instante en UTC; `null` en una toma según necesidad), `occurred_at` (hora declarada de una toma según necesidad, en UTC; `null` en las programadas), `local_time` (`"HH:MM"` en la zona de la cuenta), `status` (`not_registered`, `taken`, `postponed` o `skipped`), `status_label` en español, `registered_at` (cuándo la persona registró lo que pasó, en UTC; `null` si no lo registró), `skip_reason`, `skip_reason_label` y `skip_note` (el motivo de una omisión, o `null`), `remind_at` (cuándo se vuelve a recordar una toma pospuesta, en UTC; `null` en cualquier otro estado), `registrable_from` (desde cuándo se puede registrar como realizada u omitida: una hora antes de `scheduled_at`; `null` en una toma según necesidad), `medication` embebido (con `deleted_at` si se eliminó del catálogo después) y `quantity`.

- La consulta genera las tomas que faltan hasta ese día, a lo sumo 90 días después de hoy (`available_until`). Un día posterior llega con la lista vacía. Si el consentimiento no está vigente, no genera nada nuevo y muestra lo que ya existía.
- Toda toma empieza como `not_registered` y el sistema nunca la pasa sola a `skipped` (HU14).
- `POST /doses/{id}/taken` (HU12) la registra como realizada, sin cuerpo. `registered_at` lo pone el servidor, así que no se puede cargar un registro con otra hora. Acepta tomas desde una hora antes de su horario (`registrable_from`) y de días anteriores; antes responde `409` «Todavía no podés registrar esta toma: se habilita una hora antes de su horario. Mientras tanto, podés posponerla.». Una toma registrada antes de hora cuenta como la de su turno: si después cambian los horarios, no se genera otra toma para ese mismo turno. Es un autorreporte: no verifica la ingesta. Queda en la auditoría como `dose_taken`, sin el nombre del medicamento.
- `POST /doses/{id}/postpone` (HU13) la pospone: queda `postponed`, **no** se registra como realizada y se vuelve a recordar en `remind_at`. El cuerpo lleva uno solo de `{"minutes": 15}` (de 1 a 1440, contados desde ahora o desde el horario de la toma, lo que sea más tarde) o `{"remind_at": …}` (instante con zona horaria, posterior a la toma y a este momento, y a lo sumo 24 horas después). Acepta tomas de cualquier día, antes o después de su horario, y se puede volver a posponer para mover el aviso. `registered_at` guarda cuándo se pospuso. La auditoría guarda `dose_postponed`.
- `POST /doses/{id}/skipped` (HU14) la registra como omitida. El cuerpo es opcional: `{"reason": …, "note": …}`. `reason` es uno de `forgot` («Me la olvidé»), `not_available` («No la tenía»), `unwanted_effect` («Efecto no deseado»), `professional_advice` («Indicación profesional») u `other` («Otro»), o `null` sin motivo. `note` es el texto del motivo `other`, obligatorio con ese motivo y de hasta 200 caracteres; con cualquier otro responde `422` en `note`. Las mismas reglas de fecha que una toma realizada. Una toma omitida no cuenta como realizada: registrar uno de los dos estados reemplaza al otro, y registrarla como realizada borra el motivo. Una toma pospuesta (HU13) también se puede registrar como omitida, y pierde el recordatorio (`remind_at` vuelve a `null`). La auditoría guarda `dose_skipped` sin el motivo ni el texto.

#### Historial y seguimiento por período (HU15–HU16)

```http
GET /api/v1/doses/history?start_date=2026-10-15&end_date=2026-10-21&limit=50&offset=0
```

| Parámetro | Tipo | Por defecto | Regla |
|---|---|---|---|
| `start_date` | fecha `AAAA-MM-DD` | obligatorio | Entre `1900-01-01` y `2100-12-31`, inclusive, y hasta ayer en la zona de la cuenta |
| `end_date` | fecha `AAAA-MM-DD` | obligatorio | Mismos límites; no anterior a `start_date` |
| `limit` | entero | 50 | Entre 1 y 200 |
| `offset` | entero | 0 | Entre 0 y `9223372036854775807` (máximo de entero de 64 bits) |

Ambos extremos son días completos del calendario de la cuenta. El filtro se aplica a `scheduled_at` para tomas programadas y a `occurred_at` para las tomas según necesidad, desde el inicio de `start_date` hasta el inicio del día siguiente a `end_date` (exclusivo), con la zona horaria de la cuenta y sus cambios de horario de verano. `registered_at` y `remind_at` no cambian el período de una toma: si se registró otro día o se pospuso hasta después de medianoche, sigue perteneciendo al día programado o declarado.

La respuesta `HistoryDosesRead` contiene:

| Campo | Contenido |
|---|---|
| `start_date`, `end_date` | Período consultado |
| `today`, `timezone` | Día actual y zona horaria de la cuenta |
| `last_selectable_date` | Ayer en la zona de la cuenta; hoy y futuro no se admiten |
| `summary` | `{total, counts: {taken, skipped, postponed, not_registered}}` del período completo, independiente de la página |
| `available_until` | Último día para el que se pueden generar tomas por adelantado: hoy más 90 días |
| `doses` | Página de `DoseRead`, ordenada por `COALESCE(scheduled_at, occurred_at) DESC, id DESC` |
| `limit`, `offset` | Paginación aplicada |
| `has_more` | Si hay otra página dentro del mismo período |
| `generation_limited_by_consent` | `true` si no hay consentimiento vigente de la versión actual y no se completan nuevas tomas |

La consulta valida los días cerrados **antes de generar tomas**, sin recortar el período solicitado. Filtra por la cuenta autenticada y completa los faltantes hasta el fin solicitado con consentimiento vigente. No genera días previos a la configuración inicial de horarios. Tras revocar el consentimiento o quedar desactualizada su versión, se siguen leyendo las tomas existentes sin crear nuevas; `generation_limited_by_consent` señala esa limitación, incluso si el período ya estaba generado. La Agenda diaria conserva su selección de futuro y su horizonte de 90 días; `available_until` se mantiene aquí por compatibilidad.

Los cuatro recuentos incluyen todas las tomas del período, también tratamientos finalizados y medicamentos eliminados lógicamente. Los estados ausentes valen cero y `total` es su suma. Un conjunto filtrado por cuenta y fechas alimenta el agregado y la página en **una misma sentencia SQL**, con unión externa para conservar el resumen aunque el offset deje el detalle vacío. No se cuentan únicamente las filas de la página ni se descargan todas en el cliente.

El historial muestra el estado actual guardado de cada toma, con los cuatro estados separados, motivo de omisión cuando existe y fecha/hora de registro. Conserva el medicamento y la cantidad fijados al editar un tratamiento, y los medicamentos eliminados del catálogo siguen visibles en sus tomas. `registered_at` es la hora del autorreporte, no una verificación de ingesta. Una toma sin registrar nunca se convierte automáticamente en omitida.

La respuesta incluye el total global; no promete una instantánea inmutable entre peticiones separadas: los registros pueden cambiar o las nuevas tomas desplazar páginas. El frontend solicita diez filas; se mantienen el valor por defecto de 50 y el máximo de 200 en la API. Las validaciones responden `422` con el formato uniforme y `loc` en el parámetro de query correspondiente (por ejemplo, `["query", "end_date"]` si el fin precede al inicio).

La consulta se integra en la ruta protegida `/historial`, con dashboard y listado juntos. La implementación y sus pruebas se describen en [Historial y seguimiento](../frontend/src/features/doses/README.md).

### Recordatorios (`/reminders`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/reminders/settings` | Sí | No | `200` `{email_enabled, email, email_verified, push_subscriptions, channels}` | — |
| PUT | `/reminders/settings` | Sí | No | `200` igual que el GET | `409` el servidor no puede enviar correos; `422` falta el correo o no es válido; `429` demasiados enlaces de confirmación |
| POST | `/reminders/email/confirmation` | Sí | No | `200` igual que el GET; vuelve a mandar el enlace de confirmación | `409` no hay correo pendiente de confirmar o no se pueden enviar correos; `429` más de 3 por hora |
| POST | `/reminders/email/confirm` | No | No | `200` `{email}`, el correo confirmado | `400` el enlace no es válido, ya se usó o venció |
| POST | `/reminders/push-subscriptions` | Sí | No | `201` igual que el GET | `409` el servidor no tiene claves de Web Push; `422` suscripción inválida (`endpoint` tiene que ser https y de un servicio de push conocido) |
| DELETE | `/reminders/push-subscriptions` | Sí | No | `204` | — |
| POST | `/reminders/test` | Sí | No | `200` `{push_delivered, email_delivered}` | `409` no hay ningún canal activado; `429` más de 3 pruebas en 10 minutos |
| GET | `/reminders/next` | Sí | No | `200` `{dose, date, push_subscriptions, email_enabled}` | — |

Recordatorios de tomas (HU11). Cuando llega el horario de una toma `not_registered`, o la hora a la que se pospuso una toma `postponed` (HU13), el backend manda una notificación a cada navegador donde la persona las activó (Web Push) y, si lo pidió y confirmó el correo, un correo. La notificación dice solo la hora y no nombra el medicamento («Es hora de tu toma de las 08:00» / «Abrí tu agenda para ver qué te toca y registrar la toma.»), porque se ve en la pantalla bloqueada; el correo dice medicamento, presentación, cantidad y horario. Ambos enlazan a `/agenda?fecha=AAAA-MM-DD&toma={id}`. El recordatorio **no cambia la toma**: conserva su estado hasta que la persona registra qué pasó.

- `channels` dice qué puede enviar el servidor: `push_available` y `push_public_key` (clave VAPID para `PushManager.subscribe`) salen de `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`; `email_available`, de `SMTP_HOST` junto con `MAIL_FROM` o `SMTP_USERNAME`. Sin configuración el canal figura como no disponible.
- `email` es el correo de los recordatorios: si nunca se guardó, el de la cuenta. El correo está apagado por defecto porque saca el nombre del medicamento de la app. `PUT` con `email_enabled: false` y sin `email` lo apaga y conserva el correo guardado.
- Un correo nuevo, o uno que todavía no se confirmó, recibe un enlace a `/confirmar-correo?token=…` (vale 24 horas, se guarda solo su hash). Hasta abrirlo, `email_verified` es `false` y no sale ningún recordatorio por correo. `POST /reminders/email/confirm` con `{token}` lo confirma; no pide sesión, porque el enlace se puede abrir en otro dispositivo. Cambiar el correo vuelve a pedir la confirmación. La auditoría guarda `reminder_email_confirmation_sent` y `reminder_email_confirmed`, sin el correo.
- `POST /reminders/push-subscriptions` recibe lo que devuelve `PushSubscription.toJSON()` (`{endpoint, keys: {p256dh, auth}}`). Solo se aceptan endpoints https de los servicios de push de los navegadores (Google, Mozilla, Apple y Microsoft): el servidor nunca le hace pedidos a otra dirección. Cada cuenta guarda hasta 10 navegadores; al suscribir uno más se olvida el más viejo. El mismo navegador no se duplica; si lo había suscripto otra cuenta, pasa a la cuenta con sesión (el frontend, además, lo desuscribe al cambiar de cuenta o cerrar sesión). `DELETE` recibe `{endpoint}` en el cuerpo; si no estaba, no hace nada.
- `POST /reminders/test` manda un aviso que no corresponde a ninguna toma, para comprobar los canales.
- `GET /reminders/next` devuelve el próximo recordatorio de los próximos 7 días que todavía no salió, de una toma sin registrar o pospuesta (`dose` con `id`, `scheduled_at`, `local_time`, `remind_at`, `remind_time`, `postponed`, `medication_name`, `presentation`, `quantity`; `date`, el día del recordatorio en el calendario de la cuenta). Si no hay ninguno, `dose` y `date` llegan en `null`; `push_subscriptions` y `email_enabled` vienen siempre.
- Las tomas de varias medicaciones a la misma hora van en un solo aviso. Cada toma se recuerda una vez a su horario y una vez más cada vez que se pospone; tomada u omitida, ya no se recuerda. Un recordatorio con más de `REMINDER_GRACE_MINUTES` (30) de atraso ya no se recuerda, para no mandar avisos viejos después de una caída del servidor. Sin consentimiento vigente no sale ningún recordatorio. Los envíos de distintas cuentas van en paralelo (hasta 20 a la vez) y sin tener la base ocupada, así que un servicio de push lento no atrasa a las demás cuentas.
- Activar o desactivar canales queda en la auditoría (`reminder_settings_updated`, `push_subscription_added`, `push_subscription_removed`), sin correos ni endpoints.

### Cuidadores (`/caregivers`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| GET | `/caregivers` | Sí | No | `200` lista de `{id, status, email, full_name, invited_at, responded_at, revoked_at, permissions}` | — |
| POST | `/caregivers/{id}/revoke` | Sí | No | `200` vínculo con `status: "revoked"`, `revoked_at` y permisos desactivados; idempotente | `404` inexistente o ajeno; `409` pendiente o rechazado |
| POST | `/caregivers/invitations` | Sí | Sí | `201` igual que un ítem del GET, más `email_sent` e `invitation_link`. Body `{email, permissions?}` | `409` ese correo ya tiene una invitación pendiente o aceptada; `422` `["body", "email"]` correo inválido o el propio; `429` más de `CAREGIVER_INVITE_RATE_LIMIT` (10) por hora |
| DELETE | `/caregivers/invitations/{id}` | Sí | No | `204` | `404` no existe o es de otra cuenta; `409` aceptada o revocada |
| PUT | `/caregivers/{id}/permissions` | Sí | Solo para compartir más | `200` un ítem del GET con los permisos nuevos. Body `{active_treatments, upcoming_doses, skipped_doses, stock, dose_alerts}` | `403` `consent_required` si agrega una categoría sin consentimiento vigente; `404` no existe o es de otra cuenta; `409` invitación rechazada o acceso revocado; `422` un valor que no es `true`/`false` o un campo desconocido |
| GET | `/caregivers/cared-people` | Sí | No | `200` lista de `{id, status, full_name, email, invited_at, responded_at, permissions}` | — |
| GET | `/caregivers/cared-people/{id}` | Sí | No | `200` lo que esa persona comparte (ver abajo) | `404` no existe, no aceptaste o no sos el cuidador |
| POST | `/caregivers/invitations/{id}/accept` | Sí | Sí | `200` un ítem de `cared-people` con `status: "accepted"`. Body `{code}` | `403` `invitation_code_invalid` el código no es el del enlace vigente; `404` no existe, se canceló o es para otro correo; `409` ya respondida |
| POST | `/caregivers/invitations/{id}/decline` | Sí | No | `204` | igual que `accept` |

Invitar cuidador (HU21), elegir qué ve (HU22) y avisarle de las tomas sin registrar (HU24). La persona invita a alguien de confianza con su correo, y el cuidador necesita una cuenta de MediTrace con ese correo.

- **Mis cuidadores** (`GET /caregivers`): las invitaciones que mandó la cuenta, de la más nueva a la más vieja. `status` es `pending` (falta que acepte), `accepted`, `declined` (no aceptó) o `revoked` (acceso revocado, con fecha `revoked_at`). `full_name` es el nombre de la cuenta que aceptó; hasta entonces es `null`.
- **Invitar:** la respuesta es la misma tenga o no cuenta ese correo, para no revelar quién usa MediTrace. Si el servidor puede mandar correos, le llega uno con asunto fijo («Te invitaron a ser cuidador en MediTrace»), el nombre de la cuenta que invita entre comillas y su correo en el cuerpo, y un enlace a `/invitacion-cuidador#invitacion=<id>&codigo=<código>&correo=<correo invitado>`: si el navegador tiene abierta otra cuenta, esa página cierra la sesión y abre el login con el correo invitado, y después lleva a `/personas-que-cuido`. Todo va después de `#`, así que el navegador no lo manda a ningún servidor. El correo no lleva datos de salud. `email_sent: false` dice que el correo no salió (sin SMTP o por una falla); la invitación queda igual y quien invita le pasa `invitation_link` a mano. Ese enlace solo se devuelve al invitar.
- **Aceptar pide el código del enlace:** el correo de una cuenta no se verifica, así que tener una cuenta con el correo invitado no alcanza: si no, quien se registrara primero con ese correo se quedaría con los datos. La base guarda solo el SHA-256 del código, que cambia en cada invitación y se borra al responderla. Rechazar no pide código, porque no da acceso a nada. Las invitaciones pendientes de antes de la migración 0020 no tienen código: se cancelan y se invita de nuevo. Volver a invitar un correo que rechazó reabre la misma invitación (mismo `id`).
- **Personas que cuido** (`GET /caregivers/cared-people`): las invitaciones pendientes dirigidas al correo de la cuenta y las que aceptó. `full_name` y `email` son los de quien invitó.
- **Aceptar:** solo la cuenta con el correo invitado. Vincula las dos cuentas. Antes de aceptar, `permissions` dice qué le compartiría.
- **Cancelar** (`DELETE`): borra una invitación pendiente o una rechazada. Una aceptada se revoca con la operación de HU23; un vínculo revocado se conserva y no se borra como una invitación. Cancelar y rechazar no exigen consentimiento vigente, porque dejar de compartir tiene que ser siempre posible.
- **Revocar (HU23):** solo la cuenta que otorgó el acceso, aun sin consentimiento vigente. Desactiva las cinco categorías y conserva el vínculo y su fecha; repetir no cambia la fecha ni duplica auditoría. Las nuevas consultas del cuidador reciben `404` aunque su sesión siga vigente. Los formularios anteriores no pueden reactivar permisos. Volver a invitar requiere otra aceptación y usa una nueva generación: no restaura categorías ni alertas anteriores. El dispatcher coordina con la revocación mediante bloqueo en la base, revalida justo antes de enviar y descarta trabajos de generaciones anteriores. Una vez confirmada, no inicia nuevos envíos para ese vínculo; los mensajes ya entregados al proveedor no pueden retirarse. Detalles y prueba manual: [HU23](hu23-revocar-acceso-cuidador.md).
- **Permisos (HU22):** `permissions` son cinco booleanos, uno por categoría: `active_treatments` (tratamientos activos con medicamento, cantidad, frecuencia, horarios y fechas), `upcoming_doses` (tomas pendientes de los próximos 7 días), `skipped_doses` (omitidas en los últimos 30 días, con el motivo elegido pero nunca el texto libre de «Otro»), `stock` (cuántas unidades quedan de cada medicamento del catálogo, según HU18) y `dose_alerts` (alertas de tomas sin registrar, HU24). Todo empieza en `false`, también los vínculos aceptados antes de HU22. Se eligen al invitar (lo que no se manda queda en `false`; volver a invitar a quien rechazó toma lo elegido esa vez) y se cambian con `PUT`, que reemplaza todos. Vale para una invitación pendiente y para un cuidador que aceptó; no para una rechazada ni revocada. Compartir menos nunca exige consentimiento; agregar una categoría, sí.
- **Lo que ve el cuidador** (`GET /caregivers/cared-people/{id}`, con el `id` de «Personas que cuido»): `{id, full_name, email, permissions, timezone, today, sharing_paused, active_treatments, upcoming_doses, skipped_doses, stock, dose_alerts}`. Una sección es `null` si no se comparte, y el servidor ni la consulta. Los permisos se leen en cada pedido, así que un cambio se aplica desde la consulta siguiente. Si la persona no tiene aceptadas las condiciones vigentes, `sharing_paused` es `true` y todas las secciones llegan `null`. Las tomas son `{scheduled_at, local_date, local_time, medication_name, presentation, quantity, status, status_label, remind_at, skip_reason_label}`, sin ids de la otra cuenta; hasta 50 por sección. El stock es `{medication_name, presentation, stock_quantity, stock_updated_at}` por cada medicamento del catálogo que no fue eliminado, por nombre y hasta 100; `stock_quantity` es `null` si la persona todavía no lo indicó. Para mostrar las próximas tomas genera las que falten de la persona, igual que su agenda.
- **Alertas al cuidador (HU24):** si la persona comparte `dose_alerts`, cuando una toma programada sigue sin registrar (`not_registered`, o `postponed` con la hora pospuesta vencida) `CAREGIVER_ALERT_AFTER_MINUTES` (60) después de su horario, o de la hora a la que se pospuso, el cuidador recibe una alerta. No hay endpoint para pedirla: la manda el scheduler, cada `REMINDER_CHECK_SECONDS`, por los mismos canales que los recordatorios del cuidador (sus navegadores con notificaciones y su correo de recordatorios confirmado). La notificación dice el nombre de la persona y la hora, sin el medicamento; el correo nombra el medicamento, la cantidad, el horario y la última sincronización del MediTrace de la persona (la última renovación de su sesión), y aclara que sin registrar no quiere decir que no la tomó. Las tomas de la misma hora van en una alerta, cada toma se alerta una vez (y otra si se vuelve a posponer), y una que lleva más de `CAREGIVER_ALERT_GRACE_MINUTES` (120) de atraso además del período ya no se alerta. Sin consentimiento vigente de la persona no sale ni se guarda ninguna. La alerta se guarda aunque el cuidador no tenga canales.
- En `GET /caregivers/cared-people/{id}`, `dose_alerts` son las alertas de los últimos 7 días, de la más nueva a la más vieja: `{id, alerted_at, scheduled_at, local_date, local_time, postponed_to, medication_name, presentation, quantity, status, status_label, registered_at, last_sync_at}`. `status` es el estado actual de la toma: si la persona la registra después, la alerta lo muestra.
- **Auditoría:** `caregiver_invited`, `caregiver_invitation_cancelled`, `caregiver_access_revoked` y `caregiver_permissions_updated` (solo si algo cambió) en la cuenta que invita; `caregiver_invitation_accepted` y `caregiver_invitation_declined` en la cuenta invitada; al aceptar, también `caregiver_added` en la cuenta que invitó. Cada consulta del cuidador que muestra al menos una sección deja `caregiver_data_viewed` en la cuenta de la persona cuidada, y cada alerta enviada deja `caregiver_alert_sent`. Sin correos ni nombres.

### Resúmenes (`/summaries`)

| Método | Ruta | Auth | Consent. | Éxito | Errores principales |
|---|---|---|---|---|---|
| POST | `/summaries/preview` | Sí | No | `200` `SummaryPreview`: lo que incluiría un resumen con esa selección (HU25). No guarda ni comparte el resumen ni registra un evento de resumen | `422` una categoría desconocida, un valor que no es `true`/`false`, un id no positivo o más de 200 ids |
| POST | `/summaries` | Sí | Sí | `201` `GeneratedSummaryRead`: una versión inmutable del resumen con esa selección (HU26) | `403` `consent_required` · `422` selección inválida o resumen vacío |
| GET | `/summaries` | Sí | No | `200` lista de `GeneratedSummaryListItem`, la más nueva primero; acepta `limit` (1 a 200) y `offset` | `422` paginación inválida |
| GET | `/summaries/{id}` | Sí | No | `200` `GeneratedSummaryRead` | `404` no existe o es de otra cuenta |

- **Selección** (`SummarySelection`, el body): `{categories: {personal_data, current_medications, active_treatments, recent_treatments, dose_history}, excluded_medication_ids}`. Todo empieza en `false` y lo que no se envía queda afuera; `{}` es una selección vacía. `excluded_medication_ids` son medicamentos que no se incluyen: se quitan también sus tratamientos y su registro de tomas. Los ids de otra cuenta se ignoran. La vista previa y la generación usan la misma selección.
- **Respuesta de la vista previa:** `{today, timezone, selection, medications, personal_data, current_medications, active_treatments, recent_treatments, dose_history, is_empty}`. Una sección es `null` si su categoría no se eligió, y el servidor ni la consulta. `selection` vuelve con los ids quitados sin repetir y ordenados.
  - `medications`: los medicamentos que nombran las categorías elegidas, por nombre, con `{id, name, presentation, included}`; sirven para elegir cuáles quitar.
  - `personal_data`: `{full_name}`. El correo no se incluye.
  - `current_medications`: `{name, presentation}` de cada medicamento del catálogo que no se eliminó.
  - `active_treatments` y `recent_treatments`: `{medication_name, presentation, quantity, schedule_type, frequency_hours, times, start_date, end_date, is_continuous}`, sin ids. Los recientes son los que terminaron en los últimos 90 días, el más reciente primero.
  - `dose_history`: `{start_date, end_date, generation_limited_by_consent, medications}` de los últimos 30 días cerrados (hasta ayer, en la zona de la cuenta). Cada medicamento trae `{medication_name, presentation, taken, skipped, postponed, not_registered}`: solo recuentos, sin motivos de omisión. Como el historial, completa las tomas faltantes con consentimiento vigente. Si falta, `generation_limited_by_consent` vale `true` y solo se cuentan las tomas guardadas.
  - `is_empty`: con esa selección el resumen no incluiría ninguna información.
- Cada sección muestra hasta 100 filas. Los medicamentos quitados se descartan antes de ese límite, así que nunca ocupan el lugar de uno que queda; `truncated_sections` dice qué secciones tenían más y muestran solo las primeras 100.
- **Generar (HU26):** guarda una versión inmutable con el contenido resuelto en ese momento y la selección usada. No modifica tratamientos, medicamentos ni historial. A diferencia de la vista previa, **no completa tomas faltantes**: el registro de tomas cuenta solo las ya guardadas, para que generar no escriba datos de salud. Por eso `dose_history.generation_limited_by_consent` es `false` en una versión generada (el consentimiento estaba vigente), aunque el período pueda tener tomas sin generar. Si la selección no incluiría información, responde `422` con `loc: ["body", "categories"]`.
- **`GeneratedSummaryRead`:** `{today, timezone, personal_data, current_medications, active_treatments, recent_treatments, dose_history, truncated_sections, id, version, format_version, generated_at, selection}`. Las secciones tienen la misma forma y orden que en la vista previa; no incluye `medications` ni `is_empty`. `id` es el identificador estable, `version` cuenta desde 1 por cuenta, `format_version` indica el formato guardado y `generated_at` es el instante en UTC. El contenido no cambia aunque después se editen medicamentos o tratamientos.
- **Listado:** cada ítem es `{id, version, generated_at, categories}`; `categories` son las categorías incluidas en esa versión, en el orden del resumen. Sin `limit` devuelve todas, con `offset` para paginar. Consultar y listar no exigen consentimiento vigente.
- **Retención:** las versiones se conservan hasta que la persona elimina su cuenta; HU31 borra también estos resúmenes. Los enlaces temporales y su vencimiento son HU27, no la versión guardada.
- **Auditoría:** cada generación deja `summary_generated` con `resource_type: "summary"` y el `id` de la versión, sin el contenido.

## Formatos de error

### 403 `consent_required`

```json
{
  "detail": "Para cargar o modificar datos de salud necesitás aceptar las condiciones de privacidad vigentes.",
  "code": "consent_required"
}
```

Se devuelve cuando el consentimiento fue revocado, nunca se dio o corresponde a una versión vieja de las condiciones. El cliente tiene que decidir por `code`, no por el texto.

### 429 demasiados intentos

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 42

{"detail": "Demasiados intentos. Esperá unos minutos y volvé a intentar."}
```

`Retry-After` está en segundos. Aplica a `/auth/register`, `/auth/login`, `/auth/refresh`, `/reminders/test` y a los enlaces de confirmación del correo (estos dos, por cuenta).

### 422 validación

Todos los 422 tienen la misma forma, vengan de un schema (Pydantic) o de una regla de negocio de un servicio. `detail` es siempre una lista de `{type, loc, msg}`:

- `msg` está en español y nunca incluye el valor recibido.
- `loc` apunta al campo más específico posible, para que el cliente muestre el mensaje junto a ese campo.

```json
{"detail": [{"type": "string_too_short", "loc": ["body", "password"], "msg": "Debe tener al menos 8 caracteres."}]}
```

Ejemplos de reglas de negocio:

| Caso | `loc` |
|---|---|
| Registro sin aceptar el consentimiento | `["body", "consent", "granted"]` |
| Cantidad o separación incorrecta de horarios | `["body", "times"]` |
| Duración del tratamiento (fin anterior al inicio, continuo con fecha de fin, etc.) | `["body", "end_date"]` |

```json
{"detail": [{"type": "value_error", "loc": ["body", "times"], "msg": "Los horarios tienen que estar separados cada 8 horas (con hasta 60 minutos de diferencia)."}]}
```

En el backend, una regla de negocio usa `validation_error(...)` de `app/api/errors.py`. En el frontend, `frontend/src/services/errors.ts` interpreta la lista (`extractValidationIssues`, `fieldErrorsFromIssues`).

### Resto de errores

`400`, `401`, `404`, `405` y `409` devuelven `{"detail": "<texto>"}`. Un error inesperado responde `500` `{"detail": "Tuvimos un problema en el servidor. Probá de nuevo en unos minutos."}`, con los encabezados de CORS, para que el navegador no lo confunda con un problema de conexión.

## Paginación

`GET /medications` y `GET /treatments` aceptan:

| Parámetro | Tipo | Por defecto | Rango |
|---|---|---|---|
| `limit` | entero | sin límite (devuelve todo) | 1 a 200 |
| `offset` | entero | 0 | ≥ 0 |

No hay metadatos de total ni enlaces de página: la respuesta es la lista.

## HU17 Tratamientos y tomas según necesidad

`POST /treatments` acepta `schedule_type`: `fixed` (por defecto, compatible con
clientes anteriores) o `as_needed`. El detalle y listado devuelven este campo.
Un tratamiento `as_needed` omite `frequency_hours` o lo envía como `null`; uno
`fixed` requiere la frecuencia positiva vigente. El tipo se elige al crear y se
conserva en la edición. `PATCH /treatments/{id}` permite editar los demás campos de
un tratamiento según necesidad con frecuencia nula; rechaza frecuencia u horarios
fijos en él. Los tratamientos existentes conservan el tipo `fixed`.

`GET /treatments/{id}/schedule` para un `as_needed` devuelve `frequency_hours: null`,
`required_times: 0` y `times: []`. Intentar guardar horarios devuelve 422.

### Registrar una toma manual

`POST /doses/as-needed`, con sesión y consentimiento vigente, devuelve 201:

```json
{
  "treatment_id": 12,
  "quantity": "0.5",
  "occurred_at": "2026-10-21T12:30:00-03:00",
  "client_request_id": "dc9c0039-854d-46d0-8d1e-fd7892e81979"
}
```

El tratamiento debe ser propio y de tipo `as_needed`. La cantidad es positiva y
admite la misma precisión que el tratamiento. `occurred_at` incluye zona horaria,
no puede ser futura y debe pertenecer al período del tratamiento, interpretado en
la zona de la cuenta. Se permite registrar una toma pasada de un tratamiento
finalizado si ocurrió dentro de ese período.

La respuesta es `DoseRead`: `scheduled_at: null`, `occurred_at` en UTC, estado
`taken`, cantidad y medicamento fijados en la toma. `registered_at` es el instante
del registro en el servidor; no se confunde con la hora declarada de la toma.
`client_request_id` es un UUID de la operación: repetirlo con el mismo contenido
devuelve la misma toma, sin duplicar datos ni auditoría. Reutilizarlo con otro
contenido devuelve 409. La identidad siempre sale de la sesión.

Agenda e historial incluyen estas tomas por `occurred_at`; las programadas siguen
ordenándose por `scheduled_at`. Los consumidores deben usar el instante no nulo y
mostrar la distinción. Una toma manual no se pospone ni se convierte en omitida.
No genera horarios, pendientes ni recordatorios. El resumen de HU16 (`GET /doses/history`)
las cuenta dentro de `taken`, junto con las programadas realizadas: no hay un recuento
separado de tomas según necesidad.
