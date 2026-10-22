# HU17 Gestionar tomas según necesidad

Implementación local sobre `feature/HU17-gestionar-tomas-segun-necesidad`.

## Recorrido

1. En Crear tratamiento, seleccionar Según necesidad. No se pide frecuencia ni
   se ofrecen horarios. La cantidad y duración siguen siendo obligatorias.
2. En Agenda, abrir Registrar toma según necesidad. Elegir uno de los tratamientos
   propios de ese tipo, ingresar la cantidad efectivamente utilizada y la fecha
   y hora en la zona horaria indicada de la cuenta.
3. Guardar. La toma aparece como realizada, identificada como según necesidad,
   en su día de agenda y en el historial del período correspondiente.

La aplicación documenta un autorreporte. No recomienda cuándo tomar, cantidades
ni intervalos mínimos. No crea pendientes ni omisiones por no usar el medicamento.

## Integración y revisión

Los contratos y la migración 0009 están documentados en `api.md` y
`modelo-de-datos.md`. La integración con HU15 usa la misma tabla y consulta de
tomas. Para HU16, `scheduled_at == null` distingue una toma manual; se usa
`occurred_at` como fecha del evento. Agenda separa su recuento de las programadas;
el historial y resumen de HU16 incluyen su estado realizado y la timeline la
identifica como según necesidad.

La revisión de otro integrante, la CI remota y el despliegue de prueba siguen
pendientes de acuerdo con la Definition of Done. No se hizo push ni se abrió PR.

## Validación local — 21/10/2026

- Backend: 669 pruebas aprobadas con PostgreSQL 15 en un contenedor descartable;
  664 aprobadas y 5 omitidas en SQLite. Ruff aprobado. Migración 0009 verificada.
- Frontend: suite completa de 620 pruebas aprobada; después de los últimos ajustes
  de foco y encabezado, 55 pruebas de HU17/Agenda aprobadas, más TypeScript,
  ESLint y build. Vite conserva la advertencia de bundle mayor a 500 kB.
- Navegador real contra la API y PostgreSQL, exclusivamente con datos sintéticos:
  alta, validación vacía, registro exitoso, persistencia en agenda e historial,
  recuentos separados, cancelación y Escape con retorno de foco.
- Revisión visual en 1440×900, 768×1024, 390×844 y reflujo a 320 px,
  sin desbordamiento horizontal. Consola sin errores ni advertencias.
  Capturas de escritorio y móvil guardadas fuera de Git.
- Axe se ejecuta en los tests de alta y registro. No se verificó en dispositivos
  físicos, lector de pantalla, zoom nativo al 200% ni movimiento reducido activado.
  Los componentes nuevos no incorporan animaciones.
