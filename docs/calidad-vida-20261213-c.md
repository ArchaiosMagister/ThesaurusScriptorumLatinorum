# Paquete C — Calidad de vida · 13/12/2026

Base publicada: `61bcb005dad8f4cacc515b2b3967322a7afee5be` (paquetes A y B). No se modifican corpus, reglas académicas, datos de examen ni esquemas de sincronización.

## C1 — Continuidad de navegación

El banco ya recordaba filtros, sección, vista, paginación y desplazamiento en sessionStorage; se corrige la captura al pasar a otra sección antes de ocultar el iframe y se impide registrar posiciones de un panel oculto. Se conserva el mecanismo existente de búsquedas guardadas. Se mantiene la coordinación de guardado y diálogos de la navegación.

Historial guarda solo filtros, vista, desplegable avanzado, número de registros desplegados, identificadores de lecturas abiertas y posición. La posición usa el registro visible y su desplazamiento relativo, con respaldo de píxeles. Al regresar se restaura inmediatamente la lista anterior y la recarga conserva la posición que tenga el docente en ese momento. Un cambio explícito de filtro inicia una lista nueva. Se vuelven a consultar los datos activos, no se conserva una instantánea del historial. Los IDs de registros se usan únicamente para reconocer la posición y desplegables. No se persisten selecciones de eliminación ni formularios de edición, no se escribe localStorage ni Dropbox. Estado por pestaña (sessionStorage); 1000 registros renderizados al recuperar una sesión y hasta 256 desplegables guardados. Las colecciones y búsquedas docentes permanentes quedan separadas.

Pruebas: normalización de sesión ejecutada aisladamente con las funciones reales; análisis sintáctico de módulos editados. Se añaden casos Playwright para continuidad de Historial con filtros, paginación, lectura abierta, cambio de sección y recarga, y para el retorno del Banco PAU desde Historial. No se ha ejecutado una compilación completa ni navegadores locales; validar en CI antes de publicar.

## Siguientes bloques

- C2: centro de mantenimiento/diagnóstico de PWA, espacio, copia local y estado Dropbox; reutilizar controles actuales.
- C3: perfiles de formato de Examinator, sin copiar texto, preguntas ni léxico.
- C4: colecciones personales sin alterar testigos PAU.
- C5: variantes de documentos y comparación de pasajes; respetar independencia A/B.
- C6: búsqueda transversal y otras mejoras; historial de versiones y deshacer/rehacer requieren diseño transaccional.
- Mantener separados los pendientes técnicos de B (actualización de bibliotecas de PDF, migración gradual del resto de localStorage y puntos de integración restantes).
