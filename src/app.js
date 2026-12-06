(function bootAureliusApp() {
  "use strict";

  const Engine = window.AureliusEngine;
  const GoDig = window.AureliusGoDig;
  const localApp = location.protocol === "http:" && location.hostname === "127.0.0.1";

  const state = {
    mode: "dda_tmt",
    sampleText: "",
    runLog: null,
    rawImport: null,
    scoutRts: null,
    inputError: "",
    sourceError: "",
    goDigMaxSlope: "",
    otherMaxSlope: "1.0",
    result: null,
    suite: null,
    adjunctCsv: "",
    gradientCsv: ""
  };

  const el = {
    modeButtons: document.getElementById("modeButtons"),
    fileInput: document.getElementById("fileInput"),
    rawPanel: document.getElementById("rawPanel"),
    rawButton: document.getElementById("rawButton"),
    rawFilename: document.getElementById("rawFilename"),
    sampleButton: document.getElementById("sampleButton"),
    runButton: document.getElementById("runButton"),
    runFeedback: document.getElementById("runFeedback"),
    fitRtButton: document.getElementById("fitRtButton"),
    tableInput: document.getElementById("tableInput"),
    inputFileLabel: document.getElementById("inputFileLabel"),
    inputFileAction: document.getElementById("inputFileAction"),
    inputFileName: document.getElementById("inputFileName"),
    tableInputLabel: document.getElementById("tableInputLabel"),
    targetInputHelp: document.getElementById("targetInputHelp"),
    sourceGradientInput: document.getElementById("sourceGradientInput"),
    sourceGradientFile: document.getElementById("sourceGradientFile"),
    sourceFileName: document.getElementById("sourceFileName"),
    sourceStatus: document.getElementById("sourceStatus"),
    sourceEntryLabel: document.getElementById("sourceEntryLabel"),
    linearSettings: document.getElementById("linearSettings"),
    settingsPanel: document.getElementById("settingsPanel"),
    goDigInputStatus: document.getElementById("goDigInputStatus"),
    scoutInputs: document.getElementById("scoutInputs"),
    scoutFile: document.getElementById("scoutFile"),
    scoutStatus: document.getElementById("scoutStatus"),
    diaOptions: document.getElementById("diaOptions"),
    goDigOptions: document.getElementById("goDigOptions"),
    goDigWindowHelp: document.getElementById("goDigWindowHelp"),
    goDigWindow: document.getElementById("goDigWindow"),
    goDigObjectiveOptions: document.getElementById("goDigObjectiveOptions"),
    goDigObjective: document.getElementById("goDigObjective"),
    percentBPrecision: document.getElementById("percentBPrecision"),
    goDigComparison: document.getElementById("goDigComparison"),
    candidateHeading: document.getElementById("candidateHeading"),
    goDigRecommendation: document.getElementById("goDigRecommendation"),
    goDigCandidates: document.getElementById("goDigCandidates"),
    goDigRankingNote: document.getElementById("goDigRankingNote"),
    goDigReplay: document.getElementById("goDigReplay"),
    goDigReplayStatus: document.getElementById("goDigReplayStatus"),
    goDigStages: document.getElementById("goDigStages"),
    goDigReplayTable: document.getElementById("goDigReplayTable"),
    goDigWorkload: document.getElementById("goDigWorkload"),
    goDigWorkloadStatus: document.getElementById("goDigWorkloadStatus"),
    goDigWorkloadNote: document.getElementById("goDigWorkloadNote"),
    replayCanvas: document.getElementById("replayCanvas"),
    downloadReplay: document.getElementById("downloadReplay"),
    adjunctTitle: document.getElementById("adjunctTitle"),
    startTime: document.getElementById("startTime"),
    endTime: document.getElementById("endTime"),
    startB: document.getElementById("startB"),
    endB: document.getElementById("endB"),
    lagTime: document.getElementById("lagTime"),
    stepSize: document.getElementById("stepSize"),
    minSlope: document.getElementById("minSlope"),
    maxSlope: document.getElementById("maxSlope"),
    densityBins: document.getElementById("densityBins"),
    diaWindows: document.getElementById("diaWindows"),
    maxQValue: document.getElementById("maxQValue"),
    minIntensity: document.getElementById("minIntensity"),
    downloadGradient: document.getElementById("downloadGradient"),
    downloadAdjunct: document.getElementById("downloadAdjunct"),
    analysisTitle: document.getElementById("analysisTitle"),
    emptyState: document.getElementById("emptyState"),
    emptyTitle: document.getElementById("emptyTitle"),
    emptyHint: document.getElementById("emptyHint"),
    results: document.getElementById("results"),
    exports: document.getElementById("exports"),
    metrics: document.getElementById("metrics"),
    gradientCanvas: document.getElementById("gradientCanvas"),
    densityCanvas: document.getElementById("densityCanvas"),
    gradientCaption: document.getElementById("gradientCaption"),
    densityCaption: document.getElementById("densityCaption"),
    densityTitle: document.getElementById("densityTitle"),
    densityLegend: document.getElementById("densityLegend"),
    overlapLegend: document.getElementById("overlapLegend"),
    columnStatus: document.getElementById("columnStatus"),
    methodStatus: document.getElementById("methodStatus"),
    adjunctStatus: document.getElementById("adjunctStatus"),
    previewTable: document.getElementById("previewTable"),
    gradientTable: document.getElementById("gradientTable"),
    adjunctPanel: document.getElementById("adjunctPanel"),
    messages: document.getElementById("messages")
  };

  function numberFrom(input, fallback) {
    const value = Number(input.value);
    return Number.isFinite(value) ? value : fallback;
  }

  function readLagTime() {
    return Number(el.lagTime.value || el.lagTime.defaultValue);
  }

  function readConfig() {
    const maxSlope = Number(el.maxSlope.value);
    return {
      startTime: numberFrom(el.startTime, 10),
      endTime: numberFrom(el.endTime, 130),
      startB: numberFrom(el.startB, 2),
      endB: numberFrom(el.endB, 40),
      lagTime: readLagTime(),
      stepSize: numberFrom(el.stepSize, 1),
      minSlope: numberFrom(el.minSlope, 0),
      maxSlope: Number.isFinite(maxSlope) && maxSlope > 0 ? maxSlope : null,
      densityBins: Math.max(4, Math.round(numberFrom(el.densityBins, 24)))
    };
  }

  function readFilterOptions() {
    const maxQValue = el.maxQValue.value === "" ? NaN : Number(el.maxQValue.value);
    const minIntensity = Number(el.minIntensity.value);
    return {
      maxQValue: Number.isFinite(maxQValue) && maxQValue >= 0 ? maxQValue : null,
      minIntensity: Number.isFinite(minIntensity) && minIntensity > 0 ? minIntensity : null
    };
  }

  function fmt(value, digits) {
    if (!Number.isFinite(value)) {
      return "-";
    }
    return value.toFixed(digits);
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function tableHtml(headers, rows, formatter) {
    if (!rows || rows.length === 0) {
      return '<div class="empty">No rows</div>';
    }
    const head = headers.map((header) => `<th scope="col">${escapeHtml(header.label)}</th>`).join("");
    const body = rows.map((row) => {
      const cells = headers.map((header) => {
        const raw = typeof formatter === "function" ? formatter(row, header.key) : row[header.key];
        return `<td>${escapeHtml(raw)}</td>`;
      }).join("");
      return `<tr${row.recommended === true ? ' class="recommended-row"' : ""}>${cells}</tr>`;
    }).join("");
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  }

  function setMessages(messages, error = false) {
    el.messages.hidden = messages.length === 0;
    el.messages.classList.toggle("has-errors", error);
    el.messages.innerHTML = messages.map((message) => `<div class="message">${escapeHtml(message)}</div>`).join("");
  }

  function setRunFeedback(text, error = false) {
    el.runFeedback.classList.toggle("is-error", error);
    el.runFeedback.textContent = text;
  }

  function showInputName(element, text) {
    element.textContent = text;
    element.hidden = !text;
  }

  function setMode(mode) {
    if (mode === state.mode) {
      return;
    }
    const usedSample = el.tableInput.value === state.sampleText && state.sampleText !== "";
    const wasGoDig = state.mode === "godig";
    const isGoDig = mode === "godig";
    if (isGoDig && !wasGoDig) {
      state.otherMaxSlope = el.maxSlope.value;
      el.maxSlope.value = state.goDigMaxSlope;
    }
    if (wasGoDig && !isGoDig) {
      state.goDigMaxSlope = el.maxSlope.value;
      el.maxSlope.value = state.otherMaxSlope;
    }
    state.mode = mode;
    el.rawPanel.hidden = !isGoDig || !localApp;
    el.maxSlope.placeholder = isGoDig ? "auto" : "none";
    el.fileInput.accept = isGoDig ? ".gdvxml,.gdxml,.xml,.csv,.tsv,.txt" : ".csv,.tsv,.txt";
    [...el.modeButtons.querySelectorAll("button")].forEach((button) => {
      const active = button.dataset.mode === mode;
      button.setAttribute("aria-pressed", String(active));
    });
    el.diaOptions.hidden = mode !== "dia";
    el.goDigOptions.hidden = !isGoDig;
    el.goDigWindowHelp.hidden = !isGoDig;
    el.inputFileLabel.textContent = isGoDig ? "GoDig run data" : "Peptide data";
    el.inputFileAction.textContent = isGoDig ? "Choose run file" : "Choose peptide table";
    el.tableInputLabel.textContent = isGoDig ? "Observed target RT table" : "Peptide table";
    el.targetInputHelp.textContent = isGoDig
      ? ".gdvxml run log or CSV/TSV with observed target RTs in minutes."
      : "CSV or TSV with observed RTs in minutes.";
    el.analysisTitle.textContent = isGoDig ? "GoDig gradient comparison" : "Gradient analysis";
    el.adjunctTitle.textContent = isGoDig ? "Projected target RTs" : mode === "dia" ? "DIA windows" : "Schedule pressure";
    el.downloadAdjunct.textContent = isGoDig ? "Download target RTs" : "Download data CSV";
    el.runButton.textContent = isGoDig ? "Compare gradients" : "Run analysis";
    if (usedSample) {
      loadSample(false);
    } else {
      runAnalysis();
    }
  }

  function loadSample(resetSource = true) {
    state.inputError = "";
    clearRunLog();
    state.rawImport = null;
    if (resetSource) {
      el.goDigWindow.value = el.goDigWindow.defaultValue;
      state.sourceError = "";
      el.sourceGradientInput.value = "";
      el.sourceGradientFile.value = "";
      [el.startTime, el.endTime, el.startB, el.endB, el.lagTime].forEach((input) => {
        input.value = input.defaultValue;
      });
    }
    state.sampleText = state.mode === "godig" ? makeGoDigSampleCsv() : makeSampleCsv();
    el.tableInput.value = state.sampleText;
    el.fileInput.value = "";
    runAnalysis();
  }

  function makeGoDigSampleCsv() {
    const rows = ["target_id,observed_rt_min,charge,priority"];
    const bands = [25, 62, 88, 113];
    for (const [bandIndex, band] of bands.entries()) {
      for (let index = 0; index < 12; index += 1) {
        const rt = band + index * 0.3;
        rows.push(`T${bandIndex + 1}-${index + 1},${rt.toFixed(2)},${2 + index % 2},${index === 0 ? 2 : 1}`);
      }
    }
    return rows.join("\n");
  }

  function makeSampleCsv() {
    const rows = ["sequence,protein,rt,mz,charge,intensity,q_value,tmt_snr,priority,unique"];
    const proteins = ["MAPK1", "AKT1", "TP53", "HSP90AA1", "GAPDH", "EEF2", "RPLP0", "VIM"];
    for (let i = 0; i < 96; i += 1) {
      const cluster = i % 4;
      const band = cluster === 0 ? 23 : cluster === 1 ? 58 : cluster === 2 ? 74 : 103;
      const rt = band + ((i * 7) % 19) * 0.82 + Math.sin(i * 0.71) * 1.9;
      const mz = 410 + ((i * 47) % 760) + (i % 5) * 0.17;
      const intensity = Math.round(40000 + Math.pow((i % 17) + 2, 2.4) * 3100);
      const q = i % 13 === 0 ? 0.025 : i % 9 === 0 ? 0.008 : 0.003;
      const snr = 8 + (i % 21) * 1.7;
      const priority = i % 16 === 0 ? 3 : i % 7 === 0 ? 2 : 1;
      const unique = i % 6 === 0 ? "false" : "true";
      const seq = `PEPTIDE${String(i + 1).padStart(3, "0")}`;
      rows.push([
        seq,
        proteins[i % proteins.length],
        rt.toFixed(3),
        mz.toFixed(4),
        (i % 3) + 2,
        intensity,
        q,
        snr.toFixed(2),
        priority,
        unique
      ].join(","));
    }
    return rows.join("\n");
  }

  function updateSourceControls(runLog) {
    const useWaypoints = Boolean(el.sourceGradientInput.value.trim()) || Boolean(runLog);
    el.linearSettings.hidden = useWaypoints;
    el.sourceEntryLabel.textContent = useWaypoints ? "Enter or edit LC waypoints" : "Enter gradient manually";
    el.fitRtButton.hidden = state.mode === "godig";
  }

  function clearResults(title = "Analysis unavailable", hint = "Check your inputs and try again.") {
    el.results.hidden = true;
    el.exports.hidden = true;
    el.emptyState.hidden = false;
    el.emptyTitle.textContent = title;
    el.emptyHint.textContent = hint;
    state.result = null;
    state.suite = null;
    state.adjunctCsv = "";
    state.gradientCsv = "";
    el.downloadGradient.disabled = true;
    el.downloadAdjunct.disabled = true;
    el.goDigComparison.hidden = true;
    el.goDigWorkload.hidden = true;
  }

  function updateWindowHelp(runLog) {
    const window = runLog?.monitoringWindow;
    if (!window) {
      el.goDigWindowHelp.textContent = runLog
        ? "No usable RT window in the GoDig log. Set the half-window for overlap."
        : "RT half-window for counting overlapping targets.";
      return;
    }

    const { halfWindowMinutes, binWidthMinutes, binsPerSide } = window;
    const windowDescription = binsPerSide
      ? `GoDig log estimate of \u00b1${halfWindowMinutes} min (${binsPerSide} bins per side at ${binWidthMinutes} min per bin).`
      : `GoDig log RT half-window of \u00b1${halfWindowMinutes} min.`;
    el.goDigWindowHelp.textContent = Number(el.goDigWindow.value) === halfWindowMinutes
      ? windowDescription
      : `Manual override. ${windowDescription}`;
  }

  function runAnalysis() {
    setRunFeedback("");
    const text = el.tableInput.value.trim();
    const sourceText = el.sourceGradientInput.value.trim();
    const isGoDig = state.mode === "godig";
    const runLog = state.runLog?.csv === text ? state.runLog : null;
    const replay = isGoDig ? runLog?.replay : null;
    el.scoutInputs.hidden = !replay;
    el.goDigObjectiveOptions.hidden = !replay?.scans.length;
    updateReplay(replay);
    updateSourceControls(runLog);
    updateWindowHelp(runLog);
    const sample = text && text === state.sampleText;
    const fromRaw = sourceText && sourceText === state.rawImport?.methodSummary;
    showInputName(el.rawFilename, state.rawImport?.rawFilename ?? "");
    showInputName(el.inputFileName, el.fileInput.files[0]?.name || runLog?.filename || (sample ? "Sample data" : text ? "Pasted table" : ""));
    showInputName(el.sourceFileName, el.sourceGradientFile.files[0]?.name || (fromRaw ? "Read from RAW" : sourceText ? "Pasted gradient" : ""));
    showInputName(el.sourceStatus, "");
    showInputName(el.goDigInputStatus, isGoDig && runLog
      ? `${runLog.observedCount} of ${runLog.totalTargets} targets with confirmed ID-MS2 times`
      : "");
    if (!text) {
      const waitingForRaw = isGoDig && localApp && !state.rawImport && !sourceText;
      const title = waitingForRaw ? "Start with a RAW file" : isGoDig ? "Try a GoDig comparison" : "Load a peptide table";
      const hint = waitingForRaw
        ? "Open the source run to read its LC gradient. Keep the matching .gdvxml beside it to import the target retention times in the same step."
        : isGoDig ? "Choose Load sample to try Aurelius, or add your GoDig run log and its matching LC gradient."
          : "Choose a CSV or TSV, or load the sample to try Aurelius.";
      clearResults(title, hint);
      setMessages([state.inputError, state.sourceError].filter(Boolean), true);
      return state.inputError || (waitingForRaw ? "Open a RAW file or choose a GoDig run log." : hint);
    }
    if (!sourceText && (state.sourceError || (isGoDig && (runLog || state.rawImport)))) {
      const hint = "Add the matching LC gradient or paste its analytical waypoints.";
      clearResults("Add the matching LC gradient", hint);
      setMessages([state.sourceError].filter(Boolean), true);
      return state.sourceError || hint;
    }
    try {
      if (runLog && !isGoDig) {
        throw new Error("Select GoDig to analyze this run log.");
      }
      const parsed = Engine.parseDelimited(text);
      const bundle = Engine.buildAnalytes(parsed, state.mode, readFilterOptions());
      if (!bundle.columns.rt) {
        const message = isGoDig
          ? "Use an observed MS retention time column (observed_rt_min or rt) from the source run."
          : bundle.warnings[0];
        throw new Error(message);
      }
      const thermo = /^[ \t]*Gradient:[ \t]*\r?$/m.test(sourceText) ? Engine.parseThermoGradient(sourceText) : null;
      const sourceGradient = thermo?.sourceGradient ?? (sourceText ? Engine.parseSourceGradient(sourceText) : undefined);
      if (sourceGradient) {
        const first = sourceGradient[0];
        const last = sourceGradient.at(-1);
        const wash = thermo?.washStart != null ? ` \u00b7 100% B at ${thermo.washStart} min` : "";
        showInputName(el.sourceStatus, `Ramp ${first.methodTime}\u2013${last.methodTime} min \u00b7 ${first.percentB}\u2013${last.percentB}% B${wash}`);
      }
      const config = readConfig();
      const precision = el.percentBPrecision.value;
      const wholePercentB = precision === "whole" || (precision === "auto" && (isGoDig || Boolean(thermo)));
      const analytes = GoDig.addScoutTargets(bundle.analytes, replay, state.scoutRts);
      if (replay && analytes.length < 3) {
        throw new Error("Add aligned scout RTs to compare gradients. Aurelius needs RTs for at least three targets.");
      }
      const suite = isGoDig ? GoDig.recommendGradient(analytes, config, {
        sourceGradient, halfWindow: numberFrom(el.goDigWindow, 0.5),
        scans: replay?.scans, objective: el.goDigObjective.value, wholePercentB
      }) : null;
      const result = suite ? suite.recommended.result : Engine.computeGradient(bundle.analytes, config, {
        sourceGradient, wholePercentB
      });
      renderAnalysis(parsed, bundle, result, suite, runLog);
    } catch (error) {
      clearResults();
      setMessages([error.message], true);
      return error.message;
    }
  }

  function renderAnalysis(parsed, bundle, result, suite, runLog, exportSource = false) {
    const keepSource = suite?.recommended.strength === 0;
    state.result = result;
    state.suite = suite;
    state.gradientCsv = keepSource && !exportSource ? "" : Engine.formatGradientCsv(result);

    el.emptyState.hidden = true;
    el.results.hidden = false;
    el.exports.hidden = false;
    updateMetrics(result, suite);
    updateColumns(parsed, bundle);
    updateGradientTable(result, keepSource);
    updateAdjunct(result, suite);
    updateWorkload(suite, runLog);
    drawAll();

    el.downloadGradient.disabled = !state.gradientCsv;
    el.downloadAdjunct.disabled = !state.adjunctCsv;
    setMessages([...bundle.warnings, ...result.warnings].filter(Boolean));
  }

  function runAndShowResults() {
    const problem = runAnalysis();
    if (problem) {
      setRunFeedback(problem, true);
      return;
    }

    if (state.suite) {
      const { candidates, recommended } = state.suite;
      const recommendation = recommended.strength === 0
        ? "Keep the source gradient."
        : `${recommended.label} is recommended.`;
      setRunFeedback(`${candidates.length} gradients compared. ${recommendation}`);
      el.goDigComparison.scrollIntoView({ block: "start" });
      el.candidateHeading.focus({ preventScroll: true });
    } else {
      setRunFeedback("Analysis updated.");
      el.analysisTitle.scrollIntoView({ block: "start" });
      el.analysisTitle.focus({ preventScroll: true });
    }
  }

  function fitRtWindow() {
    const text = el.tableInput.value.trim();
    if (!text) {
      setMessages(["Load or paste a peptide table before fitting the RT window."]);
      return;
    }

    try {
      const parsed = Engine.parseDelimited(text);
      const bundle = Engine.buildAnalytes(parsed, state.mode, readFilterOptions());
      const rts = bundle.analytes.map((item) => item.rt).filter(Number.isFinite);
      if (rts.length < 3) {
        setMessages(["At least three analytes with numeric RTs are needed to fit the window."]);
        return;
      }
      const minRt = Math.min(...rts);
      const maxRt = Math.max(...rts);
      const lagTime = readLagTime();
      el.startTime.value = Math.max(0, Math.floor(minRt - lagTime)).toString();
      el.endTime.value = Math.ceil(maxRt - lagTime).toString();
      runAnalysis();
    } catch (error) {
      setMessages([error.message]);
    }
  }

  function updateMetrics(result, suite) {
    const d = result.diagnostics;
    const values = suite ? [
      { label: "Targets in Ramp", value: d.usedAnalytes.toLocaleString() },
      { label: "Peak Target Overlap", value: `${suite.candidates[0].pressure.peak} → ${suite.recommended.pressure.peak}` },
      { label: "Overlap (Pair-Min)", value: `${fmt(suite.candidates[0].pressure.pairMinutes, 1)} → ${fmt(suite.recommended.pressure.pairMinutes, 1)}` },
      { label: "RT Window", value: `±${fmt(suite.halfWindow, 2)} min` }
    ] : [
      { label: "Used Analytes", value: d.usedAnalytes.toLocaleString() },
      { label: "Weighted / Min", value: fmt(d.weightedAnalytesPerMinute, 1) },
      { label: "Density CV", value: `${fmt(d.originalCv, 2)} → ${fmt(d.optimizedCv, 2)}` },
      { label: "Flattening", value: `${fmt(d.improvementPct, 1)}%` }
    ];
    values.push({ label: "Max Slope", value: `${fmt(d.maxSlope, 2)} %B/min` });
    el.metrics.innerHTML = values.map((item) => (
      `<div class="metric"><strong>${escapeHtml(item.value)}</strong><span>${escapeHtml(item.label)}</span></div>`
    )).join("");
    const { startTime, endTime, startB, endB } = result.config;
    el.gradientCaption.textContent = `${fmt(startTime, 1)}–${fmt(endTime, 1)} min · ${fmt(startB, 1)}–${fmt(endB, 1)} %B`;
    el.densityTitle.textContent = suite ? "Target overlap" : "Elution density";
    el.densityCaption.textContent = suite ? `RT window \u00b1${fmt(suite.halfWindow, 2)} min` : `${result.config.densityBins} bins`;
    el.densityLegend.hidden = Boolean(suite);
    el.overlapLegend.hidden = !suite;
    el.densityCanvas.setAttribute("aria-label", suite
      ? "Number of overlapping target windows over time for the source and selected gradients"
      : "Weighted observed and projected elution density by MS retention time");
  }

  function updateColumns(parsed, bundle) {
    const columns = Object.entries(bundle.columns)
      .filter(([, value]) => value)
      .map(([key, value]) => `${key}: ${value}`);
    el.columnStatus.textContent = `${parsed.rows.length.toLocaleString()} rows`;

    const previewRows = parsed.rows.slice(0, 8);
    const headers = parsed.headers.slice(0, 8).map((header) => ({ key: header, label: header }));
    el.previewTable.innerHTML = [
      columns.length ? `<div class="empty">${escapeHtml(columns.join(" | "))}</div>` : "",
      tableHtml(headers, previewRows)
    ].join("");
  }

  function updateGradientTable(result, keepSource) {
    const suffix = keepSource ? " source waypoints" : " waypoints";
    el.methodStatus.textContent = `${result.points.length}${suffix}`;
    const rows = result.points.slice(0, 12);
    el.gradientTable.innerHTML = tableHtml(
      [
        { key: "methodTime", label: "Method Min" },
        { key: "rawTime", label: "Raw Min" },
        { key: "percentB", label: "%B" }
      ],
      rows,
      (row, key) => fmt(row[key], key === "percentB" && result.wholePercentB ? 0 : 3)
    );
  }

  function updateAdjunct(result, suite) {
    el.goDigComparison.hidden = !suite;
    state.adjunctCsv = "";
    el.adjunctStatus.textContent = "";
    el.adjunctPanel.innerHTML = "";

    if (state.mode === "dia") {
      const windowCount = Math.max(2, Math.round(numberFrom(el.diaWindows, 24)));
      const suggestion = Engine.suggestMzWindows(result.simulatedAnalytes, { windowCount });
      suggestion.warnings.forEach((warning) => {
        if (!result.warnings.includes(warning)) {
          result.warnings.push(warning);
        }
      });
      el.adjunctStatus.textContent = suggestion.windows.length ? `${suggestion.windows.length} windows` : "No windows";
      el.adjunctPanel.innerHTML = tableHtml(
        [
          { key: "index", label: "Window" },
          { key: "lower", label: "Low m/z" },
          { key: "upper", label: "High m/z" },
          { key: "width", label: "Width" },
          { key: "weightedCount", label: "Weight" }
        ],
        suggestion.windows.slice(0, 16),
        (row, key) => key === "index" ? row[key] : fmt(row[key], key === "weightedCount" ? 1 : 2)
      );
      state.adjunctCsv = windowsCsv(suggestion.windows);
      return;
    }

    if (suite) {
      showGoDigComparison(result, suite);
      return;
    }

    const pressure = Engine.summarizeSchedulePressure(result, 8);
    el.adjunctStatus.textContent = "Pressure bins";
    el.adjunctPanel.innerHTML = tableHtml(
      [
        { key: "start", label: "Raw Start" },
        { key: "end", label: "Raw End" },
        { key: "value", label: "Weight" }
      ],
      pressure,
      (row, key) => fmt(row[key], key === "value" ? 1 : 2)
    );
    state.adjunctCsv = pressureCsv(pressure);
  }

  function updateReplay(replay) {
    el.goDigReplay.hidden = !replay;
    el.goDigWorkload.hidden = true;
    if (!replay) {
      return;
    }

    const targets = replay.targets;
    const stages = [
      ["In window", "eligible"], ["Monitored", "monitored"], ["ID attempted", "idAttempts"],
      ["Confirmed", "confirmed"], ["Quant MS3", "quantified"]
    ];
    const scoutMatches = targets.filter((target) => state.scoutRts?.has(target.id));
    el.goDigReplayStatus.textContent = `${targets.length} targets in assay`;
    el.goDigStages.innerHTML = stages.map(([label, key]) => `<div><span>${label}</span><strong>${targets.filter((target) => target[key]).length}</strong></div>`).join("");
    if (state.scoutRts) {
      const added = scoutMatches.filter((target) => !target.confirmed).length;
      showInputName(el.scoutStatus, `${scoutMatches.length} matched targets. ${added} RTs added for targets without confirmed IDs.`);
    }

    const rows = targets.map((target) => {
      const scout = state.scoutRts?.get(target.id);
      const apex = scout?.isApex ? scout.rt : null;
      const delay = apex != null && target.firstQuantRt != null ? (target.firstQuantRt - apex) * 60 : NaN;
      return {
        ...target,
        window: target.eligible,
        firstRT: fmt(target.firstMonitorRt, 2),
        idRT: fmt(target.confirmedRt, 2),
        quantRT: fmt(target.firstQuantRt, 2),
        apexRT: fmt(apex, 2),
        quantDelay: fmt(delay, 1)
      };
    });
    el.goDigReplayTable.innerHTML = tableHtml([
      { key: "id", label: "Target" },
      { key: "window", label: "In-window scans" },
      { key: "monitored", label: "Monitor scans" },
      { key: "idAttempts", label: "ID attempts" },
      { key: "confirmed", label: "Confirmed IDs" },
      { key: "quantified", label: "Quant MS3" },
      { key: "firstRT", label: "First monitor (min)" },
      { key: "idRT", label: "Median ID (min)" },
      { key: "quantRT", label: "First quant (min)" },
      { key: "apexRT", label: "Apex (min)" },
      { key: "quantDelay", label: "First quant − apex (s)" }
    ], rows);
  }

  function updateWorkload(suite, runLog) {
    if (suite?.referenceRate == null) {
      return;
    }
    const { attributableSeconds, totalSeconds } = suite.candidates[0].workload;
    const observed = suite.candidates[0].workload.excessSeconds;
    const selected = suite.recommended.workload.excessSeconds;
    const explained = Math.round(100 * attributableSeconds / totalSeconds);
    const covered = suite.recommended.result.simulatedAnalytes.length;
    el.goDigWorkload.hidden = false;
    el.goDigWorkloadStatus.textContent = `${fmt(observed, 1)} → ${fmt(selected, 1)} s excess workload`;
    el.goDigWorkloadNote.textContent = `RT coverage is ${covered} of ${runLog.totalTargets} targets inside the ramp. ${explained}% of logged work can move with those targets. The reference is the observed 90th percentile in occupied 15 s bins.`;
  }

  function showGoDigComparison(result, suite) {
    const baseline = suite.recommended.strength === 0;
    el.goDigRecommendation.textContent = baseline
      ? "Keep the source gradient"
      : `Recommended · ${suite.recommended.label}`;
    const rows = suite.candidates.map((candidate) => ({
      label: candidate.label,
      peak: candidate.pressure.peak,
      overlap: fmt(candidate.pressure.pairMinutes, 2),
      slope: fmt(candidate.result.diagnostics.maxSlope, 3),
      excess: fmt(candidate.workload?.excessSeconds, 2),
      over: fmt(candidate.workload?.timeAboveSeconds, 1),
      recommended: candidate === suite.recommended,
      status: candidate === suite.recommended ? "Selected" : candidate.feasible ? "" : "Outside slope limits"
    }));
    const headers = [
      { key: "label", label: "Gradient" },
      { key: "peak", label: "Peak overlapping targets" },
      { key: "overlap", label: "Overlap (pair-min)" },
      { key: "slope", label: "Max slope (%B/min)" }
    ];
    if (suite.referenceRate !== null) {
      headers.push({ key: "excess", label: "Excess workload (s)" }, { key: "over", label: "Time above reference (s)" });
    }
    headers.push({ key: "status", label: "Result" });
    el.goDigCandidates.innerHTML = tableHtml(headers, rows);
    el.goDigRankingNote.textContent = suite.objective === "workload"
      ? "Ranked by projected excess workload, with target overlap breaking ties."
      : el.goDigObjective.value === "workload" && !el.goDigObjectiveOptions.hidden
        ? "The log lacks usable scan timing for a workload comparison. Ranked by target overlap."
        : "Ranked by peak target overlap, then by total pairwise overlap.";
    const targets = result.simulatedAnalytes.slice(0, 12).map((target) => ({
      label: target.targetId || target.modifiedSequence || target.sequence || target.id,
      charge: Number.isFinite(target.charge) ? target.charge : "",
      observed: fmt(target.rawRT, 2),
      projected: fmt(target.optimizedRawRT, 2)
    }));
    el.adjunctStatus.textContent = `Showing ${targets.length} of ${result.simulatedAnalytes.length} targets`;
    el.adjunctPanel.innerHTML = tableHtml([
      { key: "label", label: "Target" },
      { key: "charge", label: "Charge" },
      { key: "observed", label: "Observed Min" },
      { key: "projected", label: "Projected Min" }
    ], targets);
    state.adjunctCsv = GoDig.formatTargetCsv(suite);
  }

  function windowsCsv(windows) {
    if (!windows.length) {
      return "";
    }
    return [
      "window,low_mz,high_mz,width,weighted_count",
      ...windows.map((row) => [
        row.index,
        fmt(row.lower, 4),
        fmt(row.upper, 4),
        fmt(row.width, 4),
        fmt(row.weightedCount, 4)
      ].join(","))
    ].join("\n") + "\n";
  }

  function pressureCsv(rows) {
    if (!rows.length) {
      return "";
    }
    return [
      "raw_start_min,raw_end_min,weighted_pressure",
      ...rows.map((row) => [fmt(row.start, 4), fmt(row.end, 4), fmt(row.value, 4)].join(","))
    ].join("\n") + "\n";
  }

  function downloadText(filename, text) {
    const blob = new Blob([text], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function setupCanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(300, Math.floor(rect.width * ratio));
    canvas.height = Math.max(240, Math.floor(rect.height * ratio));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { ctx, width: rect.width, height: rect.height };
  }

  function drawAll() {
    if (!state.result) {
      return;
    }
    drawGradient();
    if (!el.goDigWorkload.hidden) {
      drawWorkload();
    }
    if (state.suite) {
      drawOverlap();
    } else {
      drawDensity();
    }
  }

  function drawGradient() {
    const { ctx, width, height } = setupCanvas(el.gradientCanvas);
    const result = state.result;
    const padding = { left: 59, right: 24, top: 17, bottom: 49 };
    const plotW = width - padding.left - padding.right;
    const plotH = height - padding.top - padding.bottom;
    const cfg = result.config;

    ctx.clearRect(0, 0, width, height);
    drawFrame(ctx, padding, plotW, plotH);

    const x = (time) => padding.left + ((time - cfg.startTime) / (cfg.endTime - cfg.startTime)) * plotW;
    const y = (b) => padding.top + (1 - ((b - cfg.startB) / (cfg.endB - cfg.startB))) * plotH;

    drawAxes(ctx, padding, plotW, plotH, [cfg.startTime, cfg.endTime], [cfg.startB, cfg.endB], "LC method time (min)", "%B");

    ctx.strokeStyle = "#657975";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    result.sourcePoints.forEach((point, index) => {
      const px = x(point.methodTime);
      const py = y(point.percentB);
      if (index === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    });
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = "#0a6560";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    result.points.forEach((point, index) => {
      const px = x(point.methodTime);
      const py = y(point.percentB);
      if (index === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    });
    ctx.stroke();
  }

  function drawWorkload() {
    const { ctx, width, height } = setupCanvas(el.replayCanvas);
    const { candidates, recommended, referenceRate } = state.suite;
    const observed = candidates[0].workload.bins;
    const projected = recommended.workload.bins;
    const rate = (bin) => bin.workSeconds / ((bin.end - bin.start) * 60);
    const maximum = Math.max(referenceRate, ...observed.map(rate), ...projected.map(rate)) * 1.05;
    const start = observed[0].start;
    const end = observed.at(-1).end;
    const padding = { left: 59, right: 24, top: 17, bottom: 49 };
    const plotW = width - padding.left - padding.right;
    const plotH = height - padding.top - padding.bottom;
    const x = (time) => padding.left + (time - start) / (end - start) * plotW;
    const y = (work) => padding.top + (1 - work / maximum) * plotH;
    ctx.clearRect(0, 0, width, height);
    drawFrame(ctx, padding, plotW, plotH);
    drawAxes(ctx, padding, plotW, plotH, [start, end], [0, maximum], "MS time (min)", "Work (s/s)");

    for (const [bins, color, fraction] of [[observed, "#b7c8c5", 0.9], [projected, "#17867c", 0.5]]) {
      ctx.fillStyle = color;
      for (const bin of bins) {
        const binWidth = x(bin.end) - x(bin.start);
        ctx.fillRect(x(bin.start) + binWidth * (1 - fraction) / 2, y(rate(bin)), binWidth * fraction, plotH + padding.top - y(rate(bin)));
      }
    }
    ctx.strokeStyle = "#657975";
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(x(start), y(referenceRate));
    ctx.lineTo(x(end), y(referenceRate));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawOverlap() {
    const { ctx, width, height } = setupCanvas(el.densityCanvas);
    const { candidates, recommended } = state.suite;
    const original = candidates[0];
    const { startTime, endTime, lagTime } = state.result.config;
    const start = startTime + lagTime;
    const end = endTime + lagTime;
    const peak = Math.max(original.pressure.peak, recommended.pressure.peak, 1);
    const tickSize = Math.max(1, Math.ceil(peak / 5));
    const tickCount = Math.floor(peak / tickSize) + 1;
    const upper = tickSize * tickCount;
    const padding = { left: 59, right: 24, top: 17, bottom: 49 };
    const plotW = width - padding.left - padding.right;
    const plotH = height - padding.top - padding.bottom;
    const x = (time) => padding.left + (time - start) / (end - start) * plotW;
    const y = (active) => padding.top + (1 - active / upper) * plotH;

    ctx.clearRect(0, 0, width, height);
    drawFrame(ctx, padding, plotW, plotH, tickCount);
    drawAxes(ctx, padding, plotW, plotH, [start, end], [0, upper], "MS time (min)", "Targets", tickCount);

    const tracePath = (trace) => {
      ctx.beginPath();
      ctx.moveTo(x(start), y(trace[0].active));
      for (let i = 1; i < trace.length; i += 1) {
        ctx.lineTo(x(trace[i].time), y(trace[i - 1].active));
        ctx.lineTo(x(trace[i].time), y(trace[i].active));
      }
    };

    tracePath(recommended.trace);
    ctx.lineTo(x(end), y(0));
    ctx.lineTo(x(start), y(0));
    ctx.closePath();
    ctx.fillStyle = "rgba(23, 134, 124, 0.16)";
    ctx.fill();

    ctx.strokeStyle = "#657975";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    tracePath(original.trace);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.strokeStyle = "#0a6560";
    ctx.lineWidth = 2;
    tracePath(recommended.trace);
    ctx.stroke();
  }

  function drawDensity() {
    const { ctx, width, height } = setupCanvas(el.densityCanvas);
    const result = state.result;
    const padding = { left: 59, right: 24, top: 17, bottom: 49 };
    const plotW = width - padding.left - padding.right;
    const plotH = height - padding.top - padding.bottom;
    const original = result.originalHistogram;
    const optimized = result.optimizedHistogram;
    const maxValue = Math.max(
      1,
      ...original.map((bin) => bin.value),
      ...optimized.map((bin) => bin.value)
    );
    const barW = plotW / original.length;

    ctx.clearRect(0, 0, width, height);
    drawFrame(ctx, padding, plotW, plotH);
    const { startTime, endTime, lagTime } = result.config;
    drawAxes(ctx, padding, plotW, plotH, [startTime + lagTime, endTime + lagTime], [0, maxValue], "MS time (min)", "Weight");

    original.forEach((bin, index) => {
      const h = (bin.value / maxValue) * plotH;
      ctx.fillStyle = "#b7c8c5";
      ctx.fillRect(padding.left + index * barW + 1, padding.top + plotH - h, Math.max(1, barW - 2), h);
    });

    optimized.forEach((bin, index) => {
      const h = (bin.value / maxValue) * plotH;
      ctx.fillStyle = "rgba(23, 134, 124, 0.88)";
      ctx.fillRect(padding.left + index * barW + barW * 0.22, padding.top + plotH - h, Math.max(1, barW * 0.56), h);
    });
  }

  function drawFrame(ctx, padding, plotW, plotH, yTicks = 4) {
    ctx.fillStyle = "#fbfdfc";
    ctx.fillRect(0, 0, padding.left + plotW + padding.right, padding.top + plotH + padding.bottom);
    ctx.strokeStyle = "#d7e3e0";
    ctx.lineWidth = 1;
    ctx.strokeRect(padding.left, padding.top, plotW, plotH);
    ctx.strokeStyle = "#e8efed";
    for (let i = 1; i < yTicks; i += 1) {
      const y = padding.top + (plotH * i) / yTicks;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(padding.left + plotW, y);
      ctx.stroke();
    }
  }

  function drawAxes(ctx, padding, plotW, plotH, xRange, yRange, xLabel, yLabel, yTicks = 4) {
    ctx.fillStyle = "#516664";
    ctx.font = "11px system-ui, sans-serif";
    const tickFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2, notation: "compact" });
    for (let tick = 0; tick <= 4; tick += 1) {
      const fraction = tick / 4;
      const xValue = xRange[0] + fraction * (xRange[1] - xRange[0]);
      ctx.textAlign = "center";
      ctx.fillText(tickFormat.format(xValue), padding.left + plotW * fraction, padding.top + plotH + 17);
    }
    ctx.textAlign = "right";
    for (let tick = 0; tick <= yTicks; tick += 1) {
      const fraction = tick / yTicks;
      const yValue = yRange[0] + fraction * (yRange[1] - yRange[0]);
      ctx.fillText(tickFormat.format(yValue), padding.left - 8, padding.top + plotH * (1 - fraction) + 4);
    }
    ctx.textAlign = "center";
    ctx.fillText(xLabel, padding.left + plotW / 2, padding.top + plotH + 37);
    ctx.save();
    ctx.translate(17, padding.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }

  el.modeButtons.addEventListener("click", (event) => {
    if (event.target.matches("button[data-mode]")) {
      setMode(event.target.dataset.mode);
    }
  });

  el.sampleButton.addEventListener("click", () => loadSample());
  el.runButton.addEventListener("click", runAndShowResults);
  el.fitRtButton.addEventListener("click", fitRtWindow);

  function clearRunLog() {
    const importedWindow = state.runLog?.monitoringWindow;
    if (importedWindow?.halfWindowMinutes === Number(el.goDigWindow.value)) {
      el.goDigWindow.value = el.goDigWindow.defaultValue;
    }
    state.runLog = null;
    state.scoutRts = null;
    el.scoutFile.value = "";
    el.scoutInputs.hidden = true;
    el.goDigObjectiveOptions.hidden = true;
    el.goDigReplay.hidden = true;
    showInputName(el.scoutStatus, "");
  }

  function loadRunLog(xml, filename) {
    const document = new DOMParser().parseFromString(xml, "application/xml");
    state.runLog = { ...GoDig.readRunLog(document), filename };
    if (state.runLog.monitoringWindow) {
      el.goDigWindow.value = state.runLog.monitoringWindow.halfWindowMinutes;
    }
  }

  async function openRawRun() {
    el.rawButton.disabled = true;
    el.rawButton.textContent = "Opening RAW…";
    try {
      const response = await fetch("/api/raw/select", {
        method: "POST",
        headers: { "X-Aurelius-Request": "raw-picker" }
      });
      const run = await response.json();
      if (!response.ok) {
        throw new Error(run.error);
      }
      if (run.cancelled || state.mode !== "godig") {
        return;
      }

      state.rawImport = { rawFilename: run.rawFilename, methodSummary: run.methodSummary };
      clearRunLog();
      el.fileInput.value = "";
      el.sourceGradientFile.value = "";
      el.sourceGradientInput.value = run.methodSummary;
      el.sourceGradientInput.closest("details").open = !run.methodSummary;
      el.tableInput.value = "";

      state.inputError = run.runLogError;
      state.sourceError = run.methodError;
      if (run.runLog) {
        try {
          loadRunLog(run.runLog.xml, run.runLog.filename);
          el.tableInput.value = state.runLog.csv;
        } catch (error) {
          state.inputError = `${run.runLog.filename} could not be used. ${error.message}`;
        }
      }
      runAnalysis();
    } catch (error) {
      const message = error.message || "Could not open the RAW picker. Restart Aurelius and try again.";
      if (!el.tableInput.value.trim()) {
        state.inputError = message;
      }
      setMessages([message], true);
    } finally {
      el.rawButton.disabled = false;
      el.rawButton.textContent = "Open RAW file";
    }
  }

  el.rawButton.addEventListener("click", openRawRun);

  function readInputFile(control, onRead, onError) {
    const file = control.files[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (control.files[0] !== file) {
        return;
      }
      try {
        onRead(String(reader.result ?? ""), file.name);
        runAnalysis();
      } catch (error) {
        onError(error.message);
      }
    };
    reader.onerror = () => {
      if (control.files[0] === file) {
        onError("The selected file could not be read.");
      }
    };
    reader.readAsText(file);
  }

  el.fileInput.addEventListener("change", () => {
    readInputFile(el.fileInput, (input, filename) => {
      state.inputError = "";
      clearRunLog();
      if (/\.(gdv?xml|xml)$/i.test(filename)) {
        if (state.mode !== "godig") {
          throw new Error("Select GoDig to load a GDVXML run log.");
        }
        loadRunLog(input, filename);
      }
      el.tableInput.value = state.runLog?.csv ?? input;
    }, (message) => {
      state.inputError = message;
      clearRunLog();
      el.tableInput.value = "";
      showInputName(el.inputFileName, "");
      showInputName(el.goDigInputStatus, "");
      clearResults("Run data could not be loaded", "Choose another file or paste a valid table.");
      setMessages([message], true);
    });
  });

  el.scoutFile.addEventListener("change", () => {
    readInputFile(el.scoutFile, (input, filename) => {
      const csv = /\.(gdv?xml|xml)$/i.test(filename)
        ? GoDig.readRunLog(new DOMParser().parseFromString(input, "application/xml")).csv : input;
      const rts = GoDig.readScoutRts(csv);
      if (!state.runLog.replay.targets.some((target) => rts.has(target.id))) {
        throw new Error("The scout table has no RTs matching this run's targets.");
      }
      state.scoutRts = rts;
    }, (message) => {
      showInputName(el.scoutStatus, message);
    });
  });

  el.sourceGradientFile.addEventListener("change", () => {
    readInputFile(el.sourceGradientFile, (input) => {
      state.sourceError = "";
      el.sourceGradientInput.value = input;
    }, (message) => {
      state.sourceError = message;
      el.sourceGradientInput.value = "";
      updateSourceControls(state.runLog);
      showInputName(el.sourceFileName, "");
      showInputName(el.sourceStatus, "");
      clearResults("Gradient could not be loaded", "Choose another gradient file or paste analytical waypoints.");
      setMessages([message], true);
    });
  });

  [
    [el.tableInput, el.fileInput, "inputError"],
    [el.sourceGradientInput, el.sourceGradientFile, "sourceError"]
  ].forEach(([input, file, errorKey]) => {
    input.addEventListener("input", () => {
      state[errorKey] = "";
      file.value = "";
      el.downloadGradient.disabled = true;
      el.downloadAdjunct.disabled = true;
      const action = el.runButton.textContent;
      setRunFeedback(`Choose ${action} to apply the edited input.`);
    });
  });

  [
    el.startTime,
    el.endTime,
    el.startB,
    el.endB,
    el.lagTime,
    el.stepSize,
    el.minSlope,
    el.maxSlope,
    el.densityBins,
    el.diaWindows,
    el.goDigWindow,
    el.goDigObjective,
    el.percentBPrecision,
    el.maxQValue,
    el.minIntensity
  ].forEach((input) => {
    input.addEventListener("change", () => {
      if ([el.startTime, el.endTime, el.startB, el.endB].includes(input)) {
        state.sourceError = "";
        el.sourceGradientFile.value = "";
      }
      if (el.tableInput.value.trim()) {
        runAnalysis();
      }
    });
  });

  el.downloadGradient.addEventListener("click", () => {
    downloadText("aurelius-gradient.csv", state.gradientCsv);
  });

  el.downloadAdjunct.addEventListener("click", () => {
    const filename = state.mode === "godig" ? "aurelius-godig-projected-rt.csv" : `aurelius-${state.mode}-output.csv`;
    downloadText(filename, state.adjunctCsv);
  });

  el.downloadReplay.addEventListener("click", () => {
    const replay = state.runLog?.replay;
    if (replay) {
      downloadText("aurelius-godig-replay.csv", GoDig.formatReplayCsv(replay, state.scoutRts));
    }
  });

  window.addEventListener("resize", drawAll);

  const reportData = document.getElementById("aureliusReportData");
  if (reportData) {
    const { parsed, bundle, suite, selectedIndex, runLog, inputs, objective, scoutRts } = JSON.parse(reportData.textContent);
    suite.recommended = suite.candidates[selectedIndex];
    const result = suite.recommended.result;
    state.mode = "godig";
    state.runLog = runLog;
    state.scoutRts = scoutRts ? new Map(scoutRts) : null;
    el.analysisTitle.textContent = "GoDig gradient report";
    el.adjunctTitle.textContent = "Projected target RTs";
    el.downloadAdjunct.textContent = "Download target RTs";
    el.goDigObjective.value = objective;
    el.goDigObjectiveOptions.hidden = !runLog.replay.hasScans;
    showInputName(document.getElementById("reportInputs"), [
      ...inputs, `LC-to-MS lag ${result.config.lagTime} min`
    ].join(" \u00b7 "));
    updateReplay(runLog.replay);
    renderAnalysis(parsed, bundle, result, suite, runLog, true);
  } else {
    el.settingsPanel.open = localApp;
    setMode("godig");
  }
})();
