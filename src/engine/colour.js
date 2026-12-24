// Brightness, contrast, intensity, saturation and the five filters are all the same kind of sum:
// each new colour is a mix of the old red, green and blue, plus a fixed amount.
// Three rows (red, green, blue) of four numbers describe any of them, and two of them can be
// joined into one. So all colour edits run in a single pass and nothing is cut off in between.

const MIDDLE_GREY = 128;
const LUMA = [0.299, 0.587, 0.114]; // how bright red, green and blue look to the eye

const UNCHANGED = [
  [1, 0, 0, 0],
  [0, 1, 0, 0],
  [0, 0, 1, 0],
];

const SEPIA = [
  [0.393, 0.769, 0.189, 0],
  [0.349, 0.686, 0.168, 0],
  [0.272, 0.534, 0.131, 0],
];

const perChannel = (red, green, blue, add = [0, 0, 0]) => [
  [red, 0, 0, add[0]],
  [0, green, 0, add[1]],
  [0, 0, blue, add[2]],
];

const blend = (a, b, share) => a.map((row, i) => row.map((value, j) => value * (1 - share) + b[i][j] * share));

// The result of applying `first` and then `next`.
export const join = (first, next) =>
  next.map((row) =>
    [0, 1, 2, 3].map(
      (j) => row[0] * first[0][j] + row[1] * first[1][j] + row[2] * first[2][j] + (j === 3 ? row[3] : 0),
    ),
  );

const FILTER_ROWS = {
  grayscale: [
    [...LUMA, 0],
    [...LUMA, 0],
    [...LUMA, 0],
  ],
  sepia: SEPIA,
  cool: perChannel(0.86, 0.96, 1.14),
  warm: perChannel(1.12, 0.98, 0.82),
  // An old print: part sepia, less contrast, and black faded to a warm dark grey.
  vintage: join(blend(UNCHANGED, SEPIA, 0.4), perChannel(0.85, 0.85, 0.85, [28, 22, 12])),
};

// -100 halves, 0 keeps, 100 doubles.
const factor = (value) => 2 ** (value / 100);

export function colourRows({ brightness, contrast, intensity, saturation, filter }) {
  // Intensity multiplies the light, so black stays black.
  const light = factor(intensity);
  // Contrast spreads the values around the middle grey, so the picture does not get lighter overall.
  const spread = factor(contrast);
  const add = MIDDLE_GREY * (1 - spread) + brightness;
  const tone = perChannel(light * spread, light * spread, light * spread, [add, add, add]);

  const keep = 1 + saturation / 100; // 0 is grey, 1 is unchanged, 2 is twice as colourful
  const colourful = UNCHANGED.map((row, i) =>
    row.map((_, j) => (j === 3 ? 0 : LUMA[j] * (1 - keep) + (i === j ? keep : 0))),
  );

  const adjusted = join(tone, colourful);
  return filter ? join(adjusted, FILTER_ROWS[filter]) : adjusted;
}

export const changesColour = ({ brightness, contrast, intensity, saturation, filter }) =>
  Boolean(brightness || contrast || intensity || saturation || filter);
