// The real OpenCV.js, the same file that ships in the app.
let loading = null;

export function loadOpenCv() {
  loading ??= new Promise((resolve) => {
    const cv = require("../../vendor/opencv/opencv");
    const ready = () => {
      // This build has a `then` that hands back itself, so awaiting it would never end.
      delete cv.then;
      resolve({ cv });
    };
    if (cv.Mat) ready();
    else cv.onRuntimeInitialized = ready;
  });
  return loading;
}

// The same OpenCV, but it keeps a list of every object that was made and not yet freed.
export function countingObjects(cv) {
  const alive = new Set();
  const track = (thing) => {
    alive.add(thing);
    const free = thing.delete.bind(thing);
    thing.delete = () => {
      alive.delete(thing);
      free();
    };
    if (thing.clone) {
      const clone = thing.clone.bind(thing);
      thing.clone = () => track(clone());
    }
    return thing;
  };
  const counting = Object.create(cv);
  for (const name of ["Mat", "MatVector"]) {
    counting[name] = new Proxy(cv[name], { construct: (Type, args) => track(new Type(...args)) });
  }
  for (const name of ["matFromArray", "matFromImageData"]) {
    counting[name] = (...args) => track(cv[name](...args));
  }
  return { cv: counting, alive };
}
