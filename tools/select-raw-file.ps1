#Requires -Version 7.0

$ErrorActionPreference = "Stop"
if (![Environment]::UserInteractive) {
    throw "Launch Aurelius from the Windows desktop to open the RAW picker."
}
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Windows.Forms

$dialog = [System.Windows.Forms.OpenFileDialog]::new()
$dialog.Title = "Open a Thermo RAW file in Aurelius"
$dialog.Filter = "Thermo RAW files (*.raw)|*.raw"
$dialog.Multiselect = $false
$dialog.CheckFileExists = $true
$owner = [System.Windows.Forms.Form]::new()
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.TopMost = $true

try {
    $owner.Show()
    if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
        $dialog.FileName
    }
} finally {
    $dialog.Dispose()
    $owner.Dispose()
}
