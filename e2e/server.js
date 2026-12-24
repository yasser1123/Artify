// Serves the web build in dist/ for the browser tests.
const fs = require("fs");
const http = require("http");
const path = require("path");

const root = path.join(__dirname, "..", "dist");
const port = Number(process.env.PORT ?? 4330);
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".json": "application/json",
  ".ttf": "font/ttf",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

http
  .createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    let file = path.join(root, decodeURIComponent(pathname));
    const known = file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile();
    if (!known && path.extname(file)) {
      response.writeHead(404).end();
      return;
    }
    if (!known) file = path.join(root, "index.html"); // the app finds its own way from there
    response.writeHead(200, {
      "Content-Type": types[path.extname(file)] ?? "application/octet-stream",
      // On a phone these files are inside the app. Letting the browser keep them comes closest.
      "Cache-Control": "max-age=3600",
    });
    fs.createReadStream(file).pipe(response);
  })
  .listen(port, () => console.log(`http://localhost:${port}`));
