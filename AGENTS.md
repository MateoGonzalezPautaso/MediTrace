# MediTrace: instrucciones para agentes

Leer `docs/ai-development-rules.md` y las instrucciones del directorio que se modifica: `backend/AGENTS.md` para tareas de backend y `frontend/AGENTS.md` para tareas de frontend. Inspeccionar el código actual antes de asumir que este documento describe la última versión.

## Alcance autorizado del trabajo de frontend

Esta sección aplica a las tareas de UI (pantallas, estilos, responsive, accesibilidad y animaciones). Las tareas de backend siguen `backend/AGENTS.md`.

- Implementar una pantalla por vez; si hay wireframe en `docs/wireframes/`, usarlo como referencia; si no, acordar el diseño antes de implementar.
- Activar `.agents/skills/meditrace-frontend/SKILL.md` para implementar wireframes, mejorar UI, responsive, accesibilidad o animaciones de MediTrace.
- No modificar `backend/`, migraciones, base de datos, contratos de API ni configuración compartida de infraestructura para resolver necesidades visuales. Se permite leerlos para entender integraciones y ejecutar servicios locales existentes.
- Documentar las integraciones faltantes con evidencia y su impacto. No simular éxito, permisos o persistencia en producción.
- Leer el estado de Git antes de editar; preservar cambios del usuario. No publicar, hacer push ni desplegar salvo autorización explícita.

## Criterio y autonomía

Antes de editar, explicar los problemas de UX concretos y proponer soluciones. Corregir sin pedir aprobación ajustes menores de accesibilidad, responsive, feedback y composición dentro del objetivo solicitado.
Consultar antes de cambiar navegación, flujos, comportamiento de negocio o contenido importante. Continuar las partes independientes mientras se espera la respuesta.
Antes de editar tokens, componentes o layouts compartidos, avisar que el cambio es global y enumerar las pantallas afectadas. El usuario ya autorizó estos cambios visuales; el aviso no requiere una nueva aprobación, salvo que alteren un flujo o contenido importante.

## Producto y calidad

- MediTrace organiza tratamientos indicados por profesionales: no diagnosticar, recomendar dosis, inferir causalidad ni convertir estados operativos en juicios clínicos.
- Usar datos sintéticos en pruebas y capturas. No registrar contraseñas, tokens ni datos personales en artefactos.
- Idiomas: código, identificadores y comentarios nuevos en inglés; textos de UI, mensajes de la API y explicaciones al usuario en español rioplatense claro.
- Mantener logo, sesiones, privacidad, consentimiento y permisos. No retirar información importante para obtener una composición más limpia.
- Revisar WCAG 2.2 AA con controles automáticos y revisión manual; no afirmar cumplimiento completo a partir de axe.
- Entregar cambios realizados, comprobaciones con resultados, capturas autorizadas de escritorio/celular y pendientes. Distinguir verificación real de inferencias y bloqueos.

Los prompts de uso y comandos para tareas de UI están en `docs/ai-frontend-workflow.md`. Cómo trabajar con ramas, commits y PR está en `CONTRIBUTING.md`.
