# MediTrace: instrucciones para agentes

Este archivo tiene las reglas que valen para todo el repo. Inspeccionar el código actual antes de asumir que estas instrucciones describen la última versión.

## Qué leer según la tarea

- **Siempre:** este archivo y [`docs/ai-development-rules.md`](docs/ai-development-rules.md) (stack, accesibilidad y requisitos del producto).
- **Backend:** [`backend/AGENTS.md`](backend/AGENTS.md).
- **Frontend:** [`frontend/AGENTS.md`](frontend/AGENTS.md), que define el alcance autorizado y el criterio de las tareas de UI. Para implementar wireframes o mejorar pantallas, responsive, accesibilidad o animaciones, activar además la skill [`.agents/skills/meditrace-frontend/`](.agents/skills/meditrace-frontend/SKILL.md).
- **Ramas, commits, PR y Definition of Done:** [`CONTRIBUTING.md`](CONTRIBUTING.md).

Cada regla vive en un solo archivo. Si dos archivos se contradicen, avisar en vez de elegir uno.

## Producto

- MediTrace organiza tratamientos indicados por profesionales: no diagnosticar, no sugerir ni modificar dosis, no inferir causalidad ni convertir estados operativos en juicios clínicos.
- Una toma no registrada nunca se marca automáticamente como «omitida»: la omisión la registra la persona (HU14). Los estados que calcule el sistema son operativos («sin registrar», «pendiente»), sin interpretación médica.

## Idiomas

- Código, identificadores, modelos y comentarios nuevos en inglés.
- Textos de UI, mensajes de la API y explicaciones al usuario en español rioplatense claro.

## Datos y privacidad

- Usar únicamente datos sintéticos en pruebas, mocks, capturas y ejemplos. No usar ni simular datos reales de personas.
- No registrar contraseñas, tokens ni datos personales en logs, artefactos o respuestas de error.

## Git

- Leer el estado de Git antes de editar y preservar los cambios del usuario.
- Seguir las convenciones de ramas y commits de [`CONTRIBUTING.md`](CONTRIBUTING.md).
- No publicar, hacer push ni desplegar salvo autorización explícita.
