"use strict";

const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { powerShell, findRunLogPath, readRawMethod } = require("./raw-input.js");

const project = path.resolve(__dirname, "..");
const host = "127.0.0.1";
const assets = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/src/app.js": ["src/app.js", "text/javascript; charset=utf-8"],
  "/src/godig.js": ["src/godig.js", "text/javascript; charset=utf-8"],
  "/src/gradient-engine.js": ["src/gradient-engine.js", "text/javascript; charset=utf-8"]
};

async function selectRawFile() {
  const result = await powerShell("select-raw-file.ps1");
  return result.stdout.trim();
}

async function readRawRun(rawFile) {
  const readLog = async () => {
    const filename = await findRunLogPath(rawFile);
    return filename ? { filename: path.basename(filename), xml: await readFile(filename, "utf8") } : null;
  };
  const [method, log] = await Promise.allSettled([readRawMethod(rawFile), readLog()]);
  return {
    rawFilename: path.basename(rawFile),
    methodSummary: method.status === "fulfilled" ? method.value : "",
    methodError: method.status === "rejected" ? method.reason.message : "",
    runLog: log.status === "fulfilled" ? log.value : null,
    runLogError: log.status === "rejected" ? "A nearby GoDig log could not be read. Choose it directly." : ""
  };
}

function respondJson(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function startServer({ pickFile = selectRawFile } = {}) {
  let importInProgress = false;
  const server = createServer(async (request, response) => {
    const address = host + ":" + server.address().port;
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
    if (request.headers.host !== address) {
      return respondJson(response, 403, { error: "Open Aurelius at its local address." });
    }

    if (request.method === "POST" && request.url === "/api/raw/select") {
      if (request.headers.origin !== "http://" + address || request.headers["x-aurelius-request"] !== "raw-picker") {
        return respondJson(response, 403, { error: "Open the RAW picker from Aurelius." });
      }
      if (importInProgress) {
        return respondJson(response, 409, { error: "A RAW selection is already in progress." });
      }
      importInProgress = true;
      try {
        const selected = await pickFile();
        if (selected && path.extname(selected).toLowerCase() !== ".raw") {
          return respondJson(response, 400, { error: "Choose a Thermo .raw file." });
        }
        const result = selected ? await readRawRun(selected) : { cancelled: true };
        return respondJson(response, 200, result);
      } catch {
        return respondJson(response, 500, { error: "The RAW picker could not open. Start Aurelius.cmd from the Windows desktop and check that PowerShell 7 is available." });
      } finally {
        importInProgress = false;
      }
    }

    const asset = request.method === "GET" ? assets[request.url] : null;
    if (asset) {
      const [filename, mime] = asset;
      try {
        const body = await readFile(path.join(project, filename));
        response.writeHead(200, { "Content-Type": mime });
        return response.end(body);
      } catch {
        return respondJson(response, 500, { error: "Aurelius could not load its application files." });
      }
    }
    return respondJson(response, 404, { error: "Page not found." });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => resolve(server));
  });
}

if (require.main === module) {
  startServer().then((server) => {
    const url = "http://" + host + ":" + server.address().port;
    console.log("Aurelius running at " + url);
    if (process.argv.includes("--open")) {
      const browser = spawn("rundll32.exe", ["url.dll,FileProtocolHandler", url], { detached: true, stdio: "ignore", windowsHide: true });
      browser.on("error", () => console.log("Open the address above in your browser."));
      browser.unref();
    }
  }).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { startServer };
