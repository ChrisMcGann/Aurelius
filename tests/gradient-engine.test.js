const assert = require("node:assert/strict");
const Engine = require("../src/gradient-engine.js");
const GoDig = require("../src/godig.js");

function makeCsv() {
  const lines = ["sequence,rt,mz,intensity,q_value,tmt_snr,priority,unique"];
  for (let i = 0; i < 120; i += 1) {
    const cluster = i % 3;
    const base = cluster === 0 ? 24 : cluster === 1 ? 61 : 92;
    const rt = base + ((i * 5) % 17) * 0.9;
    const mz = 410 + ((i * 37) % 720);
    const intensity = 50000 + ((i * 7919) % 900000);
    const q = i % 19 === 0 ? 0.02 : 0.004;
    const snr = 10 + (i % 20);
    const priority = i % 11 === 0 ? 3 : 1;
    lines.push(`PEP${i + 1},${rt.toFixed(3)},${mz.toFixed(4)},${intensity},${q},${snr},${priority},true`);
  }
  return lines.join("\n");
}

const parsed = Engine.parseDelimited(makeCsv());
assert.equal(parsed.rows.length, 120);

const bundle = Engine.buildAnalytes(parsed, "dda_tmt");
assert.equal(bundle.analytes.length, 120);
assert.equal(bundle.columns.rt, "rt");
assert.equal(bundle.columns.intensity, "intensity");

const result = Engine.computeGradient(bundle.analytes, {
  startTime: 10,
  endTime: 130,
  startB: 2,
  endB: 40,
  lagTime: 0,
  stepSize: 1,
  densityBins: 24
});

assert.equal(result.points[0].methodTime, 10);
assert.equal(result.points.at(-1).methodTime, 130);
assert.equal(result.points[0].percentB, 2);
assert.equal(result.points.at(-1).percentB, 40);

for (let i = 1; i < result.points.length; i += 1) {
  assert.ok(result.points[i].percentB + 1e-9 >= result.points[i - 1].percentB, "gradient is monotonic");
}

assert.ok(result.diagnostics.usedAnalytes > 100);
assert.ok(result.diagnostics.optimizedCv < result.diagnostics.originalCv, "optimized density is flatter");

const csv = Engine.formatGradientCsv(result);
assert.ok(csv.startsWith("method_time_min,raw_time_min,percent_b"));
assert.ok(csv.includes("130.000,130.000,40.000"));

const dia = Engine.suggestMzWindows(result.simulatedAnalytes, { windowCount: 12 });
assert.equal(dia.windows.length, 12);
assert.ok(dia.windows.every((window) => window.upper >= window.lower));

const suite = Engine.computeGradientCandidates(bundle.analytes, {
  startTime: 10,
  endTime: 130,
  startB: 2,
  endB: 40,
  lagTime: 0,
  stepSize: 1,
  densityBins: 24
});
assert.ok(suite.candidates.length >= 3);
assert.ok(suite.recommended);
assert.ok(Number.isFinite(suite.recommended.scoring.score));
assert.ok(suite.candidates.some((candidate) => candidate.name === "balanced"));

const realStyleCsv = [
  'ScanF,Time,"Obs m/z",z,"Trimmed Peptide","Gene Symbol","LDA Q Value","Sum Sn","Precursor Intensity","Isolation Specificity","Peak Width"',
  '100,"  12.30",586.81709,2,DSAGSK,TNFRSF18,0.000,5.8250,5055.1353,0.4465,0.1200',
  '101,"  14.10",600.83223,2,CTPSK,FLT1,0.025,0.0000,6517.4951,0.5907,0.8081',
  '102,"  18.20",612.28000,3,PEPTIDER,MAPK1,0.009,9.1000,15517.4951,0.8800,0.4081'
].join("\n");

const realParsed = Engine.parseDelimited(realStyleCsv);
const realBundle = Engine.buildAnalytes(realParsed, "dda_tmt", { maxQValue: 0.01 });
assert.equal(realBundle.columns.rt, "Time");
assert.equal(realBundle.columns.qValue, "LDA Q Value");
assert.equal(realBundle.columns.intensity, "Precursor Intensity");
assert.equal(realBundle.columns.tmtSnr, "Sum Sn");
assert.equal(realBundle.columns.mz, "Obs m/z");
assert.equal(realBundle.columns.protein, "Gene Symbol");
assert.equal(realBundle.columns.sequence, "Trimmed Peptide");
assert.equal(realBundle.analytes.length, 2);
assert.equal(realBundle.analytes[0].protein, "TNFRSF18");
assert.equal(realBundle.analytes[1].sequence, "PEPTIDER");

