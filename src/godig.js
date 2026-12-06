(function attachGoDig(root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./gradient-engine.js"));
  } else {
    root.AureliusGoDig = factory(root.AureliusEngine);
  }
})(typeof self !== "undefined" ? self : this, function buildGoDig(Engine) {
  "use strict";

  const EPS = 1e-9;
  const XSI = "http://www.w3.org/2001/XMLSchema-instance";
  const WORK_BIN_MINUTES = 0.25;

  function childrenAt(parent, ...path) {
    return path.reduce((nodes, name) => nodes.flatMap((node) =>
      Array.from(node.children ?? []).filter((child) => child.localName === name)), parent ? [parent] : []);
  }

  function childText(parent, name) {
    return childrenAt(parent, name)[0]?.textContent.trim();
  }

  function targetId(sequence, charge) {
    return sequence && Number.isInteger(charge) && charge > 0 ? `${sequence}/${charge}` : "";
  }

  function readTarget(node) {
    const sequence = childText(node, "Sequence");
    const charge = Number(childText(node, "Z"));
    return {
      id: targetId(sequence, charge), sequence, charge,
      gene: childText(node, "GeneSymbol") ?? "", mz: Number(childText(node, "MZ"))
    };
  }

  function readMonitoringWindow(run) {
    const [method] = childrenAt(run, "Method");
    const [settings] = childrenAt(method, "MethodFile");
    const enabled = (parent, name) => ["true", "1"].includes(childText(parent, name));

    if (enabled(settings, "ScheduleEo")) {
      const binWidthMinutes = Number(childText(method, "BinWidth"));
      const isPriming = enabled(run, "ThisRunIsForEOPriming");
      const firstNarrowRun = Number(childText(run, "RunIndex")) === 1 && enabled(settings, "Narrow1stPR");
      const tolerance = isPriming && !firstNarrowRun ? "PrimingRunEOBinTolerance" : "CalBinWidth";
      const binsPerSide = Number(childText(settings, tolerance));
      const halfWindowMinutes = Number((binWidthMinutes * binsPerSide).toPrecision(15));
      if (Number.isFinite(halfWindowMinutes) && binWidthMinutes > 0 && Number.isSafeInteger(binsPerSide) && binsPerSide > 0) {
        return { halfWindowMinutes, binWidthMinutes, binsPerSide };
      }
    } else if (enabled(settings, "ScheduleRt")) {
      const halfWindowMinutes = Number(childText(method, "RTWindowHalfWidth"));
      if (Number.isFinite(halfWindowMinutes) && halfWindowMinutes > 0) {
        return { halfWindowMinutes };
      }
    }
    return null;
  }

  function readRunLog(document) {
    if (document.querySelector("parsererror")) {
      throw new Error("Choose a valid GoDig GDVXML run log.");
    }
    return readRunContainer(document.documentElement);
  }

  function readRunContainer(run) {
    if (run?.localName !== "RunContainer") {
      throw new Error("Choose a valid GoDig GDVXML run log.");
    }
    const schemaVersion = Number(childText(run, "SchemaVersion") ?? 0);
    if (!Number.isInteger(schemaVersion) || schemaVersion < 0 || schemaVersion > 2) {
      throw new Error("This GDVXML schema version is unsupported. Import an observed RT table instead.");
    }

    const targets = new Map();
    for (const node of childrenAt(run, "Targets", "SimpleTarget")) {
      const target = readTarget(node);
      if (target.id && !targets.has(target.id)) {
        targets.set(target.id, {
          ...target,
          eligible: 0, monitored: 0, idAttempts: 0, confirmedTimes: [], quantified: 0,
          firstMonitorRt: null, firstQuantRt: null
        });
      }
    }
    if (!targets.size) {
      throw new Error("This GoDig run log contains no targets.");
    }

    const scans = readScans(run, targets);
    const replayTargets = Array.from(targets.values(), ({ confirmedTimes, ...target }) => ({
      ...target,
      confirmed: confirmedTimes.length,
      confirmedRt: confirmedTimes.length ? Engine._internal.median(confirmedTimes) : null
    }));
    const confirmed = replayTargets.filter((target) => target.confirmed);
    const rows = confirmed.map((target) => [
      csvCell(target.id), csvCell(target.sequence), target.charge, csvCell(target.gene), target.confirmedRt
    ].join(","));
    const csv = ["target_id,sequence,charge,gene,observed_rt_min", ...rows].join("\n");
    return {
      csv, observedCount: confirmed.length, totalTargets: targets.size,
      monitoringWindow: readMonitoringWindow(run), replay: { targets: replayTargets, scans }
    };
  }

  function readScans(run, targets) {
    const scanRoles = {
      SerialMS1Scan: [["TargetsInRTRange", "SimpleTarget"], "eligible"],
      SerialMonitorMS2: [["TargetsMonitoredByMasterMS1", "SimpleTarget"], "monitored"],
      SerialMSXSIM: [["PrecursorsTargeted", "SimpleTarget"], "monitored"],
      SerialIDMS2: [["TargetsTriggeredByMasterMonitor", "SimpleTarget"], "idAttempts"],
      SerialOTMS3: [["TargetAtIndex"], "quantified"]
    };
    const scans = [];
    for (const scan of childrenAt(run, "SerialScanNumToScanInfo", "SerializableKVP", "Value")) {
      const kind = scan.getAttributeNS?.(XSI, "type") ?? scan.xsiType ?? "";
      const rtText = childText(scan, "RT");
      const rt = rtText ? Number(rtText) : NaN;
      if (!Number.isFinite(rt) || rt < 0) {
        continue;
      }
      const [path, stage] = Object.hasOwn(scanRoles, kind) ? scanRoles[kind] : [];
      let associatedIds = [];
      if (path) {
        const ids = childrenAt(scan, ...path).map((node) => targetId(childText(node, "Sequence"), Number(childText(node, "Z"))));
        associatedIds = [...new Set(ids)].filter((id) => targets.has(id));
        for (const id of associatedIds) {
          const target = targets.get(id);
          target[stage] += 1;
          if (stage === "monitored") {
            target.firstMonitorRt = Math.min(target.firstMonitorRt ?? rt, rt);
          } else if (stage === "quantified") {
            target.firstQuantRt = Math.min(target.firstQuantRt ?? rt, rt);
          }
        }
        if (stage === "idAttempts") {
          const matches = childrenAt(scan, "CosineMatchList", "IDMS2MatchAttempt");
          matches.forEach((match, index) => {
            if (["true", "1"].includes(childText(match, "CosineMatch"))) {
              targets.get(ids[index])?.confirmedTimes.push(rt);
            }
          });
        }
      }
      scans.push({
        n: Number(childText(scan, "ScanNumber")), kind, rt,
        targetIds: stage === "eligible" ? [] : associatedIds
      });
    }
    return scans.sort((a, b) => a.rt - b.rt || a.n - b.n);
  }

  function readScoutRts(input) {
    const { analytes, columns } = Engine.buildAnalytes(input, "godig");
    if (!columns.rt) {
      throw new Error("Use observed_rt_min or apex_rt_min in the scout RT table.");
    }
    const observations = new Map();
    for (const row of analytes) {
      const id = row.targetId || targetId(row.modifiedSequence || row.sequence, row.charge);
      if (id && row.rt >= 0) {
        if (!observations.has(id)) {
          observations.set(id, []);
        }
        observations.get(id).push(row.rt);
      }
    }
    if (!observations.size) {
      throw new Error("The scout table needs an RT and target_id or sequence and charge.");
    }
    const isApex = /apex/i.test(columns.rt);
    return new Map([...observations].map(([id, rts]) => [id, { rt: Engine._internal.median(rts), isApex }]));
  }

  function addScoutTargets(analytes, replay, scoutRts) {
    if (!replay || !scoutRts?.size) {
      return analytes;
    }
    const additional = replay.targets.filter((target) => !target.confirmed && scoutRts.has(target.id));
    return analytes.concat(additional.map((target) => ({
      id: target.id, targetId: target.id, sequence: target.sequence, charge: target.charge,
      protein: target.gene, mz: target.mz, weight: 1, rt: scoutRts.get(target.id).rt
    })));
  }

  function validateTargetRows(analytes) {
    const seen = new Set();
    for (const target of analytes) {
      const sequence = target.modifiedSequence || target.sequence;
      const charge = Number.isFinite(target.charge) ? target.charge : "";
      const key = target.targetId
        ? JSON.stringify(["id", target.targetId])
        : sequence && JSON.stringify(["precursor", sequence, charge]);
      if (!key) {
        continue;
      }
      if (seen.has(key)) {
        const label = target.targetId || [sequence, charge && `z=${charge}`].filter(Boolean).join(" ");
        throw new Error(`Duplicate GoDig target ${label}. Supply one observed RT per target and distinct IDs for separate acquisitions.`);
      }
      seen.add(key);
    }
  }

  function windowPressure(targets, rawStart, rawEnd, halfWindow) {
    const events = [];
    for (const target of targets) {
      const center = target.optimizedRawRT;
      const start = Math.max(center - halfWindow, rawStart);
      const end = Math.min(center + halfWindow, rawEnd);
      if (end > start) {
        events.push({ time: start, delta: 1 }, { time: end, delta: -1 });
      }
    }
    events.sort((a, b) => a.time - b.time);

    let active = 0;
    let peak = 0;
    let pairMinutes = 0;
    let previous = rawStart;
    const trace = [{ time: rawStart, active: 0 }];
    for (const { time, delta } of events) {
      const elapsed = time - previous;
      if (elapsed > EPS) {
        peak = Math.max(peak, active);
        pairMinutes += elapsed * active * (active - 1) / 2;
      }
      active += delta;
      if (trace.at(-1).time === time) {
        trace.at(-1).active = active;
      } else {
        trace.push({ time, active });
      }
      previous = time;
    }
    trace.push({ time: rawEnd, active });
    return { pressure: { peak, pairMinutes }, trace };
  }

  function comparePressure(a, b) {
    return a.peak - b.peak
      || (Math.abs(a.pairMinutes - b.pairMinutes) > EPS ? a.pairMinutes - b.pairMinutes : 0);
  }

  function prepareWorkload(scans, rawStart, rawEnd) {
    // Estimate relative scan costs from consecutive scans to avoid counting gaps in the log.
    const gaps = new Map();
    const allGaps = [];
    for (let i = 1; i < scans.length; i += 1) {
      const previous = scans[i - 1];
      const current = scans[i];
      const seconds = (current.rt - previous.rt) * 60;
      if (current.n !== previous.n + 1 || seconds <= 0 || previous.rt < rawStart || current.rt > rawEnd) {
        continue;
      }
      if (!gaps.has(previous.kind)) {
        gaps.set(previous.kind, []);
      }
      gaps.get(previous.kind).push(seconds);
      allGaps.push(seconds);
    }
    if (!allGaps.length) {
      return null;
    }
    const defaultCost = Engine._internal.median(allGaps);
    const costs = new Map([...gaps].map(([kind, values]) => [kind, Engine._internal.median(values)]));
    const events = scans.filter(({ rt }) => rt >= rawStart && rt < rawEnd)
      .map((scan) => ({ ...scan, seconds: costs.get(scan.kind) ?? defaultCost }));
    const bins = Array.from({ length: Math.ceil((rawEnd - rawStart) / WORK_BIN_MINUTES) }, (_, i) => {
      const start = rawStart + i * WORK_BIN_MINUTES;
      return { start, end: Math.min(start + WORK_BIN_MINUTES, rawEnd) };
    });
    const model = { events, bins };
    const observed = projectWorkload(model, []);
    const busyRates = observed.bins.filter((bin) => bin.workSeconds > 0)
      .map((bin) => bin.workSeconds / ((bin.end - bin.start) * 60)).sort((a, b) => a - b);
    if (busyRates.length < 2) {
      return null;
    }
    model.referenceRate = busyRates[Math.ceil(busyRates.length * 0.9) - 1];
    return model;
  }

  function projectWorkload(model, analytes) {
    const shifts = new Map(analytes.map((target) => [
      target.targetId || target.id, target.optimizedRawRT - target.rawRT
    ]));
    const bins = model.bins.map((bin) => ({ ...bin, workSeconds: 0 }));
    const start = bins[0].start;
    let attributableSeconds = 0;
    let totalSeconds = 0;
    const addWork = (rt, seconds) => {
      // Keep all work in the scored ramp, including scan events shifted past an endpoint.
      const i = Math.max(0, Math.min(bins.length - 1, Math.floor((rt - start) / WORK_BIN_MINUTES)));
      bins[i].workSeconds += seconds;
    };
    for (const { rt, seconds, targetIds } of model.events) {
      totalSeconds += seconds;
      if (!targetIds.length) {
        addWork(rt, seconds);
        continue;
      }
      // An MSX-SIM scan can serve more than one target.
      const share = seconds / targetIds.length;
      for (const id of targetIds) {
        if (shifts.has(id)) {
          attributableSeconds += share;
        }
        addWork(rt + (shifts.get(id) ?? 0), share);
      }
    }
    let excessSeconds = 0;
    let timeAboveSeconds = 0;
    for (const bin of bins) {
      const duration = (bin.end - bin.start) * 60;
      const excess = bin.workSeconds - model.referenceRate * duration;
      if (excess > EPS) {
        excessSeconds += excess;
        timeAboveSeconds += duration;
      }
    }
    return { bins, excessSeconds, timeAboveSeconds, attributableSeconds, totalSeconds };
  }

  function recommendGradient(analytes, config, { sourceGradient, halfWindow, scans, objective, wholePercentB } = {}) {
    if (!Number.isFinite(halfWindow) || halfWindow <= EPS) {
      throw new Error("The GoDig window half-width must be greater than zero minutes.");
    }
    validateTargetRows(analytes);
    const profiles = [
      { label: "Source gradient", strength: 0 },
      { label: "33% adjustment", strength: 1 / 3 },
      { label: "67% adjustment", strength: 2 / 3 },
      { label: "Full adjustment", strength: 1 }
    ];

    const baseline = Engine.computeGradient(analytes, config, { sourceGradient, strength: 0, wholePercentB });
    const { startTime, endTime, startB, endB, lagTime, minSlope } = baseline.config;
    if (startTime < 0 || startB < 0 || endB > 100) {
      throw new Error("Use nonnegative method times and solvent B percentages from 0 to 100.");
    }
    const averageSlope = (endB - startB) / (endTime - startTime);
    const maxSlope = baseline.config.maxSlope ?? Math.max(1, 2 * averageSlope, baseline.diagnostics.maxSlope);
    if (minSlope > averageSlope + EPS || maxSlope < averageSlope - EPS) {
      throw new Error(`The ramp requires an average slope of ${averageSlope.toFixed(3)} %B/min. Adjust the slope limits or ramp endpoints.`);
    }

    const model = scans?.length ? prepareWorkload(scans, startTime + lagTime, endTime + lagTime) : null;
    const useWorkload = Boolean(model) && objective === "workload";
    let recommended;
    const candidates = profiles.map(({ label, strength }) => {
      const result = strength === 0 ? baseline : Engine.computeGradient(analytes, { ...config, maxSlope }, {
        sourceGradient, strength, wholePercentB
      });
      const { pressure, trace } = windowPressure(result.simulatedAnalytes, startTime + lagTime, endTime + lagTime, halfWindow);
      const feasible = strength === 0 || (
        result.diagnostics.minSlope >= minSlope - EPS
        && result.diagnostics.maxSlope <= maxSlope + EPS
      );
      const workload = model ? projectWorkload(model, result.simulatedAnalytes) : null;
      const candidate = { label, strength, result, pressure, trace, feasible, workload };
      const excessChange = useWorkload && recommended ? workload.excessSeconds - recommended.workload.excessSeconds : 0;
      const comparison = Math.abs(excessChange) > EPS ? excessChange : recommended ? comparePressure(pressure, recommended.pressure) : 0;
      if (!recommended || (feasible && comparison < 0)) {
        recommended = candidate;
      }
      return candidate;
    });

    return {
      candidates, recommended, halfWindow, maxSlope,
      referenceRate: model?.referenceRate ?? null, objective: useWorkload ? "workload" : "overlap"
    };
  }

  function formatTargetCsv(suite) {
    const targets = suite.recommended.result.simulatedAnalytes;
    const headers = "target_id,sequence,charge,source_rt_min,projected_rt_min,rt_shift_min,window_half_width_min";
    const rows = targets.map((target) => [
      csvCell(target.targetId || target.id),
      csvCell(target.modifiedSequence || target.sequence),
      Number.isFinite(target.charge) ? target.charge : "",
      target.rawRT.toFixed(4),
      target.optimizedRawRT.toFixed(4),
      (target.optimizedRawRT - target.rawRT).toFixed(4),
      suite.halfWindow.toFixed(4)
    ].join(","));
    return [headers, ...rows].join("\n") + "\n";
  }

  function formatReplayCsv(replay, scoutRts) {
    const header = "target_id,sequence,charge,gene,in_window_scans,monitor_scans,id_attempts,confirmed_id_scans,quant_ms3_scans,first_monitor_rt_min,confirmed_rt_min,first_quant_rt_min,scout_rt_min,apex_rt_min,first_quant_minus_apex_s";
    const rows = replay.targets.map((target) => {
      const scout = scoutRts?.get(target.id);
      const apex = scout?.isApex ? scout.rt : null;
      const quantDelta = apex != null && target.firstQuantRt != null ? (target.firstQuantRt - apex) * 60 : null;
      return [
        target.id, target.sequence, target.charge, target.gene, target.eligible, target.monitored, target.idAttempts,
        target.confirmed, target.quantified, target.firstMonitorRt?.toFixed(4), target.confirmedRt?.toFixed(4),
        target.firstQuantRt?.toFixed(4), scout?.rt.toFixed(4), apex?.toFixed(4), quantDelta?.toFixed(2)
      ].map((value) => csvCell(value ?? "")).join(",");
    });
    return [header, ...rows].join("\n") + "\n";
  }

  function csvCell(value) {
    const cell = String(value);
    return /[,"\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  }

  return { readRunLog, readRunContainer, readScoutRts, addScoutTargets, recommendGradient, formatTargetCsv, formatReplayCsv };
});
