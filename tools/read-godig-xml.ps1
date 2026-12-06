#Requires -Version 7.0

param([Parameter(Mandatory)][string] $LogFile)

$ErrorActionPreference = "Stop"
$logPath = (Get-Item -LiteralPath $LogFile).FullName

# Project the log into the same element structure used by the browser parser.
# Skip scan payloads and method fields that the GoDig analysis does not use.
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Text.Json;
using System.Xml;

public static class AureliusGoDigXml
{
    private static readonly HashSet<string> Elements = new HashSet<string>(StringComparer.Ordinal)
    {
        "SchemaVersion", "Method", "MethodFile", "ScheduleEo", "ScheduleRt",
        "BinWidth", "ThisRunIsForEOPriming", "RunIndex", "Narrow1stPR",
        "PrimingRunEOBinTolerance", "CalBinWidth", "RTWindowHalfWidth",
        "Targets", "SimpleTarget", "Sequence", "Z", "GeneSymbol", "MZ",
        "SerialScanNumToScanInfo", "SerializableKVP", "Value", "ScanNumber", "RT",
        "TargetsInRTRange", "TargetsMonitoredByMasterMS1", "PrecursorsTargeted",
        "TargetsTriggeredByMasterMonitor", "TargetAtIndex", "CosineMatchList",
        "IDMS2MatchAttempt", "CosineMatch"
    };

    public static void Write(string filename)
    {
        using var reader = XmlReader.Create(filename, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null
        });
        var document = new XmlDocument { XmlResolver = null };
        document.Load(reader);
        using var writer = new Utf8JsonWriter(Console.OpenStandardOutput());
        WriteElement(document.DocumentElement, writer);
    }

    private static void WriteElement(XmlElement element, Utf8JsonWriter writer)
    {
        writer.WriteStartObject();
        writer.WriteString("localName", element.LocalName);
        var type = element.GetAttribute("type", "http://www.w3.org/2001/XMLSchema-instance");
        if (type.Length > 0)
            writer.WriteString("xsiType", type);

        if (element.SelectSingleNode("./*") == null)
        {
            writer.WriteString("textContent", element.InnerText);
        }
        else
        {
            writer.WriteStartArray("children");
            foreach (XmlNode node in element.ChildNodes)
                if (node is XmlElement child && Elements.Contains(child.LocalName))
                    WriteElement(child, writer);
            writer.WriteEndArray();
        }
        writer.WriteEndObject();
    }
}
"@

[AureliusGoDigXml]::Write($logPath)
