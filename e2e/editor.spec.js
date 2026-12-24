// The real app in a real browser: every button is pressed and the picture on the screen is read back.
const { expect, test } = require("@playwright/test");
const {
  address, asAddress, close, expectColours, LEFT, makePhoto, openPhoto, pickPhoto, read, RIGHT, save, shown, slide, tool, twoColours,
} = require("./support");

let messages;
test.beforeEach(({ page }) => {
  messages = [];
  page.on("dialog", (dialog) => {
    messages.push(dialog.message());
    dialog.accept();
  });
});

const value = (page) => page.getByText(/^Value: /);

test("opening a photo shows it unchanged, with nothing to undo", async ({ page }) => {
  await openPhoto(page);
  await expectColours(page, [LEFT, RIGHT]);
  await expect(tool(page, "Undo")).toBeDisabled();
  await expect(tool(page, "Redo")).toBeDisabled();
  expect(messages).toEqual([]);
});

test.describe("sliders", () => {
  const SLIDERS = {
    Brightness: { right: [[255, 200, 150], [140, 160, 190]], left: [[100, 0, 0], [0, 0, 0]] },
    Contrast: { right: [[255, 72, 0], [0, 0, 52]], left: [[164, 114, 89], [84, 94, 109]] },
    Saturation: { right: [[255, 76, 0], [23, 63, 123]], left: [[124, 124, 124], [57, 57, 57]] },
    Intensity: { right: [[255, 200, 100], [80, 120, 180]], left: [[100, 50, 25], [20, 30, 45]] },
  };
  for (const [name, expected] of Object.entries(SLIDERS)) {
    test(name, async ({ page }) => {
      await openPhoto(page);
      await tool(page, name).click();
      await expect(value(page)).toHaveText("Value: 0");
      await slide(page, name, 1);
      await expect(value(page)).toHaveText("Value: 100");
      await expectColours(page, expected.right);
      await slide(page, name, 0);
      await expect(value(page)).toHaveText("Value: -100");
      await expectColours(page, expected.left);
    });
  }

  test("Sharpness makes edges stronger", async ({ page }) => {
    const stripes = (context, width, height) => {
      for (let x = 0; x < width; x += 40) {
        context.fillStyle = (x / 40) % 2 ? "rgb(150,150,150)" : "rgb(100,100,100)";
        context.fillRect(x, 0, 40, height);
      }
    };
    await openPhoto(page, await makePhoto(page, { width: 1280, height: 960, paint: stripes }));
    const before = (await shown(page)).roughness;
    await tool(page, "Sharpness").click();
    await slide(page, "Sharpness", 1);
    await expect.poll(async () => (await shown(page)).roughness).toBeGreaterThan(before * 1.05);
  });

  test("the picture follows the finger, and one drag is one step to undo", async ({ page }) => {
    await openPhoto(page);
    await tool(page, "Brightness").click();
    await slide(page, "Brightness", 1, { release: false });
    await expectColours(page, [[255, 200, 150], [140, 160, 190]]); // still holding
    await expect(tool(page, "Undo")).toBeDisabled();
    await page.mouse.up();
    await tool(page, "Undo").click();
    await expectColours(page, [LEFT, RIGHT]);
    await expect(value(page)).toHaveText("Value: 0");
    await expect(tool(page, "Undo")).toBeDisabled();
  });
});

test("the five filters each change the colours, and a second tap takes them off", async ({ page }) => {
  const FILTERS = {
    Grayscale: [[124, 124, 124], [57, 57, 57]],
    Sepia: [[165, 147, 114], [79, 70, 55]],
    Cool: [[172, 96, 57], [34, 58, 103]],
    Warm: [[224, 98, 41], [45, 59, 74]],
    Vintage: [[186, 123, 76], [75, 76, 77]],
  };
  await openPhoto(page);
  await tool(page, "Filters").click();
  for (const [name, expected] of Object.entries(FILTERS)) {
    await tool(page, name).click();
    await expectColours(page, expected);
  }
  await tool(page, "Vintage").click();
  await expectColours(page, [LEFT, RIGHT]);
});

