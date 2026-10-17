/**
 * exportPdf.ts — PDF and PNG download utilities.
 *
 * PDF page size is derived from the template's configured print size (inches),
 * not from canvas pixel dimensions. This ensures the PDF matches whatever
 * paper size is configured in brand.ts / templates.ts.
 */
import { jsPDF } from 'jspdf'
import type { TemplateDef } from '../config/templates'
import { getPrintSizeIn } from '../config/templates'

/**
 * Download the final strip as a PDF sized to the template's paper dimensions.
 * The image fills the page with no margins.
 */
export function downloadStripAsPdf(
  dataUrl: string,
  template: TemplateDef,
  filename: string
) {
  const { wIn, hIn } = getPrintSizeIn(template)
  const widthPt = wIn * 72
  const heightPt = hIn * 72
  const orientation = widthPt > heightPt ? 'landscape' : 'portrait'
  const pdf = new jsPDF({ orientation, unit: 'pt', format: [widthPt, heightPt] })
  pdf.addImage(dataUrl, 'PNG', 0, 0, widthPt, heightPt, undefined, 'FAST')
  pdf.save(filename)
}

export function downloadStripAsPng(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}
