# Auditoría visual de Scrinium · 12/12/2026

## Alcance y protección

PR #109, rama `fix/auditoria-duplicados-filtros-20261212`. Base de la revisión visual: `161a9a61eb1fca47e30805ff3e30711288165179`. Primera tanda de pulido: `5bacca1dd65249db21afc2065274376619230ca6`. No tocar algoritmos, datos, persistencia, etiquetas, textos PAU, generación de preguntas, exportaciones ni motores vendor. Cambios limitados a CSS de pantalla, jerarquía de controles y rótulos de interfaz. No publicar antes de terminar el pulido y certificar todos los flujos.

## Tanda 1

- Auditoría: filtro de procedencia compacto (valor interno conservado), buscador a ancho completo, selectores alineados, botones y títulos largos envuelven sin superar su tarjeta, grupos unificados secundarios, objetivos táctiles de 44 px.
- Examinator/Cuadernos: filas de vocabulario adaptadas al ancho real del contenedor, no al de la ventana; campos principales completos, aclaración y acciones en la parte inferior, acciones separadas en el panel más estrecho. En Examinator, fenómeno fonético visible en segunda línea; cantidades vocálicas, superficies táctiles y acciones morfológicas ajustadas; botón de literatura abreviado; Texto A/B con dimensiones homogéneas.
- Lectura del banco: botones con rótulos largos, sangría de vocabulario y áreas táctiles de los desplegables.
- Historial: búsqueda, vista, tipo y orden visibles; demás filtros y descarga de originales en «Más filtros y opciones», plegado inicialmente. No cambian los valores de los filtros ni los manejadores. El editor JSON ocupa el ancho disponible. El selector muestra números de registro y se muestra íntegro el identificador de la selección.
- Cabecera y copias: selector de tema flexible; selectores de copia a ancho completo, opciones largas abreviadas sin modificar los valores.

## Validación disponible

Se recuperó el artefacto compilado exacto de la PR #109 anterior al pulido. Se ejecutaron 65 reproducciones aisladas de componentes con sus plantillas y CSS compilados más la primera tanda de correcciones, en Chromium, con tamaños 1440×900, 820×1180, 1180×820, 390×844 y 320×700 (altura de los módulos reducida para representar la cabecera). No se detectaron los desbordamientos/recortes anteriores en esas reproducciones finales; no equivale a una certificación de la aplicación completa. Mediciones representativas, en píxeles: campo de enunciado en escritorio 152→509; iPhone 164→304; móvil estrecho 94→234; fenómeno fonético en iPhone 75→344; filtros del historial en iPhone 340→205 de altura; textarea JSON en escritorio 182→920 de anchura.

Se añade regresión de geometría en `tests/teaching-editorial.browser.mjs`: navegación de auditoría con título largo y ajuste de campos de vocabulario/fenómeno fonético en un panel estrecho. Las validaciones CI de la revisión de deduplicación (antes de esta tanda) superaron los 23 checks; el nuevo commit debe validarse de nuevo. La navegación a la aplicación completa desde el Chromium local de la sesión estaba bloqueada; se precisa comprobar WebKit/Chromium con el paquete completo y no solamente plantillas aisladas.

## Tanda 2 pendiente

1. Compilar la revisión y ejecutar las suites completas; revisar los nuevos tests y las posibles regresiones de filtros del Historial. Verificar que todas las reglas de Cuadernos sobreviven a la cascada de sharedExamEditorStyle y que ambos editores conservan los campos y sus manejadores.
2. Recorrer todos los menús de la app real en escritorio, iPad vertical/horizontal y móvil (320, 390/430 px). Comprobar temas claro, oscuro y OLED, tipografías, títulos y etiquetas extremos, foco, menú abierto, teclado virtual, contenido vacío y formularios completos. Incluir pruebas de geometría y capturas revisadas visualmente; no confundir overflow intencional de la hoja de previsualización, fragmentos resumidos o campos editables con un defecto.
3. Pulir prioritariamente cabeceras, tarjetas y filtros del Banco, diálogos de edición y selección, Biblioteca latina, Cuadernos (portada, formato, preguntas, organización, barras de trabajo), creador trimestral, listas académicas, tarjetas Collatinus/Gaffiot y menús contextuales en bordes y con teclado, estados de guardado y botones de Historial, recuperación y conflictos Dropbox.
4. Reducir espaciados incoherentes, alinear iconos/textos/flechas, asegurar tamaños táctiles y contraste, sin rediseñar ni añadir funciones. Mantener el latín y las fuentes existentes. No alterar documento impreso, PDF ni Word. Añadir regresiones por cada defecto reproducido; comprobar compilación y hashes de banco/vendor, tests unitarios/integración, matrices Chromium/WebKit, actualizaciones PWA y exportación. No fusionar hasta autorización y validación completas.