test.describe("Blur", () => {
  const noise = (context, width, height) => {
    const picture = context.createImageData(width, height);
    let state = 1;
    for (let i = 0; i < picture.data.length; i += 4) {
      state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
      const grey = 128 + ((state >> 16) % 31) - 15;
      picture.data.set([grey, grey, grey, 255], i);
    }
    context.putImageData(picture, 0, 0);
  };
  for (const name of ["Gaussian", "Bilateral"]) {
    test(name, async ({ page }) => {
      await openPhoto(page, await makePhoto(page, { width: 1280, height: 960, paint: noise }));
      const before = (await shown(page)).roughness;
      await tool(page, "Blur").click();
      await tool(page, name).click();
      await expect.poll(async () => (await shown(page)).roughness).toBeLessThan(before / 3);
      await tool(page, name).click();
      await expect.poll(async () => (await shown(page)).roughness).toBeGreaterThan(before * 0.9);
    });
  }
});

test("Threshold leaves only black and white, automatic or at a chosen level", async ({ page }) => {
  const BLACK = [0, 0, 0];
  const WHITE = [255, 255, 255];
  await openPhoto(page); // as greys: 124 on the left, 57 on the right
  await tool(page, "Threshold").click();
  await expect(value(page)).toHaveText("Value: Off");
  await tool(page, "Automatic").click();
  await expectColours(page, [WHITE, BLACK], { off: 0 });
  expect((await shown(page)).differentReds).toBe(2);
  await expect(value(page)).toHaveText(/^Value: Automatic \(\d+\)$/);
  await slide(page, "Threshold", 1);
  await expect(value(page)).toHaveText("Value: 254");
  await expectColours(page, [BLACK, BLACK], { off: 0 });
  await slide(page, "Threshold", 0);
  await expect(value(page)).toHaveText("Value: Off");
  await expectColours(page, [LEFT, RIGHT]);
});

test("Rotate turns the photo to the left, four times is a full circle", async ({ page }) => {
  const upDown = [[0.5, 0.25], [0.5, 0.75]];
  await openPhoto(page);
  await tool(page, "Rotate").click();
  await expectColours(page, [RIGHT, LEFT], { points: upDown }); // what was right is now on top
  expect(await shown(page)).toMatchObject({ width: 960, height: 1280 });
  for (let i = 0; i < 3; i++) await tool(page, "Rotate").click();
  await expectColours(page, [LEFT, RIGHT]);
  expect(await shown(page)).toMatchObject({ width: 1280, height: 960 });
});

test("edits add up, undo and redo walk through them, Original clears them and can be undone", async ({ page }) => {
  const sepia = [[165, 147, 114], [79, 70, 55]];
  const sepiaAndBright = [[255, 255, 208], [214, 190, 148]]; // 100 more light, then sepia
  await openPhoto(page);
  await tool(page, "Filters").click();
  await tool(page, "Sepia").click();
  await expectColours(page, sepia);
  await tool(page, "Brightness").click();
  await slide(page, "Brightness", 1);
  await expectColours(page, sepiaAndBright);

  await tool(page, "Undo").click();
  await expectColours(page, sepia);
  await tool(page, "Undo").click();
  await expectColours(page, [LEFT, RIGHT]);
  await tool(page, "Redo").click();
  await tool(page, "Redo").click();
  await expectColours(page, sepiaAndBright);
  await expect(tool(page, "Redo")).toBeDisabled();

  await tool(page, "Original").click();
  await expectColours(page, [LEFT, RIGHT]);
  await tool(page, "Undo").click();
  await expectColours(page, sepiaAndBright);

  await tool(page, "Undo").click(); // back to sepia, then something new
  await tool(page, "Rotate").click();
  await expect(tool(page, "Redo")).toBeDisabled();
});

