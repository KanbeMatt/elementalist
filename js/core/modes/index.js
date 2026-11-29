// Registry of question types. Add new modes here (SPEC §11); the setup menu,
// round engine and progress pick them up automatically.
import { locateMode } from './locate.js';

export const MODES = [locateMode];

export function getMode(id) {
  const mode = MODES.find((m) => m.id === id);
  if (!mode) throw new Error(`Unknown mode: ${id}`);
  return mode;
}
