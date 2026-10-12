---
name: meditrace-frontend
<<<<<<< HEAD
description: Implementar o mejorar una pantalla de MediTrace, desde un wireframe del repositorio (docs/wireframes/) o desde un diseño acordado, con revisión crítica de UX, responsive, accesibilidad, animaciones discretas y validación. Usar para convertir wireframes o diseños de Figma Make en el frontend React/Vite/TypeScript/Tailwind de MediTrace, o mejorar sus pantallas sin modificar el backend.
=======
description: Implementar una pantalla de MediTrace desde una imagen local del repositorio, con revisión crítica de UX, responsive, accesibilidad, animaciones discretas y validación. Usar para convertir wireframes o diseños de Figma Make en el frontend React/Vite/TypeScript/Tailwind de MediTrace, o mejorar sus pantallas sin modificar el backend.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)
---
# MediTrace: del wireframe a una pantalla funcional

Aplicar `AGENTS.md`, `frontend/AGENTS.md` y `docs/ai-development-rules.md`. Trabajar sobre una pantalla por solicitud y preservar su lógica real. Revisar el diseño con criterio; no elogiarlo sin evidencia ni rediseñar por preferencia personal.

## 1. Inspeccionar antes de proponer

- Leer el estado de Git y las instrucciones aplicables. Registrar cambios previos para no atribuirlos al trabajo propio.
<<<<<<< HEAD
- Si hay wireframe (en `docs/wireframes/` o indicado en el pedido), resolver su path desde la raíz del repo y abrirlo con una herramienta de imagen. Si no se puede ver, pedir una copia accesible; no describirlo ni implementarlo por su nombre.
- Si no hay wireframe, trabajar sobre el diseño acordado con el usuario o proponer uno antes de editar; no inventar una composición nueva sin acuerdo.
=======
- Resolver el path de la imagen desde la raíz del repo y abrirla con una herramienta de imagen. Si no se puede ver, pedir una copia accesible; no describirla ni implementarla por su nombre.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)
- Leer [repository-map.md](references/repository-map.md) y comprobar rutas, layout, UI compartida, hooks, servicios, tipos, tests y dependencias del área solicitada. El código actual es autoritativo.
- Leer `docs/ui-decisions.md` para mantener decisiones visuales entre sesiones. Identificar logo y assets reales.
- Separar lo observado en la imagen, lo existente en código y lo inferido. Detectar anotaciones, ejemplos de errores y datos de muestra que no forman parte de la pantalla inicial.
- Enumerar controles y estados: inicial, carga, validación, éxito, error, vacío y sesión/permisos, solo cuando apliquen. Identificar integraciones faltantes leyendo el frontend y, si hace falta, el backend en modo lectura.

## 2. Explicar problemas y proponer soluciones antes de editar

Presentar una revisión breve con evidencia: elemento concreto → efecto sobre la tarea → solución propuesta. Priorizar bloqueos, accesibilidad, errores y jerarquía; distinguir gustos visuales de problemas demostrables.

Explicar también adaptación móvil, componentes a reutilizar, estados faltantes y qué archivos se modificarán. Si el diseño es adecuado, decirlo y no fabricar problemas.

Aplicar esta política:

| Decisión | Acción |
| --- | --- |
| Ajustes menores de responsive, foco, contraste, legibilidad, feedback y composición | Explicar y continuar sin aprobación adicional |
| Tokens, componentes o layouts compartidos | Avisar antes que el cambio será global, listar consumidores/pantallas y ampliar la revisión de regresiones |
| Cambios de navegación, flujo, negocio, contenido importante o retirada de información de privacidad | Proponer y esperar aprobación solo para esa parte; continuar trabajo independiente |
| Función sin integración real | Señalar contrato/endpoint faltante y efecto; no tocar backend ni simular éxito |
| Dependencia nueva | Reutilizar primero; explicar necesidad, alternativa y coste antes de añadirla dentro del alcance autorizado |

No volver a preguntar decisiones ya acordadas. Ante una ambigüedad menor, declarar una suposición razonable y avanzar. Consultar una ambigüedad que altere el objetivo de la pantalla.

## 3. Definir composición, responsive y movimiento

<<<<<<< HEAD
Leer [design-and-ux.md](references/design-and-ux.md). Mantener el propósito y la composición principal del wireframe o del diseño acordado; explicar las diferencias necesarias. Conservar el logo real y aplicar la identidad de MediTrace de forma consistente.

