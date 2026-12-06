#!/usr/bin/env node
"use strict";

const { mkdir, readFile, stat, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { parseArgs } = require("node:util");
const Engine = require("../src/gradient-engine.js");
const GoDig = require("../src/godig.js");
const { findRunLogPath, powerShell, readRawMethod } = require("./raw-input.js");

const project = path.resolve(__dirname, "..");
const usage = `Usage: node tools/report-godig.js --raw run.raw [options]
       node tools/report-godig.js --log run.gdvxml --gradient gradient.csv [options]

  --raw FILE          Thermo RAW with an embedded EASY-nLC gradient
  --log FILE          GoDig run log (default: match beside the RAW)
  --gradient FILE     LC waypoint CSV/TSV or EASY-nLC text summary
  --scout FILE        Optional aligned scout RT table or GoDig run log
  --output-dir DIR    Report directory (default: output/godig)
  --lag MIN           LC-to-MS lag (default: 5)
  --rt-window MIN     RT half-window (default: from log, then 0.5)
  --objective NAME    overlap or workload (default: overlap)
  --precision NAME    whole or decimal %B (default: whole)
  --max-slope VALUE   Maximum %B/min (default: auto)
  --step-size MIN     Waypoint spacing (default: 1)
  --help, -h          Show this help`;

function numberOption(values, name, fallback, allowZero = false) {
  if (values[name] === undefined) return fallback;
  const value = Number(values[name]);
  if (!values[name].trim() || !Number.isFinite(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`--${name} requires a ${allowZero ? "nonnegative" : "positive"} number.`);
  }
  return value;
}

async function loadLog(filename) {
  let stdout;
  try {
    ({ stdout } = await powerShell("read-godig-xml.ps1", ["-LogFile", filename]));
  } catch (error) {
    throw new Error(`Could not read ${path.basename(filename)}. Check the GoDig XML file and PowerShell 7 installation.`, { cause: error });
  }
  return GoDig.readRunContainer(JSON.parse(stdout));
}

async function renderReport(data) {
  const read = (name) => readFile(path.join(project, name), "utf8");
  const scripts = ["src/gradient-engine.js", "src/godig.js", "src/app.js"];
  const [template, styles, ...sources] = await Promise.all([read("index.html"), read("styles.css"), ...scripts.map(read)]);
  // Keep run data inert even if a filename or target contains HTML markup.
  const payload = JSON.stringify(data).replaceAll("<", "\\u003c");
  let html = template
    .replace("<body>", '<body class="report-view">')
    .replace("<title>Aurelius LC Gradient Optimizer</title>", "<title>Aurelius GoDig Gradient Report</title>")
    .replace('<link rel="stylesheet" href="styles.css">', () => `<style>${styles}</style>`)
    .replace('<script src="src/gradient-engine.js"></script>', (tag) =>
      `<script type="application/json" id="aureliusReportData">${payload}</script>\n    ${tag}`);
  scripts.forEach((name, index) => {
    html = html.replace(`<script src="${name}"></script>`, () => `<script>\n${sources[index]}\n</script>`);
  });
  return html;
}

async function main(argv) {
  const stringOptions = ["raw", "log", "gradient", "scout", "output-dir", "lag", "rt-window", "objective", "precision", "max-slope", "step-size"];
  const options = Object.fromEntries(stringOptions.map((name) => [name, { type: "string" }]));
  const { values } = parseArgs({ args: argv, options: { ...options, help: { type: "boolean", short: "h" } } });
  if (values.help) {
    console.log(usage);
    return;
  }
  if (!values.raw && (!values.log || !values.gradient)) {
    throw new Error("Provide --raw or give both --log and --gradient. Use --help for examples.");
  }
  const objective = values.objective ?? "overlap";
  const precision = values.precision ?? "whole";
  if (!["overlap", "workload"].includes(objective)) throw new Error("--objective must be overlap or workload.");
  if (!["whole", "decimal"].includes(precision)) throw new Error("--precision must be whole or decimal.");
  const config = {
    lagTime: numberOption(values, "lag", 5, true),
    maxSlope: numberOption(values, "max-slope", null),
    stepSize: numberOption(values, "step-size", 1)
  };
  const overrideWindow = numberOption(values, "rt-window", null);
  const rawFile = values.raw ? path.resolve(values.raw) : null;
  if (rawFile && (path.extname(rawFile).toLowerCase() !== ".raw" || !(await stat(rawFile)).isFile())) {
    throw new Error("--raw requires a Thermo .raw file.");
  }
  const logFile = values.log ? path.resolve(values.log) : await findRunLogPath(rawFile);
  if (!logFile) throw new Error("No matching GoDig log beside the RAW. Supply the run log with --log.");
  const gradientFile = values.gradient ? path.resolve(values.gradient) : null;
  const [runLog, gradientText] = await Promise.all([
    loadLog(logFile),
    gradientFile ? readFile(gradientFile, "utf8") : readRawMethod(rawFile)
  ]);
  const thermo = /^[ \t]*Gradient:[ \t]*\r?$/m.test(gradientText) ? Engine.parseThermoGradient(gradientText) : null;
  const sourceGradient = thermo?.sourceGradient ?? Engine.parseSourceGradient(gradientText);
  const parsed = Engine.parseDelimited(runLog.csv);
  const bundle = Engine.buildAnalytes(parsed, "godig", { maxQValue: 0.01 });
  let scoutRts;
  if (values.scout) {
    const scoutFile = path.resolve(values.scout);
    const scoutText = /\.(gdv?xml|xml)$/i.test(scoutFile) ? (await loadLog(scoutFile)).csv : await readFile(scoutFile, "utf8");
    scoutRts = GoDig.readScoutRts(scoutText);
    if (!runLog.replay.targets.some((target) => scoutRts.has(target.id))) {
      throw new Error("The scout table has no RTs matching this run’s targets.");
    }
  }
  const analytes = GoDig.addScoutTargets(bundle.analytes, runLog.replay, scoutRts);
  if (analytes.length < 3) throw new Error("At least three targets need observed RTs. Add aligned RTs with --scout.");
  const suite = GoDig.recommendGradient(analytes, config, {
    sourceGradient,
    halfWindow: overrideWindow ?? runLog.monitoringWindow?.halfWindowMinutes ?? 0.5,
    scans: runLog.replay.scans, objective, wholePercentB: precision === "whole"
  });
  const inputs = [rawFile, logFile, gradientFile, values.scout].filter(Boolean).map((file) => path.basename(file));
  const { recommended, ...comparison } = suite;
  const html = await renderReport({
    parsed, bundle: { columns: bundle.columns, warnings: bundle.warnings },
    suite: comparison, selectedIndex: comparison.candidates.indexOf(recommended), inputs, objective,
    scoutRts: scoutRts ? [...scoutRts] : null,
    runLog: { totalTargets: runLog.totalTargets, replay: { targets: runLog.replay.targets, hasScans: runLog.replay.scans.length > 0 } }
  });
  const outputDir = path.resolve(values["output-dir"] ?? "output/godig");
  const reportPath = path.join(outputDir, "godig_report.html");
  const gradientPath = path.join(outputDir, "godig_gradient.csv");
  if (gradientFile && path.relative(gradientFile, gradientPath) === "") {
    throw new Error("Choose a different output directory to preserve the input gradient CSV.");
  }
  await mkdir(outputDir, { recursive: true });
  await Promise.all([
    writeFile(reportPath, html, "utf8"),
    writeFile(gradientPath, Engine.formatGradientCsv(suite.recommended.result), "utf8")
  ]);
  console.log(suite.recommended.strength === 0 ? "Recommend keeping the source gradient." : `Recommended gradient: ${suite.recommended.label}`);
  console.log(`Report: ${reportPath}\nGradient: ${gradientPath}`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
