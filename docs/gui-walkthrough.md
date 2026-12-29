# A window walkthrough: the repressilator

This page is one path through the Electron window. The script examples under `examples/repressilator/` and `examples/crispr-biosafety/` never open that window.

Documents in `docs/` are English. The window's menus are Spanish, with some English tool names left as they are written in the source. The same steps are in [recorrido-gui.md](recorrido-gui.md). There is no separate English/Spanish switch in the desktop window. The browser preview at `web-demo/` is a smaller shell and is not this path.

## Which window

Two ways to open a window, and they are not the same build.

**Source tree.** From a clone of this repository:

```bash
cd desktop
npm ci
npm start
```

That starts Electron 28.3.3. The canvas loads `desktop/src/panels/sbol-visual-glyphs-core.js` (the script tag in `desktop/src/index.html`). Glyph shapes in step 3 are that module: SBOL Visual 2.3 geometry, with each sequence feature meeting the nucleic-acid backbone. `sbol-visual-glyphs-core.js` is not in the Windows installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` published on 17 November 2026.

**Installer v1.1.0.** The packaged application is that installer on release v1.1.0. It has the same **Archivo**, **Diseño**, and **Simulación** menus, the circuit canvas, the **PROBLEMS** tab, **Export Manager**, and **Construct Forensics**. It does not contain `examples/gui-repressilator/repressilator-canvas.bio`. Paste the file below into **Nuevo Archivo BioScript**, or clone the repo and use **Abrir Archivo...**. The glyph geometry in the installer is the drawing that shipped on 17 November 2026, not `sbol-visual-glyphs-core.js`.

**Hoja de pedido** and **Cribado de fragmentos** are buttons on the COST tab in the current source. They are not in that installer. This walkthrough does not press them.

The activity bar has many icons. This path uses two: **Diseñador de Circuitos (Canvas)** and, in the second dossier, **Construct Forensics · Diseño vs. ADN observado**.

## The file

Open `examples/gui-repressilator/repressilator-canvas.bio`.

It is the Elowitz and Leibler ring, written as part declarations: pLambda drives LacI, pLac drives TetR, pTet drives cI, and each protein represses the next promoter. The `~>` lines are repression.

`examples/repressilator/repressilator.bio` is the file `synbio-lsp` and the Python repressilator script compile. Its transcription units are arrow chains (`pLambda -> B0034 -> LacI -> B0015`). The canvas parser reads a chain as one regulatory link from the first name to the second and does not create parts, so that file draws no glyphs. Use the canvas file for this page.

## 1. Open it

On the welcome screen, press **Abrir Archivo...**. The same command is **Archivo → Abrir Archivo...** (Ctrl+O or Cmd+O). The dialog filter lists BioScript (`.bio`). The title-bar button **Abrir** opens a file as well.

The editor replaces the welcome screen. The tab name is `repressilator-canvas.bio`. The circuit in the buffer is `circuit Repressilator`.

## 2. Draw it

**Diseño → Diseñador de Circuitos (Canvas)** (Ctrl+Shift+D or Cmd+Shift+D). The activity-bar icon with that title is `data-panel="canvas"`. The host element is `circuitCanvasContainer`.

Opening the canvas reads the editor. The OUTPUT tab logs `Vista: Circuit Designer operativo` and then `Importadas 12 partes (SBOL Visual 3.0 parser) ✓`. The toolbar counter begins with `12 partes`. The log still says "3.0"; the shapes in the source tree come from the 2.3 geometry module.

Left to right, in source order, not as a circle:

| Names | Declaration | Glyph in this source tree | Colour in the engine |
| --- | --- | --- | --- |
| pLambda, pLac, pTet | `promoter:` | Bent arrow. The stem foot sits on the backbone. SO:0000167 | `#3fb950` |
| B0034, three times | `rbs:` | Half-ovoid on the backbone. SO:0000139 | `#58a6ff` |
| LacI, TetR, cI | `gene:` | CDS pentagon. The arrow tip sits on the backbone. SO:0000316 | `#d29922` |
| B0015, three times | `terminator:` | T whose stem stops at the backbone. SO:0000141 | `#f85149` |

`gene` is not a key in the canvas glyph table, so those three parts are stored as `cds`. The geometry module aliases `gene` to the same pentagon. The three RBS glyphs are each named B0034, and the three terminators are each named B0015. The parser does not rename duplicates.

