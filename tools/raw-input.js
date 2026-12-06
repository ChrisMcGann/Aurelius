"use strict";

const { execFile } = require("node:child_process");
const { existsSync } = require("node:fs");
const { readdir } = require("node:fs/promises");
const { homedir } = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const runProcess = promisify(execFile);
const project = path.resolve(__dirname, "..");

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
  ], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
}

function acquisitionId(stem) {
  return stem.split(/[_ -]+/).findLast((part) => /^[a-z]{2}\d{5,}$/i.test(part));
}

async function findRunLogPath(rawFile) {
  const directory = path.dirname(rawFile);
  const rawStem = path.basename(rawFile, path.extname(rawFile)).toLowerCase();
  const logs = (await readdir(directory)).filter((name) => /\.gdv?xml$/i.test(name));
  const exact = logs.find((name) => path.parse(name).name.toLowerCase() === rawStem);
  const rawId = acquisitionId(rawStem);
  const matches = rawId ? logs.filter((name) => acquisitionId(path.parse(name.toLowerCase()).name) === rawId) : [];
  const filename = exact ?? (matches.length === 1 ? matches[0] : null);
  return filename ? path.join(directory, filename) : null;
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

module.exports = { powerShell, findRunLogPath, readRawMethod };
