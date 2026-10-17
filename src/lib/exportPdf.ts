import { jsPDF } from 'jspdf'

export function downloadStripAsPdf(dataUrl: string, widthPx: number, heightPx: number, filename: string) {
  // 300 DPI basis: convert px -> inches -> pt (72pt/in)
  const dpi = 300
  const widthIn = widthPx / dpi
  const heightIn = heightPx / dpi
  const widthPt = widthIn * 72
  const heightPt = heightIn * 72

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
