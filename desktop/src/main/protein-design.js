'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Core = require('../panels/protein-design-core');

function registerProteinDesign({ app, ipcMain, dialog, spawnHidden, mainWindow }) {
  const root = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked') : path.join(__dirname, '..', '..');
  const vendor = path.join(root, 'src', 'vendor', 'proteinmpnn');
  const modelName = 'v_48_020';
  const revision = '8907e6671bfbfc92303b5f79c4b5e6ce47cdef57';
  const weights = path.join(vendor, 'vanilla_model_weights');
  const script = path.join(vendor, 'protein_mpnn_run.py');
  let chosenPython = '';
  let runtimeCheck;
  let active;

  function execute(command, args, { cwd, timeout, job } = {}) {
    return new Promise((resolve, reject) => {
      const child = spawnHidden(command, args, { cwd, env: { ...process.env, OMP_NUM_THREADS: '2', MKL_NUM_THREADS: '2' } });
      if (job) job.child = child;
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeout);
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (data) => { stdout = (stdout + data).slice(-12000); });
      child.stderr.on('data', (data) => { stderr = (stderr + data).slice(-12000); });
      child.on('error', (error) => { clearTimeout(timer); reject(error); });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (job?.cancelled) reject(new Error('Diseño cancelado.'));
        else if (timedOut) reject(new Error('El proceso superó el tiempo máximo de ejecución.'));
        else if (code !== 0) reject(new Error((stderr.trim() || stdout.trim() || `Salida ${code}`).slice(-2600)));
        else resolve(stdout.trim());
      });
    });
  }

  async function findRuntime() {
    try { await Promise.all([fs.access(script), fs.access(path.join(weights, `${modelName}.pt`))]); }
    catch (_) { return { ok: false, error: 'No se encuentran el motor y los pesos de ProteinMPNN incluidos con Studio.' }; }
    const venvPython = process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python'];
    const candidates = chosenPython ? [chosenPython] : [
      ...(!app.isPackaged ? [path.join(root, '..', '.venv', ...venvPython), path.join(root, '..', 'python-engine', '.venv', ...venvPython)] : []),
      process.platform === 'win32' ? 'python' : 'python3',
    ];
    for (const python of candidates) {
      try {
        const output = await execute(python, ['-E', '-s', '-B', '-c',
          'import json, torch, numpy; print(json.dumps({"torch": torch.__version__, "device": "CUDA" if torch.cuda.is_available() else "CPU"}))'], { timeout: 25000 });
        return { ok: true, python, modelName, ...JSON.parse(output) };
      } catch (_) { /* Sigue con el próximo entorno. */ }
    }
    return { ok: false, error: 'Hace falta un intérprete de Python con PyTorch y NumPy. Instala ambos en tu entorno y pulsa «Elegir Python».' };
  }

  function runtime() {
    runtimeCheck ||= findRuntime();
    return runtimeCheck;
  }

  ipcMain.handle('protein-design-runtime', () => runtime());
  ipcMain.handle('protein-design-python', async () => {
    if (active) return { ok: false, error: 'Espera a que termine el trabajo antes de cambiar de intérprete.' };
    const picked = await dialog.showOpenDialog(mainWindow(), { title: 'Seleccionar intérprete de Python', properties: ['openFile'] });
    if (picked.canceled) return runtime();
    const python = picked.filePaths[0];
    if (!/^python(?:[0-9.]+)?(?:\.exe)?$/i.test(path.basename(python))) {
      return { ...await runtime(), selectionError: 'Selecciona el ejecutable de Python (por ejemplo python.exe o bin/python3).' };
    }
    chosenPython = python;
    runtimeCheck = null;
    return runtime();
  });

  function cancel(sender) {
    if (!active || (sender && sender !== active.sender)) return false;
    active.cancelled = true;
    active.child?.kill();
    return true;
  }

  ipcMain.handle('protein-design-cancel', (event) => cancel(event.sender));
  ipcMain.handle('protein-design-run', async (event, request) => {
    if (active) return { ok: false, error: 'Ya hay un diseño en ejecución.' };
    const job = { sender: event.sender, cancelled: false, child: null };
    active = job;
    let folder;
    const started = Date.now();
    try {
      const input = Core.createJob(request?.pdb, request?.options);
      const engine = await runtime();
      if (!engine.ok) throw new Error(engine.error);
      folder = await fs.mkdtemp(path.join(os.tmpdir(), 'synbio-mpnn-'));
      const files = ['target.jsonl', 'chains.jsonl', 'fixed.jsonl'].map((name) => path.join(folder, name));
      await Promise.all([input.entry, input.chainMask, input.positions].map((item, index) => fs.writeFile(files[index], JSON.stringify(item) + '\n')));
      if (job.cancelled) throw new Error('Diseño cancelado.');
      const output = path.join(folder, 'output');
      await execute(engine.python, ['-E', '-s', '-B', '-u', script,
        '--path_to_model_weights', weights, '--model_name', modelName,
        '--jsonl_path', files[0], '--chain_id_jsonl', files[1], '--fixed_positions_jsonl', files[2],
        '--out_folder', output, '--num_seq_per_target', String(input.count), '--batch_size', '1',
        '--sampling_temp', String(input.temperature), '--seed', String(input.seed), '--omit_AAs', 'X' + input.omit,
      ], { cwd: folder, timeout: 15 * 60 * 1000, job });
      const fasta = await fs.readFile(path.join(output, 'seqs', 'template.fa'), 'utf8');
      return { ok: true, ...Core.parseOutput(fasta, input), engine: modelName, device: engine.device, revision, elapsedMs: Date.now() - started };
    } catch (error) {
      return { ok: false, cancelled: job.cancelled, error: error.message };
    } finally {
      if (folder) await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
      active = null;
    }
  });
  return () => cancel();
}

module.exports = { registerProteinDesign };
