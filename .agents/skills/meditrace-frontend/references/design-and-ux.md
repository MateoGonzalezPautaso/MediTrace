# Criterios de diseño de MediTrace

## Prioridades

Ordenar decisiones por: completar la tarea y evitar errores → accesibilidad → claridad → consistencia → armonía visual → movimiento. Justificar una corrección por la tarea y evidencia concreta, no por una regla estética arbitraria.

Atender distintas edades y niveles de experiencia. Usar español rioplatense simple, etiquetas explícitas y acciones reconocibles. No inferir conocimientos médicos ni definir una interfaz infantil por incluir personas mayores.

## Identidad y composición

- Preservar el logo real. El isotipo comunica seguimiento/continuidad; no sustituirlo por una cruz o cápsula genérica.
- Partir del wireframe y decisiones adoptadas, usando fondo claro, azul profundo y acentos verdes cuando sean coherentes con la imagen. Son una dirección inicial, no valores finales aprobados.
- Definir tokens semánticos para canvas/surface/text/text-muted/primary/accent/border/focus/error/success. Separar colores de marca y estados; verde decorativo no significa siempre éxito.
- Elegir colores por su función y medir contraste de pares realmente usados. Usar fondos suaves sin reducir contraste de textos secundarios, bordes necesarios o placeholders informativos.
- Priorizar una acción principal por contexto. Mantener acciones secundarias identificables y evitar competir con el CTA.
- Usar una escala de espaciado consistente, alineaciones claras y límites de lectura. Evitar tarjetas para cada frase, sombras excesivas o grandes espacios que empujen fuera de pantalla la tarea principal.
- Usar una familia tipográfica legible con pocos pesos. Empezar con la fuente existente o una propuesta razonada; no descargar fuentes sin necesidad. Si se incorpora, verificar licencia, carga, fallback y redistribución del layout.
- Preferir rem, texto de formulario alrededor de 1rem y alturas flexibles. No reducir texto para encajar una captura ni usar alturas fijas que corten errores o traducciones.

## Responsive y accesibilidad

- Definir orden de lectura antes de breakpoints. En login móvil: marca, título, formulario, ayuda y contenido secundario; no apilar todo el panel lateral antes del acceso.
- Preservar información esencial y acceso a privacidad. Reubicar o presentar de forma progresiva contenido secundario sin esconder advertencias importantes.
- Evitar scroll horizontal general, fixed elements sobre controles y dependencia de hover. Probar textos largos, correo, mensajes de error, teclado virtual y orientación horizontal.
- Revisar reflow a 320 CSS px y zoom/texto 200%; permitir scroll dentro de regiones que realmente lo requieran, como tablas, con contexto accesible.
- Mantener navegación completa por teclado, foco visible y no oculto, orden lógico, skip link, un main y encabezados coherentes.
- Usar labels persistentes, autocomplete, hint/error asociados y foco al primer campo inválido. Evitar validación agresiva antes de que el usuario termine de escribir.
- No bloquear pegado ni password managers; usar el mostrar/ocultar contraseña existente.
- Adoptar 44x44 CSS px como objetivo práctico para acciones frecuentes/táctiles; conservar el mínimo de 24x24 indicado por el proyecto y revisar separación de objetivos.
- Texto normal: contraste 4.5:1; texto grande: 3:1; información visual necesaria de controles/foco: 3:1. Verificar tamaño/peso y contexto antes de aplicar excepciones.
- Comunicar estados con texto y cuando aporte, icono; no solo color. Anunciar cambios sin duplicar voces live ni mover el foco inesperadamente.

## Estados y honestidad funcional

Preparar solo estados aplicables. Mantener contenido y dimensiones estables durante carga, impedir envíos duplicados y devolver feedback inmediato. No mostrar errores iniciales ni éxito ficticio.

Mantener formularios recuperables tras error, mensajes accionables y reintento cuando proceda. Diferenciar falta de conexión, rechazo del servidor y errores de validación sin revelar información sensible.

No presentar botones de recuperación, compartir o permisos como disponibles si no funcionan. No interpretar stock, omisiones o adherencia como diagnóstico o recomendación. Mantener unidades y fechas sin ambigüedad.

## Movimiento

Usar como punto de partida, ajustando por contexto:

| Uso | Duración orientativa | Criterio |
| --- | --- | --- |
| Hover/press y color/foco | 120–160 ms | Feedback inmediato, no ocultar foco |
| Entrada/salida de panel | 180–240 ms | Distancia corta, foco y semántica sincronizados |
| Cambio de estado | 150–200 ms | Mantener estabilidad y texto legible |

Preferir opacity/transform a animar layout y evitar `transition-all`. No agregar parallax, scroll hijacking, delays escalonados largos, loops decorativos ni efectos que distraigan de medicación/horarios. No animar cada bloque por defecto.

Con `prefers-reduced-motion: reduce`, quitar desplazamientos y animaciones no esenciales; mantener feedback de estado comprensible e inmediato. No depender de animationend para ejecutar lógica ni ocultar contenido hasta que una animación finalice.

## Registro de decisiones

Leer y actualizar `docs/ui-decisions.md`: decisión adoptada, razón, alcance/consumidores y verificación. Registrar colores/tipografía/espaciado/movimiento efectivos una vez implementados, no sugerencias sin aprobar. Reutilizarlos en la siguiente pantalla.
