# Trabajar el frontend con un agente de IA

Guía para tareas de UI con cualquier agente de código (Codex u otro). Las tareas de backend siguen [`backend/AGENTS.md`](../backend/AGENTS.md).

## Preparación

Abrí la raíz de MediTrace como proyecto. Las instrucciones permanentes están en [`AGENTS.md`](../AGENTS.md) y [`frontend/AGENTS.md`](../frontend/AGENTS.md); la mayoría de los agentes las leen solos y, si no, pedile explícitamente que las lea. La skill está versionada en `.agents/skills/meditrace-frontend/` (su [`README.md`](../.agents/skills/meditrace-frontend/README.md) explica qué contiene y cómo invocarla). Si la lista de skills no se actualiza en una sesión abierta, iniciá una nueva sesión del proyecto o pedile que lea su `SKILL.md`.

Si la pantalla tiene wireframe, guardalo en `docs/wireframes/` (hoy están `login-desktop.jpeg`, `register-desktop.png`, `agenda-diaria-desktop.png`, `Tratamientos y detalle.png`, `Configuración, recordatorios y privacidad.png` y la lámina de logos `Meditrace-logos.png`). Si no hay wireframe, acordá el diseño antes de implementar.

Los ejemplos de prompt usan `$meditrace-frontend`, la sintaxis de Codex para invocar la skill; con otro agente, nombrá la skill o pedile que lea su `SKILL.md`.

## Prompt para una pantalla

```text
Usá $meditrace-frontend para implementar la pantalla de [nombre] en [ruta].
El diseño está en [path de imagen] (o: no hay wireframe; proponé uno antes de editar).
Inspeccioná primero el repo y explicá problemas concretos de UX y soluciones antes de editar.
Implementá escritorio y celular, preservando lógica y servicios actuales.
Avisá cambios globales; consultá cambios importantes de flujo o contenido.
No modifiques el backend. Validá con los checks y en navegador, entregá capturas y pendientes.
```

## Ejemplo usado para login (ya implementado)

Se conserva como referencia de un prompt con restricciones concretas; el resultado está registrado en `ui-decisions.md`.

```text
Usá $meditrace-frontend con docs/wireframes/login-desktop.jpeg para renovar /login.
Preservá validación, mostrar contraseña, restauración de sesión, errores, sesión iniciada y logout.
Revisá cómo separar el layout de acceso del layout autenticado sin perder accesibilidad.
El logo debe ser el asset real; si falta, señalalo y avanzá con las partes independientes.
Identificá acciones del diseño sin integración y proponé una solución honesta antes de implementarlas.
```

## Revisar una implementación existente

```text
Usá $meditrace-frontend para revisar [ruta] contra [imagen].
Detectá problemas de jerarquía, responsive, contraste, foco, estados y movimiento.
Explicá cada problema con evidencia y propuesta; corregí lo que esté dentro del alcance autorizado.
No modifiques backend ni debilites los tests. Registrá decisiones adoptadas y verificaciones reales.
```

## Herramientas locales

Desde la raíz del repo, con Python 3 y las dependencias del frontend instaladas (`npm ci` en `frontend/`):

```bash
python .agents/skills/meditrace-frontend/scripts/check_frontend.py
python .agents/skills/meditrace-frontend/scripts/contrast.py '#ffffff' '#1d4ed8'
```

El primero resume tipos, lint, tests y build. El segundo calcula el contraste de colores opacos; no reemplaza revisar el resultado renderizado.

También podés correr los mismos checks que la CI desde `frontend/`: `npm run typecheck`, `npm run lint`, `npm test` y `npm run build` (ver [`README.md`](../README.md#desarrollo-y-checks)).

Para levantar solo el frontend: `npm run dev` desde `frontend/`. Para usar el backend local, configurá `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o en `frontend/.env.local` (Git lo ignora). No guardes credenciales ni datos de salud reales en capturas.

## Alcance de estas herramientas

Las instrucciones orientan decisiones, pero no garantizan calidad por sí solas: hace falta inspeccionar el código y el resultado visual. El proyecto no incluye un navegador automatizado. Las decisiones visuales adoptadas se registran en [`ui-decisions.md`](ui-decisions.md).
