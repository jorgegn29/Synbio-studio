# SynBio Studio

Open-source toolkit for writing genetic-circuit designs in BioScript and compiling them to exchange formats. The license is [AGPL-3.0](LICENSE).

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24319986.svg)](https://doi.org/10.5281/zenodo.24319986)
[![License](https://img.shields.io/badge/license-AGPL--3.0-green)](LICENSE)

This README describes the source in this repository. The Electron application from the v1.1.0 Windows installer is in [`desktop/`](desktop/). Older notes in [TECHNICAL_README.md](TECHNICAL_README.md), [README-IMPACTO.md](README-IMPACTO.md), [README-GITHUB.md](README-GITHUB.md), and [client/README.md](client/README.md) are design notes. They are not a feature inventory, and this repository does not report laboratory validation.

## Try it

Use them in this order.

**1. Windows installer (primary).** The packaged application is the installer on the latest GitHub release:

[github.com/jorgegn29/Synbio-studio/releases/latest](https://github.com/jorgegn29/Synbio-studio/releases/latest)

The current asset is `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` (release v1.1.0, published 17 November 2026, 289,743,361 bytes, Inno Setup 6.7.0). SHA-256: `b5777836a49c4860b84362fcc12f996aa2cb3221bddc31fa670a007146180ea9`. There is no newer GitHub release. Release [v1.0.3](https://github.com/jorgegn29/Synbio-studio/releases/tag/v1.0.3) stays archived. Its asset is `SynBio-Studio-1.0.0-Windows-x64-Setup.zip`, and that package contains application 1.0.0.

The v1.1.0 executable is Electron 28.3.3. A static inspection of the installer, and the source later extracted from it, show Fold Studio, Protein Design Studio (ProteinMPNN weights `v_48_020.pt`), and Construct Forensics, together with the earlier desktop panels. ProteinMPNN needs the user's own Python with PyTorch and NumPy. The installer does not ship that interpreter. ESMFold calls the configured external service (`https://api.esmatlas.com/foldSequence/v1/pdb/` in the desktop fold service). It does not run offline. [docs/desktop-current-build.md](docs/desktop-current-build.md) records Jorge Guillem Najarro's 9 November 2026 account of those three workbenches.

The git tag `v1.1.0` does not contain [`desktop/`](desktop/). That directory was added on the default branch after the tag, in pull requests 18–21. It is the application source recovered from the installer, not a bit-for-bit rebuild of the published executable.

**2. Build from this repository.** The commands in [Install from source](#install-from-source-linux-and-macos) build the Rust compiler, the TypeScript client, and the Python engine. The desktop window and a Windows directory are separate commands in [desktop/README.md](desktop/README.md): `cd desktop && npm ci && npm start` opens Electron 28.3.3, and `npm run package:win:dir` writes `desktop/release/win-unpacked`. `npm run package:win` continues to an Inno Setup 6 installer only when `ISCC.exe` is available. GitHub Actions does not build that installer.

**3. Browser preview (secondary).** A hosted preview of the smaller web interface is at <https://huggingface.co/spaces/jorgegn29/synbio-studio>. The same preview can be built locally from [`web-demo/`](web-demo/). It is not the Windows application. A companion Space, <https://huggingface.co/spaces/jorgegn29/synbio-studio-engine>, hosts a Python engine interface. Those Space pages are maintained on Hugging Face.

## Quick examples

Two short tutorials use only code that is in this repository. Each README has the commands and a sample of the output.

- [Repressilator](examples/repressilator/README.md): BioScript compiled with `synbio-lsp`, then an ODE repressilator and a seeded Gillespie cassette through the Python engine, with a plot.
- [CRISPR guides and a biosafety scan](examples/crispr-biosafety/README.md): SpCas9 guide search on a 117 bp EGFP fragment, then the keyword scanner on two `.bio` files.

GitHub Actions runs both scripts on Ubuntu. The repressilator script needs a local `synbio-lsp` binary (`cargo build --manifest-path server/Cargo.toml`), SciPy, and matplotlib. The CRISPR script needs Node and `npm ci`.

## Desktop window

The scripts above do not open the Electron window. [docs/gui-walkthrough.md](docs/gui-walkthrough.md) follows one construct, the Elowitz repressilator, through that window: open `examples/gui-repressilator/repressilator-canvas.bio`, read it on the circuit canvas, check the PROBLEMS tab, and export from Export Manager. A second section opens the synthetic Construct Forensics batch. The same steps in Spanish are in [docs/recorrido-gui.md](docs/recorrido-gui.md). Documents under `docs/` are English; the pair exists because the window's menus are Spanish. The glyph shapes in that page are `sbol-visual-glyphs-core.js` in this source tree. They are not in the v1.1.0 Windows installer.

## What is in this repository

| Path | Role |
|------|------|
| [`server/`](server/) | Rust language server and BioScript compiler (`synbio-lsp`) |
| [`client/`](client/) | TypeScript libraries and headless tests aimed at a VS Code extension |
| [`python-engine/`](python-engine/) | Local FastAPI service for simulation and optional models |
| [`web-demo/`](web-demo/) | Next.js browser preview |
| [`desktop/`](desktop/) | Electron application source from the v1.1.0 installer |
| [`examples/`](examples/) | BioScript examples compiled by the Rust tests |
| [`paper/`](paper/) | Draft Journal of Open Source Software paper |

### Rust compiler and language server

`server/` is a binary named `synbio-lsp`.

- With no arguments it speaks the Language Server Protocol on stdin/stdout (completion, hover, diagnostics).
- `synbio-lsp --compile-full` reads BioScript from stdin and writes one JSON object to stdout.

The compiler parses BioScript, lowers it through its own intermediate representation, and can emit:

- SBOL 3 RDF/XML
- SBML
- FASTA and GenBank
- LLVM IR as text (the crate does not link against LLVM and does not run LLVM passes)
- an OpenTrons Python protocol script generated from the circuit
- a Markdown protocol
- a synthesis cost figure computed from fixed per-base amounts in `server/src/compiler/targets.rs` (this is not a live vendor quote)

SBML regulatory links use the protein the circuit produces. `LacI ~> pLac` represses with `protein_<unit that expresses LacI>`, not a boundary species held at 0. A name that no transcription unit expresses stays `regulator_<name>`. The rate law is a Hill term plus basal transcription. The basal parameter defaults to 0. The Hill coefficient defaults to 2 and the Hill threshold `K_hill` defaults to 10. Those defaults are what the exporter already wrote; declaring them is optional.

A `kinetics` block sets the numbers that reach the SBML file:

```bioscript
kinetics {
    hill: 2          // also n
    K: 40            // Hill threshold, mole/L in the export
    k_txn: 0.4995    // transcription, mole/L/s
    k_tln: 0.1155    // translation, 1/s
    k_leak: 0.0005   // basal transcription, mole/L/s; also basal or a0
    k_mRNA_deg: 0.005776
    k_prot_deg: 0.001155
    TetR: { initial_mRNA: 20 }   // concentration of that unit's mRNA
    pLac: { hill: 2.5, K: 40 }   // the link that targets pLac
}
```

Rate keys on a named section (`k_txn`, `k_tln`, `k_leak`, the two degradation rates, `initial_mRNA`, `initial_protein`) apply to the transcription unit whose promoter or CDS has that name. `hill` and `K` apply to the `~>` link whose regulator or target has that name. The SBML model uses the first link that targets each promoter. `initial_mRNA` and `initial_protein` are written as `initialConcentration`. Time in the SBML file is seconds. The LLVM text still emits `k_half` 0.1 unless the source sets `K`, because that constant was already 0.1 and is not the SBML threshold.

SBOL3 output includes an Interaction for genetic production of each unit (SBO:0000589) and an Interaction for each `~>` link (inhibition SBO:0000169, or stimulation SBO:0000170 when the compiler classifies the regulator as an activator). Participations point at the promoter and CDS features. The in-browser compiler in `web-demo/` reads `~>` and writes those interactions and the protein link. It does not read `kinetics` blocks. `POST /api/compile` in the Python engine is a separate parser and does not apply this syntax either.

`scripts/repressilator_biomd12.py` compiles one repressilator with the BIOMD0000000012 rates (Elowitz and Leibler, Nature 2000; the BioModels file uses minutes, and the script converts them to the export's seconds) and integrates it in pure Python. `cargo test` runs the same comparison. The script is not required in GitHub Actions. The root and `client/` manifests stay at 1.0.1. `desktop/package.json` is 1.1.0 because that is the application version inside the installer. The Zenodo record cited below is also v1.1.0. This change does not retag the release.

Example files `examples/hello-biology.bio`, `examples/test-lsp-real.bio`, `examples/test-extension.bio`, and `examples/DEMO-complete-circuit.bioscript` are compiled by `cargo test`. When `sbol3` and `python-libsbml` import successfully, that test also runs [scripts/validate_exports.py](scripts/validate_exports.py). Without those packages the schema check is skipped. Continuous integration installs them.

### TypeScript client

`client/src/` contains modules for codon optimisation, a design-rule checker, a biosecurity scanner, CRISPR guide design, cloning-strategy planning, nearest-neighbour thermodynamics, restriction sites, protein properties, and a small flux-balance solver, plus further modules that import the VS Code API.

Headless Mocha tests cover the modules that do not need VS Code. The extension entry point [`client/src/extension.ts`](client/src/extension.ts) is empty, and [`client/package.json`](client/package.json) does not register a language, a grammar, or commands. Building the extension does not currently expose those modules inside the editor. The extension-host suite (`npm run test:e2e` in `client/`) is separate from the default tests and needs a VS Code test host.

### Python engine

[`python-engine/server.py`](python-engine/server.py) is a FastAPI application. It listens on `127.0.0.1:8765` unless `--host` or `--port` is set. Interactive docs are at `http://127.0.0.1:8765/docs`.

Endpoints that run with the base install (NumPy and SciPy):

| Endpoint | Behaviour |
|----------|-----------|
| `POST /api/compile` | A Python parser in this file. It emits its own LLVM-like text and SBOL-like XML. It is not the Rust compiler, and this XML is not the document checked by pySBOL3. |
| `POST /api/simulate/ode` | Deterministic integration with `scipy.integrate.solve_ivp`. |
| `POST /api/simulate/ssa` | Gillespie simulation. Uses GillesPy2 when that package imports; otherwise a built-in stochastic simulation algorithm. |

Endpoints that need an extra program or Python extra:

| Endpoint | Requirement |
|----------|-------------|
| `POST /api/fba` | COBRApy and a model file under `python-engine/models/` (the server can try to download a BiGG model) |
| `POST /api/alignment/msa` | `muscle` or `clustalo` on `PATH` |
| `POST /api/blast/local` | BLAST+ (`blastn` / `blastp`) on `PATH` |
| `POST /api/structure/rnafold` | The ViennaRNA Python package, or the `RNAfold` executable. If neither is present, a Nussinov fold is returned and the response says so. The reported energy in that fallback is a pair-count approximation. |
| `POST /api/structure/esmfold` | Optional local helper that sends the sequence to Meta's public ESMFold API |
| `GET /api/databases/igem/{part_id}` | HTTP client; contacts the iGEM registry |
| `POST /api/ml/promoter_strength`, `/api/ml/codon_optimize`, `/api/ml/crispr_offtarget`, `/api/ml/inverse_design`, `/api/ai/tutor/ask` | Optional Python modules and files under `python-engine/models/`. A missing import disables that route. |

[`python-engine/pyproject.toml`](python-engine/pyproject.toml) is the install definition. `requirements.txt` and `python-engine/requirements.txt` still list a wider set, including PyTorch and TensorFlow, which are optional extras rather than requirements of the default engine.

### Browser preview

[`web-demo/`](web-demo/) is a Next.js application with an in-browser BioScript path. The circuit track and the SBOL Visual webview draw sequence-feature glyphs from [`desktop/src/panels/sbol-visual-glyphs-core.js`](desktop/src/panels/sbol-visual-glyphs-core.js), the same module as the desktop canvas. Build and hosting details are in [web-demo/README.md](web-demo/README.md). The Hugging Face Space above is the public preview.

### Desktop application

[`desktop/`](desktop/) is the Electron source recovered from the v1.1.0 installer. [desktop/README.md](desktop/README.md) lists the panels, the files that were not committed (Electron binaries, the PyInstaller engine, `synbio-lsp.exe`, third-party bundles, and the ProteinMPNN weights), and the commands that test and package the source. `cd desktop && npm run package:win:dir` builds a Windows application directory with Electron 28.3.3. `npm run package:win` continues to an Inno Setup 6 installer when `ISCC.exe` is available. That rebuild is not what GitHub Actions runs, and it is not a bit-for-bit copy of the release asset.

Sequence-feature diagrams use [`desktop/src/panels/sbol-visual-glyphs-core.js`](desktop/src/panels/sbol-visual-glyphs-core.js). The shapes and the backbone anchors follow SBOL Visual 2.3 and the reference SVGs in SynBioDex/SBOL-visual: the promoter is a bent arrow whose stem meets the backbone, the ribosome entry site is a half-ovoid sitting on it, the CDS is the recommended pentagon with its arrow tip on the line, the terminator is a T whose stem stops at the line, the operator is an open cup the line crosses, and the origin of replication is a circle centered on the line. Reverse strand is a 180° turn about that anchor. `audit` and `auditAll` check those anchors, including that a terminator does not cross the backbone and that a CDS tip touches it. The circuit canvas, the SBOL Visual engine, and the browser demo call this module. It is not part of the v1.1.0 Windows installer published on 17 November 2026.

Fold Studio can request a structure from the ESM Atlas service (`https://api.esmatlas.com/foldSequence/v1/pdb/`). That request needs the network. ProteinMPNN runs locally only after the weight file is downloaded and the user's Python has PyTorch and NumPy. The included forensic batch is synthetic, generated by `demo()` in `desktop/src/panels/construct-forensics-core.js`. The included structure file is `desktop/src/assets/fold-1brs-assembly.pdb`.

The desktop source includes absolute-unit calibration (`desktop/src/panels/absolute-units-core.js`). `fitCalibrant` turns a blank-subtracted fluorescein series into MEFL and a particle series into particle equivalents. The slope comes from Huber least squares on the longest dilution window that stays above the blank noise, below saturation, and has an R² of at least 0.98 on the level medians, with at least 4 levels. `factor` is `1/slope` and `factorSe` is its standard error. Readings outside that window, a gain or instrument that does not match the calibration, and a calibration older than 1 day (fluorescence) or 7 days (absorbance) are reported with `E-CAL-*` or `W-CAL-*` codes. A calibrated value can be stored on a context passport. `formatCalibration` and `toProv` show the MEFL or nM value with its factor and factor standard error. `E-CAL-MISMATCH` is an error when those absolute scales differ in gain, unit, lot, reader, or factor, or when the calibration is expired; `W-CAL` remains when the fit is not reliable. The 0..1 context score is unchanged and in `synbio.lock` when `createLock` is given `calibration`. `SimEngine.applyReporterAnchor` uses a calibrated MEFL-per-nM scale for models built after that call. The Plate Reader Calibrar tab and `FlowCytometryEngine.calibrateDistribution` call this module. It is not in the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a per-fragment biosafety screen (`desktop/src/panels/fragment-biosafety-screen-core.js`). After a synthesis partition exists, it screens each fragment sequence on its own. Fragment ids are the `fragment_N` ids from the fragment order sheet. An exact match to a caller concern or to a signature in `BioSafetyEngine.SELECT_AGENT_SIGNATURES`, on either strand, is `E-FSCR-HIT` and that fragment fails. `BioSafetyEngine.screenSelectAgents` supplies the k-mer warning `W-FSCR-HOMOLOGY`. `E-FSCR-ENGINE` means the select-agent screen could not run, and the report is not a clearance. `E-FSCR-PARTITION` means there is no orderable partition, so per-fragment screening did not run. `W-FSCR-SHORT` means the fragment is below the 20 bp minimum of `screenSelectAgents` and the exact comparison still ran. The text, CSV, and JSON reports list fragment id, length, SHA-256 sequence hash, pass/fail, matched signature ids and coordinates, the method `exact-signature+screenSelectAgents`, the version `fragment-biosafety-screen@1`, the timestamp, and the `synbio.lock` signature when one was passed. The token is `DBTL-FragScreen` and is part of the `synbio.lock` signature when a caller passes `fragScreen`. The order-sheet CSV header includes that token when the sheet is built from a `synthesis` block, or when `build` is given `fragScreen`. The Cost pane and the Export Manager expose **Cribado de fragmentos**. Rule 13 in `bio-diagnostics-engine.js` (source `FragScreen`) runs on a `synthesis` block. This screen does not choose a cut that would split a signature. It is not part of the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a fragment order sheet (`desktop/src/panels/fragment-order-sheet-core.js`). It takes a synthesis partition and writes a CSV row per fragment, a junction map, and one SBOL3 document per fragment. Prices and complexity come from `synth-providers.js`. Junction uniqueness uses `assembly-screening-core.js`. Each SBOL3 document goes through `SBOLExport.exportReviewed`. If that export is withheld for `E-REPRO`, the sheet is not valid (`E-ORD-REPRO`). `E-ORD-PARTITION` means there is no orderable partition. `E-ORD-PROVIDER` means a fragment has no accepting quote. `W-ORD-PRICE`, `W-ORD-JUNCTION`, and `W-ORD-LENGTH` are warnings. The CSV header includes the `synbio.lock` signature and the DBTL trailers already stored with the design, including `DBTL-SynthPartition`. The Cost pane and the Export Manager button **Hoja de pedido** download the CSV and the SBOL3 files. This is not part of the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a plate audit (`desktop/src/panels/plate-doe-audit-core.js`). It scores an existing DOE plate for aliasing of each factor with row, column, border ring, quadrant, pipetting/reading order, and plate. `E-DOE` means the factor is a function of that axis. `W-DOE` means controls sit on the border ring, or replicate wells share an edge. The minimum detectable fold is the lognormal two-sample calculation from a CV measured by `absolute-units-core.js` and the replicate count. With no measured CV, the audit warns and does not fill one in. A seeded list of well swaps, using `doe.randomization_seed` and `seeded-prng.js`, is the repair. Blocked wells, a reserved border, and a full multichannel column (from the Opentrons pipette table) stay put. The plate map shows the matrix, and **Auto-asignar runs DOE** applies the swaps. A caller can store the result as a `DBTL-PlateAudit` trailer and in the `synbio.lock` signature. This audit is not part of the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a synthesis partition planner (`desktop/src/panels/synthesis-partition-core.js`). It chooses fragment cut points for a construct and an assembly method. Each fragment is passed through `synth-providers.analyzeComplexity`, and the quote comes from that module's `PRICING` tables, so a cut can move off a hairpin or a repeat that a fixed 1500 bp block would leave whole. Overlaps are checked with the junction comparison in `assembly-screening-core.js`. A cut that would leave a regulated signature split across a junction is reported as `E-SYN` or `W-SYN` and is not recommended; the full construct is screened as well as each fragment. The chosen cuts can be stored as a `DBTL-SynthPartition` trailer and are part of the `synbio.lock` signature when a caller passes `partition`. The assembly method is read from `synbio-build-engine.js`, and stocked enzymes come from the bench manifest. This planner is not part of the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a local transcript-fidelity audit (`desktop/src/panels/transcript-fidelity-core.js`). Rule 45 in `bio-diagnostics-engine.js` (source `TranscriptFidelity`) scores eukaryotic nuclear pre-mRNA processing: paired cryptic donor–acceptor sites, premature polyadenylation, 5′UTR uORFs, and Kozak context of the main ATG. It opens on a `transcript_fidelity`, `mrna_fidelity`, or `eukaryotic_cassette` block, on a declared eukaryotic host together with a cassette, or when a prokaryotic host declares a spliceosomal intron. A generic `cds`, `sequence`, `orf`, or `host` field alone does not open it. The scan is a deterministic consensus heuristic. It does not run MaxEntScan or SpliceAI, it does not rewrite the design, and it is not a wet-lab validation. This rule is in the repository and not in the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a local N-glycan sequon audit (`desktop/src/panels/n-glycan-sequon-core.js`). Rule 46 in `bio-diagnostics-engine.js` (source `NGlycanSequon`) scans Asn-X-Ser/Thr sequons in a declared recombinant protein. It opens only on a `glycosylation`, `n_glycan`, `sequon`, or `nglycosylation` block. A generic `cds` or `protein` field alone does not open it. The scan reports valid sequon positions, flags `N-P-S/T`, required sequons in a standard prokaryotic host, missing expected sites, tag-borne sequons when extra glycosylation is unwanted, Cys adjacency, and invalid letters. It does not predict site occupancy, glycan type, or 3D accessibility, and O-glycosylation is out of scope. Coverage, formerly rule 46, is now rule 55. This rule is in the repository and not in the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a local toehold-switch audit (`desktop/src/panels/toehold-switch-core.js`). Rule 47 in `bio-diagnostics-engine.js` (source `ToeholdSwitch`) checks a declared Green 2014 riboregulator. It opens only on a `toehold`, `toehold_switch`, `toehold_sensor`, or `riboregulator_toehold` block. A generic riboswitch, `rbs`, `gene`, or loose `sequence` does not open it. The scan looks for a declared AUG, a recognizable Shine-Dalgarno, an in-frame stop in a delimitable 21 nt linker, trigger complementarity of the 5′ sensor region (toehold plus stem, 30 nt in the canonical design), a declared toehold length other than 12 nt, and invalid letters. It does not calculate free energy, predict ON/OFF, design the sequence, or model strand-displacement kinetics. Coverage is now rule 55. This rule is in the repository and not in the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a local recombinase-circuit audit (`desktop/src/panels/recombinase-circuit-core.js`). Rule 48 in `bio-diagnostics-engine.js` (source `RecombinaseCircuit`) scores site-specific recombinases, serine integrases and landing pads: central-dinucleotide algebra, strand versus declared intent, RDF directionality, minimum site length and intramolecular spacing, Cre/lox and Flp/FRT variant compatibility, and the recombinant scar when the junction is declared coding. It opens only on a `recombinase`, `integrase`, `landing_pad`, `rmce`, or `site_recombination` block with recognized fields. A generic `gene`, `circuit`, or loose `sequence` does not open it. The scan is a deterministic local heuristic. It does not use the network, it does not rewrite the design, and it is not a wet-lab validation. Coverage, formerly rule 48, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local hammerhead-ribozyme audit (`desktop/src/panels/hammerhead-ribozyme-core.js`). Rule 49 in `bio-diagnostics-engine.js` (source `HammerheadRibozyme`) checks a declared catalytic core and cleavage triplet. It opens only on a `hammerhead`, `hammerhead_ribozyme`, `ribozyme_hammerhead`, or `hhr` block with real content. A generic `ribozyme`, `toehold`, `riboswitch`, `gene`, or loose `sequence` does not open it. The scan looks for CUGANGA and GAAA in the declared ribozyme strand, a declared or unambiguously readable cleavage triplet against the classical NUH rule and the NHH reformulation, complementarity of declared stem halves including GU pairs, and invalid letters. A triplet that ends in G is a warning. GAC or GCC is info, not a cleavage warning. It does not calculate free energy, predict cleavage rate, model peripheral-loop tertiary contacts or magnesium, or design the sequence. Coverage, formerly rule 49, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local prime-editing pegRNA audit (`desktop/src/panels/prime-editing-pegrna-core.js`). Rule 50 in `bio-diagnostics-engine.js` (source `PrimeEditingPegRna`) checks a declared pegRNA: PBS and RTT lengths against the windows Anzalone et al. (Nature 2019) tested or recommended, PBS complementarity to a declared binding site or to the nick-proximal target, whether the RTT contains the declared edit, whether an edit leaves an NGG PAM recleavable, a declared PE3 nicking guide, and invalid letters. It opens only on a `pegrna`, `prime_editing`, `prime_edit`, or `pegRNA` block with real content. An `sgrna`, `crispr`, `gene`, or loose `sequence` does not open it. It is not rule 30. It does not calculate efficiency, predict genomic off-targets, design the pegRNA, or rewrite sequences. Coverage, formerly rule 50, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local base-editor window audit (`desktop/src/panels/base-editor-window-core.js`). Rule 51 in `bio-diagnostics-engine.js` (source `BaseEditorWindow`) checks a declared CBE or ABE: whether the target base sits in the editing window described for the declared editor, bystander C or A bases inside that window, a G immediately 5′ of a CBE target, and a declared PAM against a declared Cas variant. Protospacer position 1 is the PAM-distal 5′ end. It opens only on a `base_editor`, `base_editing`, `cbe`, or `abe` block with real content. An `sgrna`, `crispr`, `pegrna`, `gene`, or loose `sequence` does not open it. It is not rule 30 and it is not rule 50. It does not calculate efficiency, predict genomic off-targets, design the guide, or rewrite sequences. Coverage, formerly rule 51, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local riboswitch audit (`desktop/src/panels/riboswitch-audit-core.js`). Rule 52 in `bio-diagnostics-engine.js` (source `RiboswitchAudit`) checks a declared riboswitch: a ligand class this audit does not cover, a declared theophylline aptamer against the Jenison 1994 motifs, a translational mechanism whose declared sequence platform has no recognizable Shine-Dalgarno, a mechanism that contradicts the characterized guanine, adenine, or lysine class (as a warning, not an impossibility), and a `kd` or `dynamic_range` that is not a positive number. Known natural classes such as TPP, FMN, SAM, glycine, cobalamin, fluoride, c-di-GMP, and preQ1 are recognized and are not scored with an unsupported sequence consensus. A part name in `rbs:` or `platform:` is not treated as a sequence. BBa_B0034, BBa_B0032, and BBa_B0031 resolve to the iGEM sequences AAAGAGGAGAAA, TCACACAGGAAAG, and TCACACAGGAAACC, and a known part does not emit the Shine-Dalgarno warning. The local motif list includes AGGAA so those weaker cores are recognized when written as a sequence. Rule 47 is unchanged. A platform that is mostly nucleotides, carries a `dna:` or `rna:` prefix, or comes from the sequence catalog still warns on an invalid letter. Short host tokens such as `rat`, `cho`, `hek`, `coli`, and `k12` match only as whole words, so *Serratia marcescens* is not read as a rat host. *Kluyveromyces lactis* and `K. lactis` are eukaryotic, `lactis` counts as bacterial only with *Lactococcus*, `L. lactis`, or `S. lactis`, a bare `lactis` is left unclassified, and *Streptomyces griseus* stays bacterial. Strain spellings such as `DH10B`, `TOP10F'`, `BL21DE3`, and `CHOK1` still classify, as do `iPSCs`, common host plurals, `bacterium`, `prokaryote`, and `procariota`. The mechanism word `inhibidor` is read as OFF. `kd` may carry a concentration unit or scientific notation, and `dynamic_range` may carry `x` or `fold`, without regard to case. It opens only on a `riboswitch` block with real content. `let sensor: Riboswitch = sense("HER2")` does not open it. It is not rule 47 and it is not the folding of `rna-structure-engine.js`. It does not predict ON/OFF, does not calculate Kd, and does not fold. Coverage, formerly rule 52, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local genetic-code-expansion audit (`desktop/src/panels/genetic-code-expansion-core.js`). Rule 53 in `bio-diagnostics-engine.js` (source `GeneticCodeExpansion`) checks a declared amber-suppression or ncAA-incorporation design: the reassigned codon (T/U and case are equivalent; a stop is valid; a sense codon is a warning that needs a recoded host), in-frame sites excluding the terminal stop, a terminal stop that matches the reassigned codon, bacterial RF1/RF2 notes, known pair-host orthogonality, duplicate ncAA assignments, quadruplet frame and length, and eukaryotic NMD notes when exon junctions are declared. It opens only on a `genetic_code_expansion`, `amber_suppression`, or `ncaa_incorporation` block with real content. Short aliases `gce` and `ncaa` do not open it. Empty or commented blocks, general designs, every file in `examples/`, and `web-demo/public/webviews/parts.json` stay silent. Multiple codon-to-ncAA assignments are written as `assignments: "TAG:pAzF, TAA:BocK"` or as repeated `assignment: TAG:pAzF` lines. A working declaration is:

```
genetic_code_expansion amber {
  cds: "ATGAAATAGGCCTAA"
  reassigned_codon: TAG
  ncaa: pAzF
  orthogonal_pair: "Mj-TyrRS/tRNA"
  host: E_coli
  rf1_deleted: true
}
```

The scan is a deterministic local heuristic. It does not use the network, it is not a wet-lab validation, it does not generate sequences, it does not design aaRS/tRNA pairs, and it does not predict incorporation efficiency. Coverage, formerly rule 53, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source includes a local quorum-sensing audit (`desktop/src/panels/quorum-sensing-core.js`). Rule 54 in `bio-diagnostics-engine.js` (source `QuorumSensing`) checks a declared synthase, signal, receptor and promoter channel. Canonical pairs are LuxI/LuxR with 3-oxo-C6-HSL, LasI/LasR with 3-oxo-C12-HSL, RhlI/RhlR with C4-HSL, TraI/TraR with 3-oxo-C8-HSL, CinI/CinR with 3-OH-C14:1-HSL, EsaI/EsaR with 3-oxo-C6-HSL, and BjaI/BjaR with isovaleryl-HSL. CinI produces mostly 3-OH-C14:1-HSL or related C14 AHLs. BjaI produces isovaleryl-HSL, not p-coumaroyl-HSL. LuxR and EsaR share 3-oxo-C6-HSL, but EsaR represses without ligand and is derepressed by it. Split sender/receiver consortia and an externally supplied AHL are valid. Crosstalk between channels of similar chain length is a possible risk, not a certainty. E. coli SdiA is reported as info, not as an error. Unknown or custom parts are left unknown. It opens only on a `quorum_sensing`, `cell_signaling`, `cell_communication`, or `qs` block with real content. Empty or commented blocks, general designs, every file in `examples/`, and `web-demo/public/webviews/parts.json` stay silent. A working declaration is:

```
quorum_sensing lux {
  synthase: LuxI
  receptor: LuxR
  signal: 3-oxo-C6-HSL
  promoter: pLux
  host: E_coli
}
```

The scan is a deterministic local heuristic. It does not use the network, it is not a wet-lab validation, it does not predict concentrations, and it does not invent AHL half-lives. Coverage, formerly rule 54, is now rule 55. This rule is in the repository and not in the installer `SynBio-Studio-1.1.0-Windows-x64-Setup.exe` of 17 November 2026.

The desktop source also includes a design lockfile (`desktop/src/panels/repro-lockfile-core.js`) and a mulberry32 generator used by the stochastic worker. A fixed seed repeats an SSA trajectory. The lock's build signature is a SHA-256 of the canonical design and its resolved inputs. SBOL3 and GenBank export through `SBOLExport.exportReviewed` runs that check when a lock is passed. `E-REPRO` withholds the file: the text returned is a note, not an SBOL or GenBank document. `W-REPRO` still writes the document and adds a comment listing the parts, parameters, and inputs that differ. The diagnostics panel shows the same lines as an info marker, `REPRO-DIFF`, when the editor text contains a `synbio.lock` block. The Export Manager uses this path for SBOL3 and GenBank. That lockfile, the generator, and the export check are not in the v1.1.0 Windows installer published on 17 November 2026.

The desktop source includes a local memory of computational results (`desktop/src/panels/result-memory-core.js`) and a panel with a navigable 3D provenance graph (`desktop/src/panels/result-memory-workbench.js`). A record stores the tool, project, input fingerprint, parameters, seed when there is one, summary metrics, output fingerprint, associated diagnostics, and real dependencies such as the CellForge reference that Simulation Studio already keeps. Finished CellForge runs and scenario comparisons are recorded as `cellforge` sources, with summary metrics only. The input SHA-256 covers the full model, config, and observations; the output SHA-256 includes the flux vector without storing it. Finished Fold Studio jobs are recorded as `fold-studio` sources when `finishStructure` sets `job.status` to `done`. The record keeps the provider, input identifier, sequence length and SHA-256, and summary metrics Fold Studio already computes. PDB coordinates are not stored. The input SHA-256 covers the sequence and the parameters that change the result; the output SHA-256 covers the summary and a coordinate fingerprint without keeping the coordinates. Jobs that are running, failed, cancelled, interrupted on close, or hydrated from `synbio.foldStudio.v1` are not recorded, and there is no action to import those older jobs. A Fold Studio job does not declare a stored dependency, so provenance does not invent edges. Finished Systems Foundry program runs are recorded as `systems-foundry` sources when `run.status` is `completed`. The record keeps the program name, node count, requirement status and a capped set of scalar outputs with units. Full artifacts, events, trajectories and flux vectors are not stored. The input SHA-256 covers the program and the execution policy that changes the result; the output SHA-256 covers the summary without execution times. Runs that are running, failed, cancelled, requirement-failed, interrupted, or hydrated from Systems Foundry IndexedDB history are not recorded, and there is no action to import that older history. Parameter-space search, benchmark, resilience assays and fault injection are not recorded. A Systems Foundry run does not declare a stored dependency, so provenance does not invent edges. When a simulation used a CellForge reference and exactly one stored CellForge record in the same project has that fingerprint, provenance and **Historia del resultado** show that stored run; otherwise the reference stays external. Each record carries a SHA-256 digest built with the canonicalization and hasher already exported by `repro-lockfile-core.js`. That digest detects accidental alteration and missing references. It is not a signature. Full trajectories are not stored. Simulation Studio still keeps `state.history` and writes a record when a computation finishes. Diagnostics are recorded only when the user asks, or when a finished Simulation Studio run was derived from that editor source; an example model does not inherit diagnostics from an unrelated open file. Live `runDiagnostics` calls in `app.js` do not write to this memory. Simulation Studio snapshots project, model, config, and any CellForge reference at launch and records that snapshot. Cap and quota eviction drop only the diagnostics dependencies and evidence that pointed at records removed in that same operation. A missing reference or digest mismatch that was already present stays detectable after a later save. The record or evidence link being saved is protected from that save's own cap or quota eviction. If the protected content still does not fit, nothing is written and the previous value stays. Storage is never replaced with an empty store. A future schema version is left untouched. Corrupt data is copied to a backup key before any rewrite; if that backup cannot be written, or a different backup already exists, the write is refused. The panel reports when older records were discarded to make room, including records removed by the 200-record cap. A single discarded record is reported as «Se descartó 1 registro anterior para hacer sitio.» Discarded evidence links from the 400-link cap, and evidence links removed with records that the 200-record cap evicts, are reported separately, only after a successful write, and that count accumulates with the other pending notices. Pending notices accumulate: discarded-record counts are added into one total, and an identical message is not repeated. A duplicate, a later save without drops, or a later failure does not clear the notice. The panel reads the stored notice without consuming it and clears it only when the panel closes. A failed save reports no drops. If the memory is corrupt, the recovery card stays reachable from the stored value itself: it does not depend on the notice text, so closing the panel or a notice that could not be written does not hide it. The card says saving is blocked only when the backup cannot be read or a different backup already exists. When no backup exists, it says the next save will try to write one, and that the user can download and reset if saving fails. The same corrupt-storage message is not repeated in the status line. Recovery can download the corrupt value and the backup, and can reset the memory only after an explicit confirmation. The reset does not overwrite the backup and does not apply to a future schema version. Opening the panel does not write storage. Stored JSON contains only schema, schemaVersion, records, and evidence. The panel groups the graph by project, has a time control, and offers an accessible list. With no records it shows an empty state and does not load sample data. With a stored result selected, the **Historia del resultado** button opens a read-only timeline reconstructed from records that are still stored: diagnostics it depends on and simulations that depend on it, each with its date; a CellForge reference as a stored source when exactly one same-project CellForge record matches, otherwise as an external dependency that is not among the stored records; earlier and later runs of the same project, tool, and model, with `diffRuns` between consecutive pairs and whether the input or output fingerprint changed; user-declared evidence ordered by `declaredAt`; and, separately, the automatic deterministic comparisons. Diagnostics share the model `bio-diagnostics` and are also grouped by `parameters.fileName`. An empty file name, or the project `sin-proyecto`, produces a warning that unrelated files or work may be mixed. A short deterministic text summary, in readable labels and formatted dates, distinguishes declared evidence from automatic comparisons and does not treat an automatic comparison as scientific support. Automatic comparisons are labeled as the same output, a different output, or a changed parameter. The history reports digest mismatch and missing references. It does not claim that records were evicted. It states that it only includes records still stored, that the cap or quota may have removed others, and that it is the history of stored results, not design revisions or editor history. Opening or computing the history does not write storage or mutate the store. The schema is unchanged. Shown runs and comparisons are limited so the panel stays readable with 200 records, and the omitted count is stated. Rendered text is escaped. The interface is in Spanish. The **Comprobar con lo abierto ahora** button is a read-only comparison of each stored record with the current state of Simulation Studio, editor diagnostics, CellForge, Fold Studio and Systems Foundry. It uses the same input fingerprints that were stored, classifies each record as matching, changed or not checkable, and does not write memory, download structures or rerun simulations. Dependency warnings follow only `diagnostics-record` and `cellforge-reference`. Fold Studio can be fully rebuilt only when the local sequence or coordinates are still open. If the open sequence matches but the provider or coordinates cannot be rebuilt reliably, the record stays not checkable rather than changed. The history slider follows newly saved records when the user was viewing the end of the timeline, and a single visible record is labeled «1 registro visible». This memory is in the repository and not in the v1.1.0 Windows installer published on 17 November 2026.

`npm run test:desktop` runs those Node tests and `node --check` on the desktop scripts. The Node tests include absolute-unit calibration, the design lockfile, assembly-screening coverage, the synthesis partition planner, the fragment order sheet, the per-fragment biosafety screen, the plate DOE audit, and the seeded SSA worker. The command does not launch Electron.

## Install from source (Linux and macOS)

These steps build the compiler, the client, and the Python engine. The Windows installer is a separate command, documented in [desktop/README.md](desktop/README.md). The installer users download is the asset on the latest GitHub release.

Prerequisites:

- Git
- Node.js 18 or newer
- Rust, installed with [rustup](https://rustup.rs/). The crate is edition 2021, and `server/Cargo.lock` pulls a dependency that needs Rust 1.85 or newer (Cargo edition 2024). `rustup update stable` is the practical way to get it.
- Python 3.10 or newer
- A C toolchain only if pip has to build a wheel from source (NumPy and SciPy publish wheels for common Linux and macOS versions)

```bash
git clone https://github.com/jorgegn29/Synbio-studio.git
cd Synbio-studio
npm ci
cargo build --release --manifest-path server/Cargo.toml
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -e "./python-engine[dev]"
```

Optional pieces:

```bash
# Schema checks used by the Rust export test and by CI
python -m pip install 'sbol3==1.2' python-libsbml

# FBA, GillesPy2, Biopython, and the iGEM HTTP client
python -m pip install -e "./python-engine[bio]"

# Local model endpoints. This extra is large.
python -m pip install -e "./python-engine[ml]"

# Browser preview
cd web-demo && npm ci && npm run dev
```

Run the compiler and the engine from the repository root, with the virtual environment active:

```bash
./server/target/release/synbio-lsp --compile-full < examples/hello-biology.bio
python python-engine/server.py
```

On Windows, the installer named above is the intended way to try the desktop application. The same source commands work in PowerShell if `python` is on `PATH` and the virtual environment is activated with `.\.venv\Scripts\Activate.ps1`.

## Running tests

From the repository root, after the install above:

```bash
npm test
```

That command runs four suites, in order:

| Script | What it runs |
|--------|----------------|
| `npm run test:client` | Mocha in `client/`: unit, integration, performance, benchmark, and smoke tests. These do not launch VS Code. |
| `npm run test:rust` | `cargo test --manifest-path server/Cargo.toml` |
| `npm run test:python` | `python3 -m pytest python-engine` (the engine gauntlet: health, the Python compile endpoint, one ODE model, a seeded SSA pair, and rejection of an unsafe rate law) |
| `npm run test:desktop` | Node tests for Fold Studio, Protein Design, Construct Forensics, CellForge, the simulation core, host-circuit checks, DBTL naming, the design lockfile, absolute-unit calibration, assembly-screening coverage, the synthesis partition planner, the seeded SSA worker, Systems Foundry compilation, and SBOL Visual glyph geometry, then `node --check` on `desktop/` |

Run a single suite with `npm run test:client`, `npm run test:rust`, `npm run test:python`, or `npm run test:desktop`.

The extension-host suite is not part of `npm test`:

```bash
npm run test:e2e --workspace client
```

SBOL and SBML schema validation inside `cargo test` runs only when `python3 -c "import sbol3, libsbml"` succeeds. Install the packages shown above to include that check. Continuous integration installs them and treats a missing import as a failure.

## Support

The maintainer is **Jorge Guillem Najarro** ([ORCID 0009-0001-7272-2817](https://orcid.org/0009-0001-7272-2817)).

- Bug reports, scientific corrections, and feature requests: [GitHub Issues](https://github.com/jorgegn29/Synbio-studio/issues). Templates are in `.github/ISSUE_TEMPLATE/`.
- Security reports: follow [SECURITY.md](SECURITY.md). Do not open a public issue for a vulnerability in the biosecurity checks.
- There is one maintainer. Issues filed on GitHub are answered on a best-effort basis, with no promised turnaround.

Please include a minimal `.bio` file, the command you ran, and the operating system when you report a compiler or engine bug.

## Services

Need consulting, custom integration, training, or paid support? See [SERVICES.md](SERVICES.md).

## Governance

Jorge Guillem Najarro is the maintainer and the author recorded in [CITATION.cff](CITATION.cff). He reviews pull requests to this repository. The project has no other committers listed here and no institutional governance board.

- License: [GNU AGPL-3.0](LICENSE). Contributions are accepted under that license.
- Community standards: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
- How to contribute, including the rule that numerical constants need a primary citation: [CONTRIBUTING.md](CONTRIBUTING.md).
- Scientific corrections have their own issue template (`.github/ISSUE_TEMPLATE/scientific_correction.md`).

Outputs of the compiler and the engine are computational. This repository does not report a laboratory validation, a clinical use, or a certification against biosafety regulations.

## How to cite

Cite the version that you used. The version DOI for the published v1.1.0 record is <https://doi.org/10.5281/zenodo.24319986> (17 November 2026). The concept DOI, which Zenodo uses for the software record across versions, is <https://doi.org/10.5281/zenodo.23436205>. Record `10.5281/zenodo.23436206` is the archived v1.0.3 deposit, not the concept DOI and not v1.1.0.

Guillem Najarro, J. (2026). SynBio Studio (v1.1.0). Zenodo. <https://doi.org/10.5281/zenodo.24319986>

```bibtex
@software{GuillemNajarro2026,
  author    = {Guillem Najarro, Jorge},
  title     = {jorgegn29/Synbio-studio: SynBio Studio v1.1.0},
  year      = {2026},
  publisher = {Zenodo},
  version   = {v1.1.0},
  doi       = {10.5281/zenodo.24319986},
  url       = {https://github.com/jorgegn29/Synbio-studio}
}
```

A draft paper for a future Journal of Open Source Software submission is in [paper/paper.md](paper/paper.md). The AI-usage disclosure in that draft is still a TODO for the author.
