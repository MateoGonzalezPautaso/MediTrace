# Decisiones visuales de MediTrace

Registro breve para mantener consistencia entre pantallas. Actualizar solo tras adoptar e implementar una decisión.

## Acuerdos iniciales

- Conservar el logo real. El repositorio incluye la lámina `docs/wireframes/Meditrace-logos.png`; usar su variante correspondiente, sin reconstruir el isotipo.
- Implementar una pantalla por vez; cada imagen de escritorio necesita adaptación deliberada a celular.
- Priorizar claridad, legibilidad, accesibilidad y armonía. Usar movimiento discreto y funcional, con movimiento reducido.
- Explicar problemas y soluciones antes de editar; resolver ajustes menores y consultar cambios importantes de flujo/contenido.
- Avisar previamente cambios visuales globales y revisar consumidores afectados.
- Preservar lógica e integraciones. No modificar backend; documentar lo faltante.

## Decisiones implementadas

### Login — 11 de octubre de 2026

- **Composición:** `/login` ocupa el ancho disponible; desde 64rem usa panel de marca al 34,4% y formulario de hasta 39rem. En celular el orden es marca, formulario, límites del producto y privacidad. No se oculta información esencial. La referencia es `docs/wireframes/login-desktop.jpeg`.
- **Marca:** se muestra la variante sobre fondo oscuro de la lámina real, conservada en `frontend/src/assets/meditrace-brand.png`. Un `viewBox` selecciona esa región y `mix-blend-lighten` integra su fondo. La lámina pesa aproximadamente 1,08 MB; un asset independiente de mayor resolución permitiría optimizarla sin reinterpretar el logo.
- **Paleta semántica:** canvas `#f8f9f7`, surface `#ffffff`, ink/brand `#1b3e50`, muted `#52636b`, brand-hover `#102f40`, on-brand `#ffffff`, on-brand-muted `#d5e3e7`, accent `#b8e6e0`, focus `#256e6b`, control-border `#7b8b91`, danger `#943e38`, danger-surface `#fcf0ed`. Tokens centralizados en `frontend/src/index.css`.
- **Tipografía y medidas:** fuente de sistema existente, formulario de 1rem, ayudas de 0,875rem, título de 1,875rem; separación principal de 1,5rem. Inputs y botones principales de 48px; mostrar contraseña de 44px. Alturas flexibles, sin recorte de mensajes.
- **Movimiento:** transición de color de 150ms en botones; `prefers-reduced-motion` la desactiva. Sin animaciones decorativas ni espera artificial.
- **Alcance compartido:** `Button` y `TextField` incorporan `appearance="brand"`, optativo y usado en login. `PrivacyNotice` acepta un título contextual y conserva el anterior por defecto. Registro, privacidad, medicamentos, lista/alta/detalle de tratamientos y horarios mantienen su apariencia previa.
- **Layout y sesión:** `MainLayout` conserva título de documento, anuncio de navegación y salto a `contenido-principal`. Solo `/login` usa el encuadre propio; los límites clínicos quedan en su panel informativo. Con sesión, los destinos de navegación existentes se integran en el panel de confirmación, junto al cierre de sesión. No cambian servicios, tokens, cookies ni protección de rutas.
- **Errores:** campos inicialmente vacíos; el ejemplo rojo y las anotaciones del wireframe no son contenido inicial. Se conserva el error real y el foco al primer campo inválido; la región de anuncio permanece montada. El resumen de error queda antes del envío para facilitar el reintento.
- **Ajustes aprobados:** omitir recuperación de contraseña hasta contar con integración; usar «medicamentos y tratamientos» en lugar de «agenda y registros»; presentar el aviso público real mediante un desplegable nativo, con carga a demanda, error y reintento. No se presenta como una política completa ni se enlaza `/privacidad` como página pública.

### Integraciones y verificación

- `frontend/src/services/authService.ts` y `backend/app/api/v1/endpoints/auth.py` solo ofrecen registro, login, refresh, logout y perfil: falta el contrato de recuperación. No hay enlace ficticio.
- El aviso público usa `usePrivacyNotice`, `PrivacyNotice` y `GET /api/v1/consent/notice`; el endpoint de `backend/app/api/v1/endpoints/consent.py` no requiere sesión. La lectura no registra aceptación ni modifica permisos. `/privacidad` continúa administrando el consentimiento autenticado.
- `App.tsx` no contiene agenda; la carpeta correspondiente solo tiene un placeholder. El acceso describe únicamente medicamentos y tratamientos.
- Checks: TypeScript, ESLint, 180 tests (15 archivos, incluidos tests de axe) y build. Contrastes medidos: texto principal 10,74:1, secundario 5,93:1, texto del panel 8,63:1, foco sobre blanco 5,96:1 y bordes sobre canvas 3,35:1.
- QA en Chrome con Playwright: comparación a 1206×860, 1440×900, 768×1024, 390×844, 320×740 y 844×390; teclado, foco, errores, reflow, texto y zoom CSS al 200%, movimiento reducido. Revisión de consumidores compartidos y redirecciones sin sesión. Sin infracciones de axe en los estados revisados; esto no certifica cumplimiento WCAG completo.
- Aviso y registro revisados contra el backend local real; rechazo, red, envío, éxito, restauración, logout y páginas autenticadas revisados con respuestas sintéticas aisladas del código de producción. No se validó login exitoso contra la base real, lector de pantalla, dispositivos físicos ni teclado virtual móvil. Capturas y reportes fuera de Git.
