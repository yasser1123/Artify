// The photo itself is never edited. The editor keeps the photo and one set of these settings,
// and the engine works out the picture from the two.

export const NEUTRAL = Object.freeze({
  blur: null,
  sharpness: 0,
  brightness: 0,
  contrast: 0,
  intensity: 0,
  saturation: 0,
  filter: null,
  threshold: null, // null is off, "auto" lets OpenCV pick the level, a number is the level
  turns: 0, // quarter turns to the left
});

export const FILTERS = ["grayscale", "sepia", "cool", "warm", "vintage"];
export const BLURS = ["gaussian", "bilateral"];

// 0 always means "leave the photo as it is".
export const RANGES = Object.freeze({
  sharpness: [0, 100],
  brightness: [-100, 100],
  contrast: [-100, 100],
  intensity: [-100, 100],
  saturation: [-100, 100],
});
export const THRESHOLD_RANGE = [1, 254];

const clamp = (value, [low, high]) => Math.min(high, Math.max(low, value));

function number(name, value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${name} must be a number, not ${JSON.stringify(value)}`);
  }
  return value;
}

function choice(name, value, allowed) {
  if (value === null || allowed.includes(value)) return value;
  throw new Error(`Unknown ${name}: ${JSON.stringify(value)}`);
}

// Fills in what is missing, keeps numbers in range and refuses anything it does not know,
// so a wrong name fails loudly instead of quietly doing nothing.
export function cleanSettings(settings = {}) {
  for (const name of Object.keys(settings)) {
    if (!(name in NEUTRAL)) throw new Error(`Unknown setting: ${name}`);
  }
  const all = { ...NEUTRAL, ...settings };
  const clean = {
    blur: choice("blur", all.blur, BLURS),
    filter: choice("filter", all.filter, FILTERS),
    threshold:
      all.threshold === null || all.threshold === "auto"
        ? all.threshold
        : Math.round(clamp(number("threshold", all.threshold), THRESHOLD_RANGE)),
    turns: ((Math.round(number("turns", all.turns)) % 4) + 4) % 4,
  };
  for (const [name, range] of Object.entries(RANGES)) clean[name] = clamp(number(name, all[name]), range);
  return clean;
}

export const sameSettings = (a, b) => Object.keys(NEUTRAL).every((name) => a[name] === b[name]);
export const isNeutral = (settings) => sameSettings(settings, NEUTRAL);
