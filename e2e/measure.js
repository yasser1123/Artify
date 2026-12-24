// How long edits take on a 12-megapixel photo, through the real screen in a browser.
// Run `npm run build:web` first, then `npm run measure`. It reports numbers and never fails on a slow one.
const { chromium } = require("@playwright/test");
const { fork } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { makePhoto, openPhoto, save, slide, tool } = require("./support");

const RUNS = 3;

const photo = (context, width, height) => {
  const shade = context.createLinearGradient(0, 0, width, height);
  ["#20304a", "#c98a5a", "#e8dcc0"].forEach((colour, i) => shade.addColorStop(i / 2, colour));
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);
  for (let i = 0; i < 60; i++) {
    context.fillStyle = `hsl(${i * 47} 45% 45%)`;
    context.fillRect((i * 397) % width, (i * 811) % height, 220, 140);
  }
  const grain = context.getImageData(0, 0, width, height);
  let state = 1;
  for (let i = 0; i < grain.data.length; i++) {
    if (i % 4 === 3) continue;
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    grain.data[i] += ((state >> 16) % 13) - 6;
  }
  context.putImageData(grain, 0, 0);
};

// Notes when the finger leaves the screen and when a new picture appears.
const watch = () => {
  window.addEventListener("mouseup", () => {
    window.released = performance.now();
    window.appeared = null;
  }, true);
  const target = document.querySelector('[data-testid="picture"]');
  new MutationObserver(() => {
    const last = [...target.querySelectorAll("img")].pop()?.src;
    if (last === window.lastPicture) return;
    window.lastPicture = last;
    window.appeared ??= performance.now();
  }).observe(target, { subtree: true, childList: true, attributes: true });
};

async function untilPicture(page, action) {
  await action();
  return page.waitForFunction(() => window.appeared && window.appeared - window.released).then((handle) => handle.jsonValue());
}

async function once(browser) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto("/");
  const file = await makePhoto(page, { width: 4000, height: 3000, type: "image/jpeg", paint: photo });
  const times = {};
  let start = Date.now();
  await openPhoto(page, file);
  await page.evaluate(watch);
  await tool(page, "Filters").click();
  await page.evaluate(() => (window.appeared = null));
  await tool(page, "Cool").click();
  await page.waitForFunction(() => window.appeared);
  times["Start the app, open the photo, first filter on the screen"] = Date.now() - start;
  times["Change a filter"] = await untilPicture(page, () => tool(page, "Sepia").click());
  await tool(page, "Brightness").click();
  times["Tap a colour slider"] = await untilPicture(page, async () => {
    const box = await page.getByRole("slider", { name: "Brightness" }).boundingBox();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height / 2);
  });
  const timedSave = async () => {
    start = Date.now();
    await save(page);
    return Date.now() - start;
  };
  times["Save in full size: filter and brightness"] = await timedSave();
  await tool(page, "Blur").click();
  times["Gaussian blur"] = await untilPicture(page, () => tool(page, "Gaussian").click());
  times["Bilateral blur"] = await untilPicture(page, () => tool(page, "Bilateral").click());
  for (const name of ["Sharpness", "Contrast", "Saturation"]) {
    await tool(page, name).click();
    await slide(page, name, 0.7);
  }
  await tool(page, "Rotate").click();
  times["Save in full size: bilateral blur, sharpness, three colour sliders, filter, rotation"] = await timedSave();
  await page.close();
  return { times, megabytes: file.buffer.length / 1e6 };
}

(async () => {
  const server = fork(path.join(__dirname, "server.js"));
  const browser = await chromium.launch();
  try {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const context = { newPage: (options) => browser.newPage({ baseURL: "http://localhost:4330", ...options }) };
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await once(context));
    const median = (name) => runs.map(({ times }) => times[name]).sort((a, b) => a - b)[Math.floor(RUNS / 2)];
    const table = [
      `### A 12-megapixel photo (4000 x 3000, ${runs[0].megabytes.toFixed(1)} MB JPEG)`,
      "",
      `${os.cpus()[0].model.trim()}, ${os.cpus().length} cores, ${Math.round(os.totalmem() / 2 ** 30)} GB memory, ${os.type()}, Chromium ${browser.version()}. Middle of ${RUNS} runs.`,
      "",
      "| What | Seconds |",
      "| --- | ---: |",
      ...Object.keys(runs[0].times).map((name) => `| ${name} | ${(median(name) / 1000).toFixed(2)} |`),
      "",
    ].join("\n");
    console.log(table);
    if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table);
  } finally {
    await browser.close();
    server.kill();
  }
})();
