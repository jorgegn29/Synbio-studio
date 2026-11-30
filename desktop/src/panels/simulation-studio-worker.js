'use strict';
importScripts('simulation-studio-core.js');
self.onmessage = ({ data }) => {
  try { self.postMessage({ result: self.SimulationStudioCore.run(data) }); }
  catch (error) { self.postMessage({ error: error.message }); }
};
