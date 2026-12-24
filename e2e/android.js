// The real app on a real Android, with the network off. Drives it through adb, like a finger would.
// usage: node e2e/android.js path/to/app-release.apk     (one emulator or phone connected)
const { execFileSync } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");

const APP = "io.github.yasser1123.artify";
const SCREENS = "android-screens";
const LEFT = [200, 100, 50];
const RIGHT = [40, 60, 90];
const SEPIA = [[165, 147, 114], [79, 70, 55]];

const adb = (...args) => execFileSync("adb", args, { maxBuffer: 1 << 28, timeout: 120_000 });
const shell = (command) => adb("shell", command).toString();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(what, check, seconds = 60) {
  const end = Date.now() + seconds * 1000;
  let last;
  do {
    try {
      const result = check();
      if (result) return result;
    } catch (error) {
      last = error.message;
    }
    await sleep(700);
  } while (Date.now() < end);
  throw new Error(`Waited ${seconds} seconds for: ${what}${last ? `\n  last problem: ${last}` : ""}`);
}

let steps = 0;
function step(text) {
  steps += 1;
  console.log(`${String(steps).padStart(2)}. ${text}`);
  const name = text.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50);
  fs.writeFileSync(`${SCREENS}/${String(steps).padStart(2, "0")}-${name}.png`, adb("exec-out", "screencap", "-p"));
}