const ms1FeatureCsv = [
  "feature_id,apex_rt,feature_mz,charge_state,feature_intensity,scan_count,quality",
  "f1,12.5,500.2,2,100000,8,0.95",
  "f2,13.2,501.2,2,100000,2,0.95",
  "f3,14.8,700.3,3,900000,7,0.50",
  "f4,22.1,800.4,1,50000,5,0.90",
  "f5,35.7,900.5,4,250000,10,0.85"
].join("\n");

const ms1Parsed = Engine.parseDelimited(ms1FeatureCsv);
const ms1Bundle = Engine.buildAnalytes(ms1Parsed, "ms1_features", { minScanCount: 4, minQuality: 0.8 });
const ms1PercentThresholdBundle = Engine.buildAnalytes(ms1Parsed, "ms1_features", { minScanCount: 4, minQuality: 80 });
assert.equal(ms1Bundle.columns.rt, "apex_rt");
assert.equal(ms1Bundle.columns.mz, "feature_mz");
assert.equal(ms1Bundle.columns.charge, "charge_state");
assert.equal(ms1Bundle.columns.intensity, "feature_intensity");
assert.equal(ms1Bundle.columns.scanCount, "scan_count");
assert.equal(ms1Bundle.columns.quality, "quality");
assert.equal(ms1Bundle.analytes.length, 3);
assert.deepEqual(ms1Bundle.analytes.map((item) => item.mz), [500.2, 800.4, 900.5]);
assert.ok(ms1Bundle.analytes.every((item) => item.scanCount >= 4));
assert.ok(ms1Bundle.analytes.every((item) => item.quality >= 0.8));
assert.ok(ms1Bundle.analytes.every((item) => item.weight > 0));
assert.equal(ms1PercentThresholdBundle.analytes.length, ms1Bundle.analytes.length);

const thermoSummary = [
  "Gradient:",
  "  Time [mm:ss]  Duration [mm:ss]  Flow [nl/min]  Mixture [%B]",
  "         00:00             00:00           550             4",
  "         01:30             01:30           550             6",
  "         24:00             22:30           550            27",
  "         29:00             05:00           550            43",
  "         30:00             01:00           550           100",
  "         35:00             05:00           550           100",
  "",
  "Pre-column equilibration:"
].join("\r\n");
const thermo = Engine.parseThermoGradient(thermoSummary);
assert.deepEqual(thermo, {
  sourceGradient: [
    { methodTime: 0, percentB: 4 },
    { methodTime: 1.5, percentB: 6 },
    { methodTime: 24, percentB: 27 },
    { methodTime: 29, percentB: 43 }
  ],
  washStart: 30
});
assert.throws(() => Engine.parseThermoGradient(thermoSummary.replace("01:30", "01:61")), /could not be read/);
assert.throws(() => Engine.parseThermoGradient(thermoSummary + "\r\n" + thermoSummary), /one Time/);
assert.throws(() => Engine.parseThermoGradient("No LC method"), /gradient table/);

const source = Engine.parseSourceGradient([
  "method_time_min\t%B",
  "2\t5",
  "5\t9",
  "12\t30"
].join("\n"));
const targetBundle = Engine.buildAnalytes([
  'target_id,observed_rt_min,charge,intensity,priority',
  '"early, ""A""",4,2,100000,2',
  'middle,6,3,500,',
  'late,9,2,200,'
].join("\n"), "godig");
assert.deepEqual(targetBundle.analytes.map((target) => target.weight), [2, 1, 1]);

