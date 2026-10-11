# Frontend de MediTrace

Aplicar el `AGENTS.md` raíz y leer `../docs/ai-development-rules.md`.

## Arquitectura existente

- React + TypeScript estricto + Vite; rutas en `src/App.tsx`, bootstrap en `src/main.tsx`.
- Organizar páginas y componentes de dominio en `src/features/`, UI compartida en `src/components/ui/`, layouts en `src/components/layout/`.
- Usar `src/hooks/` para lógica reusable, `src/services/` para HTTP, `src/types/` para contratos y `src/utils/` para utilidades. No añadir peticiones directas en JSX. No refactorizar todo el proyecto por una pantalla.
- Reutilizar `Button`, `TextField`, `Alert`, `ConsentCheckbox`, `cn`, hooks y servicios existentes. Ampliarlos de forma compatible cuando sea necesario.
- No usar `any`, assertions para ocultar errores, reglas ESLint deshabilitadas ni tests eliminados para obtener checks verdes.

## Estilos e interacción

- Tailwind 4 usa `@import "tailwindcss"` y `@theme` en `src/index.css`. No introducir configuración de Tailwind 3 ni una segunda estrategia de estilos.
- Centralizar tokens semánticos y usarlos en componentes. Los componentes actuales todavía tienen muchos colores `blue-*` y `slate-*`; cambiar solo dos tokens no los actualiza.
- Conservar el logo real. Si no está disponible, señalarlo; no extraer uno de baja resolución del wireframe ni inventar otro.
- Lucide está instalado. Radix instalado incluye Label y Slot; comprobar `package.json` antes de usar otros primitives. Justificar dependencia nueva y actualizar el lockfile con el gestor existente.
- Usar HTML nativo para controles simples y primitives accesibles para interacciones complejas. Radix no sustituye la verificación de etiquetas, foco y teclado.
- Mantener inputs controlados, etiquetas, errores asociados, autocompletado y feedback. No bloquear pegado ni gestores de contraseñas.
- Preferir CSS y animaciones de opacity/transform; respetar `prefers-reduced-motion`. Nunca retrasar guardar, iniciar sesión o leer datos por una animación.

## Integraciones que se deben preservar

- `AuthProvider`, `ProtectedRoute`, renovación de sesión, consentimiento y permisos.
- Access token en memoria, refresh cookie httpOnly, `withCredentials` y el interceptor de `services/api.ts`. No mover tokens a localStorage/sessionStorage ni reemplazar auth por un booleano.
- No cambiar el backend ni prometer endpoints inexistentes. Los mocks son exclusivos de tests o sesiones de navegador claramente identificadas.
- Al reemplazar `MainLayout`, conservar saltar al contenido, `contenido-principal`, título de documento, anuncio de navegación y accesos de privacidad. Evitar layouts duplicados, dos `main` o headers heredados sobre el nuevo diseño.

## Comandos y validación

Desde `frontend/`: `npm ci`, `npm run dev`, `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`.
Vite escucha en 5173. Para conectar con el backend local, usar `VITE_API_URL=http://localhost:8000/api/v1` en el proceso o configuración local no versionada. La configuración actual no tiene proxy Vite.
Leer el lockfile para requisitos de Node: algunos paquetes requieren Node 22.22.2+; no basta con cualquier Node 22.

Antes de entregar, ejecutar los checks y revisar en navegador escritorio, celular, teclado, zoom, errores y movimiento reducido. Ampliar tests solo para comportamiento nuevo o riesgos reales. Cambiar textos puede requerir actualizar queries sin debilitar las assertions de comportamiento.
