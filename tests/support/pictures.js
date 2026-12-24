// Small photos with known colours, and ways to read them. A picture is { width, height, data }.

export function paint(width, height, colourAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.set(colourAt(x, y), (y * width + x) * 4);
  }
  return { width, height, data };
}

export const pixel = ({ width, data }, x, y) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

// Left half and right half in two flat colours.
export const LEFT = [200, 100, 50, 255];
export const RIGHT = [40, 60, 90, 255];
export const twoColours = (left = LEFT, right = RIGHT) => paint(40, 20, (x) => (x < 20 ? left : right));
export const atLeft = (picture) => pixel(picture, 5, 10);
export const atRight = (picture) => pixel(picture, picture.width - 6, 10);

// The same numbers every time, so a failing test fails again.
export function randomNumbers(seed = 1) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

// Two flat areas with fine noise on them and one strong edge in the middle.
export function noisyEdge(width = 400, height = 300) {
  const random = randomNumbers();
  return paint(width, height, (x) => {
    const value = (x < width / 2 ? 70 : 180) + Math.round((random() - 0.5) * 24);
    return [value, value, value, 255];
  });
}

export function average(picture, fromX = 0, toX = picture.width, channel = 0) {
  let sum = 0;
  for (let y = 0; y < picture.height; y++) for (let x = fromX; x < toX; x++) sum += picture.data[(y * picture.width + x) * 4 + channel];
  return sum / (picture.height * (toX - fromX));
}

// How far the values are from their average: high for noise and stripes, 0 for a flat area.
export function roughness(picture, fromX = 0, toX = picture.width) {
  const middle = average(picture, fromX, toX);
  let sum = 0;
  for (let y = 0; y < picture.height; y++) for (let x = fromX; x < toX; x++) sum += (picture.data[(y * picture.width + x) * 4] - middle) ** 2;
  return Math.sqrt(sum / (picture.height * (toX - fromX)));
}

export function meanDifference(a, b) {
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i] - b.data[i]);
  return sum / a.data.length;
}
