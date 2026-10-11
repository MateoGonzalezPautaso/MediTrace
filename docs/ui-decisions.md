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
- **Alcance compartido:** `Button` y `TextField` incorporan `appearance="brand"`, optativo y usado en login y registro. `PrivacyNotice` acepta título contextual y apariencia de marca, conservando los valores anteriores por defecto. Privacidad, medicamentos, lista/alta/detalle de tratamientos y horarios mantienen su apariencia previa.
- **Layout y sesión:** `MainLayout` conserva título de documento, anuncio de navegación y salto a `contenido-principal`. `/login` y `/registro` usan `AuthLayout`; los límites clínicos quedan en su panel informativo. En login con sesión, los destinos de navegación existentes se integran en el panel de confirmación, junto al cierre de sesión. No cambian servicios, tokens, cookies ni protección de rutas.
- **Errores:** campos inicialmente vacíos; el ejemplo rojo y las anotaciones del wireframe no son contenido inicial. Se conserva el error real y el foco al primer campo inválido; la región de anuncio permanece montada. El resumen de error queda antes del envío para facilitar el reintento.
- **Ajustes aprobados:** omitir recuperación de contraseña hasta contar con integración; usar «medicamentos y tratamientos» en lugar de «agenda y registros»; presentar el aviso público real mediante un desplegable nativo, con carga a demanda, error y reintento. No se presenta como una política completa ni se enlaza `/privacidad` como página pública.

### Registro — 11 de octubre de 2026

- **Composición:** referencia `docs/wireframes/register-desktop.png`. Se reutilizan marca, paleta, tipografía y panel informativo de login mediante `AuthLayout`. Formulario de hasta 46,25rem, con pares de campos desde 40rem y categorías de privacidad en dos columnas desde 80rem. En celular: marca, formulario y aviso completo, límites del producto. La altura supera el wireframe para conservar todo el contenido real de privacidad.
- **Campos y validación aprobados:** nombre y apellido separados, obligatorios, unidos con un espacio en `full_name` al enviar. Se admiten nombres compuestos e iniciales. Repetir contraseña se verifica solo en el frontend; nunca se envía ese campo. Se mantiene el mínimo real de ocho caracteres y la validación al enviar, incluido el consentimiento. Los campos arrancan vacíos y los ejemplos/anotaciones del wireframe no aparecen en producción.
- **Privacidad:** se muestran resumen, todas las categorías, obligatoriedad, versión y vigencia devueltos por `/consent/notice`, antes de la casilla. El enlace del panel lleva al aviso visible y su foco permite continuar hacia el consentimiento. La casilla arranca desmarcada; un aviso explica que la aceptación se registra al crear la cuenta. No se promete exportación ni eliminación de datos desde una pantalla de configuración inexistente.
- **Estados:** durante carga o error del aviso no se puede enviar el registro; reintentar conserva los datos ingresados. Se mantienen errores de campos, conflicto de correo, versión desactualizada y red, foco al primer error y bloqueo de doble envío. El éxito depende de la respuesta real del servicio, conserva la confirmación de consentimiento y ofrece iniciar sesión. El registro no cambia la gestión de sesión existente.
- **Cambios compartidos:** `LoginLayout` pasa a llamarse `AuthLayout`; `MainLayout` extiende el encuadre a registro y conserva los accesos de una sesión ya iniciada. `TextField` permite distinguir por nombre accesible los dos controles de mostrar contraseña. `ConsentCheckbox`, cuyo único consumidor de producción es registro, usa los tokens de marca y una casilla nativa de 24px. La variante de `PrivacyNotice` es optativa; login y privacidad conservan su presentación.

### Integraciones y verificación

