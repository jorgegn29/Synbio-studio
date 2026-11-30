# Atlas celular y molecular 3D

## Acceso

Abrir Chassis Studio > Modelo 3D. El atlas comparte el catalogo de organismos
y proteinas de la plataforma. El explorador de organismos y el visor de
proteinas tienen acciones para abrir la identidad elegida en el atlas.
El constructo del Circuit Canvas se conserva como una representacion separada.

## Inspeccion y fichas

- Los puntos visibles de la bacteria tienen identidad, nombre, capa y funcion
  catalogada. Los ribosomas y porinas individuales son seleccionables.
- Seleccionar un punto no aisla automaticamente su capa. Aislar y ocultar son
  acciones independientes; las capas ocultas no interceptan la seleccion.
- Las piezas procedentes del Canvas muestran su ID y propiedades originales.
- Guardar ficha conserva la seleccion, nota, procedencia y contexto en
  `synbio.studio.chassis.v1`. Las fichas se pueden exportar como JSON o eliminar.
  El archivo molecular completo no se duplica dentro de cada ficha.
- El inventario tiene busqueda y paginas de 100 puntos para estructuras grandes.

## Organismos

Las 31 entradas del catalogo tienen una representacion Three.js procedural:

- Bacterias gramnegativas: membranas, pared, nucleoide, ribosomas y transporte.
- Grampositivas: sin membrana externa gramnegativa. Corynebacterium usa una
  plantilla simplificada; su envoltura especifica no esta reconstruida.
- Mycoplasma: sin pared celular. Synechocystis: con tilacoides.
- Levaduras por gemacion y por fision: yema o plano de division respectivamente,
  con organelos eucariotas y ribosomas citosolicos 80S.
- Celulas de mamifero e insecto: nucleo, reticulo, Golgi, mitocondrias con
  crestas internas, vesiculas y citoesqueleto.
- Plantas y algas: plantilla de celula fotosintetica, con vacuola y plastidios.
  No representa todos los tejidos ni el organismo pluricelular completo.
- Sistemas acelulares: volumen de reaccion, ARN, ribosomas y componentes
  solubles ilustrativos, sin dibujar una celula intacta.

Las entradas comparten plantillas por familia; no son reconstrucciones
especificas de cepa, datos de microscopia ni modelos atomisticos. La escala,
abundancia, posicion y estado del ciclo son ilustrativos. Los marcadores
representan estructuras o poblaciones, no cada molecula individual de la celula.
Una entrada personalizada desconocida se identifica como celula generica
no clasificada; su anatomia no queda validada por el nombre.

## Editor de organismos

- Cuatro vistas: corte anatomico, superficie, transparencia y despiece.
- Camara orbital con raton o teclado, zoom, restauracion y marcadores numerados.
- Plano de corte y separacion ajustables, con controles habilitados solo
  cuando afectan al modo actual.
- Inventario con busqueda por nombre/funcion y seleccion desde modelo o lista.
- Color, tamano relativo, posicion XYZ y visibilidad de cada estructura.
- Modo de arrastre para mover la seleccion; aislamiento y vuelta al conjunto.
- Deshacer/rehacer hasta 30 ediciones; las entradas duplicadas no crean pasos.
- Exportacion de escena JSON y PNG; importacion JSON limitada a 1 MB y al
  mismo organismo. Los campos y valores se normalizan antes de aplicarse.
- Camara, visibilidad, ediciones e historial guardados por nombre en
  `organismViews` dentro de `synbio.studio.chassis.v1`. Cambiar de organismo,
  volver a Capa viva o enviar otro Canvas conserva esas escenas.
- Cuaderno de observaciones sin un segundo inventario duplicado. La ficha
  registra la edicion visual de la estructura seleccionada y no hereda una
  vinculacion ficticia con el chasis/circuito bacteriano previo.

Las ediciones no cambian secuencias, funciones biologicas ni predicciones
del circuito. No representan una intervencion experimental.

Ejemplo importable: [levadura-atlas-3d.json](../../examples/levadura-atlas-3d.json).
Seleccionar S. cerevisiae S288C y usar Importar escena JSON. La escena resalta
mitocondrias a escala visual 1.1 y conserva el conjunto celular.

