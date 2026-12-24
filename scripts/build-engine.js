// Puts OpenCV.js and src/engine into one HTML file, the hidden page of the app.
// Runs after `npm install` and before every start. The result is not in git.
const { createHash } = require("crypto");
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const OPENCV_SHA256 = "ac843bd42bd8d118033a8242c0ba49e6536ff3dcdb11779233719f9303745176";

const root = path.join(__dirname, "..");
const target = path.join(root, "assets", "engine", "engine.html");

const opencv = fs.readFileSync(path.join(root, "vendor", "opencv", "opencv.js"));
const sha256 = createHash("sha256").update(opencv).digest("hex");
if (sha256 !== OPENCV_SHA256) throw new Error(`vendor/opencv/opencv.js is not the official 4.5.0 file: ${sha256}`);

const engine = esbuild.buildSync({
  entryPoints: [path.join(root, "src", "engine", "browser.js")],
  bundle: true,
  write: false,
  format: "iife",
  target: ["chrome61", "safari12"], // older phones
  charset: "ascii",
}).outputFiles[0].text;

for (const [name, code] of Object.entries({ opencv: opencv.toString("utf8"), engine })) {
  if (/<\/script|<!--/i.test(code)) throw new Error(`${name} cannot be put inside a script tag`);
}

// The policy lets the page run its own two scripts and read the photo it was given, and nothing
// else. It has no way to reach the network. OpenCV.js itself needs eval and a data: address.
const policy = [
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval'",
  "img-src data:",
  "connect-src data:",
].join("; ");

const page = Buffer.concat([
  Buffer.from(`<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<title>Artify image engine</title>
</head>
<body>
<script>
`),
  opencv,
  Buffer.from(`
</script>
<script>
${engine}</script>
</body>
</html>
`),
]);

fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, page);
console.log(`Image engine: ${path.relative(root, target)}, ${(page.length / 1024 / 1024).toFixed(1)} MB`);
