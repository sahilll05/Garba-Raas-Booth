/**
 * exportPdf.ts — PDF build and download utilities.
 *
 * PDF page size is derived from the template's configured print size (inches).
 * The image fills the page with no margins.
 *
 * buildPdfBlob()       — returns a Blob (for auto-save or sharing)
 * downloadStripAsPdf() — convenience wrapper: build + anchor-download
 * downloadStripAsPng() — PNG anchor-download
 */
import { jsPDF } from 'jspdf'
import type { TemplateDef } from '../config/templates'
import { getPrintSizeIn } from '../config/templates'

/** Build a jsPDF instance for the strip. The caller saves or downloads it. */
export function buildPdf(dataUrl: string, template: TemplateDef): jsPDF {
  const { wIn, hIn } = getPrintSizeIn(template)
  const widthPt = wIn * 72
  const heightPt = hIn * 72
  const orientation = widthPt > heightPt ? 'landscape' : 'portrait'
  const pdf = new jsPDF({ orientation, unit: 'pt', format: [widthPt, heightPt] })
  // dataUrl is a PNG from composeStrip(scale=1)
  pdf.addImage(dataUrl, 'PNG', 0, 0, widthPt, heightPt, undefined, 'FAST')
  return pdf
}

/** Return the PDF as a Blob (no download, for File System Access API). */
export function buildPdfBlob(dataUrl: string, template: TemplateDef): Blob {
  return buildPdf(dataUrl, template).output('blob') as Blob
}

/** Download the final strip as a PDF sized to the template's paper dimensions. */
export function downloadStripAsPdf(
  dataUrl: string,
  template: TemplateDef,
  filename: string
) {
  buildPdf(dataUrl, template).save(filename)
}

export function downloadStripAsPng(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
