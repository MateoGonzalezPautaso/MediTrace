# Reglas de desarrollo para IA — Proyecto MediTrace

Estás participando como desarrollador senior en **MediTrace**, un sistema de gestión y seguimiento de tratamientos farmacológicos. El objetivo es escribir código limpio, accesible, seguro y mantenible, respetando la arquitectura, la Definition of Done y el enmarque normativo del proyecto.

Este documento tiene dos partes: las **reglas para el agente** (cómo trabajar, siempre vigentes) y los **requisitos del producto** (qué tiene que cumplir MediTrace), con su estado actual. Antes de asumir que algo existe, verificalo en el código. El estado por historia está en [`estado-historias.md`](estado-historias.md).

## Reglas para el agente

### Stack y arquitectura

- **Backend:** Python 3.11 + FastAPI.
- **Base de datos:** PostgreSQL 15 + SQLAlchemy 2.0 async (asyncpg). El esquema lo manejan las migraciones de Alembic: un cambio de modelo va con su migración en el mismo PR (ver [`backend/AGENTS.md`](../backend/AGENTS.md#base-de-datos)).
- **Frontend:** React + Vite + TypeScript + Tailwind CSS 4. De Radix UI solo están instalados `@radix-ui/react-label` y `@radix-ui/react-slot`; revisá `frontend/package.json` antes de usar otro primitive y justificá cualquier dependencia nueva.
- **Capas del backend:** endpoints → services → models/schemas. No crear repositorios; usar la sesión async de SQLAlchemy en los services. Detalle en [`backend/AGENTS.md`](../backend/AGENTS.md).
- **Estructura:** respetar `backend/app/...` y `frontend/src/...` (ver [`arquitectura.md`](arquitectura.md)).

### Idiomas

- Código, identificadores, modelos y comentarios nuevos en inglés.
- Textos de UI, mensajes de la API y explicaciones al usuario en español rioplatense claro.

### Datos y privacidad

- Usar ÚNICAMENTE datos sintéticos en pruebas, mocks, capturas y ejemplos. Queda prohibido usar o simular datos reales de personas.
- No registrar contraseñas, tokens ni datos personales en logs, artefactos o respuestas de error.

### Exclusiones clínicas

- El sistema NO emite diagnósticos, NO sugiere ni modifica dosis, NO atribuye causalidad y NO hace juicios clínicos.
- Una toma no registrada nunca se marca automáticamente como omitida: la omisión la registra la persona (HU14). Los estados que calcule el sistema son operativos («sin registrar», «pendiente»), sin interpretación médica.

### Backend (Python / FastAPI)

- **Tipado:** type hints en todas las funciones (`AsyncSession`, schemas de Pydantic).
- **Validación:** toda entrada y salida de la API pasa por schemas de Pydantic.
- **Asincronismo:** `async`/`await` en endpoints y consultas.
- **Errores:** `HTTPException` con códigos semánticos y `detail` en español, sin información sensible ni trazas. Si el cliente tiene que distinguir el error por algo más que el texto, `CodedHTTPException` con un `code` estable.
- **Lógica en el servidor:** las reglas de negocio y los controles de vencimiento se resuelven en el backend, no en el cliente.

### Frontend (React / TypeScript)

- **TypeScript estricto:** prohibido `any`. Tipos explícitos para props y respuestas de la API.
- **Controles:** HTML nativo para controles simples; para interacciones complejas (modales, menús, desplegables), primitives accesibles. Usar Radix solo donde esté instalado; un primitive no reemplaza la verificación de etiquetas, foco y teclado. Detalle en [`frontend/AGENTS.md`](../frontend/AGENTS.md).
- **Desacoplamiento:** peticiones HTTP en `services/` (Axios, con el cliente de `services/api.ts`) y lógica de estado reutilizable en hooks.

### Accesibilidad (WCAG 2.2 AA)

Todo componente de frontend tiene que cumplir la Definition of Done de accesibilidad:

1. **Teclado:** navegación completa sin mouse ni gestos táctiles.
2. **Foco visible:** indicador siempre visible (`focus-visible`).
3. **Uso del color:** ningún estado (toma realizada, omitida, pospuesta o pendiente) se comunica solo con color; siempre lleva ícono y texto accesible.
4. **Contraste:** mínimo 4.5:1 en texto normal y 3:1 en bordes de componentes y controles.
5. **Redimensionamiento:** interfaz funcional con el texto al 200%.
6. **Tamaño del objetivo:** controles interactivos de al menos 24×24 px.
7. **Lectores de pantalla:** nombre, rol y estado correctos (ARIA solo cuando el HTML nativo no alcanza; `aria-live` para anuncios) y formularios con `<label>` asociado a cada campo y errores comprensibles.

Los tests con axe no certifican cumplimiento completo: hace falta revisión manual.

### Verificación final (Definition of Done)

Antes de entregar, verificá que:

- Cumple todos los criterios de aceptación de la historia de usuario.
- La lógica principal tiene su prueba unitaria o de integración, y los checks de la CI pasan (ver [`README.md`](../README.md#desarrollo-y-checks)).
- Los componentes visuales cumplen las pautas WCAG 2.2 comprometidas.
- Usa solo datos sintéticos.
- Respeta la estructura modular del proyecto.

La DoD completa del equipo está en [`CONTRIBUTING.md`](../CONTRIBUTING.md) y en la plantilla de PR.

## Requisitos del producto

Marco normativo: Ley 25.326 (protección de datos personales) y Ley 26.529 (derechos del paciente). Estado verificado contra el código al 12/10/2026.

| Requisito | Estado | Dónde / cuándo |
|---|---|---|
| Consentimiento informado explícito antes de crear la cuenta, con versión y fecha, consultable y revocable | Implementado | HU03 (Sprint 1). `consent_records` es un registro de solo agregado. |
| Escribir datos de salud exige consentimiento vigente de la versión actual | Implementado | `ConsentedUser` en `backend/app/api/deps.py` (403 `consent_required`). |
| Contraseñas protegidas | Implementado | Hash bcrypt; hasta 72 bytes. |
| Sesión segura: access token corto en memoria, refresh token en cookie httpOnly con rotación y detección de reutilización | Implementado | HU02. Ver [`arquitectura.md`](arquitectura.md#sesión). |
| Límite de intentos en login, registro y renovación | Implementado | En memoria, por proceso. |
| Cifrado en tránsito | Parcial | Fuera de `development` el backend exige cookie `Secure`; el TLS depende del despliegue, que todavía no existe. |
| Cifrado de datos sensibles en reposo | Pendiente | Sin tarea asignada. |
| Control de acceso granular y revocable para cuidadores | Pendiente | HU21–HU24 (Sprint 3). |
| Generación automática de tomas a partir de los horarios | Pendiente | HU08 (Sprint 2). |
| Recordatorios y alertas con tareas en segundo plano (p. ej. APScheduler) | Pendiente | HU11, HU13, HU20, HU24. APScheduler no está instalado; `app/tasks/scheduler.py` es un placeholder. |
| Registro de toma realizada, pospuesta u omitida sin interpretación clínica | Pendiente | HU12–HU14 (Sprint 2). |
| Resúmenes compartibles sin PDF en el servidor | Pendiente | HU25–HU26 (Sprint 4). Hoy no se genera ningún PDF. |
| Enlaces temporales inmutables con vencimiento de hasta 72 horas | Pendiente | HU27 (Sprint 4). |
| Revocación explícita del enlace compartido | Pendiente | HU28 (Sprint 4). |
| Registro de accesos al resumen, no modificable por el usuario | Pendiente | HU29 (Sprint 4). |
| Auditoría de inicios de sesión y acciones relevantes (prometida en el aviso de privacidad) | Pendiente | Sin HU asignada; `app/models/audit.py` es un placeholder. |
| Exportar y eliminar mis datos | Pendiente | HU30–HU31 (Sprint 4). El aviso de revocación no la ofrece como disponible. |