Three repression links use the label **Represion** and the mark `⊣`: LacI to pLac, TetR to pTet, and cI to pLambda. Those links are the ring. The parts stay in a row.

The same activity-bar icon returns to the editor. It toggles.

**Diseño → SBOL Visual Diagram** opens a panel titled **Genetic Circuit Workbench**. That panel does not import this file. Its button **Abrir en Circuit Canvas** is a different action. The glyphs for this file are the canvas from step 2. On the SBOL/SBML tab, **Open SBOL Visual** also calls the canvas.

## 3. Diagnostics

The bottom tab **PROBLEMS** is `data-tab="problems"`. The pane is `pane-problems`.

For this file, every source other than coverage still reports no marker. pLac and pTet are in the promoter table as gram-negative promoters, and `organism: E_coli` is that class. pLambda is not in the table, so rule 5 does not score it. There is no quoted DNA of 40 bp or more, so the synthesis GC rule does not run. Plasmid size, promoter compatibility, and transcription interference do run. The chassis nutrition budget stays silent because this file does not declare strain or medium. The reagent stability budget stays silent because this file does not open a `reagents` block. The protocol clock stays silent because this file does not open a `protocol` block. Overhang ligation fidelity stays silent because this file does not open a `golden_gate` block. Shine-Dalgarno geometry stays silent because this file does not open an `rbs` block with a sequence. CRISPR guide geometry stays silent because this file does not open an `sgrna`, `grna`, or `crispr` block with a spacer. Fusion-protein frame audit stays silent because this file does not open a `fusion` block with a segment. PCR primer-pair audit stays silent because this file does not open a `pcr` or `primers` block with a primer. Degenerate-codon audit stays silent because this file does not open a `mutagenesis`, `saturation`, or `degenerate` block with a site. Synthesis-feasibility audit stays silent because this file does not open a `synthesis`, `gblock`, or `gene_synthesis` block with a sequence. Homology-arm audit stays silent because this file does not open a `homology`, `hdr`, `knockin`, or `recombineering` block with an arm. Signal-peptide audit stays silent because this file does not open a `secretion`, `signal`, `signal_peptide`, or `export` block with a peptide or a cargo. Classic restriction-digest audit stays silent because this file does not open a `digest`, `restriction`, `restriction_digest`, or `cloning_digest` block with an enzyme and an insert. IVT mRNA audit stays silent because this file does not open an `mrna`, `ivt`, `in_vitro_transcription`, or `transcript` block with a sequence. Fluorescent-reporter optics audit stays silent because this file does not open an `optics`, `fluorescence_panel`, or `panel` block and does not coexpress two known fluorescent reporters. That optics audit is a curated table in this repository; it is not a measured instrument spectrum and it is not a wet-lab validation. Disulfide, redox and cysteine audit stays silent because this file does not open a `disulfide`, `redox`, `cysteine`, or `oxidative_folding` block. That redox audit is a local heuristic on sequence and strain or compartment metadata; it is not a 3D structure prediction and it does not compute a redox potential or a free energy. Proteolytic tag-cleavage and N-degron audit stays silent because this file does not open a `cleavage`, `protease`, `tag_removal`, or `ndegron` block. That cleavage audit uses a fixed local table of seven laboratory proteases; it does not predict 3D accessibility or proteolysis kinetics, and it applies the classical N-degron rule to the P1' residue without modelling N-terminal acetylation. Viral-vector packaging and cis-element audit stays silent because this file does not open a `viral`, `viral_vector`, `aav`, `scaav`, `lentivirus`, or `retrovirus` block. That packaging audit is a local heuristic on the declared sequence and metadata; it does not predict viral titer, does not model the capsid in 3D, and is not a wet-lab validation. Cell-free TX-TL audit stays silent because this file does not open a `tx_tl`, `txtl`, `cell_free`, or `cellfree` block. That TX-TL audit is a local heuristic on declared S30, PURE and wheat-germ reaction metadata; it does not model transcription/translation ODE kinetics or a concrete extract lot, and it is not a wet-lab validation. Intein splicing and self-cleavage audit stays silent because this file does not open an `intein`, `intein_splicing`, `self_cleavage`, or `split_intein` block. That intein audit uses a fixed local table of Mxe GyrA, Ssp DnaB, Npu DnaE, Ssp DnaE and Mtu RecA; it does not model 3D structure or splicing kinetics, and the junction checks are a local heuristic. Transcript-fidelity audit stays silent because this file declares `organism: E_coli` and does not open a `transcript_fidelity`, `mrna_fidelity`, or `eukaryotic_cassette` block and does not declare a spliceosomal intron. Coverage marks that source `NO APLICABLE AL HUÉSPED`. The transcript-fidelity audit is a local consensus heuristic for eukaryotic nuclear pre-mRNA processing; it does not run MaxEntScan or SpliceAI, and it is not a wet-lab validation. N-glycan sequon audit stays silent because this file does not open a `glycosylation`, `n_glycan`, `sequon`, or `nglycosylation` block. That sequon audit scans Asn-X-Ser/Thr in the declared protein; it does not predict site occupancy, glycan type, or 3D accessibility, and O-glycosylation is out of scope. Toehold-switch audit stays silent because this file does not open a `toehold`, `toehold_switch`, `toehold_sensor`, or `riboregulator_toehold` block. That toehold audit checks a declared switch and trigger against the Green 2014 local sequence facts; it does not calculate free energy, does not predict ON/OFF, and does not design the sequence. It is not in the Windows installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` published on 17 November 2026.  Recombinase-circuit audit stays silent because this file does not open a `recombinase`, `integrase`, `landing_pad`, `rmce`, or `site_recombination` block. That recombinase audit is a local heuristic without a network call and without wet-lab validation; it does not rewrite sequences. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. Hammerhead-ribozyme audit stays silent because this file does not open a `hammerhead`, `hammerhead_ribozyme`, `ribozyme_hammerhead`, or `hhr` block. That hammerhead audit checks a declared catalytic core and cleavage triplet; it does not calculate free energy, does not predict cleavage rate, and does not design the sequence. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. Prime-editing pegRNA audit stays silent because this file does not open a `pegrna`, `prime_editing`, `prime_edit`, or `pegRNA` block. That pegRNA audit checks a declared PBS, RTT, edit and, when declared, a PE3 nicking guide; it does not calculate efficiency, does not predict genomic off-targets, and does not design the pegRNA. It is not rule 30. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. Base-editor window audit stays silent because this file does not open a `base_editor`, `base_editing`, `cbe`, or `abe` block. That base-editor audit checks a declared editing window, bystander bases, CBE sequence context and, when declared, a PAM against a Cas variant; it does not calculate efficiency, does not predict genomic off-targets, and does not design the guide. It is not rule 30 and it is not rule 50. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. Riboswitch audit stays silent because this file does not open a `riboswitch` block. That riboswitch audit checks a declared ligand class, a declared theophylline aptamer sequence, a translational sequence platform and a declared Kd or dynamic range; it does not predict ON/OFF, does not calculate Kd, and does not fold. It is not rule 47 and it is not the folding of `rna-structure-engine.js`. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. Genetic-code-expansion audit stays silent because this file does not open a `genetic_code_expansion`, `amber_suppression`, or `ncaa_incorporation` block. That audit checks a declared reassigned codon, in-frame sites, the terminal stop, bacterial release-factor notes, known pair-host orthogonality, duplicate ncAA assignments, quadruplet frame and eukaryotic NMD notes. It is a local heuristic without a network call and without wet-lab validation. It does not generate sequences, does not design aaRS/tRNA pairs, and does not predict incorporation efficiency. Short aliases `gce` and `ncaa` do not open it. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. A working declaration is `genetic_code_expansion amber { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG ncaa: pAzF orthogonal_pair: "Mj-TyrRS/tRNA" host: E_coli rf1_deleted: true }`. Quorum-sensing audit stays silent because this file does not open a `quorum_sensing`, `cell_signaling`, `cell_communication`, or `qs` block. That audit checks a declared synthase, signal, receptor and promoter channel. It is a local heuristic without a network call and without wet-lab validation. It does not predict concentrations and does not invent AHL half-lives. It is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026. A working declaration is `quorum_sensing lux { synthase: LuxI receptor: LuxR signal: 3-oxo-C6-HSL promoter: pLux host: E_coli }`. The other sources stay silent.

