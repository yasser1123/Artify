import { NEUTRAL, sameSettings } from "../engine/settings";

// Undo and redo walk through settings, not pictures, so a step costs almost no memory.
export const startHistory = () => ({ past: [], present: NEUTRAL, future: [] });

export function change(history, settings) {
  const present = { ...history.present, ...settings };
  if (sameSettings(present, history.present)) return history;
  return { past: [...history.past, history.present], present, future: [] };
}

// Back to the original photo. It is a step like any other, so it can be undone.
export const reset = (history) => change(history, NEUTRAL);

export const canUndo = (history) => history.past.length > 0;
export const canRedo = (history) => history.future.length > 0;

export function undo(history) {
  if (!canUndo(history)) return history;
  const { past, present, future } = history;
  return { past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] };
}

export function redo(history) {
  if (!canRedo(history)) return history;
  const { past, present, future } = history;
  return { past: [...past, present], present: future[0], future: future.slice(1) };
}
