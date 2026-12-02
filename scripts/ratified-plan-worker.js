import createHiGHS from './highs.mjs';
import { solveQuarterly } from './quarterly-selection.js';
import { solveRatifiedCurriculum } from './ratified-plan.js';

let solver;
self.onmessage = async ({ data: { id, input, rescue, allowPoetry, quarterly } }) => {
  try {
    solver ??= createHiGHS();
    const engine = await solver;
    self.postMessage({ id, result: quarterly ? solveQuarterly(input, engine.solve, allowPoetry) : solveRatifiedCurriculum(input, engine.solve, rescue, allowPoetry) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
