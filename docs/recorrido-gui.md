# Recorrido por la ventana: el represilador

Esta página es un solo camino por la ventana Electron. Los ejemplos en script de `examples/repressilator/` y `examples/crispr-biosafety/` no abren esa ventana.

Los documentos de `docs/` están en inglés. Los menús de la ventana están en español, con algunos nombres de herramienta en inglés tal como están escritos en el código. Los mismos pasos, en inglés, están en [gui-walkthrough.md](gui-walkthrough.md). La ventana de escritorio no tiene un interruptor ES/EN. La preview del navegador en `web-demo/` es otra interfaz y no es este camino.

## Qué ventana

Hay dos formas de abrir una ventana, y no son la misma compilación.

**Árbol fuente.** Desde un clon de este repositorio:

```bash
cd desktop
npm ci
npm start
```

Eso arranca Electron 28.3.3. El canvas carga `desktop/src/panels/sbol-visual-glyphs-core.js` (la etiqueta script en `desktop/src/index.html`). Las formas del paso 3 son ese módulo: geometría SBOL Visual 2.3, con cada feature de secuencia apoyada en el esqueleto de ácido nucleico. `sbol-visual-glyphs-core.js` no está en el instalador de Windows `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` publicado el 17 de noviembre de 2026.

**Instalador v1.1.0.** La aplicación empaquetada es ese instalador, en la release v1.1.0. Tiene los mismos menús **Archivo**, **Diseño** y **Simulación**, el canvas de circuitos, la pestaña **PROBLEMS**, **Export Manager** y **Construct Forensics**. No contiene `examples/gui-repressilator/repressilator-canvas.bio`. Pega el archivo de abajo en **Nuevo Archivo BioScript**, o clona el repo y usa **Abrir Archivo...**. La geometría de glifos del instalador es el dibujo que salió el 17 de noviembre de 2026, no `sbol-visual-glyphs-core.js`.

**Hoja de pedido** y **Cribado de fragmentos** son botones de la pestaña COST en el fuente actual. No están en ese instalador. Este recorrido no los pulsa.

La barra de actividad tiene muchos iconos. Este camino usa dos: **Diseñador de Circuitos (Canvas)** y, en el segundo expediente, **Construct Forensics · Diseño vs. ADN observado**.

## El archivo

Abre `examples/gui-repressilator/repressilator-canvas.bio`.

Es el anillo de Elowitz y Leibler, escrito como declaraciones de partes: pLambda expresa LacI, pLac expresa TetR, pTet expresa cI, y cada proteína reprime el promotor siguiente. Las líneas `~>` son represión.

`examples/repressilator/repressilator.bio` es el archivo que compilan `synbio-lsp` y el script de Python del represilador. Sus unidades de transcripción son cadenas de flechas (`pLambda -> B0034 -> LacI -> B0015`). El parser del canvas lee una cadena como un enlace regulatorio del primer nombre al segundo y no crea partes, así que ese archivo no dibuja glifos. Para esta página usa el archivo del canvas.

## 1. Abrirlo

En la pantalla de bienvenida, pulsa **Abrir Archivo...**. El mismo comando es **Archivo → Abrir Archivo...** (Ctrl+O o Cmd+O). El filtro del diálogo lista BioScript (`.bio`). El botón **Abrir** de la barra de título también abre un archivo.

El editor sustituye la pantalla de bienvenida. La pestaña se llama `repressilator-canvas.bio`. El circuito del buffer es `circuit Repressilator`.

## 2. Dibujarlo

**Diseño → Diseñador de Circuitos (Canvas)** (Ctrl+Shift+D o Cmd+Shift+D). El icono de la barra de actividad con ese título es `data-panel="canvas"`. El elemento anfitrión es `circuitCanvasContainer`.

Al abrir el canvas se lee el editor. La pestaña OUTPUT escribe `Vista: Circuit Designer operativo` y después `Importadas 12 partes (SBOL Visual 3.0 parser) ✓`. El contador de la barra empieza por `12 partes`. El mensaje sigue diciendo «3.0»; las formas del árbol fuente salen del módulo de geometría 2.3.

