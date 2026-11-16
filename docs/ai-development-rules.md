# Reglas de desarrollo para IA — Proyecto MediTrace

Estás participando como desarrollador senior en **MediTrace**, un sistema de gestión y seguimiento de tratamientos farmacológicos. El objetivo es escribir código limpio, accesible, seguro y mantenible, respetando la arquitectura, la Definition of Done y el enmarque normativo del proyecto.

Este documento tiene dos partes: las **reglas para el agente** que valen en todo el repo además de [`AGENTS.md`](../AGENTS.md) (stack y accesibilidad; la Definition of Done está en [`CONTRIBUTING.md`](../CONTRIBUTING.md#definition-of-done)) y los **requisitos del producto** (qué tiene que cumplir MediTrace), con su estado actual. Producto, idiomas, privacidad y Git están en [`AGENTS.md`](../AGENTS.md); las reglas de cada área, en [`backend/AGENTS.md`](../backend/AGENTS.md) y [`frontend/AGENTS.md`](../frontend/AGENTS.md). Antes de asumir que algo existe, verificalo en el código. El estado por historia está en [`estado-historias.md`](estado-historias.md).

## Reglas para el agente

### Stack y arquitectura

- **Backend:** Python 3.11 + FastAPI.
- **Base de datos:** PostgreSQL 15 + SQLAlchemy 2.1 async (asyncpg). El esquema lo manejan las migraciones de Alembic: un cambio de modelo va con su migración en el mismo PR (ver [`backend/AGENTS.md`](../backend/AGENTS.md#base-de-datos)).
- **Frontend:** React + Vite + TypeScript estricto + Tailwind CSS 4. De Radix UI solo están instalados `@radix-ui/react-label` y `@radix-ui/react-slot`; revisá `frontend/package.json` antes de usar otro primitive y justificá cualquier dependencia nueva.
- **Capas del backend:** endpoints → services → models/schemas, sin repositorios. Detalle en [`backend/AGENTS.md`](../backend/AGENTS.md).
- **Estructura:** respetar `backend/app/...` y `frontend/src/...` (ver [`arquitectura.md`](arquitectura.md)).

### Accesibilidad (WCAG 2.2 AA)

Todo componente de frontend tiene que cumplir estas pautas, que la Definition of Done resume:

1. **Teclado:** navegación completa sin mouse ni gestos táctiles.
2. **Foco visible:** indicador siempre visible (`focus-visible`).
3. **Uso del color:** ningún estado (toma realizada, omitida, pospuesta o pendiente) se comunica solo con color; siempre lleva ícono y texto accesible.
4. **Contraste:** mínimo 4.5:1 en texto normal y 3:1 en bordes de componentes y controles.
5. **Redimensionamiento:** interfaz funcional con el texto al 200%.
6. **Tamaño del objetivo:** controles interactivos de al menos 24×24 px.
7. **Lectores de pantalla:** nombre, rol y estado correctos (ARIA solo cuando el HTML nativo no alcanza; `aria-live` para anuncios) y formularios con `<label>` asociado a cada campo y errores comprensibles.

Los tests con axe no certifican cumplimiento completo: hace falta revisión manual.

### Verificación final (Definition of Done)

Antes de entregar, verificá la Definition of Done del equipo, que vive en [`CONTRIBUTING.md`](../CONTRIBUTING.md#definition-of-done) (la plantilla de PR tiene su checklist copiada y se actualiza en el mismo PR). Los checks de la CI se corren como dice [`README.md`](../README.md#desarrollo-y-checks).

## Requisitos del producto

Marco normativo: Ley 25.326 (protección de datos personales) y Ley 26.529 (derechos del paciente). Estado verificado contra el código al 20/10/2026.

| Requisito | Estado | Dónde / cuándo |
|---|---|---|
| Consentimiento informado explícito antes de crear la cuenta, con versión y fecha, consultable y revocable | Implementado | HU03 (Sprint 1). `consent_records` es un registro de solo agregado. |
| Escribir datos de salud exige consentimiento vigente de la versión actual | Implementado | `ConsentedUser` en `backend/app/api/deps.py` (403 `consent_required`). |
| Contraseñas protegidas | Implementado | Hash bcrypt; hasta 72 bytes. |
| Sesión segura: access token corto en memoria, refresh token en cookie httpOnly con rotación y detección de reutilización | Implementado | HU02. Ver [`arquitectura.md`](arquitectura.md#sesión). |
| Límite de intentos en login, registro y renovación | Implementado | En memoria, por proceso. |
| Cifrado en tránsito | Parcial | Fuera de `development` el backend exige cookie `Secure`; el TLS depende del despliegue, que todavía no existe. |
| Cifrado de datos sensibles en reposo | Pendiente | Sin tarea asignada. |
| Control de acceso granular y revocable para cuidadores | Implementado | Sprint 3, en `app/services/caregiver_service.py`: invitación por correo con aceptación desde la cuenta invitada y cancelación (HU21), permisos por categoría (HU22), alertas de tomas sin registrar (HU24) y revocación con fecha y auditoría (HU23). |
| Generación automática de tomas a partir de los horarios | Implementado | HU08 (Sprint 2). `app/services/dose_service.py`, en la zona horaria de cada cuenta. |
| Recordatorios y alertas con tareas en segundo plano (p. ej. APScheduler) | Parcial | HU11 (Sprint 2): recordatorios de tomas por Web Push y correo, con APScheduler en `app/tasks/scheduler.py`. Las tomas pospuestas (HU13) se recuerdan a la nueva hora. Alertas al cuidador por tomas sin registrar (HU24) y alertas de stock bajo (HU20) en el mismo scheduler. |
| Registro de toma realizada, pospuesta u omitida sin interpretación clínica | Implementado | Realizada: HU12, `POST /doses/{id}/taken`. Omitida con motivo opcional: HU14, `POST /doses/{id}/skipped`. Pospuesta: HU13, `POST /doses/{id}/postpone`. |
| Resúmenes compartibles sin PDF en el servidor | Parcial | HU25 (Sprint 4): elegir qué incluir y ver la vista previa (`POST /summaries/preview`). HU26 (Sprint 4): generar y consultar versiones inmutables en JSON (`POST /summaries`, `GET /summaries`, `GET /summaries/{id}`). Los enlaces y accesos son HU27–HU29; hoy no se genera ningún PDF. |
| Enlaces temporales inmutables con vencimiento de hasta 72 horas | Pendiente | HU27 (Sprint 4). |
| Revocación explícita del enlace compartido | Implementado en rama | HU28 (Sprint 4): `POST /summary-share-links/{id}/revoke` marca `revoked_at` sin borrar el enlace ni sus accesos; un enlace revocado no se abre. Ver `docs/hu28-revocar-resumen.md`. |
| Registro de accesos al resumen, no modificable por el usuario | Implementado en rama | HU29 (Sprint 4): fecha, hora y nombre declarado de cada lectura; consulta de solo lectura en `GET /summaries/{id}/share-links`. Ver `docs/hu29-consultar-accesos.md`. |
| Auditoría de inicios de sesión y acciones relevantes (prometida en el aviso de privacidad) | Implementado | Trabajo técnico sin HU: `audit_events` y `GET /auth/me/activity`. En el frontend, «Actividad de tu cuenta» en Privacidad (`features/privacy/AccountActivitySection.tsx`). |
| Exportar mis datos | Pendiente | HU30 (Sprint 4). |
| Eliminar cuenta y datos | Implementado | HU31 (Sprint 4, PR #52): hard delete, auditoría identificable incluida, confirmación y contraseña, sin consentimiento vigente requerido. Ver `docs/hu31-eliminar-mis-datos.md`. |
