/** @jest-environment node */
import { canRedo, canUndo, change, redo, reset, startHistory, undo } from "../src/editor/history";
import { NEUTRAL } from "../src/engine/settings";

const after = (...steps) => steps.reduce((history, step) => step(history), startHistory());
const set = (settings) => (history) => change(history, settings);

test("a new editor has nothing to undo or redo", () => {
  const history = startHistory();
  expect(history.present).toEqual(NEUTRAL);
  expect(canUndo(history)).toBe(false);
  expect(canRedo(history)).toBe(false);
  expect(undo(history)).toBe(history);
  expect(redo(history)).toBe(history);
});

test("edits add up", () => {
  const history = after(set({ brightness: 20 }), set({ filter: "sepia" }), set({ brightness: 30 }));
  expect(history.present).toEqual({ ...NEUTRAL, brightness: 30, filter: "sepia" });
});

test("undo goes back one edit at a time and redo returns", () => {
  let history = after(set({ brightness: 20 }), set({ filter: "sepia" }));
  history = undo(history);
  expect(history.present).toEqual({ ...NEUTRAL, brightness: 20 });
  history = undo(history);
  expect(history.present).toEqual(NEUTRAL);
  expect(canUndo(history)).toBe(false);
  history = redo(redo(history));
  expect(history.present).toEqual({ ...NEUTRAL, brightness: 20, filter: "sepia" });
  expect(canRedo(history)).toBe(false);
});

test("a new edit after undo drops the edits that were undone", () => {
  const history = after(set({ brightness: 20 }), set({ filter: "sepia" }), undo, set({ filter: "cool" }));
  expect(history.present).toEqual({ ...NEUTRAL, brightness: 20, filter: "cool" });
  expect(canRedo(history)).toBe(false);
  expect(undo(history).present).toEqual({ ...NEUTRAL, brightness: 20 });
});

test("reset clears every edit in one step and can be undone", () => {
  const edited = after(set({ brightness: 20 }), set({ turns: 1 }), set({ threshold: "auto" }));
  const history = reset(edited);
  expect(history.present).toEqual(NEUTRAL);
  expect(undo(history).present).toEqual(edited.present);
});

test("choosing what is already chosen is not an extra step", () => {
  const history = after(set({ filter: "sepia" }));
  expect(change(history, { filter: "sepia" })).toBe(history);
  expect(reset(startHistory()).past).toHaveLength(0);
});
