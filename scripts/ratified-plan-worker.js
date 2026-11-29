import createHiGHS from './highs.mjs';
import { solveRatifiedCurriculum } from './ratified-plan.js';

let solver;
self.onmessage = async ({ data: { id, input, rescue, allowPoetry } }) => {
  try {
    solver ??= createHiGHS();
    const engine = await solver;
    self.postMessage({ id, result: solveRatifiedCurriculum(input, engine.solve, rescue, allowPoetry) });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
