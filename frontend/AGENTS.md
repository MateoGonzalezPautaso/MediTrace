# Frontend de MediTrace

Aplicar el `AGENTS.md` raíz y leer `../docs/ai-development-rules.md`. Para implementar wireframes o mejorar pantallas, responsive, accesibilidad o animaciones, activar la skill `../.agents/skills/meditrace-frontend/SKILL.md`. Los prompts de ejemplo para tareas de UI están en `../docs/ai-frontend-workflow.md`.

## Alcance autorizado

Aplica a las tareas de UI: pantallas, estilos, responsive, accesibilidad y animaciones.

- Implementar una pantalla por vez. Si hay wireframe en `docs/wireframes/`, usarlo como referencia; si no, acordar el diseño antes de implementar.
- No modificar `backend/`, migraciones, base de datos, contratos de API ni configuración compartida de infraestructura para resolver necesidades visuales. Se permite leerlos para entender integraciones y ejecutar servicios locales existentes.
- Documentar las integraciones faltantes con evidencia y su impacto. No simular éxito, permisos o persistencia en producción.

## Criterio y autonomía

- Antes de editar, explicar los problemas de UX concretos y proponer soluciones. Corregir sin pedir aprobación ajustes menores de accesibilidad, responsive, feedback y composición dentro del objetivo solicitado.
- Consultar antes de cambiar navegación, flujos, comportamiento de negocio o contenido importante. Continuar las partes independientes mientras se espera la respuesta.
- Antes de editar tokens, componentes o layouts compartidos, avisar que el cambio es global y enumerar las pantallas afectadas. El usuario ya autorizó estos cambios visuales; el aviso no requiere una nueva aprobación, salvo que alteren un flujo o contenido importante.
- Mantener logo, sesiones, privacidad, consentimiento y permisos. No retirar información importante para obtener una composición más limpia.

## Arquitectura existente

- React + TypeScript estricto + Vite; rutas en `src/App.tsx`, bootstrap en `src/main.tsx`.
- Organizar páginas y componentes de dominio en `src/features/`, UI compartida en `src/components/ui/`, layouts en `src/components/layout/`. Las carpetas con solo `.gitkeep` (`components/accessibility`) son placeholders de historias pendientes. «Stock y reposición» (HU18–HU20) vive en `features/stock/`. El registro de tomas (HU12–HU14) vive en `features/agenda/`; su consulta por período (HU15), en `features/doses/`.
- `src/context/` contiene la sesión: `AuthProvider` expone el estado (`restoring`, `authenticated`, `unauthenticated`) mediante `useAuth()`, y `sessionController.ts` maneja fuera de React la restauración, la renovación programada, los reintentos ante fallas transitorias y el login/logout.
- Usar `src/hooks/` para lógica reusable, `src/services/` para HTTP (Axios, con el cliente de `services/api.ts`), `src/types/` para contratos y `src/utils/` para utilidades. No añadir peticiones directas en JSX. No refactorizar todo el proyecto por una pantalla.
- Interpretar los errores de la API con `src/services/errors.ts` (`extractErrorMessage`, `extractValidationIssues`, `isConsentRequiredError`). No volver a escribir ese parseo en hooks o componentes. Ante `consent_required`, mostrar `ConsentRequiredLink` dentro del `Alert`.
- Reutilizar `Button`, `TextField`, `TimeField`, `Alert`, `ConsentCheckbox`, `cn`, hooks y servicios existentes. Ampliarlos de forma compatible cuando sea necesario.
- Tipos explícitos para props y respuestas de la API. No usar `any`, assertions para ocultar errores, reglas ESLint deshabilitadas ni tests eliminados para obtener checks verdes.

## Estilos e interacción

- Tailwind 4 usa `@import "tailwindcss"` y `@theme` en `src/index.css`. No introducir configuración de Tailwind 3 ni una segunda estrategia de estilos.
- Centralizar tokens semánticos y usarlos en componentes. Los componentes actuales todavía tienen muchos colores `blue-*` y `slate-*`; cambiar solo dos tokens no los actualiza.
- Conservar el logo real. Si no está disponible, señalarlo; no extraer uno de baja resolución del wireframe ni inventar otro.
- Lucide está instalado. De Radix solo están instalados Label y Slot; comprobar `package.json` antes de usar otros primitives. Justificar dependencia nueva y actualizar el lockfile con el gestor existente.
- Usar HTML nativo para controles simples y primitives accesibles para interacciones complejas. Radix no sustituye la verificación de etiquetas, foco y teclado.
- Mantener inputs controlados, etiquetas, errores asociados, autocompletado y feedback. No bloquear pegado ni gestores de contraseñas.
- Los formularios deshabilitan sus controles mientras envían. Si el servidor rechaza el envío, el foco va al primer campo que señala el 422. Si no señala ninguno, va al aviso de error: usar `useFocusOnFailure` con el `focusRef` de `Alert`. Los pasos que se abren y cierran (confirmaciones, ediciones en línea) se cancelan también con Escape y devuelven el foco al botón que los abrió.
- Preferir CSS y animaciones de opacity/transform; respetar `prefers-reduced-motion`. Nunca retrasar guardar, iniciar sesión o leer datos por una animación.

## Integraciones que se deben preservar

- `AuthProvider`, `sessionController`, `ProtectedRoute`, `HomeRoute`, `RegistrationRoute`, consentimiento y permisos.
- Access token solo en memoria (`services/accessTokenStore.ts`) y refresh token en cookie httpOnly (`withCredentials`). El manejo del token está centralizado en los interceptores de `services/api.ts`: el de request adjunta el `Authorization` (renovando antes si hace falta) y el de response renueva y reintenta una vez ante un 401. Los servicios no adjuntan tokens a mano. La renovación corre bajo un candado entre pestañas (`services/refreshLock.ts`). No mover tokens a localStorage/sessionStorage ni reemplazar auth por un booleano.
- No cambiar el backend ni prometer endpoints inexistentes. Los mocks son exclusivos de tests o sesiones de navegador claramente identificadas.
- `MainLayout` conserva saltar al contenido, `contenido-principal`, título de documento y anuncio de navegación; las rutas privadas se encuadran en `AgendaShell` (navegación, privacidad y cierre de sesión) y `/`, `/login` y `/registro` traen su propio layout. Al cambiarlo, evitar layouts duplicados, dos `main` o headers heredados sobre el nuevo diseño.

## Comandos y validación

Desde `frontend/`: `npm ci`, `npm run dev`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (los mismos checks que la CI).
Vite escucha en 5173. Para conectar con el backend local, usar `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o configuración local no versionada. La configuración actual no tiene proxy Vite.
Node: `frontend/Dockerfile` fija 22.22.2; algunos paquetes requieren 22.22.2 o superior, no basta con cualquier Node 22.

Antes de entregar, ejecutar los checks y revisar en navegador escritorio, celular, teclado, zoom, errores y movimiento reducido. Ampliar tests solo para comportamiento nuevo o riesgos reales. Cambiar textos puede requerir actualizar queries sin debilitar las assertions de comportamiento.

## Entrega

- Revisar WCAG 2.2 AA con controles automáticos y revisión manual; no afirmar cumplimiento completo a partir de axe.
- Informar cambios realizados, comprobaciones con resultados, capturas autorizadas de escritorio y celular, y pendientes. Distinguir verificación real de inferencias y bloqueos.
