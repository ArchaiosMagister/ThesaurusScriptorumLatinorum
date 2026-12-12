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

## Tanda 2 · 12/12/2026

Se ha recuperado y verificado el artefacto exacto de la primera tanda (commit `d0113622edf6651d8423e5b7833f32c1e8434a83`, artefacto 16636987587). La CI de esa revisión detectó una regresión en la altura de la cabecera a 760 px causada por el nuevo ajuste de flex de Tema; se retiran únicamente esas dos reglas, sin modificar la prueba ni reducir las zonas táctiles. La prueba existente del límite de 43/48 px se reprodujo aisladamente sobre la cabecera compilada con y sin indicador de versión, en los siete anchos (320, 340, 360, 390, 760, 820 y 1440 px), con ratón y puntero táctil: 28/28 combinaciones superadas. A 760 px se midieron 37,16 px en escritorio y 46 px en táctil.

Se localizaron dos desbordamientos adicionales en reproducciones de los componentes compilados: los pies de tarjetas del Banco podían exceder 87 px en un móvil de 320 px y las etiquetas se reducían a una letra; la pista fija de 25 px, impuesta por una regla antigua !important, provocaba que el botón de restablecimiento de Cuadernos sobresaliese 15 px en pantalla táctil. Se elimina dicha imposición y se explicita la distribución por el ancho del contenedor con la especificidad necesaria para los estilos compartidos. Las referencias y títulos de tarjetas pueden ocupar varias líneas; las etiquetas y estados se distribuyen en filas legibles y las acciones quedan alineadas al pie. Se uniforman las tarjetas de catálogo de Cuadernos, los campos numéricos y controles del creador trimestral, los botones de las consultas léxicas y los diálogos contextuales. No se modifican los manejadores, los datos ni las reglas de impresión.

Se ejecutaron 90 combinaciones iniciales y 90 posteriores a las correcciones (seis componentes: tarjetas del Banco, vocabulario de Cuadernos, catálogo de Cuadernos, creador trimestral, tarjeta léxica y panel contextual; cinco tamaños y tres temas). 18 combinaciones iniciales mostraban desbordamientos geométricos; las 90 posteriores pasaron la medición. Son reproducciones aisladas de estructuras y hojas de estilos compiladas, no certificación del recorrido completo. Se añaden regresiones Playwright sobre un clon temporal de tarjeta real del Banco en los tres temas y el vocabulario de Cuadernos en un panel de 300 px, que verifican los rectángulos de los controles y no alteran registros.

### Pendiente después de la tanda 2

- Validar la nueva revisión de PR #109 con todos los checks. La revisión de la primera tanda tenía fallos de cabecera en las matrices docentes; comprobar que desaparecen sin tocar la prueba.
- Completar recorridos interactivos reales y revisión de capturas, especialmente en iPad horizontal, móvil estrecho, teclado virtual, ventanas de ajustes/importación/Dropbox, Biblioteca, listas académicas, edición y organización de Cuadernos, creador trimestral y estados de guardado; verificar que las tarjetas mantienen la legibilidad con datos reales y que los cambios no perjudican densidad y navegación.
- Confirmar Word/PDF, integridad de datos/vendor y actualización PWA. No fusionar ni publicar todavía.

### Comprobación adicional de las filas anchas

Se explicita también el diseño de seis columnas a partir de 651 px de anchura real de la lista, restableciendo posiciones de cuadrícula que el CSS móvil anterior podría dejar activas. Se han verificado 40 combinaciones adicionales de Examinator y Cuadernos (paneles de 300, 450, 650, 760 y 1000 px limitados por cuatro ventanas de 390, 820, 1180 y 1440 px, con los punteros correspondientes), sin desbordamientos ni solapamientos medidos en los controles de estas filas. Se conserva la distribución en varias líneas para el panel estrecho.
