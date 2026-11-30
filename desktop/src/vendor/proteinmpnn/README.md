# ProteinMPNN (vendored)

`protein_mpnn_utils.py` and `LICENSE` match ProteinMPNN revision `8907e6671bfbfc92303b5f79c4b5e6ce47cdef57` (MIT, Copyright (c) 2022 Justas Dauparas):

https://github.com/dauparas/ProteinMPNN/tree/8907e6671bfbfc92303b5f79c4b5e6ce47cdef57

`protein_mpnn_run.py` is that same file with one packaging change: the runner no longer calls `git rev-parse`. It writes the revision above into the FASTA header. `src/main/protein-design.js` passes `--path_to_model_weights`, `--model_name v_48_020`, and the JSONL files produced by `src/panels/protein-design-core.js`.

The weight file `vanilla_model_weights/v_48_020.pt` shipped in the v1.1.0 installer (6,681,301 bytes, SHA-256 `c9cb4a671d79604111231f8dbfc7c590e06f1197453b7a6854ac6661a642f5bd`). It is the upstream checkpoint at that revision. It is not committed.

```bash
node scripts/fetch-proteinmpnn-weights.mjs
```

Running a design also needs the user's own Python with PyTorch and NumPy. The desktop process looks for `python3` (or `python` on Windows), or a virtualenv at `../.venv` or `../python-engine/.venv` when the app is not packaged. ESMFold is a separate call to the configured external service and does not run from these weights.
