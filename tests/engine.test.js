/** @jest-environment node */
import { edit, finish, soften } from "../src/engine/pipeline";
import { BLURS, FILTERS, NEUTRAL } from "../src/engine/settings";
import { countingObjects, loadOpenCv } from "./support/opencv";
import { meanDifference, paint, pixel, randomNumbers, twoColours } from "./support/pictures";
import { TOOL_CHECKS } from "./support/toolChecks";

let cv;
beforeAll(async () => {
  ({ cv } = await loadOpenCv());
});

const toPicture = (mat) => ({ width: mat.cols, height: mat.rows, data: new Uint8ClampedArray(mat.data) });

// Jest compares long lists one number at a time, which takes seconds for a picture.
const identical = (a, b) =>
  a.width === b.width && a.height === b.height && Buffer.compare(Buffer.from(a.data.buffer), Buffer.from(b.data.buffer)) === 0;

function run(photo, settings) {
  const mat = cv.matFromImageData(photo);
  const { picture, level } = edit(cv, mat, settings);
  const result = { ...toPicture(picture), level };
  expect(identical(toPicture(mat), photo)).toBe(true); // whatever the edit, the photo itself stays the same
  picture.delete();
  mat.delete();
  return result;
}

describe("every tool does what its label says", () => {
  test.each(TOOL_CHECKS.map((entry) => [`${entry.tool}: ${entry.name}`, entry]))("%s", (_, { photo, settings, check }) => {
    const original = photo();
    check(run(original, settings), original);
  });
});

// One of everything, used by the tests below.
const EVERY_SETTING = [
  {},
  ...FILTERS.map((filter) => ({ filter })),
  ...BLURS.map((blur) => ({ blur })),
  { sharpness: 100 },
  { brightness: 40 },
  { contrast: 40 },
  { intensity: 40 },
  { saturation: 40 },
  { threshold: "auto" },
  { threshold: 120 },
  { turns: 1 },
  { turns: 2 },
  { blur: "bilateral", sharpness: 60, brightness: 10, contrast: 20, intensity: -10, saturation: 30, filter: "vintage", turns: 3 },
];

describe("what every edit has in common", () => {
  test("neutral settings give back exactly the same picture", () => {
    const photo = twoColours();
    expect(run(photo, NEUTRAL)).toEqual({ ...photo, level: null });
    expect(run(photo, {})).toEqual({ ...photo, level: null });
  });

  test("four turns are a full circle, two turns are upside down", () => {
    const photo = paint(6, 4, (x, y) => [x * 40, y * 60, 0, 255]);
    expect(run(photo, { turns: 4 })).toEqual({ ...photo, level: null });
    expect(pixel(run(photo, { turns: 2 }), 0, 0)).toEqual(pixel(photo, 5, 3));
  });

  test("transparency is carried over by every tool", () => {
    const photo = twoColours([200, 100, 50, 120], [40, 60, 90, 255]);
    for (const settings of EVERY_SETTING) {
      const { data } = run(photo, { ...settings, turns: 0 });
      const alpha = data.filter((_, i) => i % 4 === 3);
      expect(alpha).toEqual(photo.data.filter((_, i) => i % 4 === 3));
    }
  });

  test("colours are not cut off between two edits", () => {
    // Half of the light away and then twice as much: a step by step edit would keep the damage.
    const photo = twoColours([250, 250, 250, 255], [240, 240, 240, 255]);
    const picture = run(photo, { intensity: 50, brightness: -100 });
    expect(pixel(picture, 5, 10)[0]).toBeGreaterThan(pixel(picture, 35, 10)[0]);
  });

  test("a wrong setting is refused instead of quietly doing nothing", () => {
    const photo = twoColours();
    expect(() => run(photo, { filter: "sepai" })).toThrow('Unknown filter: "sepai"');
    expect(() => run(photo, { blur: "Gaussian" })).toThrow('Unknown blur: "Gaussian"');
    expect(() => run(photo, { brightnes: 5 })).toThrow("Unknown setting: brightnes");
    expect(() => run(photo, { brightness: NaN })).toThrow("brightness must be a number");
  });

  test("numbers outside the sliders' range are pulled back in", () => {
    const photo = twoColours();
    expect(run(photo, { brightness: 5000 })).toEqual(run(photo, { brightness: 100 }));
  });

  test("the automatic threshold says which level it used", () => {
    const { level } = run(twoColours([200, 200, 200, 255], [40, 40, 40, 255]), { threshold: "auto" });
    expect(level).toBeGreaterThanOrEqual(40);
    expect(level).toBeLessThan(200);
  });
});

