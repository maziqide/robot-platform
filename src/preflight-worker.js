import { preflightProgram } from './program.js';
import { getModel } from './catalog.js';
self.onmessage = ({data}) => {
  try { self.postMessage(preflightProgram(data.program, data.state, getModel(data.program.modelId))); }
  catch (error) { self.postMessage({ok:false, errors:[{message:error.message}], warnings:[], steps:0, motions:0, duration:0}); }
};
