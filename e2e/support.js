const { expect } = require("@playwright/test");
const fs = require("fs");

const LEFT = [200, 100, 50];
const RIGHT = [40, 60, 90];

// Draws a photo in the browser and gives it back as a file. `paint` runs inside the page.
async function makePhoto(page, { width = 1600, height = 1200, type = "image/png", paint, extra }) {
  const base64 = await page.evaluate(
    ([w, h, mime, code, more]) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
      new Function("context", "width", "height", "extra", `(${code})(context, width, height, extra)`)(
        canvas.getContext("2d"), w, h, more,
      );
      return canvas.toDataURL(mime, 0.95).split(",")[1];
    },
    [width, height, type, paint.toString(), extra],
  );
  return { name: type === "image/png" ? "photo.png" : "photo.jpg", mimeType: type, buffer: Buffer.from(base64, "base64") };
}

const halves = (context, width, height, [left, right]) => {
  context.fillStyle = `rgb(${left})`;
  context.fillRect(0, 0, width / 2, height);
  context.fillStyle = `rgb(${right})`;
  context.fillRect(width / 2, 0, width / 2, height);
};
const twoColours = (page, left = LEFT, right = RIGHT, more = {}) =>
  makePhoto(page, { paint: halves, extra: [left, right], ...more });

async function pickPhoto(page, file) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Gallery" }).click();
  await (await chooser).setFiles(file);
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await expect(page.getByTestId("picture").locator("img")).toHaveCount(1);
}

async function openPhoto(page, file) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Gallery" })).toBeVisible();
  await pickPhoto(page, file ?? (await twoColours(page)));
}

// The picture on the screen, or any other image address: its size, and colours at chosen points
// given as shares of the width and height.
const measure = async (address, points) => {
  const image = new Image();
  image.src = address;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: image.naturalWidth, height: image.naturalHeight });
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const at = ([x, y]) => {
    const start = (Math.floor(y * canvas.height) * canvas.width + Math.floor(x * canvas.width)) * 4;
    return Array.from(data.slice(start, start + 4));
  };
  const reds = new Set();
  let sum = 0;
  let squares = 0;
  for (let i = 0; i < data.length; i += 4) {
    reds.add(data[i]);
    sum += data[i];
    squares += data[i] ** 2;
  }
  const count = data.length / 4;
  return {
    width: canvas.width,
    height: canvas.height,
    colours: points.map(at),
    differentReds: reds.size,
    roughness: Math.sqrt(squares / count - (sum / count) ** 2),
  };
};

const HALVES = [[0.25, 0.5], [0.75, 0.5]];
const read = (page, address, points = HALVES) =>
  page.evaluate(`(${measure.toString()})(${JSON.stringify(address)}, ${JSON.stringify(points)})`);
const address = (page) => page.getByTestId("picture").locator("img").last().getAttribute("src");
const shown = async (page, points) => read(page, await address(page), points);

const close = (actual, expected, off) => expected.every((value, i) => Math.abs(value - actual[i]) <= off);

// Waits until the picture on the screen has these colours. JPEG moves flat colours by a few steps.
async function expectColours(page, expected, { points = HALVES, off = 4 } = {}) {
  let last;
  await expect
    .poll(
      async () => {
        last = (await shown(page, points)).colours;
        return last.every((colour, i) => close(colour, expected[i], off)) ? "as expected" : JSON.stringify(last);
      },
      { message: `the picture should show ${JSON.stringify(expected)}` },
    )
    .toBe("as expected");
}

const tool = (page, name) => page.getByRole("button", { name, exact: true });

// Where a slider is. In its first moment on the screen it has no width yet.
async function sliderBox(page, name) {
  const slider = page.getByRole("slider", { name });
  await expect.poll(async () => (await slider.boundingBox())?.width ?? 0).toBeGreaterThan(100);
  return slider.boundingBox();
}

// Moves a slider with the mouse. `to` is a share of its length: 0 is the left end, 1 the right end.
async function slide(page, name, to, { release = true } = {}) {
  const box = await sliderBox(page, name);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * to, y, { steps: 8 });
  if (release) await page.mouse.up();
}

async function save(page) {
  const download = page.waitForEvent("download");
  await tool(page, "Save").click();
  const file = await download;
  return { name: file.suggestedFilename(), bytes: fs.readFileSync(await file.path()) };
}

const asAddress = (file) => {
  const mime = file.name.endsWith(".png") ? "image/png" : "image/jpeg";
  return `data:${mime};base64,${file.bytes.toString("base64")}`;
};

module.exports = {
  LEFT, RIGHT, makePhoto, twoColours, pickPhoto, openPhoto, read, shown, address, expectColours, close, tool, sliderBox, slide, save, asAddress,
};