// A PNG file with a left and a right half.
function twoColours(width, height, [left, right]) {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set(x < width / 2 ? left : right, 1 + x * 3);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(zlib.crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const pixels = zlib.deflateSync(Buffer.concat(Array(height).fill(row)));
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

async function addToGallery(name, colours) {
  fs.writeFileSync(name, twoColours(3000, 2000, colours));
  // Right after Android starts, its storage is not there yet.
  await until("the phone's storage", () => adb("push", name, `/sdcard/Pictures/${name}`), 120);
  fs.unlinkSync(name);
  shell(`touch /sdcard/Pictures/${name}`);
  shell("content call --method scan_volume --uri content://media --arg external_primary");
}

// What is on the screen: every view with its text and place.
function views() {
  const xml = adb("exec-out", "uiautomator", "dump", "/dev/tty").toString();
  const found = [...xml.matchAll(/<node [^>]*>/g)].map(([node]) => {
    const get = (name) => node.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "";
    const [x1, y1, x2, y2] = get("bounds").match(/\d+/g).map(Number);
    return { text: get("text"), label: get("content-desc"), id: get("resource-id"), type: get("class"), x1, y1, x2, y2 };
  });
  if (!found.length) throw new Error("the screen could not be read");
  // The emulator's own home screen sometimes hangs, and Android's message covers the app.
  const hanging = found.find(({ text }) => text.endsWith("isn't responding"));
  if (hanging && !hanging.text.startsWith("Artify")) {
    console.log(`    closed Android's message: ${hanging.text}`);
    tap(found.find(({ text }) => text === "Close app"));
    throw new Error(hanging.text);
  }
  return found.filter((view) => view.x2 > view.x1 && view.y2 > view.y1);
}

const look = () => until("the screen to be readable", views, 30);
const tap = ({ x1, y1, x2, y2 }) => shell(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`);
const named = (name) => (view) => view.text === name || view.label === name;
const see = (name, seconds) => until(`"${name}" on the screen`, () => views().find(named(name)), seconds);
const press = async (name, seconds) => tap(await see(name, seconds));

// The tool bar scrolls sideways. The names of open panels repeat a tool's name, so take the lowest one.
async function pressTool(name) {
  const lowest = async () => (await look()).filter(named(name)).sort((a, b) => b.y2 - a.y2)[0];
  const { width, height } = screen();
  for (const [from, to] of [null, [0.8, 0.3], [0.8, 0.3], [0.8, 0.3], [0.2, 0.9], [0.2, 0.9], [0.2, 0.9], [0.2, 0.9]].map((move) => move ?? [])) {
    const bar = (await look()).filter((view) => view.text).sort((a, b) => b.y2 - a.y2)[0];
    if (from) {
      const y = (bar.y1 + bar.y2) >> 1;
      shell(`input swipe ${Math.round(width * from)} ${y} ${Math.round(width * to)} ${y} 400`);
      await sleep(900);
    }
    const found = await lowest();
    if (found && found.y1 > height * 0.75 && found.x1 >= 0 && found.x2 <= width) return tap(found);
  }
  throw new Error(`The tool "${name}" is not in the tool bar`);
}

function screen() {
  const raw = adb("exec-out", "screencap");
  const [width, height] = [raw.readUInt32LE(0), raw.readUInt32LE(4)];
  const pixels = raw.subarray(raw.length - width * height * 4);
  return { width, height, at: (x, y) => Array.from(pixels.subarray((Math.round(y) * width + Math.round(x)) * 4).subarray(0, 3)) };
}

// The colour just left of the line between the two halves. Only a blur mixes them there.
function besideTheLine() {
  const place = views().find((view) => view.id.endsWith("picture"));
  return screen().at((place.x1 + place.x2) / 2 - 4, (place.y1 + place.y2) / 2)[0];
}

// The photo is 3:2, or 2:3 after a turn, and sits in the middle of the view called "picture".
function colours(turned) {
  const place = views().find((view) => view.id.endsWith("picture"));
  if (!place) throw new Error("the picture is not on the screen");
  const [width, height] = [place.x2 - place.x1, place.y2 - place.y1];
  const [x, y] = [place.x1 + width / 2, place.y1 + height / 2];
  const now = screen();
  const quarter = turned ? Math.min(height, width * 1.5) / 4 : Math.min(width, height * 1.5) / 4;
  return turned ? [now.at(x, y - quarter), now.at(x, y + quarter)] : [now.at(x - quarter, y), now.at(x + quarter, y)];
}

async function expectColours(what, expected, { turned = false, seconds = 60 } = {}) {
  let last;
  try {
    await until(what, () => {
      last = colours(turned);
      return last.flat().every((value, i) => Math.abs(value - expected.flat()[i]) <= 8);
    }, seconds);
  } catch (error) {
    throw new Error(`${error.message}\n  expected ${JSON.stringify(expected)}, saw ${JSON.stringify(last)}`);
  }
  step(what);
}

async function openNewestPhoto() {
  await press("Gallery", 90);
  const photo = await until("a photo in Android's picker", () => views().find(({ label }) => /^(Photo|Media) taken/i.test(label)));
  tap(photo);
  await see("Undo");
}

async function main(apk) {
  await addToGallery("first.png", [LEFT, RIGHT]);
  adb("install", "-r", apk);
  shell("cmd connectivity airplane-mode enable");
  shell("svc wifi disable; svc data disable");
  await until("the network to be off", () => /Active default network: none/.test(shell("dumpsys connectivity")));
  shell("logcat -c");
  shell(`monkey -p ${APP} -c android.intent.category.LAUNCHER 1`);
  await see("Gallery", 120);
  step("The app starts for the first time, with the network off");

  await openNewestPhoto();
  await expectColours("The photo is open", [LEFT, RIGHT]);

  await pressTool("Filters");
  await press("Sepia");
  await expectColours("Sepia", SEPIA, { seconds: 120 }); // the first edit also waits for OpenCV to load
  await pressTool("Brightness");
  const slider = await until("the slider", () => views().find(({ type }) => type.endsWith("SeekBar")));
  const y = (slider.y1 + slider.y2) >> 1;
  shell(`input swipe ${(slider.x1 + slider.x2) >> 1} ${y} ${slider.x2 - 2} ${y} 600`);
  await see("Value: 100");
  await expectColours("Sepia and more brightness add up", [[255, 255, 208], [214, 191, 148]]);
  await press("Undo");
  await expectColours("Undo takes the brightness away", SEPIA);
  await press("Undo");
  await expectColours("Undo takes sepia away", [LEFT, RIGHT]);
  await press("Redo");
  await expectColours("Redo brings sepia back", SEPIA);
  await pressTool("Original");
  await expectColours("Original", [LEFT, RIGHT]);

  await pressTool("Threshold");
  await press("Automatic");
  await expectColours("Threshold", [[255, 255, 255], [0, 0, 0]]);
  await press("Undo");
  await expectColours("Threshold off", [LEFT, RIGHT]);
  await pressTool("Filters");
  await press("Grayscale");
  await expectColours("Grayscale", [[124, 124, 124], [57, 57, 57]]);
  await until("a sharp line without blur", () => besideTheLine() > 116);
  await pressTool("Blur");
  await press("Gaussian");
  await until("a soft line with Gaussian blur", () => besideTheLine() < 112);
  await expectColours("Gaussian blur softens the line and keeps the colours", [[124, 124, 124], [57, 57, 57]]);
  await press("Bilateral");
  await until("a sharp line again with bilateral blur", () => besideTheLine() > 116);
  await expectColours("Bilateral blur keeps the line", [[124, 124, 124], [57, 57, 57]]);
  await press("Bilateral");

  await pressTool("Filters");
  await press("Sepia");
  await pressTool("Rotate");
  await expectColours("Sepia, turned to the left", [SEPIA[1], SEPIA[0]], { turned: true });
  await press("Save");
  await until("the message that it is saved", () => {
    const now = views();
    const allow = now.find(({ text }) => /^allow/i.test(text));
    if (allow) tap(allow);
    const problem = now.find(({ text }) => /failed to save|need to allow/i.test(text));
    if (problem) throw new Error(problem.text);
    return now.some(named("Image saved to your gallery!"));
  }, 120);
  step("Saved");
  await press("OK");

  const file = shell("find /sdcard/DCIM /sdcard/Pictures -name 'Artify-*' 2>/dev/null; true").trim();
  adb("pull", file, "saved.jpg");
  const bytes = fs.readFileSync("saved.jpg");
  let at = 2;
  while (![0xc0, 0xc1, 0xc2].includes(bytes[at + 1])) at += 2 + bytes.readUInt16BE(at + 2);
  const size = [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  console.log(`    ${file}: ${size.join(" x ")}, ${bytes.length} bytes`);
  if (size.join() !== "2000,3000") throw new Error("The saved photo should be 2000 x 3000");

  await press("Back");
  await openNewestPhoto(); // the one the app just saved
  await expectColours("The saved photo, opened again from the gallery", [SEPIA[1], SEPIA[0]], { turned: true });
  await press("Back");
  await see("Gallery");
  await addToGallery("second.png", [[10, 120, 30], [90, 20, 160]]);
  await openNewestPhoto();
  await expectColours("A second photo shows the second photo", [[10, 120, 30], [90, 20, 160]]);

  const log = shell("logcat -d -v brief");
  const errors = log.split("\n").filter((line) => /FATAL EXCEPTION|^E\/ReactNativeJS/.test(line) || line.includes(`ANR in ${APP}`));
  if (errors.length) throw new Error(`The app reported errors:\n${errors.join("\n")}`);
  if (!/Active default network: none/.test(shell("dumpsys connectivity"))) throw new Error("The network came back during the test");
  console.log(`Android ${shell("getprop ro.build.version.release").trim()}, network off the whole time: all good`);
}

fs.mkdirSync(SCREENS, { recursive: true });
main(process.argv[2]).catch((error) => {
  console.error(`\n${error.message}`);
  const keep = (name, read) => {
    try {
      fs.writeFileSync(`${SCREENS}/${name}`, read());
    } catch (problem) {
      console.error(`could not keep ${name}: ${problem.message}`);
    }
  };
  keep("failed.png", () => adb("exec-out", "screencap", "-p"));
  keep("failed.xml", () => adb("exec-out", "uiautomator", "dump", "/dev/tty"));
  keep("failed.log", () => adb("logcat", "-d", "-t", "3000"));
  process.exit(1);
});
