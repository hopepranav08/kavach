# Opens the generated report in Microsoft Word, fills in the table of contents and the lists of
# figures and tables, saves it, and exports a PDF next to it.
#   powershell -ExecutionPolicy Bypass -File update_fields.ps1
param(
    [string]$Docx = (Join-Path $PSScriptRoot "Kavach_Seminar_Report.docx")
)
$ErrorActionPreference = "Stop"
$Docx = (Resolve-Path $Docx).Path
$Pdf = [System.IO.Path]::ChangeExtension($Docx, ".pdf")

$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open($Docx)
    $doc.Repaginate()
    foreach ($toc in $doc.TablesOfContents) { $null = $toc.Update() }
    $null = $doc.Fields.Update()
    $doc.Repaginate()
    foreach ($toc in $doc.TablesOfContents) { $null = $toc.UpdatePageNumbers() }
    # the certificate heading is shown in capitals; keep its contents entry in normal case like the others
    $doc.TablesOfContents.Item(1).Range.Font.AllCaps = 0
    $pages = $doc.ComputeStatistics(2)
    $doc.Save()
    Write-Output "pages: $pages"
    Write-Output "updated $Docx"
    $doc.ExportAsFixedFormat($Pdf, 17)  # 17 = wdExportFormatPDF
    Write-Output "exported $Pdf"
    try { $doc.Close([ref]0) } catch { }  # Word sometimes drops the COM connection after exporting
}
finally {
    try { $word.Quit([ref]0) } catch { }
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word)
}
