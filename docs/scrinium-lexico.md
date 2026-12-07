# Integración léxica de Scrinium

## Repertorio PAU

El banco canónico tiene 1.194 fichas visibles. Contiene además 25 alias de opciones comunes. La auditoría agrupa los pasajes con identidad textual exacta para revisar una vez cada contexto. El SHA-256 del banco sigue siendo `83994921407291f997dab112fa6d0d2017ecb2d3b1aa6793025aa58c6e03b010`.

```sh
node scripts/scrinium-lexico/audit-corpus.mjs data/pau/bank.json --visible > /tmp/scrinium-audit-pau.json
```

Las 1.194 fichas visibles corresponden a 1.158 pasajes distintos. El repertorio conserva las 205 expresiones y 127 nombres heredados y cuenta con 9 expresiones y 15 nombres añadidos. El detector encuentra testimonios para 262 de las 356 entradas. Las 94 restantes quedan sin testimonio detectado en este banco.

El [registro del cotejo](scrinium-cotejo-pau.json) cubre las 877 concordancias revisadas por aparición. Para 707 la lectura es compatible con el contexto y 160 requieren precisión o preferencia por una secuencia más completa. Se retiraron 10 falsos positivos del detector en sus contextos exactos, incluidos nueve segmentos onomásticos y una lectura temporal. La confirmación docente sigue siendo necesaria para incorporar cualquier sugerencia al vocabulario.

```sh
node scripts/scrinium-lexico/audit-corpus.mjs data/pau/bank.json --visible \
  --decisions docs/scrinium-cotejo-pau.json > /tmp/scrinium-cotejo-pau.json
```

El auditor verifica las huellas del banco y el repertorio, la correspondencia exacta de cada testimonio y la cobertura completa. La decisión «precisar» recoge un límite de traducción o identificación en la aparición concreta. El cotejo cubre las concordancias detectadas y conserva tanto las variantes PAU como las etiquetas del banco.

| Pasaje o contexto | Decisión filológica |
| --- | --- |
| `pau.r30.madrid.2016.extraordinaria.a` | En el relato sobre Ventidio Baso y Pácoro, *eo ipso die* señala la coincidencia del día en que murió Pácoro con el aniversario de la derrota romana. Se incorporan *Lucius Ventidius Bassus* y *eo ipso die*. |
| `pau.national.ampliacion.a168b4a1eb6f690b3f68-p03-l011` | En el relato sobre el primer divorcio, *a condita urbe* indica el inicio de la cuenta desde la fundación de Roma. *Sp. Carvilius* es el sujeto de *dimisit*. |
| `R30-doc-28-p02-A.1` | En *in fidem atque in potestatem eius permittere*, ambos sustantivos dependen de *permittere* y expresan conjuntamente entrega y protección. Se conserva la sugerencia para el giro completo y sus partes. |
| `R30-doc-35-p01-A` y `pau.cv.2015.julio.a` | *Ad summam rei frumentariæ inopiam* y *ad summam desperationem* contienen un superlativo adjetival. Se bloquea la sugerencia discursiva en esas secuencias. |
| *In summa omnium rerum inopia* | *Summa* concuerda con *inopia*. Se bloquea la sugerencia discursiva en esa secuencia. |
| *Hac re nuntiata*, *hac re cognita* y *hac re pronuntiata* | *Hac re* pertenece al ablativo absoluto. La ficha mantiene la sugerencia, que requiere distinguir este uso de la lectura causal en predicados como *videre nostra mala non possumus*. |
| `pau.national.ampliacion.df53cf55b72b91c84f51-p02-l016` | *Id est de suo nomine* es una explicación. En *id est oppidum* y *id est verum* hay pronombre y predicación. Se bloquean estos dos últimos contextos para la glosa explicativa. |
| `pau.national.ampliacion.0937696cee6ace47015e-p01-l016` y pasajes del mismo episodio | *Magno itinere confecto* admite «tras una larga marcha» y «tras avanzar rápidamente», según se destaque la distancia o el ritmo. Se conserva como sugerencia. |
| `pau.national.ampliacion.a4a78f46b026850003f7-p02-l016` | *In medium inter duas acies* es una indicación espacial. Se mantiene la sugerencia de *in medium*, que puede tener otros valores en otros contextos. |
| `pau.national.ampliacion.a1ef50e582e286f9349a-p02-l012` | En la exclamación *o fortunatam rem publicam, si quidem…*, se conserva la lectura condicional que depende del cumplimiento de la acción. |
| `pau.r30.madrid.2015.ordinaria.a` | En el ablativo absoluto de datación consular, *C. Pansa* y *A. Hirtio* son dos nombres independientes. Se añaden los dos. |
| `pau.r30.madrid.2012.extraordinaria.a` y fichas de Navarra | La coordinación de los dos cónsules identifica *Gnaeus Servilius Cæpio*. Se conservan con revisión las formas abreviadas sin punto. |
| `pau.national.r30.navarra-2013-ordinaria.b` y `pau.national.seed.madrid-2025-extraordinaria.a` | *Quintius* y *Quinctius* son grafías del nomen del mismo Cincinato. La variante se añade al paradigma con la identidad existente. |
| `pau.r30.madrid.2011.extraordinaria.a`, `pau.national.ampliacion.0506abaaf08830d89299-p02-l006` | *Tarentum* es objeto de *cepit* o *recepit*. Los tres elementos anteriores nombran al cónsul. |
| `pau.national.ampliacion.0280558db1aa12c17995-p01-l032` y `r30.candidate.la-rioja-2024-ordinaria.a` | *Hannibali* complementa *occurrit*. Se mantiene disponible la sugerencia del nombre abreviado *P. Cornelius Scipio*. |
| `pau.national.seed.pais-vasco-2025-extraordinaria.a-2` | *Iudæis* complementa *ademit*. La secuencia *Titus Iudæis* no constituye un nombre compuesto. |
| `pau.national.ampliacion.f544156f4f2a9b83ef0f-p02-l018` y las variantes de Catilina expulsado de Roma | La preposición *a* introduce un ablativo de procedencia o agente en *a Syracusanis* y *a Cicerone*. Se excluyen esas coincidencias del detector en el contexto revisado. |
| `R30-doc-33-p06-B` | Se añade *P. Vergilius Maro*. *Mantuanus* identifica su origen y queda como ampliación sugerida. |
| `pau.national.ampliacion.60a4a32979455bf0ec70-p01-l022` | En *Q. T. Sabinum legatum*, la secuencia abreviada puede corresponder a Quinto Titurio Sabino. Se conserva la lectura pendiente para cotejar la abreviatura del documento original. |