const calibrated = GoDig.recommendGradient(targetBundle.analytes, { lagTime: 1 }, {
  sourceGradient: source,
  halfWindow: 1
});
const original = calibrated.candidates[0];
assert.deepEqual(original.result.simulatedAnalytes.map((target) => target.rawRT), [4, 6, 9]);
assert.deepEqual(original.result.simulatedAnalytes.map((target) => target.optimizedRawRT), [4, 6, 9]);
assert.deepEqual(original.result.simulatedAnalytes.map((target) => target.percentB), [5 + 4 / 3, 9, 18]);
assert.deepEqual(original.pressure, { peak: 1, pairMinutes: 0 }, "touching windows have zero overlap");
assert.equal(calibrated.recommended, original, "source wins when it has no overlap");
assert.equal(calibrated.maxSlope, 5, "the automatic limit considers twice the average slope");
const thermoSuite = GoDig.recommendGradient(targetBundle.analytes, {}, {
  sourceGradient: thermo.sourceGradient,
  halfWindow: 0.5
});
assert.equal(thermoSuite.maxSlope, 3.2, "the automatic limit accommodates a steeper source segment");
assert.ok(GoDig.formatTargetCsv(calibrated).includes('"early, ""A""",,2,4.0000,4.0000,0.0000,1.0000'));
assert.throws(() => Engine.parseSourceGradient("method_time_min,percent_b\n2,5\n5,5"), /Ending %B must be greater than starting %B/);
assert.throws(() => Engine.parseSourceGradient("raw_time_min,percent_b\n2,5\n5,8"), /method_time_min/);
assert.throws(() => GoDig.recommendGradient(targetBundle.analytes, {}, { halfWindow: 0 }), /half-width/);
assert.throws(() => GoDig.recommendGradient(targetBundle.analytes, { lagTime: 1, maxSlope: 1 }, {
  sourceGradient: source,
  halfWindow: 1
}), /average slope/);
assert.throws(() => GoDig.recommendGradient([
  ...targetBundle.analytes, { ...targetBundle.analytes[0], rt: 5 }
], {}, { halfWindow: 1 }), /Duplicate GoDig target/);

const clusteredTargets = [25, 62, 88, 113].flatMap((band) => Array.from({ length: 12 }, (_, index) => ({
  id: `${band}-${index}`,
  rt: band + index * 0.3,
  weight: index === 0 ? 2 : 1
})));
const improved = GoDig.recommendGradient(clusteredTargets, { minSlope: 0.05, maxSlope: 1 }, { halfWindow: 0.5 });
assert.equal(improved.candidates[0].pressure.peak, 4);
assert.ok(Math.abs(improved.candidates[0].pressure.pairMinutes - 50.4) < 1e-9);
assert.equal(improved.recommended.pressure.peak, 2);
assert.equal(Math.max(...improved.recommended.trace.map(({ active }) => active)), 2);
assert.deepEqual(improved.recommended.trace.at(-1), { time: 130, active: 0 });
assert.equal(improved.recommended.result.diagnostics.usedAnalytes, clusteredTargets.length);
assert.ok(improved.candidates.slice(1).every((candidate) => candidate.feasible));
const repeatedRTs = [11, 11, 11, 12, 12, 12].map((rt, index) => ({ id: String(index), rt, weight: 1 }));
const slopeLimited = GoDig.recommendGradient(repeatedRTs, {
  startTime: 10, endTime: 20, startB: 2, endB: 7, minSlope: 0.4, maxSlope: 2
}, { halfWindow: 0.5 });
assert.ok(slopeLimited.candidates.slice(1).every((candidate) => candidate.feasible));

const wholeSuite = GoDig.recommendGradient(clusteredTargets, { maxSlope: 1 }, {
  halfWindow: 0.5, wholePercentB: true
});
for (const { result, feasible } of wholeSuite.candidates.slice(1)) {
  assert.ok(feasible);
  assert.ok(result.points.every((point) => Number.isInteger(point.percentB)));
  assert.equal(result.points[0].percentB, 2);
  assert.equal(result.points.at(-1).percentB, 40);
  assert.equal(result.diagnostics.minSlope, 0);
  assert.ok(result.diagnostics.maxSlope <= 1);
  const csv = Engine.formatGradientCsv(result);
  assert.ok(csv.trim().split("\n").slice(1).every((row) => /^\d+$/.test(row.split(",")[2])));
  assert.deepEqual(Engine.parseSourceGradient(csv), result.points.map(({ methodTime, percentB }) => ({ methodTime, percentB })));
  for (const target of result.simulatedAnalytes) {
    const rightIndex = result.points.findIndex((point) => point.methodTime >= target.optimizedMethodTime);
    const right = result.points[rightIndex];
    const left = result.points[rightIndex - 1];
    const fraction = left ? (target.optimizedMethodTime - left.methodTime) / (right.methodTime - left.methodTime) : 1;
    const projectedB = left ? left.percentB + fraction * (right.percentB - left.percentB) : right.percentB;
    assert.ok(Math.abs(projectedB - target.percentB) < 1e-8);
  }
}
assert.throws(() => GoDig.recommendGradient(clusteredTargets, { maxSlope: 0.9 }, {
  halfWindow: 0.5, wholePercentB: true
}), /cannot meet these slope limits/);
assert.throws(() => GoDig.recommendGradient(clusteredTargets, { startB: 2.25 }, {
  halfWindow: 0.5, wholePercentB: true
}), /whole numbers from 0 to 100/);

console.log("gradient-engine tests passed");
