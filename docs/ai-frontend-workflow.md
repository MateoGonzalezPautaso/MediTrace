# Trabajar el frontend con Codex

## Uso en la app de escritorio

Abrir la raíz de MediTrace como proyecto. Las instrucciones permanentes están en `AGENTS.md` y `frontend/AGENTS.md`; la skill está en `.agents/skills/meditrace-frontend/`. Si la lista de skills no se actualiza en una sesión abierta, iniciar una nueva sesión del proyecto. También se puede pedir explícitamente que lea su `SKILL.md`.

Guardar la imagen de cada pantalla en `docs/wireframes/` o cualquier path accesible del repo. La primera referencia ya está en `docs/wireframes/login-desktop.jpeg`.

## Prompt para una pantalla

```text
Usá $meditrace-frontend para implementar la pantalla de [nombre] en [ruta].
El diseño está en [path de imagen].
Inspeccioná primero el repo y explicá problemas concretos de UX y soluciones antes de editar.
Implementá escritorio y celular, preservando lógica y servicios actuales.
Avisá cambios globales; consultá cambios importantes de flujo o contenido.
No modifiques el backend. Validá con los checks y en navegador, entregá capturas y pendientes.
```

## Primera pantalla: login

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

Desde la raíz del repo, con Python 3 y dependencias del frontend instaladas:

```bash
python .agents/skills/meditrace-frontend/scripts/check_frontend.py
python .agents/skills/meditrace-frontend/scripts/contrast.py '#ffffff' '#1d4ed8'
```

El primer comando devuelve un resumen de tipos, lint, tests y build. El segundo calcula contraste de colores opacos; no sustituye una revisión del resultado renderizado.

Para levantar solo frontend: ejecutar `npm run dev` desde frontend. Para datos reales locales, configurar `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o `.env.local` ignorado por Git y usar los servicios locales existentes. No guardar credenciales ni datos de salud reales en capturas.

## Alcance de estas herramientas

Las instrucciones orientan decisiones, pero no garantizan calidad por sí solas: requieren inspección del código y del resultado visual. El setup inicial no incorpora navegador automatizado al proyecto ni modifica las pantallas. La nueva identidad se calibrará al implementar la primera pantalla y quedará registrada en `docs/ui-decisions.md`.

## Validación inicial del paquete

En el snapshot suministrado: typecheck, lint, 15 archivos de tests (176 pruebas) y build pasan con Node 24.19.0. Se ejecutó además el nuevo wrapper de checks sobre el repo y un fixture con fallo para verificar que devuelve error y continúa recogiendo resultados; se comprobaron valores conocidos y entradas inválidas del calculador de contraste. La skill pasó su validación estructural y una prueba de uso en modo lectura con la imagen de login.

Esa prueba identificó las faltas de logo y recuperación, la redirección de privacidad sin sesión, las anotaciones del prototipo y la necesidad de conservar estados actuales. No se implementó ni realizó QA visual de una nueva pantalla en esta preparación. Estas comprobaciones no sustituyen las verificaciones de cada implementación posterior.
