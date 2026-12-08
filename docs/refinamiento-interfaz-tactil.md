# Refinamiento táctil de Scrinium

Base: 6b25cbad795a949a5397e55eefc4df76395eeb99. Alcance: presentación de pantalla, navegación de menús, ciclo de vida de avisos y regresiones. No se modifican fuentes PAU, motores, esquemas, almacenamiento, formato de exportación, sincronización ni comandos existentes.

- Por debajo de 760 px se agrupan cinco controles generales existentes bajo Ajustes. Actualizar, Dropbox y las tres secciones permanecen visibles. En anchuras mayores las siete acciones permanecen directas. No se duplica ningún control ni manejador.
- Los avisos generales y del banco ocupan espacio real, se sustituyen y caducan. La versión activa permanece visible. Los estados de progreso tienen un límite de presentación; no alteran la operación. Los conflictos y las instrucciones que requieren decisión conservan su panel.
- Copias de seguridad y Dropbox tienen cuerpo desplazable y pie fijo dentro del propio diálogo. Los menús de fichas se ajustan a la ventana visible y se cierran al seleccionar, pulsar fuera o escapar. Los avisos de los editores reservan espacio o se alojan en el diálogo activo.
- Se refuerzan las áreas táctiles y el tamaño de los campos, exclusivamente en pantalla; las hojas A4 conservan sus estilos. La vista de dos paneles se mantiene cuando hay anchura suficiente.

Regresiones: se conservan todas las pruebas existentes, se adaptan sus interacciones para abrir Ajustes en tamaños compactos y se añaden comprobaciones de temporizadores, geometría, accesibilidad de acciones, rotación, diálogos, teclado reducido, menús y avisos. La matriz integrada y docente de GitHub debe finalizar antes de fusionar. La emulación no sustituye la comprobación física de iOS, iPadOS y Dropbox real.
