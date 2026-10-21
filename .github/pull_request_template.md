## Historia de usuario

HUxx — <!-- nombre de la historia; si no corresponde a una HU, explicá el motivo -->

## Descripción

<!-- Qué cambia y por qué. Mencioná decisiones importantes y lo que quedó pendiente. -->

## Criterios de aceptación

<!-- Copiá los criterios de la historia y marcá los que se cumplen. -->

- [ ] 
- [ ] 

## Definition of Done

<!-- Copia de la Definition of Done de CONTRIBUTING.md: si cambia una, cambiá la otra. -->

- [ ] Cumple todos los criterios de aceptación.
- [ ] Revisado por otro integrante del equipo.
- [ ] Tests automatizados pasando (CI en verde).
- [ ] Accesibilidad (si hay cambios de UI):
  - [ ] Operable con teclado y con foco visible.
  - [ ] Ningún estado se comunica solo con color.
  - [ ] Contraste de 4.5:1 en texto y 3:1 en controles.
  - [ ] Usable con zoom al 200%.
  - [ ] Objetivos táctiles de al menos 24×24 px.
  - [ ] Formularios con etiquetas y errores comprensibles.
  - [ ] Nombre, rol y estado correctos para lectores de pantalla.
  - [ ] axe sin errores críticos.
- [ ] Solo datos sintéticos (tests, capturas, ejemplos).
- [ ] Desplegado en el entorno de prueba y demostrable al PO. <!-- Todavía no hay entorno de prueba: dejalo sin marcar. -->

## Base de datos

- [ ] No cambia modelos.
- [ ] Cambia modelos e incluye su migración: `backend/alembic/versions/<archivo>.py` <!-- nombrá el archivo -->
  - [ ] La migración se generó con `alembic revision --autogenerate` y se revisó a mano.
  - [ ] Los modelos nuevos están importados en `backend/app/db/all_models.py`.

## Cómo probarlo

<!-- Pasos para que quien revisa lo verifique. Capturas de escritorio y celular si hay cambios de UI. -->