De izquierda a derecha, en el orden del fuente, no en círculo:

| Nombres | Declaración | Glifo en este árbol fuente | Color en el motor |
| --- | --- | --- | --- |
| pLambda, pLac, pTet | `promoter:` | Flecha acodada. El pie del tallo está en el esqueleto. SO:0000167 | `#3fb950` |
| B0034, tres veces | `rbs:` | Semielipsoide sobre el esqueleto. SO:0000139 | `#58a6ff` |
| LacI, TetR, cI | `gene:` | Pentágono CDS. La punta de la flecha está en el esqueleto. SO:0000316 | `#d29922` |
| B0015, tres veces | `terminator:` | T cuyo tallo se detiene en el esqueleto. SO:0000141 | `#f85149` |

`gene` no es una clave de la tabla de glifos del canvas, así que esas tres partes se guardan como `cds`. El módulo de geometría alias `gene` al mismo pentágono. Los tres glifos RBS se llaman B0034, y los tres terminadores se llaman B0015. El parser no renombra duplicados.

Tres enlaces de represión usan la etiqueta **Represion** y la marca `⊣`: LacI hacia pLac, TetR hacia pTet, y cI hacia pLambda. Esos enlaces son el anillo. Las partes siguen en fila.

El mismo icono de la barra de actividad vuelve al editor. Alterna la vista.

**Diseño → SBOL Visual Diagram** abre un panel titulado **Genetic Circuit Workbench**. Ese panel no importa este archivo. Su botón **Abrir en Circuit Canvas** es otra acción. Los glifos de este archivo son el canvas del paso 2. En la pestaña SBOL/SBML, **Open SBOL Visual** también llama al canvas.

## 3. Diagnósticos

La pestaña inferior **PROBLEMS** es `data-tab="problems"`. El panel es `pane-problems`.

