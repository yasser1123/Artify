// Takes pictures of the screens and checks the parts of the look that must stay the same.
const { expect, test } = require("@playwright/test");
const { address, makePhoto, openPhoto, slide, tool } = require("./support");

const TOOLS = ["Brightness", "Contrast", "Saturation", "Sharpness", "Filters", "Intensity", "Threshold", "Blur", "Rotate", "Original"];
const BLUE = "rgb(29, 78, 216)";
const DARK_GREY = "rgb(23, 23, 23)";

const landscape = (context, width, height) => {
  const sky = context.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#2b4c7e");
  sky.addColorStop(0.6, "#f2a65a");
  sky.addColorStop(1, "#7a3b2e");
  context.fillStyle = sky;
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#ffe9b0";
  context.beginPath();
  context.arc(width * 0.7, height * 0.45, height * 0.09, 0, 7);
  context.fill();
  [["#3b5249", 0.62, 0.2], ["#22332c", 0.75, 0.12]].forEach(([colour, base, size]) => {
    context.fillStyle = colour;
    context.beginPath();
    context.moveTo(0, height);
    for (let x = 0; x <= width; x += 20) context.lineTo(x, height * (base - size * Math.abs(Math.sin((x / width) * 7 + base * 9))));
    context.lineTo(width, height);
    context.fill();
  });
};

test("the screens look the way they did", async ({ page }) => {
  const picture = (name) => page.screenshot({ path: `test-results/screens/${name}.png` });
  const background = (locator) => locator.evaluate((element) => getComputedStyle(element).backgroundColor);
  // A new picture replaces the one on the screen after every edit.
  const edit = async (action) => {
    const before = await address(page);
    await action();
    await expect.poll(() => address(page)).not.toBe(before);
  };

  await page.goto("/");
  await expect(page.getByText("Art in every pixel.")).toBeVisible();
  expect(await background(page.getByRole("button", { name: "Gallery" }))).toBe(BLUE);
  await page.waitForLoadState("networkidle");
  await picture("1-start");

  await openPhoto(page, await makePhoto(page, { type: "image/jpeg", paint: landscape }));
  for (const name of TOOLS) await expect(tool(page, name).locator("svg")).toHaveCount(1);
  const box = (name) => tool(page, name).boundingBox();
  const [back, undo, redo, download] = [await box("Back"), await box("Undo"), await box("Redo"), await box("Save")];
  expect(redo.x - (undo.x + undo.width)).toBeCloseTo(20, 0);
  expect(download.x - (redo.x + redo.width)).toBeCloseTo(20, 0);
  expect(undo.y + undo.height / 2).toBeCloseTo(back.y + back.height / 2, 0);
  await picture("2-editor");

  await tool(page, "Contrast").click();
  await edit(() => slide(page, "Contrast", 0.7));
  expect(await background(tool(page, "Contrast"))).toBe(BLUE);
  await picture("3-slider");

  await tool(page, "Filters").click();
  await edit(() => tool(page, "Vintage").click());
  expect(await background(tool(page, "Vintage"))).toBe(BLUE);
  expect(await background(tool(page, "Sepia"))).toBe("rgb(64, 64, 64)");
  expect((await box("Sepia")).width).toBeCloseTo(96, 0);
  await picture("4-filters");

  await tool(page, "Blur").click();
  await edit(() => tool(page, "Gaussian").click());
  expect((await box("Gaussian")).width).toBeCloseTo(112, 0);
  await picture("5-blur");

  await tool(page, "Threshold").click();
  await edit(() => tool(page, "Automatic").click());
  await picture("6-threshold");

  const greys = await page.evaluate((grey) => {
    const bars = [...document.querySelectorAll("div")].filter((element) => getComputedStyle(element).backgroundColor === grey);
    return bars.filter((element) => element.offsetWidth === innerWidth).length;
  }, DARK_GREY);
  expect(greys).toBeGreaterThanOrEqual(2); // the header and the tool bar
});