describe("memory", () => {
  test("every OpenCV object is freed again", () => {
    const { cv: counting, alive } = countingObjects(cv);
    const photo = counting.matFromImageData(paint(300, 200, (x, y) => [x % 256, y, 90, 255]));
    for (const settings of EVERY_SETTING) {
      const { picture } = edit(counting, photo, settings);
      expect(alive.size).toBe(2); // the photo and the picture
      picture.delete();
    }
    photo.delete();
    expect(alive.size).toBe(0);
  });

  test("also when OpenCV fails half way", () => {
    for (const broken of ["transform", "threshold", "GaussianBlur", "bilateralFilter", "rotate", "mixChannels", "addWeighted"]) {
      const { cv: counting, alive } = countingObjects(cv);
      counting[broken] = () => {
        throw new Error("out of memory");
      };
      const photo = counting.matFromImageData(paint(300, 200, () => [9, 9, 9, 255]));
      for (const blur of BLURS) {
        const settings = { blur, sharpness: 50, filter: "sepia", threshold: 9, turns: 1 };
        if (broken === "bilateralFilter" && blur !== "bilateral") continue;
        expect(() => edit(counting, photo, settings)).toThrow("out of memory");
        expect(alive.size).toBe(1); // only the photo
      }
      photo.delete();
    }
  });

  test("a long session does not need more and more memory", () => {
    const photo = cv.matFromImageData(paint(640, 480, (x, y) => [x % 256, y % 256, 90, 255]));
    const before = cv.HEAPU8.length;
    for (let i = 0; i < 300; i++) edit(cv, photo, { filter: "vintage", brightness: i % 100, turns: i % 4 }).picture.delete();
    expect(cv.HEAPU8.length).toBe(before);
    photo.delete();
  });
});

describe("the saved photo looks like the preview", () => {
  // Something like a real photo: soft shades, hard edges, thin lines and noise.
  const scene = (width, height) => {
    const random = randomNumbers(7);
    return paint(width, height, (x, y) => {
      const [u, v] = [x / width, y / height];
      const noise = (random() - 0.5) * 16;
      const inBox = u > 0.2 && u < 0.5 && v > 0.3 && v < 0.7;
      const line = Math.abs(u - 0.7) < 0.002 || Math.abs(v - 0.15) < 0.002;
      const base = inBox ? [190, 80, 60] : line ? [20, 20, 30] : [90 + 90 * u, 110 + 60 * v, 170 - 90 * u];
      return [...base.map((value) => value + noise), 255];
    });
  };
  const smaller = (mat, width, height) => {
    const small = new cv.Mat();
    cv.resize(mat, small, new cv.Size(width, height), 0, 0, cv.INTER_AREA);
    return small;
  };

  let full;
  let small;
  beforeAll(() => {
    full = cv.matFromImageData(scene(2560, 1920));
    small = smaller(full, 1280, 960);
  });
  afterAll(() => {
    full.delete();
    small.delete();
  });

  test.each([
    ["gaussian blur", { blur: "gaussian" }],
    ["bilateral blur", { blur: "bilateral" }],
    ["sharpness", { sharpness: 100 }],
    ["vintage", { filter: "vintage" }],
  ])("%s", (_, settings) => {
    const saved = edit(cv, full, settings).picture;
    const shown = edit(cv, small, settings).picture;
    const savedSmall = smaller(saved, 1280, 960);
    const untouched = meanDifference(toPicture(small), toPicture(shown));
    const difference = meanDifference(toPicture(savedSmall), toPicture(shown));
    [saved, shown, savedSmall].forEach((mat) => mat.delete());
    expect(untouched).toBeGreaterThan(0.5); // the tool does something here
    expect(difference).toBeLessThan(untouched / 2); // and does it at both sizes
    expect(difference).toBeLessThan(1.5);
  });
});

test("the fast path for colour sliders gives the same picture as the whole edit", () => {
  const photo = cv.matFromImageData(paint(300, 200, (x, y) => [x % 256, y, 90, 255]));
  const softened = soften(cv, photo, { blur: "bilateral", sharpness: 40 });
  for (const brightness of [-30, 0, 30]) {
    const settings = { blur: "bilateral", sharpness: 40, brightness };
    const quick = finish(cv, softened, photo, settings).picture;
    const whole = edit(cv, photo, settings).picture;
    expect(identical(toPicture(quick), toPicture(whole))).toBe(true);
    quick.delete();
    whole.delete();
  }
  softened.delete();
  photo.delete();
});
