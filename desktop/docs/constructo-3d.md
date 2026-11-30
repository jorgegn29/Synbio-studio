# Canvas y Constructo 3D

El boton 3D del Circuit Designer abre Chassis Studio con una copia persistente del circuito. El constructo completo aparece antes del atlas celular existente.

## Representacion

- Three.js local, sin CDN, compatible con la pagina file:// y el paquete Electron.
- Una geometria seleccionable por pieza, con identificador numerado, nombre, tipo, funcion catalogada, propiedades y procedencia.
- Flechas solo para conexiones declaradas con extremos univocos. Las conexiones no resolubles se contabilizan, no se inventan.
- Regulacion, traduccion, carga funcional, vector, aislamiento y tipos personalizados. Presets y modulos se conservan como sus piezas expandidas del Canvas.
- Busqueda, filtros, separacion de categorias, orbita con arrastre o flechas del teclado, zoom y etiquetas. El inventario permite seleccionar tambien piezas con etiquetas ocultas por densidad.
- Vista y seleccion persistidas en el estado existente de Chassis Studio. Exportacion JSON del circuito y su vista.
- Al volver a Circuito se mantiene el Canvas abierto; si no existe, se restaura la copia del circuito, no se genera un cassette nuevo.

La geometria, posiciones y dimensiones son esquematicas. No son coordenadas atomicas, predicciones de plegamiento ni evidencia de expresion, interaccion o localizacion. El atlas celular conserva heuristicas conceptuales; su coherencia no equivale a validacion biologica. Las piezas desconocidas permanecen inspeccionables sin asignarles una funcion proteica inventada.

## Ejemplo y pruebas

`examples/constructo-3d-demo.json` (en la raiz del repositorio) contiene doce piezas de cinco categorias y diez conexiones, incluyendo GFP y mCherry como cargas conceptuales. No contiene secuencias experimentales.

Desde `synbio-studio`:

```sh
node --test tests/circuit-construct-3d.test.js tests/chassis-studio-workbench.test.js
```

Verificado con 30 tests: cobertura de 36 tipos y personalizados, extremos ambiguos, independencia del snapshot, dos reporteros diferenciados y restauracion exacta tras serializar el estado.

Comprobaciones de navegador: boton Canvas 3D en escritorio, seleccion, filtro de vector, cambio de pixeles al orbitar, persistencia tras recargar, retorno mediante la API compartida por la cabecera y capturas del render en escritorio y a 390 px. En movil se verificaron 12 etiquetas, pixeles coloreados y ausencia de desbordamiento del visor. No se ejecuto la suite Electron ni la suite global del proyecto. La barra lateral del Canvas tiene una superposicion movil previa; el ajuste de este cambio se limita a Chassis Studio.

## Bundle local

La dependencia `three` esta declarada en el paquete. El bundle distribuido esta en `src/vendor/three.min.js` y queda incluido por la configuracion existente `src/**/*` de Electron Builder. Para regenerarlo desde `synbio-studio`:

```sh
npm exec --yes --package=esbuild -- esbuild node_modules/three/build/three.module.js --bundle --format=iife --global-name=THREE --minify --outfile=src/vendor/three.min.js
```

El visor libera geometria, materiales, observadores y contexto WebGL al reconstruir o cerrar Chassis Studio. Si WebGL no esta disponible, muestra el error y mantiene operativo el inventario.