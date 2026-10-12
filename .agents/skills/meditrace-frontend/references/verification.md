# Verificación y entrega

## Checks del frontend

Desde la raíz, ejecutar:

```bash
python .agents/skills/meditrace-frontend/scripts/check_frontend.py
```

El script ejecuta secuencialmente typecheck, lint, test y build desde frontend, continúa para recoger todos los resultados y termina con error si alguno falla. No instala paquetes ni modifica backend. Admite `--repo PATH`, `--timeout SEGUNDOS` y `--report PATH` para guardar resultados JSON de comandos, no auditoría visual.

Si falta Node/npm o node_modules, preparar el entorno con la versión compatible del lockfile y `npm ci`. No cambiar dependencias por un fallo de red. Los resultados preexistentes no justifican empeorar o saltar checks.

También se pueden usar los comandos individuales:

```bash
cd frontend
npm run typecheck
npm run lint
npm run test
npm run build
```

Para cambios de comportamiento, añadir pruebas en `frontend/tests/` con Vitest y Testing Library: interacción observable, payload, errores y teclado. No añadir snapshots masivos ni tests de clases CSS que solo repitan la implementación. No retirar assertions sobre tokens, permisos o sesiones para facilitar un rediseño.

El suite `tests/accessibility.test.tsx` usa jest-axe. Eso detecta parte de los problemas semánticos; jsdom no prueba layout, contraste real, zoom ni toda la experiencia de un lector de pantalla.

## Revisión en navegador

<<<<<<< HEAD
Usar la herramienta de navegador disponible en tu entorno (la del agente, un navegador automatizado o uno manual). No asumir que Playwright está instalado: no figura en `frontend/package.json`. Si no se dispone de navegador, reportar el bloqueo y dejar una revisión manual concreta; no fabricar capturas ni declarar QA completado.
=======
Usar la herramienta de navegador realmente disponible en Codex. No asumir que Playwright está instalado: no existe en package.json inicial. Si no se dispone de navegador, reportar el bloqueo y dejar una revisión manual concreta; no fabricar capturas ni declarar QA completado.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)

1. Levantar la app y abrir la ruta solicitada. Confirmar carga y ausencia de errores relevantes en consola. Verificar servicios/API con configuración local existente.
2. Comparar a resolución del wireframe; después comprobar 1440x900, 768x1024, 390x844 y reflow a 320 CSS px. Los tamaños son muestras, no breakpoints obligatorios.
3. Recorrer estados aplicables: carga/restauración, formulario vacío, validación, rechazo, red, éxito, vacío y sesión/permisos. Para provocar fallos usar mocks de test/navegador con datos sintéticos, sin alterar servicios de producción. Declarar cuándo una captura usa mocks.
4. Completar la tarea con Tab/Shift+Tab/Enter/Escape según el control. Verificar foco, orden de lectura, abrir/cerrar paneles, retorno de foco y navegación.
5. Revisar zoom/texto 200%, texto largo, viewport móvil/teclado virtual, ausencia de recortes y scroll horizontal general.
6. Activar movimiento reducido y confirmar contenido visible y acciones operables sin esperar animaciones. Medir contraste de pares finales; revisar bordes/foco además del texto.
7. Si cambian tokens/layout/componentes compartidos, visitar todos sus consumidores identificados, al menos los estados de auth, registro, privacidad y rutas protegidas afectados.
8. Guardar capturas de escritorio y celular con datos sintéticos; registrar dimensiones, ruta, estado y si hubo mocks. Mantener artefactos fuera de Git salvo solicitud de versionarlos.

No declarar pruebas en dispositivos físicos, lector de pantalla o navegadores que no se hayan usado. Los errores de red esperados en pruebas no deben confundirse con errores de implementación.

## Reporte final

Entregar una explicación breve con:

- Pantalla implementada, decisiones principales y diferencias respecto al wireframe.
- Cambios globales y pantallas revisadas.
- Resultados exactos de comandos y QA manual, con capturas.
- Integraciones faltantes: acción, evidencia en archivo/endpoint, efecto visible y siguiente trabajo necesario. No implementar backend.
- Limitaciones reales (logo faltante, navegador no disponible, mocks, fallos previos), sin presentar el resultado parcial como terminado.

Revisar `git diff` y `git status`; separar cambios propios de los previos del usuario. No incluir logs, builds, secretos ni dependencias. Actualizar `docs/ui-decisions.md` solo con decisiones efectivamente adoptadas.
