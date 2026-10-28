# Cómo contribuir a MediTrace

Guía del Grupo 05 para trabajar en el repositorio. Para levantar el proyecto, ver el [README](README.md).

## Flujo

```mermaid
flowchart LR
    main["main"] --> branch["rama<br/>feature/HU10-agenda-diaria"]
    branch --> commits["commits<br/>Conventional Commits"]
    commits --> checks["checks locales<br/>(los de la CI)"]
    checks --> pr["PR a main<br/>con la plantilla"]
    pr --> review["CI verde +<br/>revisión de otro integrante"]
    review --> merge["merge a main"]
```

1. Actualizá `main` y creá una rama desde ahí.
2. Trabajá en commits chicos y con mensajes claros.
3. Corré los checks localmente.
4. Abrí un PR a `main` completando la plantilla.
5. Se mergea con la CI en verde y la aprobación de **otro** integrante (es parte de la Definition of Done).

## Ramas

| Tipo | Formato | Ejemplo |
|---|---|---|
| Historia de usuario | `feature/HUxx-descripcion` | `feature/HU10-agenda-diaria` |
| Corrección | `fix/descripcion` (con la HU si aplica) | `fix/HU06-separacion-horarios` |
| Documentación | `docs/descripcion` | `docs/modelo-de-datos` |

Descripción en minúsculas, con guiones y sin tildes ni espacios. Una rama por historia o arreglo.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/) en español, con el verbo en infinitivo y con tildes:

```text
<tipo>: <descripción en infinitivo> (HUxx)
```

| Tipo | Uso |
|---|---|
| `feat` | Funcionalidad nueva |
| `fix` | Corrección de un error |
| `test` | Tests nuevos o corregidos |
| `docs` | Solo documentación |
| `refactor` | Cambio de código sin cambiar comportamiento |
| `style` | Formato o estilos sin cambio de lógica |
| `chore` | Configuración, dependencias, CI |

Ejemplos:

```text
feat: agregar agenda diaria (HU10)
fix: validar la separación de horarios (HU06)
test: cubrir el borrado lógico de medicamentos (HU04)
docs: documentar el modelo de datos
chore: fijar la versión de Node del frontend
```

Opcionalmente se puede indicar el alcance: `fix(backend): …`, `fix(frontend): …`.

**PR de Dependabot:** llegan una vez por mes, agrupados por ecosistema, con mensaje `chore: bump …` en inglés (excepción a la convención). Pasan la misma CI y revisión. Las versiones mayores de TypeScript se actualizan a mano (ver `.github/dependabot.yml`).

**No se reescribe el historial** de ramas compartidas: nada de `git push --force` sobre `main` ni sobre ramas en revisión. Para corregir, se agrega un commit nuevo.

## Identidad en Git

Cada integrante configura su nombre y correo una vez, y usa siempre los mismos (el correo, el de su cuenta de GitHub), para que los commits se le atribuyan bien:

```bash
git config --global user.name "Nombre Apellido"
git config --global user.email "tu-correo@ejemplo.com"
```

El archivo [`.mailmap`](.mailmap) unifica las identidades con las que cada integrante ya commiteó (apodos, correos `noreply` de GitHub), para que `git shortlog -sne` y `git log` muestren a cada persona una sola vez. Si commiteás con una identidad nueva, agregala ahí con tu nombre y correo canónicos.

## Checks antes del PR

Los mismos que corre la CI (`.github/workflows/ci.yml`):

```bash
# backend/
ruff check .
pytest

# frontend/
npm run lint
npm run typecheck
npm test
npm run build
```