## Proteinas y moleculas

El visor local 3Dmol acepta PDB/ENT, CIF/mmCIF, SDF/MOL y XYZ de hasta 2 MB.
Cada atomo expone elemento, residuo/cadena cuando existan y coordenadas.
Las representaciones son enlaces/atomos, esferas y cinta proteica.
La camara se ajusta al ancho disponible; se puede rotar, ampliar y restablecer.

Abrir una proteina con referencia PDB descarga la primera referencia catalogada
desde `https://files.rcsb.org`, con tiempo y tamano limitados. Se muestran los
identificadores UniProt/PDB. Sin red o sin referencia se conserva la identidad
y permanece disponible la importacion local. No se envian circuitos ni
secuencias del usuario al servicio. Las coordenadas descargadas quedan en el
estado local del atlas y pueden reabrirse sin descargar otra vez.

Una referencia PDB no demuestra que el constructo del usuario tenga esa
estructura o funcion. No se infiere una funcion por atomo a partir de su
posicion, ni se inventan anotaciones ausentes. Las notas son observaciones
del visor, no resultados experimentales. El almacenamiento local depende
de la cuota del navegador; las fichas importantes deben exportarse.

Ejemplo local: [agua-demo.xyz](../../examples/agua-demo.xyz), tres atomos con
geometria de demostracion, no una medicion experimental.

## Capa viva

Las cinco escenas (`display`, `skin`, `consortium`, `redress`, `locked`)
reinician los parametros propios de escena antes de aplicar su configuracion.
No acumulan modulos de la escena anterior ni heredan el fenotipo del Canvas.
El snapshot original del circuito se conserva y puede restaurarse.
Son escenas conceptuales, no predicciones validadas de comportamiento celular.
El boton Capa viva del selector permite volver a ellas desde el visor de
organismos o moleculas sin eliminar las ediciones guardadas.

## Verificacion

Desde la raiz del repositorio:

```powershell
node --test synbio-studio/tests/organism-atlas-model.test.js synbio-studio/tests/atlas-anatomy-workspace.test.js synbio-studio/tests/chassis-studio-workbench.test.js synbio-studio/tests/circuit-construct-3d.test.js
```

Resultado: 38 pruebas aprobadas, incluyendo cobertura leida del catalogo real,
edicion reversible, validacion de escenas importadas, las 25 transiciones entre
las cinco escenas e integridad del circuito original.

Recorridos comprobados en navegador con Playwright:

- Las 31 entradas del catalogo producen geometria no vacia (comprobacion de
  pixeles); las variantes comparten plantilla cuando pertenecen a la misma familia.
- Cuatro modos con renders diferentes; edicion de tamano, color, posicion,
  ocultacion, arrastre directo, deshacer/rehacer y cambio de organismo.
- Importacion del ejemplo, rechazo por identidad incorrecta, generacion de
  escena JSON y PNG valido (1149 x 620 en la comprobacion de escritorio).
- Persistencia de edicion y ficha tras recarga; ida/vuelta a Capa viva.
- Orbita y capturas a 390 px sin texto recortado ni solapamiento de marcadores.
- Clic en cada una de las cinco escenas: inventarios y actores distintos.
- Seleccion de ribosoma individual y guardado de observacion.
- Apertura de S. cerevisiae, seleccion del nucleo, aislamiento y restauracion.
- Importacion XYZ real: tres atomos y coordenadas del oxigeno.
- Descarga de GFP/1EMA: 1866 atomos, paginacion, seleccion del atomo 105 y ficha.
- Recarga seguida de apertura directa desde catalogo conserva fichas.
- Generacion del JSON de ficha y eliminacion persistente. El navegador
  integrado no expuso el evento nativo de descarga; se verifico el Blob JSON.
- Render, orbita y capturas de escritorio y a 390 px; nombres de levadura
  completos y sin desbordamiento horizontal. Capturas en `../tmp/atlas-*-mobile.png`.

Capturas del editor actual: `../tmp/organism-editor-desktop.png`,
`../tmp/organism-editor-mobile.png`, `../tmp/organism-bacteria-desktop.png`.

No se ha ejecutado el instalador ni la bateria Electron completa para este cambio.