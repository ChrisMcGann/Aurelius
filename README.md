# Aurelius

Aurelius compares liquid chromatography (LC) gradients using data from a run you have already acquired. For GoDig, it looks for a gradient that spreads out overlapping target windows or reduces projected scan workload. It also supports peptide-density optimization for DDA/TMT and DIA.

## Try Aurelius without installing anything

1. On GitHub, use **Code > Download ZIP** and extract the folder.
2. Open **index.html** in your browser. It starts in **GoDig**.
3. Select **Load sample**, or use **Choose run file** and **Choose gradient file** to compare your own GoDig run and matching LC gradient. You can also paste the gradient waypoints under **Enter gradient manually**.

This workflow runs in the browser without Node.js. Use the Windows launcher below to import the LC gradient directly from a Thermo RAW file.

## Install the Windows launcher for RAW import

1. Download the Aurelius repository using **Code → Download ZIP**, then extract it. If you use Git, run `git clone https://github.com/ChrisMcGann/Aurelius.git`.
2. Install Node.js 22 or later. Choose an LTS release and keep the installer option that adds Node.js to PATH. [Download Node.js](https://nodejs.org/en/download).
3. Double-click **Aurelius.cmd** in the extracted folder. It opens Aurelius in your browser. If the tab does not open, copy the `http://127.0.0.1:…` address from the launcher window. Keep that window open while you use Aurelius.

Aurelius runs locally and has no npm packages to install.

### Enable Thermo RAW import

1. Install a current PowerShell 7 release (7.4 or later), with `pwsh.exe` on PATH. [Install PowerShell on Windows](https://learn.microsoft.com/en-us/powershell/scripting/install/install-powershell-on-windows).
2. Download and extract Thermo's RawFileReader repository. In it, open `Libs/NetCore/Net8/Assemblies`. [Download RawFileReader](https://github.com/thermofisherlsms/RawFileReader).
3. In the Aurelius folder, create `vendor/RawFileReader` and copy **all DLLs** from that `Assemblies` folder into it. `ThermoFisher.CommonCore.RawFileReader.dll` should be directly inside `vendor/RawFileReader`. If your lab already has a copy of the assemblies, you can set `AURELIUS_RAW_READER_PATH` to that directory instead. [RAW setup and troubleshooting](docs/gradient-source-import.md#raw-setup).

From a terminal in the Aurelius folder, you can also start the app with `node tools/serve.js --open` on Windows.

## Run a GoDig comparison

1. Open the **GoDig** tab and select **Open RAW file**. Choose the Thermo `.raw` from the run whose gradient you want to improve. Aurelius reads the embedded EASY-nLC gradient.
2. Keep the matching `.gdvxml` run log beside the RAW. Aurelius looks for the same base filename or a unique shared acquisition ID. If the log lives elsewhere or the match is ambiguous, select it with **Choose run file**. Check the displayed RAW and log names before proceeding.
3. Check **LC-to-MS lag (min)** and **RT window (± min)**. Click **Compare gradients** after editing or pasting inputs. The candidate table compares each adjustment against the source. The plots show the selected gradient and how its projected target overlap compares with the source.
4. If an adjustment is recommended, use **Download gradient CSV** to get the analytical waypoints. Use the `method_time_min` and `percent_b` columns when entering the program on the LC. Preserve the wash and re-equilibration from the source method. **Download target RTs** exports observed and projected MS RTs for planning.

The RAW provides the LC method. GoDig target RTs come from the matching run log, aligned scout data, or a table of observed RTs. The comparison needs at least three targets within the analytical ramp.

### If a file is missing

| If you need… | What to provide |
| --- | --- |
| Target RTs | Use **Choose run file** to load a GoDig log (`.gdvxml` or `.gdxml` with run data) or a CSV/TSV with one observed MS RT in minutes per target. In a run log, Aurelius uses the median confirmed ID-MS2 RT for each peptide and charge. |
| The LC gradient | Use **Choose gradient file**, or paste the waypoints under **Enter gradient manually**. Use an EASY-nLC method summary or a CSV/TSV with `method_time_min` and `percent_b`. A two-row table describes a linear ramp. With a standalone target table, you can also enter the endpoints manually. |
| RTs for targets missing from the run | Use **Add scout RTs or XIC apexes** with a scout GoDig run log or a CSV/TSV. The table accepts `observed_rt_min` or `apex_rt_min` and matches by `target_id` or by sequence and charge. Use scout RTs aligned to the source run. |

Example target table

```csv
target_id,observed_rt_min,charge
T1,25.1,2
T2,25.3,3
T3,28.8,2
```

Example analytical gradient table

```csv
method_time_min,percent_b
0,5
26,28
29,44
```

### Settings and recommendations

| Setting or result | How Aurelius uses it |
| --- | --- |
| LC-to-MS lag | Defaults to **5 min**. This aligns the programmed LC gradient with MS retention times and can account for delays such as dead volume. Set it for your LC setup. |
| GoDig RT window | This is the half-window on either side of a target RT. Aurelius reads the saved RT tolerance for RT scheduling, or estimates it as the bin width × the active number of bins monitored per side for elution-order scheduling, including priming settings. GoDig can recalibrate elution order during acquisition. The window is editable and defaults to **±0.5 min** when settings are unavailable. |
| Candidate gradients | The comparison includes the source, **33%**, **67%**, and **full** adjustments. The percentages describe how far the candidate moves from the source toward the optimized ramp. Candidates keep the analytical duration and endpoint %B, within the slope limits. If the source ranks first, Aurelius recommends keeping it. |
| %B waypoint precision | GoDig and imported EASY-nLC methods use whole-number %B by default. The app projects RTs and ranks candidates on the same integer waypoints that it exports. Choose **Decimals** under **Advanced settings** for an LC that supports fractional %B. If whole-number waypoints cannot satisfy the slope limits, adjust the waypoint spacing or the limits. |
| Target overlap | The default ranking minimizes the maximum number of simultaneous target windows. At the same peak, it favors less cumulative overlap across target pairs. Optional `priority` or `weight` columns affect how the optimizer allocates gradient time. Each target counts equally in the overlap comparison. |
| Excess scan workload | When the log has usable scan timing, choose **Excess scan workload** under **Rank candidates by**. It compares projected work above the source's 90th-percentile workload in occupied 15-second bins. It shifts work linked to targets with estimated RT changes and reports how much of the observed workload it could shift. |

Use **Observed GoDig replay** to see which targets reached each logged stage, from in-window MS1 through acquired quant MS3. **Download replay CSV** includes per-target scan counts and timing. A supplied XIC apex lets Aurelius report the timing of the first quant scan relative to that apex.

Use observed RTs from a matching run or an aligned scout. GoDig library elution-order bins and fractionated library RTs need calibration to the source run before they can be used for a comparison. The projected RTs and workload are estimates for choosing a candidate to test.

## Generate a GoDig report from the command line

Use Node.js 22 or newer and PowerShell 7 to generate the report. For direct Thermo RAW import, install the .NET 8 Thermo RawFileReader assemblies using the [RAW import steps](#enable-thermo-raw-import). Start in the Aurelius folder and run

```powershell
node tools/report-godig.js --raw "C:\data\run.raw" --output-dir "output\my-run"
```

Aurelius finds the matching `.gdvxml` or `.gdxml` beside the RAW. Use `--log` if the log has a different name or is stored elsewhere. If you already have the LC gradient, you can generate a report from the log and a waypoint table or EASY-nLC method summary.

```powershell
node tools/report-godig.js --log "C:\data\run.gdvxml" --gradient "C:\data\gradient.csv" --output-dir "output\my-run"
```

The default output directory is `output/godig`. Each run writes two files.

| File | What it contains |
| --- | --- |
| `godig_report.html` | A self-contained report with the same gradient, target overlap, and scan workload charts as the browser app, along with the candidate comparison and GoDig replay. Open or share the HTML file directly. The reader needs only a browser. |
| `godig_gradient.csv` | The selected analytical ramp in LC method minutes and %B, with the corresponding MS time. If Aurelius recommends keeping the source gradient, the CSV contains the source analytical ramp. Use the original wash and re-equilibration when programming the method. |

The command uses the browser defaults of a 5 min LC-to-MS lag, the RT half-window from the log when available, and whole-number %B. Use `--lag` or `--rt-window` to override timing, `--objective workload` to rank by excess scan workload, or `--scout` to add aligned scout RTs. Run `node tools/report-godig.js --help` for the full list of options.

## DDA/TMT and DIA

Select **DDA/TMT** or **DIA**, then load a CSV/TSV of peptides or precursors with observed RTs. Add the source LC waypoints or enter the linear ramp endpoints. **Run analysis** compares observed and projected elution density. DIA also suggests variable m/z windows when the table includes precursor m/z.

For batch DDA/TMT optimization, the CLI accepts peptide tables and precomputed MS1 feature tables and writes gradient CSVs and reports. [DDA/TMT browser and CLI workflow](docs/dda-workflow.md).

## Tests

From the Aurelius folder, run `node tests/gradient-engine.test.js` or `npm test`.

## References

- Moruz L, Pichler P, Stranzl T, Mechtler K, Käll L. Optimized nonlinear gradients for reversed-phase liquid chromatography in shotgun proteomics. *Analytical Chemistry*, 2013. [DOI](https://doi.org/10.1021/ac401145q).
- [NonlinearGradientsUI](https://github.com/statisticalbiotechnology/NonlinearGradientsUI).