También se pueden correr con `docker compose exec backend …` y `docker compose exec frontend …`. Detalle en el [README](README.md#desarrollo-y-checks).

La CI además verifica que no se versionen `node_modules`, `dist`, `__pycache__` ni archivos `.env`, que `docker compose config` sea válido y que las imágenes se construyan.

## Uso de IA

Se pueden usar agentes de código para programar y documentar. Todo lo que genera un agente lo revisa una persona antes del commit, y el PR pasa por la misma revisión que cualquier otro.

### Qué archivo leer y cuál editar

Cada regla vive en un solo archivo. Si cambia una regla, se edita ese archivo y no se copia a otro.

| Archivo | Para quién | Qué tiene | Editalo cuando cambie… |
|---|---|---|---|
| [`AGENTS.md`](AGENTS.md) | Agentes | Índice y reglas de todo el repo: producto, idiomas, privacidad y Git | Una regla que vale para backend y frontend |
| [`backend/AGENTS.md`](backend/AGENTS.md) | Agentes | Capas, errores, base de datos, migraciones y tests del backend | La arquitectura o una convención del backend |
| [`frontend/AGENTS.md`](frontend/AGENTS.md) | Agentes | Alcance de las tareas de UI, arquitectura, estilos, sesión y comandos del frontend | La arquitectura o una convención del frontend |
| [`docs/ai-development-rules.md`](docs/ai-development-rules.md) | Agentes y equipo | Stack, accesibilidad y estado de los requisitos del producto | El stack, las pautas de accesibilidad o el estado de un requisito |
| [`.agents/skills/meditrace-frontend/`](.agents/skills/meditrace-frontend/README.md) | Agentes | La skill de frontend: procedimiento, referencias y scripts | El procedimiento de UI, o rutas, componentes compartidos, sesión o errores del frontend (`references/repository-map.md`) |
| [`docs/ai-frontend-workflow.md`](docs/ai-frontend-workflow.md) | Equipo | Cómo pedirle una tarea de UI a un agente, con prompts de ejemplo | La forma de trabajar el frontend con un agente |
| [`docs/ui-decisions.md`](docs/ui-decisions.md) | Agentes y equipo | Decisiones visuales adoptadas | Se adopta una decisión visual |

Los agentes que leen `AGENTS.md` (Codex, Cursor, Copilot, Gemini y otros) lo toman solos. A uno que no lo lea, pedile que empiece por ese archivo.

### Skill de frontend

- En Codex se invoca con `$meditrace-frontend`.
- A otro agente pedile que lea `.agents/skills/meditrace-frontend/SKILL.md`.

Sus scripts corren los checks del frontend y miden contrastes:

```bash
python .agents/skills/meditrace-frontend/scripts/check_frontend.py
python .agents/skills/meditrace-frontend/scripts/contrast.py "#7b8b91" "#ffffff"
```

La skill y los `AGENTS.md` se modifican como el código: rama, PR y revisión. Si cambiás rutas, componentes compartidos o el manejo de sesión o de errores del frontend, actualizá `references/repository-map.md` en el mismo PR.

No guardes copias de la skill fuera de `.agents/skills/`: un agente que encuentre una copia vieja puede seguir instrucciones desactualizadas.

## Pull requests

- Destino: `main`. Completá la plantilla (`.github/pull_request_template.md`): HU, descripción, criterios de aceptación y checklist de la Definition of Done.
- **Si cambiaste modelos de la base**, incluí la migración en el mismo PR. Se genera con `alembic revision --autogenerate -m "..."`, se revisa a mano y se nombra el archivo en la sección «Base de datos» de la plantilla. La CI falla si un modelo cambió sin su migración. Detalle en [`backend/AGENTS.md`](backend/AGENTS.md#base-de-datos).
- Si cambiaste un contrato de la API, actualizá [`docs/api.md`](docs/api.md); si cambiaste el estado de una historia, [`docs/estado-historias.md`](docs/estado-historias.md).
- Solo datos sintéticos en tests, capturas y ejemplos.

## Definition of Done

Una historia está terminada cuando:

- Cumple todos sus criterios de aceptación.
- Fue revisada por otro integrante del equipo.
- Los tests automatizados pasan.
- Cumple la accesibilidad comprometida (WCAG 2.2 AA): teclado y foco visible; no depende solo del color; contraste de 4.5:1 en texto y 3:1 en controles; usable con zoom al 200%; objetivos de al menos 24×24 px; formularios con etiquetas y errores comprensibles; nombre, rol y estado correctos para lectores de pantalla; axe sin errores críticos.
- Usa solo datos sintéticos.
- Está desplegada en el entorno de prueba y se puede demostrar al PO.

Todavía no hay entorno de prueba, así que el último punto está pendiente en todas las historias. El detalle está en [`docs/estado-historias.md`](docs/estado-historias.md).