- `frontend/src/services/authService.ts` y `backend/app/api/v1/endpoints/auth.py` solo ofrecen registro, login, refresh, logout y perfil: falta el contrato de recuperación. No hay enlace ficticio.
- El aviso público usa `usePrivacyNotice`, `PrivacyNotice` y `GET /api/v1/consent/notice`; el endpoint de `backend/app/api/v1/endpoints/consent.py` no requiere sesión. La lectura no registra aceptación ni modifica permisos. `/privacidad` continúa administrando el consentimiento autenticado.
- `App.tsx` no contiene agenda; la carpeta correspondiente solo tiene un placeholder. El acceso describe únicamente medicamentos y tratamientos.
- El registro conserva `POST /auth/register` y el contrato de `frontend/src/types/user.ts`. `backend/app/schemas/user.py` exige ocho caracteres de contraseña; no se adopta el mínimo de doce del wireframe. `backend/app/api/v1/endpoints/auth.py` y los servicios actuales no ofrecen exportar datos ni eliminar la cuenta; `App.tsx` tampoco ofrece una ruta de configuración. Esas funciones requieren contratos y flujos propios antes de anunciarlas.
- Checks tras implementar registro: TypeScript, ESLint, 185 tests (15 archivos, incluidos tests de axe) y build. Contrastes medidos: texto principal 10,74:1, secundario 5,93:1, texto del panel 8,63:1, foco sobre blanco 5,96:1 y bordes sobre canvas 3,35:1.
- QA en Chrome con Playwright: comparación a 1206×860 para login y 1440×1253 para registro; también 1440×900, 768×1024, 390×844, 320×740 y 844×390. Alta completa mediante teclado, foco, errores, reflow, texto y zoom CSS al 200%, movimiento reducido. Revisión de consumidores compartidos y redirecciones sin sesión. Las capturas iniciales de login a 1206px y 390px coinciden píxel por píxel con las anteriores. Sin infracciones de axe en los estados revisados; esto no certifica cumplimiento WCAG completo.
- El aviso público se verificó contra el backend local real. Rechazo, red, envío, éxito, restauración, logout y páginas autenticadas se verificaron con respuestas sintéticas aisladas del código de producción. No se creó una cuenta ni se validó login exitoso contra la base real; tampoco se probó lector de pantalla, zoom nativo, dispositivos físicos o teclado virtual móvil. Capturas y reportes fuera de Git.

### Ajustes de consistencia de autenticación — 11 de octubre de 2026

- Las categorías de `PrivacyNotice` reservan una columna para la etiqueta de obligatoriedad. Los títulos largos se parten dentro de su columna; las etiquetas permanecen alineadas arriba y a la derecha. Se aplica tanto al aviso de registro como al desplegable de login y a sus consumidores compartidos.
- `html` usa `scrollbar-gutter: stable` para que la aparición de la barra de scroll no reduzca el ancho del panel al pasar de login a registro. Es global: también estabiliza privacidad, medicamentos y tratamientos. Las mediciones de ambos paneles coinciden a 1440, 1280 y 1024px, incluso forzando scroll; celular se verificó a 390 y 320px.
- La validación de nombres no cambia en este ajuste. La presentación progresiva del aviso se implementa con aprobación en el apartado siguiente.

### Privacidad progresiva, reintentos y sesión activa — 11 de octubre de 2026

- **Aviso aprobado:** en registro permanecen visibles el resumen real, la versión y la vigencia. Las categorías completas se presentan dentro de un `details/summary` nativo, cerrado inicialmente. Abrirlo o cerrarlo no marca consentimiento ni envía el formulario. La casilla conserva su acción explícita; su ayuda reúne la información de versión, fecha/hora de aceptación y consulta/revocación posterior, reemplazando las explicaciones duplicadas. `PrivacyNotice` ofrece esta variante de forma optativa; el aviso de login conserva su comportamiento.
- **Registro con sesión:** `RegistrationRoute` espera la restauración sin montar el formulario y redirige con `replace` al usuario autenticado. Por decisión del usuario, el destino es `/`, una página protegida que solo muestra «Bienvenido a MediTrace.», con título de documento y foco en el mensaje. Sin sesión, `/` conserva el acceso a login. Se retira el navbar excepcional sobre registro; las demás páginas mantienen su navegación.
- **Verificación:** TypeScript, lint, build y 189 tests presentes (193 en la última corrida, antes de retirar los cuatro tests de Enter). Restauración autenticada y anónima, redirección sin formulario intermedio e historial con reemplazo verificados. Veintiséis auditorías axe sin infracciones entre registro cerrado/abierto, login, consumidores compartidos y la nueva página de inicio; no equivalen a certificación WCAG completa.
- **Alcance:** aviso leído del backend local real; errores, altas, autenticación y restauración probados con respuestas sintéticas. Sin cambios en backend, contratos, tokens, cookies o nombres. Capturas de escritorio/celular y reportes fuera de Git; sin pruebas en dispositivos físicos, lector de pantalla o gestores de contraseñas externos.