Para este archivo, toda source distinta de la cobertura sigue sin marcador. pLac y pTet están en la tabla de promotores como promotores de gramnegativos, y `organism: E_coli` es esa clase. pLambda no está en la tabla, así que la regla 5 no lo puntúa. No hay ADN entre comillas de 40 bp o más, así que la regla de GC de síntesis no corre. El tamaño del plásmido, la compatibilidad del promotor y la interferencia transcripcional sí corren. El presupuesto nutricional del chasis queda callado porque este archivo no declara cepa ni medio. El presupuesto de estabilidad de los reactivos queda callado porque este archivo no abre un bloque `reagents`. El reloj del banco queda callado porque este archivo no abre un bloque `protocol`. La fidelidad de ligación de los overhangs queda callada porque este archivo no abre un bloque `golden_gate`. La geometría Shine-Dalgarno queda callada porque este archivo no abre un bloque `rbs` con secuencia. La geometría del guía CRISPR queda callada porque este archivo no abre un bloque `sgrna`, `grna` o `crispr` con espaciador. La auditoría de la proteína de fusión queda callada porque este archivo no abre un bloque `fusion` con un segmento. La auditoría de cebadores de PCR queda callada porque este archivo no abre un bloque `pcr` o `primers` con un cebador. La auditoría de codones degenerados queda callada porque este archivo no abre un bloque `mutagenesis`, `saturation` o `degenerate` con un sitio. La auditoría de manufacturabilidad de síntesis queda callada porque este archivo no abre un bloque `synthesis`, `gblock` o `gene_synthesis` con una secuencia. La auditoría de brazos de homología queda callada porque este archivo no abre un bloque `homology`, `hdr`, `knockin` o `recombineering` con un brazo. La auditoría del péptido señal queda callada porque este archivo no abre un bloque `secretion`, `signal`, `signal_peptide` o `export` con un péptido o una carga. La auditoría de digestión clásica queda callada porque este archivo no abre un bloque `digest`, `restriction`, `restriction_digest` o `cloning_digest` con una enzima y un inserto. La auditoría de ARNm IVT queda callada porque este archivo no abre un bloque `mrna`, `ivt`, `in_vitro_transcription` o `transcript` con una secuencia. La auditoría óptica del panel de reporteros fluorescentes queda callada porque este archivo no abre un bloque `optics`, `fluorescence_panel` o `panel` y no coexpresa dos reporteros fluorescentes conocidos. Esa auditoría es una tabla curada de este repositorio; no es un espectro medido en instrumento ni una validación en laboratorio húmedo. La auditoría de puentes disulfuro, estado redox y cisteínas queda callada porque este archivo no abre un bloque `disulfide`, `redox`, `cysteine` u `oxidative_folding`. Esa auditoría es una heurística local sobre secuencia y metadatos de cepa y compartimento; no predice estructura 3D ni calcula un potencial redox o una energía libre. La auditoría de escisión proteolítica de tags y de la regla del extremo N queda callada porque este archivo no abre un bloque `cleavage`, `protease`, `tag_removal` o `ndegron`. Esa auditoría usa una tabla local fija de siete proteasas de laboratorio; no predice accesibilidad estructural 3D ni cinética de proteólisis, y aplica la regla N-degron clásica sobre el residuo P1' sin modelar acetilación N-terminal. La auditoría de empaquetado de vectores virales y de integridad de elementos cis queda callada porque este archivo no abre un bloque `viral`, `viral_vector`, `aav`, `scaav`, `lentivirus` o `retrovirus`. Esa auditoría es una heurística local sobre la secuencia y los metadatos declarados; no predice título viral, no modela la cápside en 3D y no es una validación en laboratorio húmedo. La auditoría de expresión libre de células TX-TL queda callada porque este archivo no abre un bloque `tx_tl`, `txtl`, `cell_free` o `cellfree`. Esa auditoría es una heurística local sobre metadatos declarados de reacciones S30, PURE y germen de trigo; no modela cinética ODE de transcripción/traducción ni un lote concreto de extracto, y no es una validación en laboratorio húmedo. La auditoría de empalme y autoescisión de inteínas queda callada porque este archivo no abre un bloque `intein`, `intein_splicing`, `self_cleavage` o `split_intein`. Esa auditoría usa una tabla local fija de Mxe GyrA, Ssp DnaB, Npu DnaE, Ssp DnaE y Mtu RecA; no modela estructura 3D ni cinética de empalme, y las juntas se juzgan con una heurística local. La auditoría de fidelidad del transcrito queda callada porque este archivo declara `organism: E_coli`, no abre un bloque `transcript_fidelity`, `mrna_fidelity` o `eukaryotic_cassette` y no declara un intrón espliceosomal. La cobertura marca esa source como `NO APLICABLE AL HUÉSPED`. Esa auditoría es una heurística local de consenso del procesamiento nuclear del pre-ARNm eucariota; no ejecuta MaxEntScan ni SpliceAI y no es una validación en laboratorio húmedo. La auditoría de sequones de N-glicosilación queda callada porque este archivo no abre un bloque `glycosylation`, `n_glycan`, `sequon` o `nglycosylation`. Esa auditoría escanea Asn-X-Ser/Thr en la proteína declarada; no predice ocupación del sitio, ni tipo de glicano, ni accesibilidad 3D, y la O-glicosilación queda fuera de alcance. La auditoría de toehold switches queda callada porque este archivo no abre un bloque `toehold`, `toehold_switch`, `toehold_sensor` o `riboregulator_toehold`. Esa auditoría revisa el interruptor y el disparador declarados con los hechos locales de Green 2014; no calcula energía libre, no predice ON/OFF y no diseña la secuencia. No está en el instalador de Windows `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` publicado el 17 de noviembre de 2026.  La auditoría de recombinasas sitio-específicas, integrasas de serina y landing pads queda callada porque este archivo no abre un bloque `recombinase`, `integrase`, `landing_pad`, `rmce` o `site_recombination`. Esa auditoría es una heurística local sin red y sin validación en laboratorio húmedo; no reescribe secuencias. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. La auditoría de ribozimas hammerhead queda callada porque este archivo no abre un bloque `hammerhead`, `hammerhead_ribozyme`, `ribozyme_hammerhead` o `hhr`. Esa auditoría revisa el núcleo catalítico y el triplete de corte declarados; no calcula energía libre, no predice la velocidad de corte y no diseña la secuencia. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. La auditoría del pegRNA de prime editing queda callada porque este archivo no abre un bloque `pegrna`, `prime_editing`, `prime_edit` o `pegRNA`. Esa auditoría revisa el PBS, la RTT, la edición y, si está declarado, el nick de PE3; no calcula eficiencia, no predice off-targets genómicos y no diseña el pegRNA. No es la regla 30. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. La auditoría de la ventana de un editor de bases queda callada porque este archivo no abre un bloque `base_editor`, `base_editing`, `cbe` o `abe`. Esa auditoría revisa la ventana de edición, las bases colaterales, el contexto de un CBE y, si están declarados, el PAM y la variante de Cas; no calcula eficiencia, no predice off-targets genómicos y no diseña la guía. No es la regla 30 ni la regla 50. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. La auditoría de riboswitches queda callada porque este archivo no abre un bloque `riboswitch`. Esa auditoría revisa la clase de ligando, la secuencia de un aptámero de teofilina si está declarada, la plataforma traslacional cuando es una secuencia y el Kd o el dynamic_range declarados; no predice ON/OFF, no calcula Kd y no pliega. No es la regla 47 ni el plegado de `rna-structure-engine.js`. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. La auditoría de expansión del código genético queda callada porque este archivo no abre un bloque `genetic_code_expansion`, `amber_suppression` o `ncaa_incorporation`. Esa auditoría revisa el codón reasignado, los sitios en marco, el stop terminal, las notas de factores de liberación bacterianos, la ortogonalidad conocida par↔huésped, las asignaciones ncAA duplicadas, el marco de los cuádruples y las notas de NMD en eucariotas. Es una heurística local sin red y sin validación en laboratorio húmedo. No genera secuencias, no diseña pares aaRS/tRNA y no predice eficiencia de incorporación. Los alias cortos `gce` y `ncaa` no la abren. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. Un ejemplo que funciona tal cual es `genetic_code_expansion amber { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG ncaa: pAzF orthogonal_pair: "Mj-TyrRS/tRNA" host: E_coli rf1_deleted: true }`. La auditoría de quorum sensing queda callada porque este archivo no abre un bloque `quorum_sensing`, `cell_signaling`, `cell_communication` o `qs`. Esa auditoría revisa una sintasa, una señal, un receptor y un promotor declarados. Es una heurística local sin red y sin validación en laboratorio húmedo. No predice concentraciones y no inventa vidas medias de AHL. Está en el repositorio y no en el instalador `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026. Un ejemplo que funciona tal cual es `quorum_sensing lux { synthase: LuxI receptor: LuxR signal: 3-oxo-C6-HSL promoter: pLux host: E_coli }`. El resto queda callado.

