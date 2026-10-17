/**
 * Browser-native print helper.
 * Renders the finalImage data-URL inside a hidden iframe sized exactly to the
 * template paper (using 96 dpi CSS px from the 300 dpi canvas dimensions),
 * then triggers window.print() on that iframe and removes it after printing.
 *
 * No external library needed. Works with any USB-attached photo printer that
 * the OS exposes as a standard print destination.
 */

export function printStrip(dataUrl: string, widthPx: number, heightPx: number): void {
  // Convert 300 dpi canvas px → CSS px (96 dpi)
  const cssW = Math.round((widthPx / 300) * 96)
  const cssH = Math.round((heightPx / 300) * 96)

  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:0;height:0;border:none;'
  document.body.appendChild(iframe)

  const doc = iframe.contentDocument || iframe.contentWindow?.document
  if (!doc) {
    document.body.removeChild(iframe)
    return
  }

  doc.open()
  doc.write(`<!doctype html>
<html>
<head>
<meta charset="UTF-8">
<style>
  @page { margin: 0; size: ${cssW}px ${cssH}px; }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: ${cssW}px; height: ${cssH}px; overflow: hidden; }
  img { display: block; width: ${cssW}px; height: ${cssH}px; object-fit: fill; }
</style>
</head>
<body><img src="${dataUrl}" /></body>
</html>`)
  doc.close()

  // Wait for image to paint inside the iframe before printing
  const win = iframe.contentWindow!
  const img = doc.querySelector('img')!

  function doPrint() {
    try {
      win.focus()
      win.print()
    } finally {
      // Clean up after a short delay to let the print dialog open
      setTimeout(() => {
        try {
          document.body.removeChild(iframe)
        } catch {
          // already removed
        }
      }, 3000)
    }
  }

  if (img.complete) {
    doPrint()
  } else {
    img.onload = doPrint
    img.onerror = doPrint // print even if load fails
  }
}
