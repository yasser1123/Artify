import { inPieces, pieceCollector } from "./messages";
import { edit, finish, soften } from "./pipeline";
import { cleanSettings } from "./settings";

export const PREVIEW_SIDE = 1280;
const PREVIEW_QUALITY = 0.85;
const SAVE_QUALITY = 0.95;

const hasTransparency = (mat) => {
  const { data } = mat;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
};

// The work of the hidden page. `codec` turns photo files into pixels and back, which only a
// browser can do, so the tests can bring their own. `post` sends a message to the app.
export function createPage({ cv, codec, post }) {
  const collect = pieceCollector();
  let photo = null;
  let line = Promise.resolve();

  function closePhoto() {
    photo?.small.delete();
    photo?.softened?.mat.delete();
    photo = null;
  }

  const answer = (id, result) => inPieces({ type: "done", id, ...result }).forEach(post);

  async function encode(picture, settings, quality) {
    // JPEG has no transparency, and it would add greys to a black and white picture.
    const exact = photo.seeThrough || settings.threshold !== null;
    const mime = exact ? "image/png" : "image/jpeg";
    const { cols: width, rows: height } = picture;
    const pixels = new Uint8ClampedArray(picture.data); // a copy, OpenCV can move its memory
    picture.delete();
    return { mime, width, height, data: await codec.encode({ width, height, data: pixels }, mime, quality) };
  }

  // Blur and sharpness are slow and stay the same while a colour slider moves.
  function softenedPreview(settings) {
    const key = `${settings.blur} ${settings.sharpness}`;
    if (photo.softened?.key !== key) {
      const mat = soften(cv, photo.small, settings);
      photo.softened?.mat.delete();
      photo.softened = { key, mat };
    }
    return photo.softened.mat;
  }

  const jobs = {
    async photo({ id, data, mime }) {
      closePhoto();
      const image = await codec.decode(data, mime);
      const small = cv.matFromImageData(image.pixels(PREVIEW_SIDE));
      photo = { id, image, small, softened: null, seeThrough: hasTransparency(small) };
      answer(id, { width: image.width, height: image.height });
    },

    async preview({ id, settings }) {
      const clean = cleanSettings(settings);
      const { picture, level } = finish(cv, softenedPreview(clean), photo.small, clean);
      answer(id, { level, ...(await encode(picture, clean, PREVIEW_QUALITY)) });
    },

    async save({ id, settings }) {
      const clean = cleanSettings(settings);
      if (clean.threshold === "auto") {
        // Use the level the preview found, so the saved picture is the one on the screen.
        const { picture, level } = finish(cv, softenedPreview(clean), photo.small, clean);
        picture.delete();
        clean.threshold = level;
      }
      const full = cv.matFromImageData(photo.image.pixels());
      let result;
      try {
        result = edit(cv, full, clean);
      } finally {
        full.delete();
      }
      answer(id, await encode(result.picture, clean, SAVE_QUALITY));
    },
  };

  // OpenCV throws a number that points to its error text.
  const describe = (error) => (typeof error === "number" ? cv.exceptionFromPtr(error).msg : error.message);

  async function run(message) {
    try {
      if (!jobs[message.type]) throw new Error(`Unknown request: ${message.type}`);
      if (message.type !== "photo" && message.photo !== photo?.id) throw new Error("This photo is not open");
      await jobs[message.type](message);
    } catch (error) {
      post({ type: "failed", id: message.id, reason: describe(error) });
    }
  }

  return {
    // One request at a time, in the order they came.
    receive(message) {
      const whole = message.type === "photo" ? collect(message) : message;
      if (whole) line = line.then(() => run(whole));
      return line;
    },
  };
}