`BioDiagnostics.runDiagnostics` devuelve entonces dos marcadores de cobertura, `W-COV` e `I-COV`, source `DiagCoverage`. La cabecera no es un pase en blanco. Lee:

`Sin problemas en las 3 comprobaciones ejecutadas; 48 calladas.`

La lista muestra ese aviso y esa nota. Un buffer vacío, sin ningún marcador, usa la misma frase y después `Sigue escribiendo para mantener los paneles sincronizados.`

Mientras responde un servidor de lenguaje, la misma cabecera puede leer `Validacion LSP en curso` y luego `Diagnosticos sincronizados`. Un mensaje de compilador en esa lista viene de `synbio-lsp`. Las reglas biológicas de arriba son aparte. **Simulación → Compilar Circuito** (Ctrl+Shift+B o Cmd+Shift+B) ejecuta el pipeline de Rust cuando el puente Electron está conectado, y la vista previa interna cuando no lo está.

## 4. Vista previa SBOL y exportación

La pestaña inferior **SBOL/SBML** es `data-tab="sbol-sbml"`. El encabezado izquierdo es **SBOL 3.0**. Con el archivo abierto, la vista previa en vivo sustituye `Compile to generate SBOL output…`. El id del componente de la vista previa es `Repressilator`, y los nombres de feature son los promotores, los RBS, los genes y los terminadores del buffer.

**Archivo → Exportar SBOL3...** abre **Multi-Format Export Manager**. El mismo panel se abre con **Exportar FASTA...** y **Exportar GenBank...**. El menú no escribe un archivo por sí solo.

