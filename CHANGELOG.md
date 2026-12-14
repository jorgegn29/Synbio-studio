# Changelog

All notable changes to SynBio-LLVM will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed
- Export Manager reads `promoter:`, `rbs:`, `gene:`, and `terminator:` lines, the same declarations the canvas parser reads. `examples/gui-repressilator/repressilator-canvas.bio` downloads `synbio-export.sbol.xml` as one `Repressilator` component with 12 SubComponents (SO:0000167, SO:0000139, SO:0000316, SO:0000141) and three inhibition interactions (`SBO:0000169`). Repeated names keep their title and take display ids `B0034`, `B0034_2`, `B0034_3`, `B0015`, `B0015_2`, and `B0015_3`. A part with no sequence does not get a Sequence. `name ->` chains and `let name: Type = ...` keep the previous part list. This collector is not in the v1.1.0 Windows installer published on 17 November 2026.
- The Node 18 heap check treated a garbage-collection drop as growth (`Math.abs`). It now fails only when the measured heap grows by 10 MB or more. The preview English suite loads the webview HTML in the same Mocha process, which made that drop show up on Node 18.
- The browser preview keeps Spanish copy out of an English UI. The shell, the extracted client webviews, explorer labels, canvas captions, and form defaults go through the existing phrase map and line rules (`client/src/en-phrases.json`, `client/src/en-line-rules.json`). English is still the default unless the browser language is Spanish or the saved choice is `es`. This is the source repository and the web preview, not the Windows installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` published on 17 November 2026.
- The DOE table button called `generateDoeRuns`, which was not defined. It now writes the full factorial with replicates nested under each combination. `randomization_seed` is not used for that table. **Auto-asignar runs DOE** uses it for the plate-audit swaps.
- SBML export closes regulatory feedback. A repressor in `LacI ~> pLac` is the protein species of the transcription unit that expresses LacI. It is no longer a separate boundary species fixed at 0. A regulator that no unit produces is still an external boundary species named `regulator_<name>`. Repressed and activated transcription laws include a basal term `k_leak_<unit>` whose default value is 0, so an export that does not set it matches the previous Hill term numerically.
- `examples/repressilator/repressilator.bio` is the Elowitz ring: pLambda drives LacI, pLac drives TetR, pTet drives cI, and each protein represses the next promoter. The previous file was a LacI–TetR pair plus a self-repressed cI.

### Added
- Presupuesto de muestreo de bibliotecas en `desktop/src/panels/library-sampling-core.js`. No es un diagnóstico de geometría de secuencia ni un diseñador de oligonucleótidos. Lee un bloque `library` con un esquema de saturación (`NNK`, `NNS`, `NNN`, `NDT`, la mezcla 22c-trick o la mezcla small-intelligent), un producto de factores (`factor nombre: niveles`) o variantes con peso. Separa las dos cuentas que Patrick, Firth y Blackburn (2003, Protein Eng. 16:451-457, doi:10.1093/protein/gzg057) distinguen: la cobertura esperada, que en una biblioteca equiprobable es la probabilidad de haber incluido una variante concreta, y la probabilidad de que estén todas. La primera usa extracciones independientes, 1−(1−1/V)^L. La segunda, con como máximo 64 variantes y 5000 extracciones, es el recuento exacto de ocupación; por encima usa la aproximación de Feller (1968, vol. 1, cap. IV.2), exp(−V e^{−L/V}), y esa aproximación no se convierte en error. Para aminoácidos de distinta probabilidad usa inclusión-exclusión por clases cuando el recuento cabe. `E-LIB-DEPTH` solo si el bloque declara `target` y un tamaño de muestra y la métrica elegida (`fraction`, `rarest` o `complete`) queda por debajo en un cálculo exacto. `W-LIB-RARE` es el caso en que la cobertura esperada llega al target y la variante más rara no. `W-LIB-PLATE` compara colonias con pocillos útiles. `W-LIB-APPROX` avisa cuando la aproximación de Feller queda bajo el target, sin cerrarlo como fallo. `I-LIB-STOP` es la fracción de extracciones con un codón de parada, un conteo del código estándar, no un descarte. El 0,95 no es un target por defecto. Para NNK (32 codones) el menor entero con cobertura esperada de al menos 0,95 es 95; 94 se queda en 0,949. La biblioteca completa al 0,95 exige 203 por el recuento exacto, no por la aproximación, que pediría 206. Las bases degeneradas equiprobables son un supuesto heurístico: Acevedo-Rocha, Reetz y Nov (2015, Sci. Rep. 5:10654, doi:10.1038/srep10654) midieron sesgo de cebador y este módulo no lo corrige. La mezcla 12:9:1 es Kille et al. (2013, ACS Synth. Biol. 2:83-92, doi:10.1021/sb300037w). La mezcla 12:6:1:1 es Tang et al. (2012, BioTechniques 52:149-158, doi:10.2144/000113820). Las letras degeneradas son NC-IUB (1985, Biochem. J. 229:281-286, doi:10.1042/bj2290281). Los aminoácidos son el código estándar, un conteo, no una frecuencia genómica; los códigos variantes que revisan Osawa, Jukes, Watanabe y Muto (1992, Microbiol. Rev. 56:229-264, doi:10.1128/mr.56.1.229-264.1992) no se aplican. No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. La regla 21 de `bio-diagnostics-engine.js` (source `LibrarySample`) publica esas marcas cuando hay un bloque `library`. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Auditoría de coexistencia de plásmidos en `desktop/src/panels/plasmid-coexistence-core.js`. No es un diagnóstico de geometría de secuencia. Lee bloques `plasmid` (varios bloques son una cotransformación; dos orígenes dentro de un plásmido son un solo replicón, un transbordador) y las claves que el repo ya usa (`origin`, `marker`, `resistance`, `antibiotic`, `organism`, `host`, `codon_host`). `E-COEX-INC` es el mismo grupo de incompatibilidad: pUC, pBR322, pMB1, pBluescript y pET comparten el RNA I de ColE1 (Bolivar et al. 1977, Gene 2:95-113; Yanisch-Perron, Vieira y Messing 1985, Gene 33:103-119; Tomizawa e Itoh 1981, PNAS 78:6096-6100). `I-COEX-PAIR` es la pareja que un criterio de homología marcaría mal: p15A con ColE1. Chang y Cohen (1978, J. Bacteriol. 134:1141-1156, Tabla 4) midieron compatibilidad y 18 copias por cromosoma de pACYC184 en E. coli C600 (±10%). Ese entero es una medida, no un umbral. Bird (1981, J. Bacteriol. 145:1305-1309) describió la homología, y Selzer, Som, Itoh y Tomizawa (1983, Cell 32:119-129) sitúan la incompatibilidad en el RNA I. `I-COEX-UNCITED` es otra pareja de grupos distintos: no se marca incompatibilidad y no se certifica la coexistencia. `E-COEX-HOST` es un origen fuera del dominio en el que se ensayó (Beggs 1978 para el círculo 2μm en S. cerevisiae; Ehrlich 1978 para pC194 en B. subtilis; Keggins, Lovett y Duvall 1978 para pUB110, unas 50 copias por cromosoma en B. subtilis, medida y no umbral). `W-COEX-HOST` es un huésped que no está en el ensayo citado; no se afirma que falle. `W-COEX-MARKER` es la misma clase de selección (bla, nptII, cat, tetA, aadA, ermC y el resto, cada una con su artículo). `W-COEX-SELECT` sin marcador en una cotransformación es heurístico y no calcula una tasa de pérdida. En el huésped declarado solo cuenta el origen que encaja: dos transbordadores ColE1+2μm chocan por ColE1 en E. coli y por el círculo 2μm en levadura (Futcher y Cox 1984). No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. La regla 20 de `bio-diagnostics-engine.js` (source `PlasmidCoex`) publica esas marcas. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Diagnóstico de la geometría del terminador intrínseco en `desktop/src/panels/intrinsic-terminator-core.js`. Lee solo la secuencia escrita dentro de un bloque `terminator` (`sequence:`, `sequence nombre =`, `data:`), no la de un `gene`, un `cds`, un `promoter` ni un `sequence nombre =` suelto, y no la de una línea `terminator: B0015` sin bloque. Una horquilla candidata usa el filtro de Kingsford, Ayanbule y Salzberg (2007, Genome Biol. 8:R22, doi:10.1186/gb-2007-8-2-r22): bucle de 3 a 13 nt, cada lado del tallo de al menos 4 nt (su Figura 1; el texto de métodos que descarta tallos de longitud ≤ 4 no se usa), puntuación ≤ −2 con su Tabla 1 (G-C −2.3, A-T −0.9, G-T 1.3, desapareamiento 3.5, hueco 6.0, bucle 1·(n−2)). `W-TERM-UTRACT` es esa horquilla seguida de 15 nt con 3 o menos T, en un huésped E. coli declarado: en la biblioteca sintética 1 de Chen et al. (2013, Nat. Methods 10:659-664, doi:10.1038/nmeth.2515, nota suplementaria 6) esos U-tracts dieron TS ~ 1. Contar esas uridinas en la ventana de 15 nt del U-score de d'Aubenton Carafa, Brody y Thermes (1990, J. Mol. Biol. 216:835-858), tal como lo reescriben Chen (nota suplementaria 3) y Kingsford (ecuación 1), es heurístico. `W-TERM-STEM` es la ausencia de horquilla candidata. Los dos son avisos, no errores, y no predicen fuerza: la misma nota 6 dice que un U-tract perfecto no basta, y la nota 3 dice que TS no correlaciona con ΔG ni con la longitud de la horquilla. `I-TERM` es informativo: no hay `organism`, `host` ni `codon_host`; el huésped no es E. coli; el literal no es ADN puro; tiene menos de 11 bp; la cola no llega a 15 nt; la hebra no se reconoce; o el literal pasa de 2000 bp. Levadura, mamífero y planta no reciben marca. `strand: -` (también `reverse` o `complement`) puntúa el complemento inverso. El tope de 100 nt por horquilla, en lugar del filtro genómico de 59 nt, y la constante del bucle ilegal son heurísticos. No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. La regla 19 de `bio-diagnostics-engine.js` (source `TermGeom`) publica esas marcas. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Diagnóstico de la geometría σ70 del promotor en `desktop/src/panels/sigma70-promoter-core.js`. Mide el espaciador entre los hexámeros -35 (TTGACA) y -10 (TATAAT) de una secuencia escrita dentro de un bloque `promoter`, con `sequence:`, `sequence nombre =` o `data:`. No lee la secuencia de un `gene`, un `cds` ni un `sequence nombre =` suelto, así que un CDS no se trata como promotor. `W-SIGMA-SPACER` es un espaciador de 12–14 o de 20–23 bp en un huésped E. coli declarado: fuera de la ventana en la que Klein et al. (2021, Sci. Rep., doi:10.1038/s41598-021-03817-4) vieron expresión alta, y fuera del 17±1 bp que agrupa el 92% de 263 promotores (Harley y Reynolds, 1987, Nucleic Acids Res. 15:2343-2361). Es un aviso, no un error, y no predice un factor de expresión. `I-SIGMA-SPACER` es 15 o 19 bp: fuera de ese 92% y dentro de la ventana de expresión alta. 16, 17 y 18 bp no emiten marca. `I-SIGMA` es informativo: no hay `organism`, `host` ni `codon_host`; el huésped no es E. coli; el literal no es ADN puro (el marcador de posición `TTGACA-N17-TATAAT` no se aplasta a un espaciador falso); o las cajas no alcanzan el umbral heurístico de 3/6 por hexámero y 7 identidades en total. Levadura, mamífero y planta no reciben marca. Una secuencia que empieza por el promotor de T7 (`TAATACGACTCACTATA`) no se puntúa (Studier y Moffatt, 1986, J. Mol. Biol. 189:113-130). El TG de -15/-14 se informa y no cambia la banda (Mitchell et al., 2003, Nucleic Acids Res. 31:4689-4695). La penalización que elige entre alineamientos competidores es heurística y no es el alineador de Harley y Reynolds, que usaba el sitio de inicio; ese offset no se juzga porque estos bloques no lo declaran. No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. La regla 18 de `bio-diagnostics-engine.js` (source `Sigma70`) publica esas marcas. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Diagnóstico de sitios de restricción afectados por la metilación Dam/Dcm del huésped en `desktop/src/panels/methylation-sensitivity-core.js`. Lee las secuencias que el repo ya reconoce (`sequence nombre = "..."`, `sequence: "..."`, `data:` dentro de un bloque `sequence`, y la secuencia de `part` en `assembly`), el huésped (`organism`, `host`, `codon_host`) y las enzimas de `digest` en `verify`, de `enzyme:` en bench/plan/assembly/verify, de `aliquot` en `plan`, y del stock enzimático de `desktop/lab.capabilities.json` cuando el nombre está en la tabla. `W-METH-BLOCKED` es un sitio bloqueado por Dam (GATC) o Dcm (CCWGG) en un huésped E. coli declarado, incluido el solapamiento (XbaI en `TCTAGATC` o `GATCTAGA`, ClaI en `GATCGAT` o `ATCGATC`) y no solo el sitio contenido (BclI, MboI, EcoRII, PspGI). `W-METH-DPNI` es DpnI, que solo corta GATC metilado por Dam, usado en un huésped que no metila. `I-METH` es informativo: la tabla se recorre cuando el diseño no nombra ninguna enzima de esa tabla, y como mucho un aviso si el huésped no está declarado. Levadura y el resto de huéspedes no metilantes del repo no reciben avisos de bloqueo. Cada regla cita NEB o REBASE (EcoRII, la ficha de Thermo Scientific ER1921 y el sitio de REBASE). No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Diagnóstico de interferencia transcripcional en `desktop/src/panels/transcription-interference-core.js`. Reconstruye cada unidad (promotor, partes intermedias, terminador) con la sintaxis que el repo ya lee: líneas `promoter:`, `rbs:`, `gene:`, `terminator:`, bloques, `sequence name = "..."`, `sequence: "..."`, y cadenas `->`. `strand:` (+, -, forward, reverse, complement) fija la hebra; si no está declarada, la unidad va en la hebra directa y el informe lo dice como supuesto (`I-TXI`), sin inventar choques de hebras opuestas. `W-TXI-READTHROUGH` es un tándem en la misma hebra: sin terminador el transcrito sigue por completo; con terminador, la fracción sale de `terminatorLeakage` en `sim-engine.js` (BBa_B0010 0.03, BBa_B0012 0.15, BBa_B0015 0.004, BBa_B1002 0.05, BBa_B1006 0.10, y 0.05 si el nombre no está en la tabla). Avisa cuando el terminador es más laxo que ese valor por defecto o cuando hay que usarlo por no reconocerlo, y dice que es una estimación del registro iGEM, no una medida. `W-TXI-CONVERGENT` son dos unidades declaradas en hebras opuestas que terminan una frente a la otra sin un terminador bidireccional entre ellas. `W-TXI-DIVERGENT` son dos promotores que arrancan en sentidos opuestos y quedan cabeza con cabeza sin partes entre ellos. Un `plasmid`, un `origin`, o un LOCUS circular cierra la última unidad sobre la primera. La regla 16 de `bio-diagnostics-engine.js` (source `TxInterference`) publica esos avisos. No reescribe secuencias ni toca `synbio.lock` ni los formatos de exportación. Está en el repositorio y no en el instalador SynBio-Studio-1.1.0-Windows-x64-Setup.exe del 17 de noviembre de 2026.
- Codon-harmonization diagnostic in `desktop/src/panels/codon-harmonization-core.js`. For a CDS whose origin organism and host organism are declared (`origin_organism`, `source_organism`, `native_organism`, or `codon_origin`, plus `organism` or `host`), each codon is scored with Sharp & Li relative adaptiveness on the Kazusa tables already embedded in `bio-multicursor-engine.js`. A codon with w ≤ 0.30 is the rare class and a codon with w ≥ 0.70 is the common class. `W-HARMON-LOST` is a source rare codon that is common in the host. `W-HARMON-NEW` is a source common codon that is rare in the host. A profile with neither crossing is `HARMON`. The message names the host codon whose w is closest to the source w and the rarity class that synonym actually falls in. A sequence literal is read in both forms already used in the repo, `sequence name = "ATG..."` and `sequence: "ATG..."`. It is scored when it is a CDS: a gene or cds block, a `cds` keyword, or one reading frame (length a multiple of 3, ATG at the start, any in-frame stop on the final codon; a 5' fragment with no stop still counts). Promoter, RBS, terminator, and other non-coding literals are ignored with no diagnostic. Block comments are ignored. Origin and host declarations are read from the whole file before the CDS lines are scored. The CDS is not rewritten, no codon table is added, and the `synbio.lock` signature and the export formats are unchanged. Diagnostics rule 15 (source `CodonHarmon`) runs only when an origin organism is declared. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Desktop window walkthrough for the Elowitz repressilator: [docs/gui-walkthrough.md](docs/gui-walkthrough.md) and [docs/recorrido-gui.md](docs/recorrido-gui.md), with the canvas file `examples/gui-repressilator/repressilator-canvas.bio`. The page follows Archivo, the circuit canvas, PROBLEMS, Export Manager, and the synthetic Construct Forensics batch, using the labels in the Electron window. Root docs stay English; the Spanish page matches the Spanish menus. Glyph shapes in the page are `sbol-visual-glyphs-core.js` in this source tree, which is not in the v1.1.0 Windows installer published on 17 November 2026. `desktop/test/gui-walkthrough.test.js` fails if a cited label disappears or the canvas file no longer parses to that circuit.
- SBOL Visual glyph geometry in `desktop/src/panels/sbol-visual-glyphs-core.js`. One module draws the sequence-feature glyphs for the desktop canvas, the SBOL Visual engine, the TypeScript renderer, and the browser demo. Shapes and backbone anchors follow SBOL Visual 2.3 and the SynBioDex reference SVGs: the promoter is a bent arrow with its stem foot on the backbone, the ribosome entry site is a half-ovoid sitting on the backbone, the CDS is the recommended pentagon with the arrow tip on the backbone, the terminator is a T whose stem stops at the backbone, the operator is an open cup the backbone crosses, and the origin of replication is a circle centered on the backbone. Reverse strand is a 180° turn. `audit` rejects a sideways triangle used as a promoter, a terminator stem that crosses the backbone, and a CDS whose tip misses the backbone. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Evolutionary generation budget in `desktop/src/panels/evo-stability-core.js`. It reports the generations until a construct is half functional, and the generations the user's protocol spends on preculture, dilution passages, and scale-up. Hotspots are direct repeats, homopolymers, hairpins, simple repeats, and duplicated parts, weighted by length and spacing. Repeat length is the shared stretch from `assembly-screening-core.js`. Synthesis complexity comes from `synth-providers.analyzeComplexity`. The selection coefficient uses `bio-outline-engine.js` `workbenchBurdenScore`, `explorer-data.js` `inferBurden`, and `multiscale-engine.js` `Coupling.cellularToPopulation` (its `burdenCoeff` of 0.001) at the origin copy number. Protocol steps are the `protocol_link` shape stored by `experiments-engine.js`. `E-EVO` means one uninterrupted stretch of that protocol is longer than the half-life. `W-EVO` names a hotspot that holds at least 25% of the mutation offer. The repair diff diversifies a repeat, applies a synonymous change that breaks a homopolymer, lowers copy number, or switches the circuit to inducible. It does not edit a fixed span, and it raises the half-life. A sequencing or replating checkpoint is listed separately, at the half-life, when the protocol still overruns; inserting it removes `E-EVO` without changing the design half-life. The token is `DBTL-EvoBudget`. It is part of the `synbio.lock` signature when a caller passes `evoBudget`. Diagnostics rule 14 (source `EvoStability`) runs when an `evo` block is present. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Context passports show the absolute calibration used for a characterized value. `formatCalibration` and `toProv` record the unit (MEFL or nM), `factor`, `factorSe`, gain, lot, reader, calibration date, and the absolute readout. `checkDesign` emits `E-CAL-MISMATCH` (error) when a design mixes calibrations that differ in gain, unit, lot, or reader, or whose factors differ by more than 1e-6 × max(|factor|, 1), and when a calibration is expired. Expiry reuses `AbsoluteUnitsCore.expiryOf`: fluorescence older than 1 day, absorbance older than 7 days, unless `maxAgeDays` is set. A calibration dated after the assay is the same error. `W-CAL` remains an info marker when the fit is not reliable. The 0..1 context score is unchanged. Diagnostics rule 6 forwards `E-CAL-MISMATCH`. Editor fields `assay_date` and `max_age_days` set the assay day and the age override. The SBOL PROV activity description includes the same calibration line. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Plate spatial-confounding and power audit in `desktop/src/panels/plate-doe-audit-core.js`. It reads the DOE already stored on `exp.doe` and `exp.plate.wells`. For each factor it reports the uncertainty coefficient against row, column, border ring, quadrant, pipetting/reading order, and plate. `E-DOE` means that coefficient is 1, so the factor effect is not separable from that spatial gradient. `W-DOE` reports controls sitting on the border ring and replicate wells that share an edge. The minimum detectable fold uses the lognormal two-sample formula with a measured CV from `absolute-units-core.js` (`blankStats` via `fitCalibrant`, or `predictionSe` over the converted value) and the replicate count. α = 0.05 and power = 0.80 are the conventional defaults and can be overridden. If no measured CV is present, the audit warns and does not assume one. The repair is a seeded list of well swaps. The seed is `doe.randomization_seed`, drawn with `seeded-prng.js`. Swaps do not move a blocked well, do not cross a reserved border, and do not split a full column when the Opentrons pipette has one channel per row. **Auto-asignar runs DOE** applies that diff. The result is a `DBTL-PlateAudit` trailer and part of the `synbio.lock` signature when a caller passes `plateAudit`. Diagnostics rule 12 (source `PlateDOE`) runs when a `doe` block is present. The plate map shows the alias matrix and the diagnostics. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Per-fragment biosafety screen in `desktop/src/panels/fragment-biosafety-screen-core.js`. After a synthesis partition exists, each fragment sequence is screened on its own. Fragment ids are the `fragment_N` ids from the order sheet. An exact match to a caller concern or to a signature in `BioSafetyEngine.SELECT_AGENT_SIGNATURES`, on either strand, is `E-FSCR-HIT` and that fragment fails. `BioSafetyEngine.screenSelectAgents` supplies `W-FSCR-HOMOLOGY` when the k-mer alert is not clear and no exact signature was found. `E-FSCR-ENGINE` means the select-agent screen could not run, and the report is not a clearance. `E-FSCR-PARTITION` means there is no orderable partition, so per-fragment screening did not run. `W-FSCR-SHORT` means the fragment is below the 20 bp minimum of `screenSelectAgents` and the exact comparison still ran. The text, CSV, and JSON reports list fragment id, length, the SHA-256 sequence hash from the lockfile hasher, pass/fail, matched signature ids and coordinates, method `exact-signature+screenSelectAgents`, version `fragment-biosafety-screen@1`, the timestamp, and the `synbio.lock` signature when one was passed. The token is `DBTL-FragScreen`. It is part of the `synbio.lock` signature when a caller passes `fragScreen`. The order-sheet CSV header includes that token when `evaluateSource` runs, or when `build` is given `fragScreen`. The Cost pane and the Export Manager expose **Cribado de fragmentos**. Diagnostics rule 13 (source `FragScreen`) runs when a `synthesis` block is present. The screen does not choose a cut. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Fragment order sheet in `desktop/src/panels/fragment-order-sheet-core.js`. Given a synthesis partition, it writes one CSV row per fragment (id, length, sequence, sequence hash, GC, complexity score, suggested provider, price from the existing `PRICING` tables, and the entry and exit overhangs), a junction map that marks overlaps `assembly-screening-core.js` calls non-unique, and one SBOL3 document per fragment through `SBOLExport.exportReviewed`. `E-ORD-PARTITION`, `E-ORD-REPRO`, and `E-ORD-PROVIDER` make the sheet not valid. `E-ORD-REPRO` is an export withheld by `E-REPRO`. `W-ORD-PRICE` means the chosen quote is above the cheapest catalog quote by more than the existing IDT complex surcharge. `W-ORD-JUNCTION` is a non-unique overhang. `W-ORD-LENGTH` means the fragment is within one assembly overlap of that product's `maxLen`. The CSV header carries the `synbio.lock` signature and the existing DBTL trailers, including `DBTL-SynthPartition`. Diagnostics rule 11 (source `FragmentOrder`) runs when a `synthesis` block is present. The Cost pane and the Export Manager expose **Hoja de pedido**. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Synthesis partition planner in `desktop/src/panels/synthesis-partition-core.js`. It searches cut points so each fragment passes `synth-providers.analyzeComplexity` and a price tier from the existing `PRICING` tables, and so overlaps are mutually unique under `assembly-screening-core.js`. `E-SYN` means no orderable partition. `W-SYN` names a fixed cut that leaves a fragment too complex, a local-GC hotspot, or a cross-hybridizing overlap, and the cut that replaces it. A cut that would split a regulated signature across a junction is not recommended; the whole construct and each fragment are screened. The chosen partition is a `DBTL-SynthPartition` trailer and part of the `synbio.lock` signature when a caller passes `partition`. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Absolute-unit calibration in `desktop/src/panels/absolute-units-core.js`. A fluorescein or particle dilution series is blank-subtracted, trimmed where the top saturates or the bottom sits in the blank noise, and fit with Huber least squares on the longest window of at least 4 levels whose R² on the level medians is at least 0.98. Fluorescence becomes MEFL and absorbance becomes particle equivalents via `absolute = (signal - blank - intercept) / slope`. The factor is `1/slope`, with its standard error. Converted wells, time series, and cytometry distributions carry that uncertainty. `E-CAL-R2`, `E-CAL-POINTS`, `E-CAL-GAIN`, `E-CAL-INSTRUMENT`, and `E-CAL-EXPIRED` withhold the number. `E-CAL-RANGE` and `W-CAL-SAT` keep an extrapolated number and mark it unreliable. `W-CAL-BLANK` and `W-CAL-CARRY` are warnings. The default expiry is 1 day for fluorescence and 7 days for absorbance. `characterize` stores instrument, gain, lot, date, factor, and factor error on a context passport. Mixed or expired absolute scales are `E-CAL-MISMATCH` and do not change the context score. `createLock` includes the block when `calibration` is passed, and a later difference is `W-REPRO`. `SimEngine.applyReporterAnchor` reports later models in MEFL per nM. The Plate Reader Calibrar tab and `FlowCytometryEngine.calibrateDistribution` call the same module. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Assembly screening in `desktop/src/panels/assembly-screening-core.js`. It enumerates predictable misassembly products from a Golden Gate or Gibson part list and reports whether a colony PCR, digest, Sanger read, or whole-plasmid plan would distinguish them (`E-SCR` / `W-SCR`, `verification coverage N/M modes`). Digest enzymes come from the bench stock. The chosen plan can be stored as a `DBTL-Screen` trailer and is part of the `synbio.lock` signature when a caller passes it. Expected sizes can be drawn on the plasmid map. This is a plan check before the bench, not a replacement for Construct Forensics. It is not part of the v1.1.0 Windows installer published on 17 November 2026.
- SBOL3 and GenBank export can take a `synbio.lock`. `SBOLExport.exportReviewed` runs the lock check. `E-REPRO` withholds the document and returns a plain-text note. `W-REPRO` writes the SBOL or GenBank file and adds a comment with a diff of parts, parameters, and inputs. The diagnostics engine shows that diff as info marker `REPRO-DIFF` when the editor text contains a lock. The Export Manager uses this for SBOL3 and GenBank. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- Desktop design lockfile `desktop/src/panels/repro-lockfile-core.js`. The build signature is the SHA-256 of a canonical payload: compiled design, `host-circuit-core` version, simulation engine version and parameters, stochastic seed, and accession, version, and sequence hash for each referenced record. `check` reports `E-REPRO` for a simulation-engine version change and `W-REPRO` for an accession update, a sequence-hash change, or a stochastic run with no fixed seed. The stochastic worker uses mulberry32 (`desktop/src/panels/seeded-prng.js`) and takes the seed from `stochastic-engine.js`. A `DBTL-Repro` trailer and `repro_lock` manifest field store the signature. This is not part of the v1.1.0 Windows installer published on 17 November 2026.
- BioScript `kinetics` blocks set the values written into SBML. Circuit-wide keys are `hill` (alias `n`), `K` (aliases `k`, `k_half`, `K_hill`), `k_txn`, `k_tln`, `k_leak` (aliases `basal`, `a0`), `k_mRNA_deg`, `k_prot_deg`, `initial_mRNA`, and `initial_protein`. A named section such as `LacI: { k_txn: 0.5, initial_mRNA: 20 }` or `pLac: { hill: 2.5, K: 40 }` overrides one unit or one link. Omitted values keep the previous defaults: Hill coefficient 2, Hill threshold 10, basal transcription 0, mRNA degradation 0.0023 s⁻¹, protein degradation 0.00019 s⁻¹, transcription rate equal to the promoter strength, and translation rate equal to the RBS rate. The first `~>` that targets a promoter is the link used in that unit's rate law. The LLVM text still uses Hill 2 and `k_half` 0.1 unless the source sets `hill` or `K`.
- SBOL3 export writes an Interaction for each transcription unit (genetic production, SBO:0000589, template and product participations) and for each regulatory link (inhibition SBO:0000169 or stimulation SBO:0000170, with participations). pySBOL3 1.2 accepts these documents. The in-browser compiler reads `~>` and writes the same protein link and interactions. It does not apply `kinetics` blocks.
- `scripts/repressilator_biomd12.py` compiles a repressilator with BIOMD0000000012 parameter values and compares a pure-Python integration of the export with those equations. `cargo test` runs the same check. The script is not a required CI step.
- [docs/desktop-current-build.md](docs/desktop-current-build.md) records Jorge Guillem Najarro's 9 November 2026 description of Fold Studio Core, Protein Design Studio, and Construct Forensics. A static inspection of the v1.1.0 Windows installer found those workbenches and the ProteinMPNN weights `v_48_020.pt`. Release v1.0.3 remains archived and does not include them.
- Runnable tutorials in `examples/repressilator/` and `examples/crispr-biosafety/`, linked from the README under Quick examples. Ubuntu CI runs both scripts.
- `docs/blog-post.md`, a technical introduction suitable for Dev.to and Hashnode.
- [SERVICES.md](SERVICES.md) describes consulting, integration, training, and paid support. The README links to it. Community issues stay best-effort.
- Root `npm test` runs the client Mocha suite, `cargo test`, and the Python engine gauntlet. Linux and macOS install-from-source steps and `python-engine/pyproject.toml` describe that setup.
- Support and Governance sections name the maintainer, Jorge Guillem Najarro (ORCID 0009-0001-7272-2817).
- Draft paper at `paper/paper.md` and `paper/paper.bib`. The AI-usage disclosure is still a TODO for the author.
- Zenodo DOI badge and How to cite section for 10.5281/zenodo.23436206 (SynBio Studio v1.0.3), plus `CITATION.cff` and `.zenodo.json`.

### Changed
- Source package versions stay at 1.0.1. They were not advanced when the Windows installer was numbered 1.1.0, so this fix does not set them to 1.1.1. The Zenodo citation remains v1.1.0. No Git tag or GitHub release is part of this change.
- The README, [docs/desktop-current-build.md](docs/desktop-current-build.md), [docs/blog-post.md](docs/blog-post.md), and the draft paper name `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` on release v1.1.0 as the current Windows download. The browser demo banner uses that installer name. Release v1.0.3 stays archived.
- README describes the public source: the Rust compiler and language server, the TypeScript client, the Python engine, and the web demo. The Windows release installer remains the packaged way to try the desktop application, and the Hugging Face Space is the browser preview. Removed claims about an Electron tree, line counts, and laboratory validation that this repository does not support.
- `package.json` and `server/Cargo.toml` `repository` fields point at https://github.com/jorgegn29/Synbio-studio.

## [1.0.1] - 2026-10-14

### Changed
- Repository licensing is AGPL-3.0-only (#6).

### Fixed
- SBOL3 and SBML export validation (#7). SBOL uses absolute namespace URIs, DNA type SBO:0000251, SO roles, sequences, and precedes constraints. SBML species references include `constant`, and transcription encodes Hill repression for a TetR inverter and IPTG activation for a pLac GFP cassette. Repository examples compile, and chassis `atp_capacity` is read from the declaration.
- SBML kinetics are consistent substance/time rates with declared units (#8). Every concentration-based law is multiplied by the compartment volume, models declare mole, second, and litre, and the lexer accepts the degree sign so `examples/DEMO-complete-circuit.bioscript` compiles.

### Added
- CI checks exported examples with pySBOL3 and python-libsbml, and Rust tests compile `examples/*.bio`.
- The browser demo and the shared client tree labels can be shown in English or Spanish. English is the default when the browser or editor language is not Spanish. ES/EN is in the title bar and in Settings, and the saved choice accepts only `en` or `es`.
- The browser demo states, in the welcome banner and the title bar, that the full professional app is the Windows installer `SynBio-Studio-1.0.0-Windows-x64-Setup.exe` on the latest GitHub release.
- Web demo renders the SynBio Studio shell on GitHub Pages (`/Synbio-studio/` asset prefix) and runs the in-browser compiler, Gillespie SSA, ODE, FBA, sequence analysis, and export panels from the desktop feature list.
- The same shell hosts every webview HTML panel generated by `client/` (SBOL Visual, plasmid map, parts library, sequence tools, lab planners, RNA fold, and the rest) and draws Constructo 3D plus the cellular atlas with Three.js.
- The Pages shell now includes the walkthrough screens from both tour reels: workspace tasks, Nueva Variante, guided CDS/Bugi flows, the variant node editor, Lab Run Center, ELN, materiales, Design Hub, Atlas Transdermal, microplates, and schematic Three.js models of E. coli BL21(DE3) and S. cerevisiae S288C.

### Fixed
- GitHub Pages no longer replaces the studio with a blank client-error screen when WebGL cannot be created. 3D views show a fallback, and a panel error stays inside the shell.
- Restored the BioScript compiler module (`parseCircuits` and `SEQUENCE_DB`) so headless unit tests and assembly/protocol tools can resolve circuits and registry parts.
- Headless `npm test` / `test:ci` no longer loads the VS Code end-to-end suite. Run that suite with `npm run test:e2e` inside the client package.
- Web demo static export typechecks on the TypeScript version pinned by the lockfile.
- Client package license matches the repository AGPL-3.0 license.

## [0.2.0] - 2025-06-16

### 🚀 Vanguardia Release — Engineering Excellence

This release transforms SynBio-LLVM from a feature-complete IDE into a
production-grade, scientifically validated, regulation-aware platform.

### Added

#### Engineering Quality — Test Infrastructure
- **80+ automated tests** across 5 suites: unit, smoke, integration, benchmark, performance
- **Unit tests**: Thermodynamics (12), Restriction Enzymes (9), Protein Analysis (13), Codon Tables (6), Simplex Solver (6)
- **Integration tests**: 8 cross-module workflow tests (sequence pipeline, protein characterization, metabolic engineering, full design cycle)
- **Scientific benchmarks**: 22 tests validated against published literature:
  - SantaLucia 1998 (NN thermodynamics ΔH/ΔS)
  - ExPASy ProtParam (MW, pI, GRAVY, Instability Index)
  - REBASE/NEB (restriction enzyme recognition sites)
  - Orth et al. 2010 (E. coli core metabolic model)
  - Kazusa Database (codon usage frequencies)
- **Coverage**: 88.53% lines, 80.45% branches via c8 + lcov
- **CI integration**: GitHub Actions runs `test:ci` with Codecov upload and coverage artifacts

#### Performance Profiling
- **SynBioProfiler** class: microsecond-precision benchmarking with warmup, statistical summary (mean, median, p95, p99, stddev, ops/sec), memory tracking, throughput measurement
- **12 performance tests** with regression thresholds:
  - GC% < 1ms, Tm < 5ms, ΔG < 5ms, batch 1000 sequences < 100ms
  - ProtParam < 10ms, batch 100 proteins < 500ms
  - Restriction site scan (1KB) < 10ms, BioBrick check < 5ms
  - FBA solver < 100ms, codon table lookup < 1ms
  - Memory: 1000 analyses < 10MB heap growth

#### UX — Onboarding & Walkthrough
- **OnboardingManager**: first-run detection, version-upgrade notifications
- **6-step guided tour**: Explorer → Create → Snippets → Compile → Simulate → Safety
- **Quick-start file generator**: commented tutorial .bio circuit with BioScript syntax
- **Contextual tips**: missing promoter/terminator/RBS/kill switch detection
- **Milestone tracking**: 1st compilation, 1st simulation, 10th compilation achievements
- **VS Code Walkthroughs**: 6 markdown walkthrough documents
- **2 new commands**: `synbio.showOnboarding`, `synbio.showContextualTip`

#### Governance & Compliance
- **AuditTrailManager**: SHA-256 hash-chained audit log (tamper-evident)
  - 17 audit action types covering entire workflow
  - Chain verification API with integrity checking
  - JSONL export format for institutional review systems
  - VS Code output channel for real-time audit display
- **10 biosafety compliance rules** covering 6 regulatory frameworks:
  - NIH Guidelines for Recombinant DNA (2024)
  - BMBL 6th Edition (CDC/NIH)
  - CDC/USDA Select Agent Regulations (42 CFR Part 73)
  - EU Directive 2009/41/EC (Contained Use of GMOs)
  - iGEM Safety Guidelines (2024)
  - Cartagena Protocol on Biosafety
- **Compliance report generator**: auto-exemption for BSL-1, recommendations per BSL level
- **4 new governance commands**: `verifyAuditChain`, `exportAuditTrail`, `complianceReport`, `showAuditTrail`
- **DATA-GOVERNANCE.md**: Data classification (4 levels), local-first architecture, GDPR/NIH/EAR compliance
- **COMPLIANCE-MATRIX.md**: Full regulatory mapping for BSL-1 through BSL-3+

#### Product Operations
- **Telemetry module**: opt-in anonymous usage analytics with GDPR-compliant data minimization
- **CHANGELOG.md**: Full semver changelog from v0.1.0 to v0.2.0
- **ROADMAP.md**: Public product roadmap with quarterly milestones

### Changed
- **Node.js compatibility**: Switched from ts-node to tsx for Node 24 ESM compatibility
- **CI pipeline**: Added test + coverage steps with Codecov integration
- **Package version**: 0.1.0 → 0.2.0

### Fixed
- Fixed ~29 code warnings (async return types, regex patterns, unused variables, CSS linting)
- Fixed ESM module resolution issues with Node 24 + Mocha 11

### Metrics
- **92+ tests** passing in 86ms
- **88.53% line coverage**, 80.45% branch coverage
- **38 VS Code commands** registered (was 34)
- **~26,000+ lines** across 60+ files

## [0.1.0] - 2025-02-08

### 🎉 Initial Release

Complete IDE for synthetic biology with 8 phases of development.

### Added

#### Phase 1 — Language Design
- BioScript language with TextMate grammar (syntax highlighting)
- 15+ VS Code snippets for common genetic circuit patterns
- Language configuration (auto-brackets, commenting, folding)
- `.bio` file extension support

#### Phase 2 — Rust LSP Server (7,333 lines)
- **Lexer**: 112 token types including biological keywords, types, units, DNA sequences (`logos` crate)
- **Parser**: Recursive descent parser supporting circuits, genes, chassis, functions, structs
- **AST**: Fully typed abstract syntax tree with span information for precise diagnostics
- **Bio-IR**: Intermediate representation with GeneticCircuit, TranscriptionUnit, KillSwitchIR
- **CodeGen**: SBOL 3.0 (XML/RDF), FASTA, GenBank, LAMMPS output formats
- **Insulation Engine**: Automatic terminator/spacer injection (B0010, B0012, B0015, L3S2P21, ECK120029600)
- **Codon Optimizer**: 4 host organisms with embedded codon tables
- **Circuit Optimizer**: Genetic algorithm for multi-objective circuit optimization
- **LSP Backend**: Full Language Server Protocol with diagnostics, completion, hover
- **17 diagnostic types**: SyntaxError, InvalidDNASequence, ToxicityWarning, HighMetabolicLoad, etc.
- **Thermodynamics engine**: SantaLucia 1998 nearest-neighbor with ΔH/ΔS matrices
- **FBA analyzer**: Metabolic model with Simplex solver
- **RNA folding**: Secondary structure prediction by minimum free energy

#### Phase 3 — Python Engine (406 lines)
- FastAPI server on localhost:8765
- ONNX Runtime for protein structure prediction (with fallback mode)
- Protein properties endpoint (MW, pI, extinction coefficient)
- RNA folding endpoint

#### Phase 4 — Simulation & Visualization
- **Gillespie SSA simulator**: Stochastic simulation with Elowitz 2000 parameters (α=216, γm=0.3466, γp=0.0693)
- **NGL Molecule Viewer**: 3D protein structure visualization in WebView
- **Split View**: Synchronized code editor + circuit diagram panel
- **Thermodynamic Linter**: Real-time ΔG validation using SantaLucia 1998

#### Phase 5 — Optimization
- **Codon Optimizer (TS)**: Kazusa Database tables for E. coli, S. cerevisiae, B. subtilis, H. sapiens
- **Circuit Optimizer (TS)**: Genetic algorithm (100 individuals, 100 generations, tournament selection k=3)
- **LRU Cache Manager**: TTL-based caching for thermodynamic/codon/folding results
- **Simplex Solver**: Two-phase Dantzig Simplex method for FBA

#### Phase 6 — Professional Tools
- **Professional Exporter**: SBOL 3.0, FASTA, GenBank, CSV, SVG export
- **Parts Library**: iGEM Registry browser with 16 pre-loaded parts
- **Biosecurity Scanner**: 22 rules against CDC/NIH/EU regulations, 40+ select agents
- **Project Dashboard**: Overview with circuit stats, safety metrics, complexity analysis

#### Phase 7 — Lab Tools
- **Protocol Generator**: Gibson Assembly, Golden Gate, transformation, colony PCR, miniprep (NEB kits)
- **Design Rule Checker**: 13 rules with citations (Salis 2009, Chen 2013, Mutalik 2013, etc.)
- **Bio Test Framework**: Unit tests with real Kd values (IPTG-LacI: 1.26 µM, aTc-TetR: 0.1 µM)
- **Genetic Debugger**: ODE solver with step-through, breakpoints, variable inspection

#### Phase 8 — AI & Advanced Design
- **AI Design Assistant**: 6 validated templates (Toggle Switch, Repressilator, Sensor-Reporter, FFL, Kill Switch, NOT Gate), 16 parts with RPU values, 4 compatibility rules, full LSP providers
- **Genetic Version Control**: Snapshots, diff, branch, timeline for circuit evolution
- **Auto-Documentation**: Complete docs generation with BSL assignment by organism (BMBL 6th Ed.)
- **Pathway Designer**: Glycolysis (10 steps), mevalonate (7 steps), shikimate (7 steps) with BRENDA kinetics

#### Scientific Modules (5 modules, 2,828 lines)
- **Real Thermodynamics**: SantaLucia 1998 NN with 10 unique ΔH/ΔS parameters + salt correction (Owczarzy 2008)
- **Real Codon Tables**: Kazusa DB for 4 organisms (64 codons each) + CAI (Sharp & Li 1987)
- **Real Protein Analysis**: ProtParam reimplementation (pI: Bjellqvist 1993, ε: Pace 1995, GRAVY: Kyte-Doolittle 1982)
- **Real Restriction Enzymes**: 18 enzymes from REBASE (Roberts 2015) with BioBrick RFC[10] compatibility check
- **Simplex Solver**: Two-phase Dantzig method + E. coli core FBA model

### Scientific References
- 34+ peer-reviewed publications cited with journal, year, and page numbers
- All kinetic parameters from primary experimental papers
- Zero invented values — every constant has a citation

### Metrics
- **23,469 lines** of source code across 49 files
- **27 VS Code commands** registered
- **3 languages**: Rust (7,333 LOC), TypeScript (15,730 LOC), Python (406 LOC)
- **Build outputs**: extension.js (1.34 MB), synbio-lsp.exe (2.85 MB)

[1.0.1]: https://github.com/jorgegn29/Synbio-studio/releases/tag/v1.0.1
[0.2.0]: https://github.com/synbio-llvm/synbio-llvm/releases/tag/v0.2.0
[0.1.0]: https://github.com/synbio-llvm/synbio-llvm/releases/tag/v0.1.0
