import assert from "node:assert/strict";
import {
  atLeft,
  atRight,
  average,
  LEFT,
  noisyEdge,
  paint,
  pixel,
  RIGHT,
  roughness,
  twoColours,
} from "./pictures";

// One entry for each promise the tool bar makes: the photo, the settings the button sets, and
// what must be true of the picture that comes back. Colours may be off by one from rounding.

function near(actual, expected, what, off = 1) {
  const close = actual.length === expected.length && actual.every((value, i) => Math.abs(value - expected[i]) <= off);
  assert.ok(close, `${what}: expected ${expected.join(", ")} but got ${actual.join(", ")}`);
}

const colours = (left, right) => (picture) => {
  near(atLeft(picture), left, "left half");
  near(atRight(picture), right, "right half");
};

const onlyBlackAndWhite = ({ data }) => {
  for (let i = 0; i < data.length; i += 4) {
    const [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
    assert.ok((red === 0 || red === 255) && red === green && green === blue, `found ${red}, ${green}, ${blue}`);
  }
};

// A ramp from black to white. Column x has the value x.
const ramp = () => paint(256, 4, (x) => [x, x, x, 255]);

export const TOOL_CHECKS = [
  { tool: "Brightness", name: "up adds light", settings: { brightness: 50 }, check: colours([250, 150, 100, 255], [90, 110, 140, 255]) },
  { tool: "Brightness", name: "down takes light away and leaves transparency alone", settings: { brightness: -100 }, check: colours([100, 0, 0, 255], [0, 0, 0, 255]) },
  {
    tool: "Contrast",
    name: "up makes dark darker and bright brighter, the middle stays",
    photo: ramp,
    settings: { contrast: 100 },
    check: (picture) => {
      near(pixel(picture, 80, 1), [32, 32, 32, 255], "dark");
      near(pixel(picture, 128, 1), [128, 128, 128, 255], "middle");
      near(pixel(picture, 176, 1), [224, 224, 224, 255], "bright");
    },
  },
  {
    tool: "Contrast",
    name: "down pulls everything to the middle",
    photo: ramp,
    settings: { contrast: -100 },
    check: (picture) => {
      near(pixel(picture, 0, 1), [64, 64, 64, 255], "black");
      near(pixel(picture, 128, 1), [128, 128, 128, 255], "middle");
      near(pixel(picture, 255, 1), [192, 192, 192, 255], "white");
    },
  },
  { tool: "Saturation", name: "all the way down is grey", settings: { saturation: -100 }, check: colours([124, 124, 124, 255], [57, 57, 57, 255]) },
  { tool: "Saturation", name: "up moves the colours apart", settings: { saturation: 50 }, check: colours([238, 88, 13, 255], [31, 61, 106, 255]) },
  {
    tool: "Sharpness",
    name: "makes edges stronger and leaves flat areas alone",
    photo: () => paint(400, 300, (x) => (x < 200 ? [100, 100, 100, 255] : [150, 150, 150, 255])),
    settings: { sharpness: 100 },
    check: (picture) => {
      near(pixel(picture, 50, 150), [100, 100, 100, 255], "flat dark area");
      near(pixel(picture, 350, 150), [150, 150, 150, 255], "flat bright area");
      assert.ok(pixel(picture, 199, 150)[0] < 90, "dark side of the edge gets darker");
      assert.ok(pixel(picture, 200, 150)[0] > 160, "bright side of the edge gets brighter");
    },
  },
  { tool: "Grayscale", name: "has no colour left", settings: { filter: "grayscale" }, check: colours([124, 124, 124, 255], [57, 57, 57, 255]) },
  { tool: "Sepia", name: "gives the known sepia colours", settings: { filter: "sepia" }, check: colours([165, 147, 114, 255], [79, 70, 55, 255]) },
  { tool: "Cool", name: "has less red and more blue", settings: { filter: "cool" }, check: colours([172, 96, 57, 255], [34, 58, 103, 255]) },
  { tool: "Warm", name: "has more red and less blue", settings: { filter: "warm" }, check: colours([224, 98, 41, 255], [45, 59, 74, 255]) },
  {
    tool: "Vintage",
    name: "fades black to a warm dark grey and white to cream",
    photo: () => twoColours([0, 0, 0, 255], [255, 255, 255, 255]),
    settings: { filter: "vintage" },
    check: colours([28, 22, 12, 255], [255, 255, 223, 255]),
  },
  { tool: "Intensity", name: "up doubles the light", settings: { intensity: 100 }, check: colours([255, 200, 100, 255], [80, 120, 180, 255]) },
  { tool: "Intensity", name: "down halves the light", settings: { intensity: -100 }, check: colours([100, 50, 25, 255], [20, 30, 45, 255]) },
  {
    tool: "Threshold",
    name: "leaves only black and white, split by the automatic level",
    photo: noisyEdge,
    settings: { threshold: "auto" },
    check: (picture) => {
      onlyBlackAndWhite(picture);
      near([average(picture, 0, 200), average(picture, 200, 400)], [0, 255], "dark and bright half");
    },
  },
  {
    tool: "Threshold",
    name: "splits at the level that was chosen",
    photo: ramp,
    settings: { threshold: 150 },
    check: (picture) => {
      onlyBlackAndWhite(picture);
      near(pixel(picture, 150, 1), [0, 0, 0, 255], "at the level");
      near(pixel(picture, 151, 1), [255, 255, 255, 255], "above the level");
    },
  },
  {
    tool: "Gaussian blur",
    name: "smooths the noise and softens the edge",
    photo: noisyEdge,
    settings: { blur: "gaussian" },
    check: (picture, photo) => {
      assert.ok(roughness(picture, 10, 190) < roughness(photo, 10, 190) / 3, "noise is at least three times weaker");
      near([average(picture)], [average(photo)], "average brightness");
      const step = (p) => average(p, 201, 202) - average(p, 198, 199);
      assert.ok(step(picture) < step(photo) * 0.75, "the edge is softer");
    },
  },
  {
    tool: "Bilateral blur",
    name: "smooths the noise and keeps the edge",
    photo: noisyEdge,
    settings: { blur: "bilateral" },
    check: (picture, photo) => {
      assert.ok(roughness(picture, 10, 190) < roughness(photo, 10, 190) / 3, "noise is at least three times weaker");
      const step = (p) => average(p, 201, 202) - average(p, 198, 199);
      assert.ok(step(picture) > step(photo) * 0.95, "the edge is as strong as before");
    },
  },
  {
    tool: "Rotate",
    name: "swaps width and height and turns to the left",
    photo: () => paint(6, 4, (x, y) => (x === 5 && y === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255])),
    settings: { turns: 1 },
    check: (picture) => {
      assert.deepEqual([picture.width, picture.height], [4, 6]);
      near(pixel(picture, 0, 0), [255, 0, 0, 255], "the top right corner is now at the top left");
      near(pixel(picture, 3, 5), [0, 0, 255, 255], "the other corners are blue");
    },
  },
  {
    tool: "Two edits",
    name: "add up: brightness and then saturation gives both",
    settings: { brightness: 50, saturation: -100 },
    check: colours([174, 174, 174, 255], [107, 107, 107, 255]),
  },
].map((entry) => ({ photo: twoColours, ...entry }));

export { LEFT, RIGHT };
