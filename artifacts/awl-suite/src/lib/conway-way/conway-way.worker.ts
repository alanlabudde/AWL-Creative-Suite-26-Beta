import { buildGrid } from './geometry';
import { applyPlanarOperations as applyOperations } from './planar-operators';
import { transformErrorDetails } from './work-limits';
self.onmessage = ({ data }) => {
  try {
    self.postMessage(data.kind === 'operation'
      ? { id: data.id, steps: applyOperations(data.original, data.mesh, data.recipe, data.heavy === true, data.layerIds) }
      : { id: data.id, graph: buildGrid(data.packet) });
  }
  catch (error) { self.postMessage({ id: data.id, ...transformErrorDetails(error) }); }
};