En **Formato de salida**, elige **SBOL3 (.xml)**. En **Contenido**, deja **Diseño actual**. Pulsa **📤 Exportar**.

La descarga es `synbio-export.sbol.xml`. La línea del informe es `Diseño detectado: 12 componentes`.

El documento es un Component compuesto, display id `Repressilator`, con 12 SubComponents. Un nombre repetido conserva el título y gana un sufijo en el display id: los RBS son `B0034`, `B0034_2` y `B0034_3`; los terminadores son `B0015`, `B0015_2` y `B0015_3`. Los promotores usan SO:0000167, los RBS usan SO:0000139, las líneas `gene:` usan el rol CDS SO:0000316, y los terminadores usan SO:0000141. Este archivo no da secuencia a ninguna de esas partes, así que el documento queda sin secuencia (no sbol:Sequence) y no lleva `elements`.

Tres interacciones usan inhibición `SBO:0000169`. Sus display ids son `inhibition_0`, `inhibition_1` e `inhibition_2`: LacI inhibe pLac, TetR inhibe pTet, y cI inhibe pLambda. Cada participación apunta al SubComponent (`sub_LacI`, `sub_pLac`, y el mismo patrón en las otras dos).

Ese recolector está en este árbol fuente. El instalador v1.1.0 `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` del 17 de noviembre de 2026 sigue escribiendo un solo `EditorSequence` con las letras A/C/G/T/U/N del buffer. Los archivos con cadenas `name ->` o con `let name: Promoter = ...` conservan esa ruta de exportación anterior, incluida una secuencia tomada del editor cuando la parte no tiene la suya.

## 5. Un segundo expediente: Construct Forensics

Este expediente no es el represilador. El lote es dato sintético de `demo()` en `desktop/src/panels/construct-forensics-core.js`. El mismo lote está en el instalador v1.1.0.

Pulsa el icono **Construct Forensics · Diseño vs. ADN observado** (`data-panel="construct-forensics"`). La cabecera dice **Construct Forensics**. Pulsa **Investigar lote de ejemplo →** (`data-cf="demo"`). En un expediente vacío la auditoría arranca sola. Aparece la etiqueta **Datos sintéticos**, y la línea de contexto es `Lote de demostración 07 · Datos sintéticos de demostración`.

La corrida compara 2 referencias con 9 muestras (18 comparaciones). Las referencias son **Diseño A · Reportero** y **Diseño B · Reportero alternativo**.

Abre **02 Matriz del lote**. El título es **Matriz de identidad**. Las cifras son **MUESTRAS AUDITADAS** 9, **COINCIDEN CON EL DISEÑO** 2, **COINCIDEN CON OTRO DISEÑO** 1 y **REQUIEREN REVISIÓN** 6.

| Muestra | Veredicto |
| --- | --- |
| A01 · Origen desplazado | Coincidencia exacta, frente a Diseño A. La celda dice **Exacta**. |
| A02 · Hebra inversa | Coincidencia exacta, frente a Diseño A. |
| A03 · Discrepancia de identidad | Coincide con otra referencia. La nota es `Coincidencia exacta con R2`. |
| C01 · Evidencia parcial | Lectura parcial |

Las otras cinco muestras son **Revisar diferencias**. Una celda que no es exacta muestra un porcentaje de cobertura. **Exportar matriz CSV** descarga la matriz. La nota bajo la tabla dice que una coincidencia exacta no identifica el tubo.

**Usar archivo activo** interpreta el buffer del editor como ADN. El archivo del represilador no es un FASTA ni un GenBank. Deja ese botón para un archivo de secuencia.

## Nombres que cita esta página

`examples/gui-repressilator/repressilator-canvas.bio`
`examples/repressilator/repressilator.bio`
`circuitCanvasContainer`
`pane-problems`
`data-panel="canvas"`
`data-panel="construct-forensics"`
`data-tab="problems"`
`data-tab="sbol-sbml"`
`data-cf="demo"`
`sbol-visual-glyphs-core.js`
`SynBio-Studio-1.1.0-Windows-x64-Setup.exe`