Tomar de las referencias visuales que indique el usuario los principios buscados: jerarquía clara, equilibrio, tipografía legible, color con función y movimiento con propósito. No copiar branding ni trasladar efectos de una landing a una herramienta de uso diario. Si se pide analizar una página concreta, verla antes de atribuirle características; sin acceso, trabajar con estos principios declarados.
=======
Leer [design-and-ux.md](references/design-and-ux.md). Mantener el propósito y la composición principal del wireframe; explicar las diferencias necesarias. Conservar el logo real y aplicar la identidad de MediTrace de forma consistente.

Tomar de las referencias Apple/Anthropic los principios buscados por el usuario: jerarquía clara, equilibrio, tipografía legible, color con función y movimiento con propósito. No copiar branding ni trasladar efectos de una landing a una herramienta de uso diario. Si se pide analizar una página concreta, verla antes de atribuirle características; sin acceso, trabajar con estos principios declarados.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)

Diseñar la versión móvil por prioridades y contenido, no como reducción proporcional del escritorio. Seleccionar breakpoints cuando el contenido lo necesite. No agregar dark mode, onboarding, funcionalidades o navegación no solicitados.

## 4. Implementar en la arquitectura existente

- Reemplazar la apariencia básica del área solicitada sin borrar estados, validaciones, sesión, consentimiento o servicios reales.
- Reutilizar y ampliar UI compartida con contratos compatibles. Mantener TypeScript estricto, separación de responsabilidades y convenciones del repo.
- Centralizar estilos semánticos en Tailwind 4; migrar consumidores afectados de forma deliberada. Evitar duplicar componentes o añadir abstracciones sin necesidad.
- Crear layouts diferenciados si el diseño lo requiere; mantener los comportamientos accesibles de `MainLayout` y la protección de rutas.
- Integrar solo endpoints existentes. Mostrar estados honestos ante funciones no disponibles. No añadir botones sin acción, enlaces `#`, timers de éxito ni persistencia ficticia.
- Mantener código/comentarios en inglés y UI en español claro. No introducir afirmaciones clínicas, nuevas promesas de privacidad ni retirar información esencial sin autorización.
- Usar exclusivamente datos sintéticos en tests, fixtures y capturas; mantener mocks aislados del código de producción.

## 5. Verificar y corregir

Leer [verification.md](references/verification.md). Usar `scripts/check_frontend.py` para ejecutar los checks reales o ejecutar sus comandos manualmente. Usar `scripts/contrast.py` para contrastes de colores sólidos; comprobar estilos finales en navegador cuando haya transparencias, imágenes o gradientes.

<<<<<<< HEAD
Levantar la app local con la configuración existente. Inspeccionar visualmente escritorio y celular, teclado, foco, errores, estados, zoom y movimiento reducido. Si hubo wireframe, comparar capturas con la imagen original a tamaño equivalente. Corregir problemas antes de entregar. No declarar QA visual si no hubo navegador ni cumplimiento completo por pasar axe.
=======
Levantar la app local con la configuración existente. Inspeccionar visualmente escritorio y celular, teclado, foco, errores, estados, zoom y movimiento reducido. Comparar capturas con la imagen original a tamaño equivalente. Corregir problemas antes de entregar. No declarar QA visual si no hubo navegador ni cumplimiento completo por pasar axe.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)

Preservar tests; ampliar únicamente para comportamiento nuevo o regresiones relevantes. Ante un fallo previo, informar evidencia y alcance; no arreglar backend ni ampliar el trabajo a problemas ajenos.

## 6. Entregar y mantener continuidad

<<<<<<< HEAD
- Informar pantalla/ruta, cambios y desviaciones relevantes respecto al wireframe o al diseño acordado.
=======
- Informar pantalla/ruta, cambios y desviaciones relevantes respecto al wireframe.
>>>>>>> 4d45f7d (feat: agregar stack de skills para IA)
- Resumir checks con resultados reales y los bloqueos. Entregar capturas de escritorio/celular con datos sintéticos y estados relevantes; no incluir datos sensibles.
- Listar integraciones faltantes con archivo/contrato observado y comportamiento actual.
- Registrar decisiones visuales adoptadas y cambios globales en `docs/ui-decisions.md`; no tratar propuestas pendientes como aprobadas ni volcar un historial de conversación.
- Revisar el diff final: no tocar backend, infraestructura ni cambios del usuario; no incluir dependencias instaladas, builds, secretos o capturas innecesarias en Git.
- No publicar ni hacer push salvo autorización explícita. Terminar con una implementación verificable y un reporte breve, no solo una propuesta.