Las adiciones onomásticas llevan los identificadores de sus testimonios en `names.json`. En el cotejo de las restantes ocurrencias se conservaron el valor literal de los nombres breves y sus distintas identificaciones contextuales. Quedan documentados los dos Escipiones del Ticino, los dos Agripas y las lecturas del testimonio PAU en el episodio del torque. [Livio, epítome del libro XXI](https://www.livius.org/sources/content/livy/livy-periochae-21-25?level=1) · [Eutropio II, 4–5](https://dcc.dickinson.edu/es/eutropius/2-4-and-5).

El repertorio incorpora ahora *una ex parte*, *aliqua ex parte*, *alia ex parte*, *in fugam conicere*, *hac re cognita* y *hac re nuntiata*. El cotejo distingue el límite temporal de *ad vesperum* y la coordinación en el Cidno. La regla de *simul ac* elimina la lectura temporal cuando enlaza los dos ablativos de ese pasaje. [Curcio Rufo, *Historias de Alejandro* III, 5](https://latin.packhum.org/loc/860/1/4).

La traducción de *praeter spem* en el episodio de la muerte de Filípides queda como sugerencia contextual. [Aulo Gelio, *Noches áticas* III, 15](https://latin.packhum.org/loc/1254/1/90/278-280%2C321-323%2C338-340%2C424-426%2C445-447%2C567-569%2C797-799%2C994-996%2C1198-1200).

## Gaffiot local

En la ficha de lectura, despliega **Diccionario Gaffiot local** y pulsa **Descargar e instalar Gaffiot**. La descarga es explícita, se hace directamente desde la revisión original fijada del repositorio de Gaffiot y verifica el tamaño y la huella del blob antes de importar. Si falla la red o la verificación, conserva cualquier diccionario instalado y permite reintentar o usar **Importar JSON**. La operación se realiza una vez por dispositivo y no modifica el paquete sin conexión. El diccionario también se puede importar manualmente desde la ficha de lectura. El worker conserva el archivo original en IndexedDB bajo `scrinium-lexico-gaffiot-v1` y sólo prepara el índice al consultar. El paquete contiene el código y repertorio propio. El diccionario queda fuera de las copias locales y de Dropbox.

El JSON cotejado contiene 72.163 filas, 26.712.708 bytes y tiene la huella de blob Git `3d83c5cb082d1d3ee64c32a939857f784461d336`. El cotejo conserva el ID repetido de origen 72213 y los dos homógrafos de *Cæsar*. © Gérard Gréco, 2015–2016, y atribución de datos a Gérard Gréco, Mark De Wilde, Bernard Maréchal y Katsuhiko Ôkubo, edición komarov-1.1 del 2 de mayo de 2016, con fuente recuperada para la conversión el 23 de octubre de 2017. [Archivo y atribución del Gaffiot numérique](https://github.com/Gaffiot/digital-gaffiot-json) · [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/).

```sh
node scripts/scrinium-lexico/verify-gaffiot.mjs /ruta/al/gaffiot.json
```

## Decisiones editoriales

Las decisiones persisten dentro del pasaje de Cuadernos o de la opción A/B de Examinator. El estado se conserva por texto exacto. Si el latín cambia, la ficha indica la existencia de las decisiones de otra revisión y permite recuperar su aplicación al volver al texto exacto. Los exámenes completos y su vocabulario se conservan en el archivo de examen y en la copia integral local. Dropbox mantiene el alcance establecido de los registros de uso de Examinator y sincroniza los cuadernos con sus decisiones.

El motor de Examinator asigna `i` al incorporar cada token al array y escribe `group` con los índices de los participantes. La proyección protege esas formas compuestas y los componentes con enclítica. Cuadernos conserva las filas históricas para las que no hay una asociación verificable por identificador de Collatinus.

## Migraciones comprobadas

La candidata docente se probó en WebKit de escritorio y con perfiles de iPad e iPhone. Se cotejaron las huellas de los bancos privados de R16 y R29 y se migraron localmente a la candidata docente en perfiles aislados de WebKit y Chromium. En ambos orígenes históricos se comprobó la conservación de una ficha editada y un cuaderno de prueba, el respeto de una retirada, la copia de recuperación y la recarga. Queda pendiente comprobar la interfaz táctil en un iPad físico.