test("Save gives the whole photo in full size with every edit", async ({ page }) => {
  await openPhoto(page, await twoColours(page, LEFT, RIGHT, { width: 3000, height: 2000, type: "image/jpeg" }));
  await tool(page, "Filters").click();
  await tool(page, "Sepia").click();
  await tool(page, "Rotate").click();
  const file = await save(page);
  expect(file.name).toMatch(/^Artify-\d+\.jpg$/);
  const saved = await read(page, asAddress(file), [[0.5, 0.25], [0.5, 0.75]]);
  expect(saved).toMatchObject({ width: 2000, height: 3000 });
  expect(close(saved.colours[0], [79, 70, 55], 4) && close(saved.colours[1], [165, 147, 114], 4)).toBe(true);
  await expect.poll(() => messages).toEqual(["Success\nImage saved to your gallery!"]);
});

test("a photo with transparency keeps it, on the screen and in the saved file", async ({ page }) => {
  const hole = (context, width, height) => {
    context.fillStyle = "rgb(200,100,50)";
    context.fillRect(0, 0, width / 2, height); // the right half stays empty
  };
  await openPhoto(page, await makePhoto(page, { paint: hole }));
  await tool(page, "Brightness").click();
  await slide(page, "Brightness", 0);
  await expectColours(page, [[100, 0, 0, 255], [0, 0, 0, 0]]);
  const file = await save(page);
  expect(file.name).toMatch(/\.png$/);
  expect((await read(page, asAddress(file))).colours).toEqual([[100, 0, 0, 255], [0, 0, 0, 0]]);
});

test("a second photo shows the second photo, without the edits of the first", async ({ page }) => {
  await openPhoto(page);
  await tool(page, "Filters").click();
  await tool(page, "Sepia").click();
  await expectColours(page, [[165, 147, 114], [79, 70, 55]]);
  await tool(page, "Back").click();
  await pickPhoto(page, await twoColours(page, [10, 120, 30], [90, 20, 160]));
  await expectColours(page, [[10, 120, 30], [90, 20, 160]]);
  await expect(tool(page, "Undo")).toBeDisabled();
  await tool(page, "Brightness").click();
  await slide(page, "Brightness", 1);
  await expectColours(page, [[110, 220, 130], [190, 120, 255]]);
});

test("a file that is not a photo gives a message", async ({ page }) => {
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Gallery" }).click();
  await (await chooser).setFiles({ name: "notes.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") });
  await expect.poll(() => messages.length).toBeGreaterThan(0);
  expect(messages[0]).toContain("could not be opened");
});

test("everything works with the network off", async ({ page, context }) => {
  const elsewhere = [];
  page.on("request", (request) => {
    if (!/^(http:\/\/localhost:4330\/|data:|blob:)/.test(request.url())) elsewhere.push(request.url());
  });
  await openPhoto(page);
  await tool(page, "Rotate").click(); // the hidden page has loaded once it answers
  await expectColours(page, [RIGHT, LEFT], { points: [[0.5, 0.25], [0.5, 0.75]] });
  await tool(page, "Undo").click();

  await context.setOffline(true);
  await tool(page, "Filters").click();
  await tool(page, "Sepia").click();
  await expectColours(page, [[165, 147, 114], [79, 70, 55]]);
  await tool(page, "Undo").click();
  await expectColours(page, [LEFT, RIGHT]);
  await tool(page, "Redo").click();
  await expectColours(page, [[165, 147, 114], [79, 70, 55]]);
  const saved = await read(page, asAddress(await save(page)));
  expect(saved.width).toBe(1600);

  // A second photo loads the editor and the hidden page again, from the files that are already here.
  await tool(page, "Back").click();
  await pickPhoto(page, await twoColours(page, [10, 120, 30], [90, 20, 160]));
  await tool(page, "Brightness").click();
  await slide(page, "Brightness", 1);
  await expectColours(page, [[110, 220, 130], [190, 120, 255]]);
  expect(elsewhere).toEqual([]);
  expect(await address(page)).toMatch(/^data:image\/jpeg/);
});
