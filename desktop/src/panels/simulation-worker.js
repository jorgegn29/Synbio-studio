/* ============================================================================
   SynBio Studio - Simulation Worker

   Executes ODE and SSA simulations off the renderer main thread.
   ============================================================================ */
'use strict';

const inWorker = typeof WorkerGlobalScope !== 'undefined'
  && typeof self !== 'undefined'
  && self instanceof WorkerGlobalScope;

if (inWorker) self.onmessage = function (event) {
  const message = event.data || {};
  if (message.type !== 'run' || !message.taskId) return;

  try {
    const payload = message.payload || {};
    let result;

    if (payload.kind === 'ode') {
      result = runODE(payload.model, payload.tMax, payload.dt);
    } else if (payload.kind === 'ssa') {
      result = runSSA(payload.model, payload.tMax, payload.maxEvents, payload.sampleEvery, payload.seed);
    } else {
      throw new Error(`Unsupported simulation kind: ${payload.kind}`);
    }

    self.postMessage({
      type: 'result',
      taskId: message.taskId,
      payload: result,
    });
  } catch (error) {
    self.postMessage({
      type: 'error',
      taskId: message.taskId,
      error: error && error.message ? error.message : String(error),
    });
  }
};

function runODE(model, tMax, dt) {
  if (!model) throw new Error('ODE model is required.');

  const kTxn = Number(model.k_txn || 0);
  const kTln = Number(model.k_tln || 0);
  const dMRNA = Number(model.d_mRNA || 0);
  const dProtein = Number(model.d_protein || 0);
  const kMat = Number(model.k_mat || 0);
  const molToNM = Number(model.molToNM || 1);
  const growthMu = Number(model.mu || 0);
  const flPerNM = Number(model.flPerNM || 0);
  const safeTMax = Math.max(1, Number(tMax) || 360);
  const safeDt = Math.max(0.01, Number(dt) || 0.5);

  let state = [0, 0, 0];
  const results = [];
  const nSteps = Math.ceil(safeTMax / safeDt);

  function dydt(currentState) {
    const mRNA = currentState[0];
    const proteinImmature = currentState[1];
    const proteinMature = currentState[2];
    return [
      kTxn - dMRNA * mRNA,
      kTln * mRNA - (dProtein + kMat) * proteinImmature,
      kMat * proteinImmature - dProtein * proteinMature,
    ];
  }

  for (let index = 0; index <= nSteps; index++) {
    const t = index * safeDt;
    const totalProtein = state[1] + state[2];

    results.push({
      t,
      mRNA: Math.max(0, state[0]),
      protein: Math.max(0, totalProtein),
      proteinMature: Math.max(0, state[2]),
      mRNA_nM: Math.max(0, state[0] * molToNM),
      protein_nM: Math.max(0, totalProtein * molToNM),
      mature_nM: Math.max(0, state[2] * molToNM),
      growth: growthMu * 60,
      fluorescence: Math.max(0, state[2] * molToNM * flPerNM),
    });

    const k1 = dydt(state);
    const y1 = state.map((value, pos) => value + 0.5 * safeDt * k1[pos]);
    const k2 = dydt(y1);
    const y2 = state.map((value, pos) => value + 0.5 * safeDt * k2[pos]);
    const k3 = dydt(y2);
    const y3 = state.map((value, pos) => value + safeDt * k3[pos]);
    const k4 = dydt(y3);

    state = state.map((value, pos) => Math.max(0, value + (safeDt / 6) * (k1[pos] + 2 * k2[pos] + 2 * k3[pos] + k4[pos])));
  }

  return { trajectory: results };
}

function runSSA(model, tMax, maxEvents, sampleEvery, seed) {
  if (!model) throw new Error('SSA model is required.');

  const kTxn = Number(model.k_txn || 0);
  const kTln = Number(model.k_tln || 0);
  const dMRNA = Number(model.d_mRNA || 0);
  const dProtein = Number(model.d_protein || 0);
  const kMat = Number(model.k_mat || 0);
  const molToNM = Number(model.molToNM || 1);
  const flPerNM = Number(model.flPerNM || 0);
  const safeTMax = Math.max(1, Number(tMax) || 360);
  const safeMaxEvents = Math.max(100, Number(maxEvents) || 50000);
  const safeSampleEvery = Math.max(1, Number(sampleEvery) || 10);

  let mRNA = 0;
  let proteinImmature = 0;
  let proteinMature = 0;
  let time = 0;
  let events = 0;
  let randomState = Number.isFinite(Number(seed)) ? (Math.abs(Math.trunc(Number(seed))) % 2147483647) || 1 : null;
  const random = () => {
    if (randomState === null) return Math.random();
    randomState = (randomState * 16807) % 2147483647;
    return (randomState - 1) / 2147483646;
  };
  const trajectory = [{
    t: 0,
    mRNA: 0,
    protein: 0,
    proteinMature: 0,
    mRNA_nM: 0,
    protein_nM: 0,
    mature_nM: 0,
    fluorescence: 0,
  }];

  while (time < safeTMax && events < safeMaxEvents) {
    const a1 = kTxn;
    const a2 = dMRNA * mRNA;
    const a3 = kTln * mRNA;
    const a4 = kMat * proteinImmature;
    const a5 = dProtein * proteinImmature;
    const a6 = dProtein * proteinMature;
    const a0 = a1 + a2 + a3 + a4 + a5 + a6;

    if (a0 <= 0) break;

    const tau = -Math.log(Math.max(Number.MIN_VALUE, random())) / a0;
    time += tau;
    if (time > safeTMax) break;

    const reaction = random() * a0;
    if (reaction < a1) {
      mRNA += 1;
    } else if (reaction < a1 + a2) {
      mRNA = Math.max(0, mRNA - 1);
    } else if (reaction < a1 + a2 + a3) {
      proteinImmature += 1;
    } else if (reaction < a1 + a2 + a3 + a4) {
      proteinImmature = Math.max(0, proteinImmature - 1);
      proteinMature += 1;
    } else if (reaction < a1 + a2 + a3 + a4 + a5) {
      proteinImmature = Math.max(0, proteinImmature - 1);
    } else {
      proteinMature = Math.max(0, proteinMature - 1);
    }

    events += 1;
    if (events % safeSampleEvery === 0 || time >= safeTMax) {
      const protein = proteinImmature + proteinMature;
      trajectory.push({
        t: time,
        mRNA,
        protein,
        proteinMature,
        mRNA_nM: mRNA * molToNM,
        protein_nM: protein * molToNM,
        mature_nM: proteinMature * molToNM,
        fluorescence: proteinMature * molToNM * flPerNM,
      });
    }
  }

  return { trajectory, events, seed: randomState === null ? null : Number(seed) };
}

if (typeof module === 'object' && module.exports) {
  module.exports = { runSSA, runODE };
}