`BioDiagnostics.runDiagnostics` therefore returns two coverage markers, `W-COV` and `I-COV`, source `DiagCoverage`. The header is not a bare clearance. It reads:

`Sin problemas en las 3 comprobaciones ejecutadas; 48 calladas.`

The list shows that warning and that note. An empty buffer, with no markers at all, uses the same sentence and then `Sigue escribiendo para mantener los paneles sincronizados.`

While a language server is answering, the same header can read `Validacion LSP en curso` and then `Diagnosticos sincronizados`. A compiler message in that list comes from `synbio-lsp`. The biological rules above are separate. **Simulación → Compilar Circuito** (Ctrl+Shift+B or Cmd+Shift+B) runs the Rust pipeline when the Electron bridge is connected, and the in-window preview when it is not.

## 4. SBOL preview and export

The bottom tab **SBOL/SBML** is `data-tab="sbol-sbml"`. The left heading is **SBOL 3.0**. After the file is open, the live preview replaces `Compile to generate SBOL output…`. The preview component id is `Repressilator`, and the feature names are the promoters, RBS entries, genes, and terminators from the buffer.

**Archivo → Exportar SBOL3...** opens **Multi-Format Export Manager**. The same panel opens for **Exportar FASTA...** and **Exportar GenBank...**. The menu does not write a file by itself.

