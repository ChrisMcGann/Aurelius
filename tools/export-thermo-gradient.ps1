#Requires -Version 7.0

[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $RawFile,

    [Parameter(Mandatory)]
    [string] $RawFileReaderPath
)

$ErrorActionPreference = "Stop"

$rawItem = Get-Item -LiteralPath $RawFile
if ($rawItem.PSIsContainer -or $rawItem.Extension -ne ".raw") {
    throw "Choose a Thermo .raw file."
}

$sdkDirectory = Get-Item -LiteralPath $RawFileReaderPath
$sdkAssembly = Join-Path $sdkDirectory.FullName "ThermoFisher.CommonCore.RawFileReader.dll"
if (!(Test-Path -LiteralPath $sdkAssembly -PathType Leaf)) {
    throw "Choose the Thermo RawFileReader .NET assemblies directory."
}

foreach ($assembly in Get-ChildItem -LiteralPath $sdkDirectory.FullName -Filter "*.dll" -File) {
    [void] [System.Runtime.Loader.AssemblyLoadContext]::Default.LoadFromAssemblyPath($assembly.FullName)
}

$reader = [ThermoFisher.CommonCore.RawFileReader.RawFileReaderAdapter]::FileFactory($rawItem.FullName)
try {
    $reader.SelectInstrument([ThermoFisher.CommonCore.Data.Business.Device]::MS, 1)
    $summaries = @(
        for ($index = 0; $index -lt $reader.InstrumentMethodsCount; $index++) {
            $method = $reader.GetInstrumentMethod($index)
            if ($method -match '(?m)^[ \t]*Gradient:[ \t]*\r?\n[ \t]*Time \[mm:ss\][^\r\n]*Mixture \[%B\]') {
                $method
            }
        }
    )
    if ($summaries.Count -ne 1) {
        throw "Expected one embedded EASY-nLC gradient summary. Found $($summaries.Count)."
    }

    $summaries[0]
} finally {
    $reader.Dispose()
}
