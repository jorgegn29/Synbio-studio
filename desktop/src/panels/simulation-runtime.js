/* ============================================================================
   SynBio Studio - Simulation Runtime

   Schedules ODE/SSA jobs on a worker pool and offloads very long runs to the
   Python backend as background jobs.
   ============================================================================ */
window.SimulationRuntime = (() => {
  'use strict';

  const MAX_WORKERS = Math.min(Math.max((navigator.hardwareConcurrency || 4) - 1, 2), 8);
  const workerScript = 'panels/simulation-worker.js';
  const workers = [];
  const idleWorkers = [];
  const pendingTasks = [];
  const activeTasks = new Map();
  const WORKER_IDLE_TTL_MS = 60000;
  let nextTaskId = 1;
  let idleShutdownTimer = null;
  let isShuttingDown = false;

  function clearIdleShutdownTimer() {
    if (!idleShutdownTimer) return;
    clearTimeout(idleShutdownTimer);
    idleShutdownTimer = null;
  }

  function scheduleIdleShutdown() {
    clearIdleShutdownTimer();
    if (isShuttingDown || !workers.length || activeTasks.size || pendingTasks.length) return;
    idleShutdownTimer = setTimeout(() => {
      if (!activeTasks.size && !pendingTasks.length) shutdown('idle-timeout');
    }, WORKER_IDLE_TTL_MS);
  }

  function shutdown(reason = 'shutdown') {
    clearIdleShutdownTimer();
    if (!workers.length && !pendingTasks.length && !activeTasks.size) return;

    isShuttingDown = true;
    const shouldReject = reason !== 'idle-timeout';
    const error = shouldReject ? new Error(`Simulation runtime stopped: ${reason}.`) : null;

    while (pendingTasks.length) {
      const task = pendingTasks.shift();
      if (shouldReject) task.reject(error);
    }

    for (const task of activeTasks.values()) {
      if (shouldReject) task.reject(error);
    }
    activeTasks.clear();

    while (idleWorkers.length) idleWorkers.pop();
    while (workers.length) {
      const worker = workers.pop();
      try {
        worker.terminate();
      } catch (_) {}
    }

    isShuttingDown = false;
  }

  function getWorkerPool() {
    clearIdleShutdownTimer();
    if (workers.length) return workers;

    for (let index = 0; index < MAX_WORKERS; index++) {
      const worker = new Worker(workerScript);
      worker.addEventListener('message', handleWorkerMessage(worker));
      worker.addEventListener('error', handleWorkerError(worker));
      workers.push(worker);
      idleWorkers.push(worker);
    }

    return workers;
  }

  function handleWorkerMessage(worker) {
    return (event) => {
      if (isShuttingDown) return;
      const message = event.data || {};
      const task = activeTasks.get(message.taskId);
      if (!task) return;

      activeTasks.delete(message.taskId);
      idleWorkers.push(worker);
      scheduleNext();
      scheduleIdleShutdown();

      if (message.type === 'result') {
        task.resolve(message.payload);
        return;
      }

      task.reject(new Error(message.error || 'Worker execution failed.'));
    };
  }

  function handleWorkerError(worker) {
    return (event) => {
      const entry = Array.from(activeTasks.values()).find((task) => task.worker === worker);
      if (entry) {
        activeTasks.delete(entry.id);
        entry.reject(new Error(event.message || 'Simulation worker crashed.'));
      }
      const idx = idleWorkers.indexOf(worker);
      if (idx >= 0) idleWorkers.splice(idx, 1);
      const workerIndex = workers.indexOf(worker);
      if (workerIndex >= 0) workers.splice(workerIndex, 1);
      if (!isShuttingDown && workers.length < MAX_WORKERS) getWorkerPool();
      scheduleNext();
      scheduleIdleShutdown();
    };
  }

  function scheduleNext() {
    if (isShuttingDown) return;
    if (!idleWorkers.length || !pendingTasks.length) return;
    clearIdleShutdownTimer();
    const worker = idleWorkers.shift();
    const task = pendingTasks.shift();
    activeTasks.set(task.id, { ...task, worker });
    worker.postMessage({ type: 'run', taskId: task.id, payload: task.payload });
  }

  function enqueueWorkerTask(payload) {
    getWorkerPool();
    clearIdleShutdownTimer();
    return new Promise((resolve, reject) => {
      const id = `sim-task-${nextTaskId++}`;
      pendingTasks.push({ id, payload, resolve, reject });
      scheduleNext();
    });
  }

  function summarizeSSATrajectories(trajectories) {
    if (!Array.isArray(trajectories) || !trajectories.length) return null;
    const valid = trajectories.filter(trajectory => Array.isArray(trajectory) && trajectory.length);
    if (!valid.length) return null;
    const maxTime = valid.reduce((max, trajectory) => Math.max(max, Number(trajectory[trajectory.length - 1]?.t || 0)), 0);
    const pointCount = Math.max(50, Math.min(600, valid.reduce((max, trajectory) => Math.max(max, trajectory.length), 0)));
    const time = Array.from({ length: pointCount }, (_, index) => pointCount === 1 ? 0 : (maxTime * index) / (pointCount - 1));
    const mean = [];
    const std = [];

    const valueAtTime = (trajectory, targetTime) => {
      if (targetTime <= Number(trajectory[0]?.t || 0)) return Number(trajectory[0]?.protein_nM || 0);
      const last = trajectory[trajectory.length - 1];
      if (targetTime >= Number(last?.t || 0)) return Number(last?.protein_nM || 0);
      let low = 0;
      let high = trajectory.length - 1;
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (Number(trajectory[middle]?.t || 0) <= targetTime) low = middle;
        else high = middle;
      }
      const left = trajectory[low];
      const right = trajectory[high];
      const span = Math.max(1e-12, Number(right.t || 0) - Number(left.t || 0));
      const fraction = (targetTime - Number(left.t || 0)) / span;
      return Number(left.protein_nM || 0) + (Number(right.protein_nM || 0) - Number(left.protein_nM || 0)) * fraction;
    };

    for (let index = 0; index < time.length; index++) {
      const values = valid.map((trajectory) => valueAtTime(trajectory, time[index]));
      const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
      const variance = values.reduce((sum, value) => sum + (value - avg) * (value - avg), 0) / values.length;
      mean.push(avg);
      std.push(Math.sqrt(variance));
    }

    return { time, protein_nM_mean: mean, protein_nM_std: std };
  }

  function buildServerODEPayload(model, options = {}) {
    return {
      species: [
        { name: 'mRNA', initial: 0 },
        { name: 'protein_immature', initial: 0 },
        { name: 'protein_mature', initial: 0 },
      ],
      reactions: [
        { name: 'transcription', reactants: {}, products: { mRNA: 1 }, rate_law: 'k_txn' },
        { name: 'mrna_decay', reactants: { mRNA: 1 }, products: {}, rate_law: 'd_mRNA * mRNA' },
        { name: 'translation', reactants: { mRNA: 1 }, products: { mRNA: 1, protein_immature: 1 }, rate_law: 'k_tln * mRNA' },
        { name: 'maturation', reactants: { protein_immature: 1 }, products: { protein_mature: 1 }, rate_law: 'k_mat * protein_immature' },
        { name: 'immature_decay', reactants: { protein_immature: 1 }, products: {}, rate_law: 'd_protein * protein_immature' },
        { name: 'mature_decay', reactants: { protein_mature: 1 }, products: {}, rate_law: 'd_protein * protein_mature' },
      ],
      parameters: {
        k_txn: Number(model.k_txn || 0),
        k_tln: Number(model.k_tln || 0),
        d_mRNA: Number(model.d_mRNA || 0),
        d_protein: Number(model.d_protein || 0),
        k_mat: Number(model.k_mat || 0),
      },
      t_start: 0,
      t_end: Math.max(1, Number(options.tMax) || 360),
      n_points: Math.max(50, Math.min(50000, Math.round(((Number(options.tMax) || 360) / Math.max(0.01, Number(options.dt) || 0.5)) + 1))),
      method: options.method || 'RK45',
    };
  }

  function buildServerSSAPayload(model, options = {}) {
    return {
      species: [
        { name: 'mRNA', initial: 0 },
        { name: 'protein_immature', initial: 0 },
        { name: 'protein_mature', initial: 0 },
      ],
      reactions: [
        { name: 'transcription', reactants: {}, products: { mRNA: 1 }, rate: Number(model.k_txn || 0) },
        { name: 'mrna_decay', reactants: { mRNA: 1 }, products: {}, rate: Number(model.d_mRNA || 0) },
        { name: 'translation', reactants: { mRNA: 1 }, products: { mRNA: 1, protein_immature: 1 }, rate: Number(model.k_tln || 0) },
        { name: 'maturation', reactants: { protein_immature: 1 }, products: { protein_mature: 1 }, rate: Number(model.k_mat || 0) },
        { name: 'immature_decay', reactants: { protein_immature: 1 }, products: {}, rate: Number(model.d_protein || 0) },
        { name: 'mature_decay', reactants: { protein_mature: 1 }, products: {}, rate: Number(model.d_protein || 0) },
      ],
      t_start: 0,
      t_end: Math.max(1, Number(options.tMax) || 360),
      n_points: Math.max(50, Math.min(5000, Number(options.nPoints) || 600)),
      n_trajectories: Math.max(1, Math.min(100, Number(options.nReplicas) || 1)),
      seed: Number.isFinite(Number(options.seed)) ? Math.trunc(Number(options.seed)) : null,
      algorithm: options.algorithm || 'SSA',
    };
  }

  async function fetchJson(endpoint, options = {}) {
    if (!window.synbio?.fetchUrl) throw new Error('fetchUrl bridge is not available.');
    const response = await window.synbio.fetchUrl(endpoint, {
      method: options.method || 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: options.body ? JSON.stringify(options.body) : undefined,
      timeout: options.timeout || 30000,
      maxBytes: options.maxBytes || (20 * 1024 * 1024),
    });

    if (!response.success) {
      throw new Error(response.error || `HTTP ${response.status || 'error'}`);
    }

    const parsed = JSON.parse(response.body || '{}');
    if (parsed && parsed.success === false && parsed.error) {
      throw new Error(typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error));
    }
    return parsed;
  }

  function startBackgroundSimulation(kind, model, options = {}) {
    const baseUrl = 'http://127.0.0.1:8765/api/simulate/jobs';
    const payload = kind === 'ode'
      ? buildServerODEPayload(model, options)
      : buildServerSSAPayload(model, options);

    const createPromise = fetchJson(baseUrl, {
      method: 'POST',
      body: { kind, payload },
      timeout: 15000,
    });

    return createPromise.then((created) => {
      const jobId = created.job_id;
      return {
        kind,
        jobId,
        backend: 'python-background',
        wait: () => waitForBackgroundJob(jobId, options.pollInterval || 1200),
      };
    });
  }

  async function waitForBackgroundJob(jobId, pollInterval = 1200) {
    const url = `http://127.0.0.1:8765/api/simulate/jobs/${encodeURIComponent(jobId)}`;
    while (true) {
      const status = await fetchJson(url, { method: 'GET', timeout: 15000, maxBytes: 50 * 1024 * 1024 });
      if (status.status === 'completed') return status;
      if (status.status === 'failed') {
        throw new Error(status.error || `Simulation job ${jobId} failed.`);
      }
      await new Promise((resolve) => setTimeout(resolve, pollInterval));
    }
  }

  function shouldOffloadODE(options = {}) {
    const tMax = Math.max(1, Number(options.tMax) || 360);
    const dt = Math.max(0.01, Number(options.dt) || 0.5);
    const nSteps = tMax / dt;
    return !!options.forceServer || nSteps >= 120000;
  }

  function shouldOffloadSSA(options = {}) {
    const replicas = Math.max(1, Number(options.nReplicas) || 1);
    const maxEvents = Math.max(100, Number(options.maxEvents) || 50000);
    return !!options.forceServer || replicas * maxEvents >= 500000;
  }

  async function runODE(model, options = {}) {
    const startedAt = performance.now();

    if (shouldOffloadODE(options)) {
      const submission = await startBackgroundSimulation('ode', model, options);
      const completed = await submission.wait();
      const result = completed.result || {};
      const time = Array.isArray(result.time) ? result.time : [];
      const immature = ((result.trajectories || {}).protein_immature) || [];
      const mature = ((result.trajectories || {}).protein_mature) || [];
      const mRNA = ((result.trajectories || {}).mRNA) || [];
      const molToNM = Number(model.molToNM || 1);
      const flPerNM = Number(model.flPerNM || 0);
      const trajectory = time.map((point, index) => {
        const immatureValue = Number(immature[index] || 0);
        const matureValue = Number(mature[index] || 0);
        const totalProtein = immatureValue + matureValue;
        return {
          t: point,
          mRNA: Number(mRNA[index] || 0),
          protein: totalProtein,
          proteinMature: matureValue,
          mRNA_nM: Number(mRNA[index] || 0) * molToNM,
          protein_nM: totalProtein * molToNM,
          mature_nM: matureValue * molToNM,
          fluorescence: matureValue * molToNM * flPerNM,
        };
      });

      return {
        backend: 'python-background',
        serverJobId: submission.jobId,
        trajectory,
        elapsedMs: performance.now() - startedAt,
        message: result.message || 'ODE completed on Python backend.',
      };
    }

    const local = await enqueueWorkerTask({
      kind: 'ode',
      model,
      tMax: options.tMax,
      dt: options.dt,
    });

    return {
      backend: 'worker-pool',
      trajectory: local.trajectory || [],
      elapsedMs: performance.now() - startedAt,
      message: 'ODE completed on worker pool.',
    };
  }

  async function runSSA(model, options = {}) {
    const startedAt = performance.now();
    const replicas = Math.max(1, Number(options.nReplicas) || 1);

    if (shouldOffloadSSA(options)) {
      const submission = await startBackgroundSimulation('ssa', model, options);
      const completed = await submission.wait();
      const result = completed.result || {};
      const trajectories = (result.trajectories || []).map((traj) => {
        const time = traj.time || [];
        const species = traj.species || {};
        const molToNM = Number(model.molToNM || 1);
        const flPerNM = Number(model.flPerNM || 0);
        return time.map((point, index) => {
          const mRNA = Number(((species.mRNA || [])[index]) || 0);
          const immature = Number(((species.protein_immature || [])[index]) || 0);
          const mature = Number(((species.protein_mature || [])[index]) || 0);
          const totalProtein = immature + mature;
          return {
            t: point,
            mRNA,
            protein: totalProtein,
            proteinMature: mature,
            mRNA_nM: mRNA * molToNM,
            protein_nM: totalProtein * molToNM,
            mature_nM: mature * molToNM,
            fluorescence: mature * molToNM * flPerNM,
          };
        });
      });

      return {
        backend: 'python-background',
        serverJobId: submission.jobId,
        trajectories,
        trajectory: trajectories[0] || [],
        summary: summarizeSSATrajectories(trajectories),
        elapsedMs: performance.now() - startedAt,
        message: result.message || 'SSA completed on Python backend.',
      };
    }

    const baseSeed = Number.isFinite(Number(options.seed)) ? Math.trunc(Number(options.seed)) : null;
    const localTasks = Array.from({ length: replicas }, (_, replicaIndex) => enqueueWorkerTask({
      kind: 'ssa',
      model,
      tMax: options.tMax,
      maxEvents: options.maxEvents,
      sampleEvery: options.sampleEvery,
      seed: baseSeed === null ? undefined : baseSeed + replicaIndex,
    }));

    const results = await Promise.all(localTasks);
    const trajectories = results.map((entry) => entry.trajectory || []);

    return {
      backend: 'worker-pool',
      trajectories,
      trajectory: trajectories[0] || [],
      summary: summarizeSSATrajectories(trajectories),
      seed: baseSeed,
      elapsedMs: performance.now() - startedAt,
      message: replicas > 1
        ? `SSA completed on worker pool with ${replicas} replicas.`
        : 'SSA completed on worker pool.',
    };
  }

  async function runBatch(tasks) {
    const jobs = Array.isArray(tasks) ? tasks : [];
    return Promise.all(jobs.map((task) => {
      if (task.kind === 'ssa') return runSSA(task.model, task.options || {});
      return runODE(task.model, task.options || {});
    }));
  }

  window.addEventListener('pagehide', () => shutdown('pagehide'));
  window.addEventListener('beforeunload', () => shutdown('beforeunload'));

  return {
    runODE,
    runSSA,
    runBatch,
    startBackgroundSimulation,
    waitForBackgroundJob,
    shutdown,
    get workerCount() { return MAX_WORKERS; },
  };
})();
