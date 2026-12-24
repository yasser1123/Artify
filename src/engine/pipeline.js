import { changesColour, colourRows } from "./colour";
import { cleanSettings } from "./settings";

// How far blur and sharpness reach, as a share of the picture's longer side. Fixed numbers of
// pixels would look strong in the small preview and vanish in the full-size photo.
const BLUR_REACH = 0.004;
const SHARPNESS_REACH = 0.001;
const STRONGEST_SHARPNESS = 1.5;

// The bilateral filter always works at this size. Its cost grows with the square of its reach:
// at 12 megapixels, the reach that matches the preview would take most of a minute.
const BILATERAL_SIDE = 1280;
const BILATERAL = { diameter: 9, colours: 60, reach: 9 };

// OpenCV objects live in WebAssembly memory, which JavaScript never cleans up by itself.
// Whatever `work` makes through `keep` is freed when it ends, also when it fails.
// `free` drops something early, and `handOver` takes the result out of the clean-up.
function freeing(work) {
  const made = new Set();
  const keep = (thing) => {
    made.add(thing);
    return thing;
  };
  const free = (thing) => {
    made.delete(thing);
    thing.delete();
  };
  const handOver = (thing) => {
    made.delete(thing);
    return thing;
  };
  try {
    return work(keep, free, handOver);
  } finally {
    for (const thing of made) thing.delete();
  }
}

const longerSide = (mat) => Math.max(mat.cols, mat.rows);

function resize(cv, from, to, width, height, method) {
  cv.resize(from, to, new cv.Size(width, height), 0, 0, method);
}

// A Gaussian blur. A wide one is worked out on a smaller copy: it removes the fine detail anyway,
// so the result looks the same, and 12 megapixels took 0.4 seconds instead of 9 (Node on an i5-10500H).
function gaussian(cv, from, to, reach) {
  freeing((keep) => {
    const blur = (source, target, sigma) => {
      const size = 2 * Math.ceil(3 * sigma) + 1; // OpenCV only takes odd sizes
      cv.GaussianBlur(source, target, new cv.Size(size, size), sigma, sigma, cv.BORDER_REFLECT_101);
    };
    const times = Math.floor(reach / 2);
    if (times < 2) {
      blur(from, to, reach);
      return;
    }
    const small = keep(new cv.Mat());
    resize(cv, from, small, Math.ceil(from.cols / times), Math.ceil(from.rows / times), cv.INTER_AREA);
    // Making the copy smaller and larger again blurs a little too, so ask for that much less.
    blur(small, small, Math.sqrt(reach * reach - (times * times) / 4) / times);
    resize(cv, small, to, from.cols, from.rows, cv.INTER_LINEAR);
  });
}

// Smooths the surfaces and keeps the edges. Works on a copy of a fixed size and brings back only
// the change it made there, so the edges of a large photo keep all their detail.
function bilateral(cv, picture) {
  freeing((keep) => {
    const { diameter, colours, reach } = BILATERAL;
    const smaller = Math.min(1, BILATERAL_SIDE / longerSide(picture));
    const smooth = keep(new cv.Mat());
    if (smaller === 1) {
      cv.bilateralFilter(picture, smooth, diameter, colours, reach, cv.BORDER_REFLECT_101);
      smooth.copyTo(picture);
      return;
    }
    const small = keep(new cv.Mat());
    const change = keep(new cv.Mat());
    const everywhere = keep(new cv.Mat());
    resize(cv, picture, small, Math.round(picture.cols * smaller), Math.round(picture.rows * smaller), cv.INTER_AREA);
    cv.bilateralFilter(small, smooth, diameter, colours, reach, cv.BORDER_REFLECT_101);
    cv.subtract(smooth, small, change, everywhere, cv.CV_16S);
    resize(cv, change, change, picture.cols, picture.rows, cv.INTER_LINEAR);
    cv.add(picture, change, picture, everywhere, cv.CV_8U);
  });
}

// First half: blur, then sharpness. Returns a new picture without transparency.
// It is separate because it is the slow half. While someone drags a colour slider it stays the
// same, so the page keeps the result and only repeats the second half.
export function soften(cv, photo, settings) {
  const { blur, sharpness } = cleanSettings(settings);
  return freeing((keep, free, handOver) => {
    const picture = keep(new cv.Mat());
    cv.cvtColor(photo, picture, cv.COLOR_RGBA2RGB);
    if (blur === "gaussian") gaussian(cv, picture, picture, Math.max(1, longerSide(photo) * BLUR_REACH));
    if (blur === "bilateral") bilateral(cv, picture);
    if (sharpness > 0) {
      // Take away a blurred copy and what is left is the detail. Add more of that.
      const amount = (sharpness / 100) * STRONGEST_SHARPNESS;
      const blurred = keep(new cv.Mat());
      gaussian(cv, picture, blurred, Math.max(0.8, longerSide(photo) * SHARPNESS_REACH));
      cv.addWeighted(picture, 1 + amount, blurred, -amount, 0, picture);
    }
    return handOver(picture);
  });
}

function recolour(cv, picture, settings) {
  freeing((keep) => {
    const rows = keep(cv.matFromArray(3, 4, cv.CV_32F, colourRows(settings).flat()));
    cv.transform(picture, picture, rows);
  });
}

// Leaves only black and white, and returns the level that divides them.
function blackAndWhite(cv, picture, level) {
  cv.cvtColor(picture, picture, cv.COLOR_RGB2GRAY);
  const used =
    level === "auto"
      ? cv.threshold(picture, picture, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU)
      : cv.threshold(picture, picture, level, 255, cv.THRESH_BINARY);
  cv.cvtColor(picture, picture, cv.COLOR_GRAY2RGB);
  return Math.round(used);
}

function copyTransparency(cv, from, to) {
  freeing((keep) => {
    const source = keep(new cv.MatVector());
    const target = keep(new cv.MatVector());
    source.push_back(from);
    target.push_back(to);
    cv.mixChannels(source, target, [3, 3]);
  });
}

function turnLeft(cv, picture, turns) {
  const codes = [null, cv.ROTATE_90_COUNTERCLOCKWISE, cv.ROTATE_180, cv.ROTATE_90_CLOCKWISE];
  cv.rotate(picture, picture, codes[turns]);
}

// Second half: colours, then threshold, transparency and rotation.
// Takes the result of `soften`, leaves it as it was and returns a new picture.
export function finish(cv, softened, photo, settings) {
  const clean = cleanSettings(settings);
  return freeing((keep, free, handOver) => {
    const work = keep(softened.clone());
    if (changesColour(clean)) recolour(cv, work, clean);
    // After the colours, so a filter cannot tint the black and white.
    const level = clean.threshold === null ? null : blackAndWhite(cv, work, clean.threshold);
    const picture = keep(new cv.Mat());
    cv.cvtColor(work, picture, cv.COLOR_RGB2RGBA);
    free(work);
    copyTransparency(cv, photo, picture);
    if (clean.turns > 0) turnLeft(cv, picture, clean.turns);
    return { picture: handOver(picture), level };
  });
}

// The whole edit: a photo and settings in, a new picture out. The photo is not changed.
// The caller frees the picture.
export function edit(cv, photo, settings) {
  const softened = soften(cv, photo, settings);
  try {
    return finish(cv, softened, photo, settings);
  } finally {
    softened.delete();
  }
}
