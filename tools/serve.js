"use strict";

const { execFile, spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { existsSync } = require("node:fs");
const { readFile, readdir } = require("node:fs/promises");
const { homedir } = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const runProcess = promisify(execFile);
const project = path.resolve(__dirname, "..");
const host = "127.0.0.1";
const assets = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  "/src/app.js": ["src/app.js", "text/javascript; charset=utf-8"],
  "/src/godig.js": ["src/godig.js", "text/javascript; charset=utf-8"],
  "/src/gradient-engine.js": ["src/gradient-engine.js", "text/javascript; charset=utf-8"]
};

function findRawReader() {
  const candidates = [
    process.env.AURELIUS_RAW_READER_PATH,
    path.join(project, "vendor", "RawFileReader"),
    path.join(homedir(), "source", "repos", "RawFileReader", "Libs", "NetCore", "Net8", "Assemblies")
  ];
  return candidates.find((directory) => directory && existsSync(path.join(directory, "ThermoFisher.CommonCore.RawFileReader.dll")));
}

function powerShell(script, args = []) {
  const cachedShell = path.join(homedir(), ".cache", "codex-runtimes", "codex-primary-runtime",
    "dependencies", "native", "powershell", "pwsh.exe");
  const executable = existsSync(cachedShell) ? cachedShell : "pwsh.exe";
  return runProcess(executable, [
    "-NoLogo", "-NoProfile", "-STA", "-File", path.join(__dirname, script), ...args
  ], { windowsHide: true });
}

async function selectRawFile() {
  const result = await powerShell("select-raw-file.ps1");
  return result.stdout.trim();
}

function acquisitionId(stem) {
  return stem.split(/[_ -]+/).findLast((part) => /^[a-z]{2}\d{5,}$/i.test(part));
}

async function findRunLog(rawFile) {
  const directory = path.dirname(rawFile);
  const rawStem = path.basename(rawFile, path.extname(rawFile)).toLowerCase();
  const logs = (await readdir(directory)).filter((name) => /\.gdv?xml$/i.test(name));
  const exact = logs.find((name) => path.parse(name).name.toLowerCase() === rawStem);
  const rawId = acquisitionId(rawStem);
  const matches = rawId ? logs.filter((name) => acquisitionId(path.parse(name.toLowerCase()).name) === rawId) : [];
  const filename = exact ?? (matches.length === 1 ? matches[0] : null);
  return filename ? { filename, xml: await readFile(path.join(directory, filename), "utf8") } : null;
}

async function readRawMethod(rawFile) {
  const sdk = findRawReader();
  if (!sdk) {
    throw new Error("Set AURELIUS_RAW_READER_PATH to Thermo RawFileReader's .NET 8 Assemblies folder.");
  }
  try {
    const result = await powerShell("export-thermo-gradient.ps1", ["-RawFile", rawFile, "-RawFileReaderPath", sdk]);
    return result.stdout.trim();
  } catch (error) {
    if (error.stderr?.includes("Expected one embedded EASY-nLC gradient summary")) {
      throw new Error("This RAW file has no unambiguous EASY-nLC gradient table. Enter the analytical waypoints for this run.");
    }
    throw new Error("Thermo RawFileReader could not extract the LC method. Check the RAW file and the .NET 8 assemblies.");
  }
}

async function readRawRun(rawFile) {
  const [method, log] = await Promise.allSettled([readRawMethod(rawFile), findRunLog(rawFile)]);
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