In **Formato de salida**, choose **SBOL3 (.xml)**. In **Contenido**, leave **Diseño actual**. Press **📤 Exportar**.

The download is `synbio-export.sbol.xml`. The report line is `Diseño detectado: 12 componentes`.

The document is one composite Component, display id `Repressilator`, with 12 SubComponents. A repeated name keeps its title and gains a suffix on the display id: the RBS entries are `B0034`, `B0034_2`, and `B0034_3`; the terminators are `B0015`, `B0015_2`, and `B0015_3`. Promoters use SO:0000167, RBS entries use SO:0000139, `gene:` lines use the CDS role SO:0000316, and terminators use SO:0000141. This file gives none of those parts a sequence, so the document has no sbol:Sequence and no `elements`.

Three interactions use inhibition `SBO:0000169`. Their display ids are `inhibition_0`, `inhibition_1`, and `inhibition_2`: LacI inhibits pLac, TetR inhibits pTet, and cI inhibits pLambda. Each participation points at the SubComponent (`sub_LacI`, `sub_pLac`, and the same pattern for the other two).

That collector is in this source tree. The v1.1.0 installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026 still writes one `EditorSequence` from the A/C/G/T/U/N letters in the buffer. Files that use `name ->` chains or `let name: Promoter = ...` keep that older export path, including a sequence taken from the editor when the part itself has none.

## 5. A second dossier: Construct Forensics

This dossier is not the repressilator. The batch is synthetic data from `demo()` in `desktop/src/panels/construct-forensics-core.js`. The same batch is in the v1.1.0 installer.

Click the activity-bar icon **Construct Forensics · Diseño vs. ADN observado** (`data-panel="construct-forensics"`). The header reads **Construct Forensics**. Press **Investigar lote de ejemplo →** (`data-cf="demo"`). On an empty dossier the audit starts at once. The tag **Datos sintéticos** is shown, and the context line is `Lote de demostración 07 · Datos sintéticos de demostración`.

The run compares 2 references with 9 samples (18 comparisons). The references are **Diseño A · Reportero** and **Diseño B · Reportero alternativo**.

Open **02 Matriz del lote**. The heading is **Matriz de identidad**. The figures are **MUESTRAS AUDITADAS** 9, **COINCIDEN CON EL DISEÑO** 2, **COINCIDEN CON OTRO DISEÑO** 1, and **REQUIEREN REVISIÓN** 6.

| Sample | Veredicto |
| --- | --- |
| A01 · Origen desplazado | Coincidencia exacta, against Diseño A. The cell reads **Exacta**. |
| A02 · Hebra inversa | Coincidencia exacta, against Diseño A. |
| A03 · Discrepancia de identidad | Coincide con otra referencia. The note is `Coincidencia exacta con R2`. |
| C01 · Evidencia parcial | Lectura parcial |

The other five samples are **Revisar diferencias**. A cell that is not exact shows a coverage percent. **Exportar matriz CSV** downloads the matrix. The note under the table says an exact match does not identify the tube.

**Usar archivo activo** parses the editor buffer as DNA. The repressilator file is not a FASTA or GenBank record. Leave that button for a sequence file.

## Names this page cites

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
