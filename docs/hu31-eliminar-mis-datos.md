# HU31 — Eliminar mis datos

[SCRUM-32](https://meditrace.atlassian.net/browse/SCRUM-32). Implementación local del borrado físico e irreversible de la cuenta y toda su información personal. No agrega recuperación, copias de seguridad, restauración ni comprobantes identificables. No afirma cumplimiento legal certificado.

## Uso

1. Abrí **Privacidad y consentimiento → Eliminar cuenta y datos → Eliminar mi cuenta**.
2. Leé las consecuencias que devuelve el servidor. Si no cargan, el envío queda bloqueado y podés reintentar.
3. Ingresá tu contraseña actual y marcá que entendés la pérdida irreversible de cuenta y registros.
4. **Eliminar definitivamente mi cuenta** confirma con el servidor. Cancelar o Escape descartan los campos y devuelven el foco al botón original.
5. Solo después del commit se muestra **Cuenta eliminada** en login. Las otras pestañas de la misma cuenta se cierran también. Otros dispositivos ya no pueden usar access ni refresh tokens anteriores.

Se puede eliminar sin consentimiento vigente. Una contraseña incorrecta se informa junto al campo y recibe foco. Un cambio de versión exige releer consecuencias y confirmar otra vez. Un timeout/red/5xx informa resultado incierto: no se deduce éxito de un 401 ni se reintenta automáticamente el POST. HU30 sigue pendiente y no se ofrece una exportación ficticia.

## Backend y datos

`GET /api/v1/user-data/deletion-info` devuelve consecuencias y versión. `POST /api/v1/user-data/deletion` exige bearer, `{confirmed: true, policy_version, password}` y rechaza campos adicionales. La confirmación es un booleano estricto, sin valor por defecto. La contraseña se compara con bcrypt y se limita a 72 bytes. Los intentos se limitan a 5 por cuenta cada 300 segundos, en memoria por proceso.

`user_data_service.delete_account` borra dentro de una transacción:

- cuenta y credenciales; todas las familias de refresh;
- medicamentos personales, incluidos `deleted_at` y snapshots del catálogo;
- stock, umbrales y alertas; tratamientos activos/finalizados, horarios y todas las tomas, notas y cantidades descontadas;
- resúmenes generados (`generated_summaries`) y sus referencias de auditoría;
- enlaces temporales de esos resúmenes (`summary_share_links`, HU27) y sus accesos (`summary_share_accesses`, HU29), que se borran en cascada con cada resumen, y las referencias de auditoría a esos enlaces;
- preferencias, correos de recordatorios y verificación, suscripciones push y registros de envío;
- consentimientos y motivos de revocación;
- vínculos en ambos roles, sus alertas e invitaciones existentes dirigidas al correo de la cuenta, aun sin `caregiver_id`;
- auditoría propia y referencias identificables cruzadas, incluidas referencias históricas a vínculos ya cancelados y referencias previamente desvinculadas a recursos personales existentes.

La auditoría identifica recursos mediante tipo e id. Se excluye `privacy_policy` de la eliminación cruzada porque su versión es global: borrar una cuenta no puede borrar los consentimientos de otras. Tampoco se borran sus eventos no relacionados, sus cuentas, sus tratamientos ni el catálogo general. La excepción acotada de hard delete está documentada en `backend/AGENTS.md`; no se trata `SET NULL` como anonimización ni se registra un nuevo evento identificable de eliminación.

El servicio ordena el borrado para respetar los FK `RESTRICT` de medicamentos, tratamientos y tomas. Los resúmenes generados (HU26) se borran antes de la cuenta junto con sus referencias de auditoría; sus enlaces y accesos (HU27, HU29) caen en cascada (`ON DELETE CASCADE`), como verifica `test_deleting_the_account_removes_links_and_accesses`. El commit confirma todo junto; un fallo revierte todo y devuelve un 500 genérico sin SQL, parámetros ni trazas personales. El resultado contiene solo mensaje y fecha UTC. Se expira la cookie con su path y atributos originales y se devuelve `Cache-Control: no-store`. HU31 no cambió el esquema; la tabla de resúmenes es de HU26.

## Operaciones concurrentes

Toda petición usa `get_db`, y todos los trabajos del scheduler usan `account_data_session`. En PostgreSQL, las operaciones normales mantienen un advisory lock compartido; el endpoint de eliminación toma el exclusivo, pero solo después de validar el pedido y la contraseña (`hold_exclusive_gate`). Lo pide con `pg_try_advisory_lock` cada 50 ms en lugar de quedar en cola, porque en PostgreSQL un lock exclusivo en espera hace esperar a todos los pedidos compartidos nuevos: un intento con contraseña incorrecta frenaba a todas las cuentas (auditoría del 09/11). Si en 15 s no consigue el lock, responde `503` (`account_deletion_busy`) sin borrar nada. Una conexión fija mantiene ese bloqueo entre commits de servicios y durante entregas externas. La liberación contempla fallos y cancelación, descartando conexiones si no se puede garantizar que hayan soltado el lock.

El gate es global: cubre invitaciones por correo y referencias entre cuentas sin introducir identificadores personales en sus claves ni tablas de coordinación. La eliminación espera operaciones en curso y puede frenar otras peticiones mientras espera/borra. Es una decisión adecuada para el despliegue actual; cargas mayores podrían necesitar coordinación por cuenta y correo. Los mensajes ya aceptados por un proveedor no se pueden retirar. Procesos nuevos que usen datos personales deben participar del mismo gate.

El guard separado de HU23 conserva su conexión independiente para no perder el bloqueo del vínculo al hacer commit del reclamo de alertas. Las garantías de concurrencia se prueban en PostgreSQL; SQLite no implementa estos advisory locks.

## Frontend y accesibilidad

Se mantiene el layout de Privacidad y los componentes compartidos. La confirmación usa labels, errores asociados, foco, teclado y controles bloqueados mientras envía. El botón destructivo tiene contraste sólido 6,99:1; el texto de peligro sobre su superficie, 6,26:1. No se agregan animaciones ni dependencias.

`SessionController` coordina el POST con el candado de refresh, invalida respuestas tardías y limpia token, usuario, timers y ownership de push tras éxito. La limpieza local de suscripción/notificaciones es best effort y no cambia el resultado del servidor. BroadcastChannel informa otras pestañas; el fallback de storage no persiste identidad ni credenciales. El estado confirmado se anuncia en login. Este comportamiento compartido afecta la sesión de todas las rutas protegidas y el resultado en login; no cambia sus contratos de negocio.

## Auditoría directa de PostgreSQL — 6/11/2026

Se creó una instancia local de QA separada, con cuentas sintéticas y un grafo completo. Se confirmó la eliminación desde Chrome con consentimiento revocado y dos pestañas abiertas. Ambas mostraron **Cuenta eliminada**. La sesión previa del usuario en `localhost:5173` no se utilizó ni se cerró.

La consulta directa posterior verificó cero filas de la cuenta y de sus recursos, invitaciones y referencias identificables. Permanecieron exactamente las filas de las dos cuentas ajenas y el catálogo:

| Tabla | Antes | Después |
|---|---:|---:|
| users | 3 | 2 |
| audit_events | 16 | 5 |
| caregiver_links | 4 | 1 |
| consent_records | 4 | 2 |
| refresh_tokens | 5 | 2 |
| medications | 3 | 1 |
| treatments | 4 | 1 |
| doses | 9 | 1 |
| treatment_schedules | 3 | 1 |
| reminder_preferences | 2 | 1 |
| push_subscriptions | 2 | 1 |
| stock_alerts | 3 | 1 |
| dose_reminders | 3 | 1 |
| caregiver_alerts | 3 | 1 |
| catalog_medications | 15.867 | 15.867 |
| catalog_imports | 1 | 1 |

Los cinco eventos de auditoría restantes corresponden exclusivamente a acciones no relacionadas de las otras cuentas. Los datos de la auditoría se comprobaron con `SELECT COUNT(*)`, condiciones por propietario/ids del fixture y referencias de auditoría; no se muestran identidades, correos, credenciales ni contenido de salud en el reporte.

## Pruebas y reproducción

- API/grafo/rollback/sesiones: `tests/integration/test_account_deletion_api.py`.
- SQL y fixture completo: `tests/account_deletion_helpers.py` (`table_counts`, `assert_erased`).
- Carreras PostgreSQL: `tests/integration/test_account_deletion_concurrency.py`. Cubre recordatorio, stock y cuidador en entrega, refresh antes/durante eliminación, escrituras, eliminación doble, invitaciones en curso y cancelación de una espera sin dejar locks en el pool.
- UI: `frontend/tests/DeleteAccountSection.test.tsx`; sesión y respuestas tardías en `sessionController.test.ts`; señales y almacenamiento bloqueado en `sessionEvents.test.ts`; no repetición automática en `apiInterceptors.test.ts`.

Los tests de PostgreSQL requieren `TEST_DATABASE_URL` hacia una base vacía y descartable: crean y borran sus tablas. No apuntarlos a la base de desarrollo. Los demás checks son los de `CONTRIBUTING.md`.

Chrome real, API y PostgreSQL de QA sin mocks: escritorio 1440×900, celular 390×844 y reflow 320×740 con texto al 200%, apertura, consecuencias, validación, contraseña incorrecta, foco, Escape/retorno, consentimiento revocado, éxito e invalidación real de otra pestaña. Axe cubre semántica en jsdom; no se afirma certificación WCAG, prueba con lector de pantalla, dispositivo físico ni zoom nativo. No se ejerció entrega real de correo/push: las carreras de entrega usan transportes sintéticos.

Pendientes de Definition of Done: revisión de otro integrante y demostración/despliegue autorizados. No se hizo push ni se modificó Jira.

Resultados finales de checks locales (contenedores con las dependencias del proyecto):

| Check | Resultado |
|---|---|
| Ruff | Sin errores |
| Backend SQLite | 1003 aprobados, 17 omitidos por requerir PostgreSQL |
| Backend PostgreSQL 15 | 1020 aprobados |
| Frontend | 858 aprobados en 57 archivos |
| Typecheck, ESLint y build frontend | Aprobados |
| Alembic en ambos motores | Upgrade, check sin diferencias y downgrade aprobados |
| Compose e imágenes backend/frontend | Configuración y builds aprobados |
| Diff | Sin errores de whitespace |

Las advertencias restantes provienen de deprecaciones existentes de pytest-asyncio/Starlette y de reflexión de índices por expresión en SQLite; no hubo fallos. Las instancias y bases de QA se mantuvieron separadas del entorno existente y se retiraron al terminar la verificación.
