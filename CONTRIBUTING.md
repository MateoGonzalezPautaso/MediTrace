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

**No se reescribe el historial** de ramas compartidas: nada de `git push --force` sobre `main` ni sobre ramas en revisión. Para corregir, se agrega un commit nuevo.

## Identidad en Git

Cada integrante configura su nombre y correo una vez, y usa siempre los mismos (el correo, el de su cuenta de GitHub), para que los commits se le atribuyan bien:

```bash
git config --global user.name "Nombre Apellido"
git config --global user.email "tu-correo@ejemplo.com"
```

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

## Pull requests

- Destino: `main`. Completá la plantilla (`.github/pull_request_template.md`): HU, descripción, criterios de aceptación y checklist de la Definition of Done.
- **Si cambiaste modelos de la base**, avisalo en el PR: todavía no hay migraciones y hay que recrear la base de desarrollo (`docker compose down -v`).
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
