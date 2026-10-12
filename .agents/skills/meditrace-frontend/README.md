# Skill `meditrace-frontend`

Instrucciones versionadas para que un agente de código trabaje el frontend de MediTrace con el mismo criterio que el equipo: implementar o revisar una pantalla, cuidar responsive, accesibilidad (WCAG 2.2 AA) y movimiento, y validar el resultado sin tocar el backend.

## Qué contiene

| Archivo | Para qué sirve |
| --- | --- |
| `SKILL.md` | El procedimiento: inspeccionar, proponer, implementar, verificar y entregar. Incluye la tabla de qué se decide solo y qué se consulta. |
| `references/repository-map.md` | Mapa del frontend actual: rutas, sesión, errores de la API, componentes, assets y arranque. |
| `references/design-and-ux.md` | Criterios de composición, responsive, estados y movimiento. |
| `references/verification.md` | Checks, revisión en navegador y contenido del reporte final. |
| `scripts/check_frontend.py` | Corre `typecheck`, `lint`, `test` y `build` del frontend y resume el resultado. |
| `scripts/contrast.py` | Calcula el contraste WCAG entre dos colores opacos. |
| `agents/openai.yaml` | Metadatos para la interfaz de Codex (nombre y prompt sugerido). |

La skill complementa a [`AGENTS.md`](../../../AGENTS.md), [`frontend/AGENTS.md`](../../../frontend/AGENTS.md) y [`docs/ai-development-rules.md`](../../../docs/ai-development-rules.md); no los reemplaza.

## Cómo invocarla

- **Codex:** detecta las skills de `.agents/skills/`. Invocala con `$meditrace-frontend` en el prompt. Si abriste la sesión antes de que existiera la skill, empezá una sesión nueva del proyecto.
- **Otros agentes:** pedile que lea `.agents/skills/meditrace-frontend/SKILL.md` y que siga sus referencias. Por ejemplo: «Leé `.agents/skills/meditrace-frontend/SKILL.md` y seguilo para revisar `/medicamentos`».

Hay ejemplos de prompts en [`docs/ai-frontend-workflow.md`](../../../docs/ai-frontend-workflow.md).

## Scripts

Desde la raíz del repo, con Python 3 y las dependencias del frontend instaladas (`npm ci` en `frontend/`):

```bash
python .agents/skills/meditrace-frontend/scripts/check_frontend.py
python .agents/skills/meditrace-frontend/scripts/contrast.py "#7b8b91" "#ffffff"
```

- `check_frontend.py` corre los mismos checks del frontend que la CI y termina con error si alguno falla. No instala paquetes. Acepta `--repo PATH`, `--timeout SEGUNDOS` y `--report PATH` (resumen en JSON).
- `contrast.py` informa la relación de contraste y si alcanza 4,5:1 (texto) y 3:1 (texto grande y controles). Solo sirve para colores opacos: con transparencias, imágenes o gradientes, medí el resultado en el navegador.

## Cómo se modifica

La skill es parte del código del repo, así que los cambios siguen el mismo camino: rama, PR con la plantilla y revisión de otro integrante (ver [`CONTRIBUTING.md`](../../../CONTRIBUTING.md)). Cuando cambie el frontend (rutas, componentes compartidos, manejo de sesión o de errores), actualizá `references/repository-map.md` en el mismo PR.
