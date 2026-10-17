/**
 * printStrip.ts — browser-native print via a hidden iframe.
 *
 * Features:
 * - @page size comes from the template's configured paper dimensions (inches),
 *   not hardcoded. Change PRINT in brand.ts to affect all templates.
 * - Prints 1–4 copies sequentially (each copy is a separate iframe + print call).
 * - Double-tap guard: the returned promise rejects if called while already printing.
 * - Calls onStateChange('printing') / onStateChange('idle') so the UI can update.
 * - Each iframe is removed after the print dialog closes (3 s delay).
 * - Waits for the image to load inside the iframe before calling print().
 */

import type { TemplateDef } from '../config/templates'
import { getPrintSizeIn } from '../config/templates'

let isPrinting = false

export interface PrintOptions {
  copies?: number  // 1–4, default 1
  onStateChange?: (state: 'printing' | 'idle') => void
}

/**
 * Print a strip image.
 * @param dataUrl — full-resolution PNG data URL (from composeStrip with scale=1)
 * @param template — used to derive paper size
 * @param opts — optional copies count (1-4) and state change callback
 * @returns Promise that resolves when all copies have been sent, rejects if already printing
 */
export async function printStrip(
  dataUrl: string,
  template: TemplateDef,
  opts: PrintOptions = {}
): Promise<void> {
  if (isPrinting) {
    return Promise.reject(new Error('Already printing — please wait.'))
  }

  const copies = Math.max(1, Math.min(4, opts.copies ?? 1))
  const { onStateChange } = opts
  const { wIn, hIn } = getPrintSizeIn(template)

  isPrinting = true
  onStateChange?.('printing')

  try {
    for (let copy = 0; copy < copies; copy++) {
      await printOneCopy(dataUrl, wIn, hIn)
      // Small gap between copies so the OS print queue can breathe
      if (copy < copies - 1) await sleep(600)
    }
  } finally {
    isPrinting = false
    onStateChange?.('idle')
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

function printOneCopy(dataUrl: string, wIn: number, hIn: number): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe')
    iframe.setAttribute('aria-hidden', 'true')
    iframe.style.cssText =
      'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;border:none;opacity:0;pointer-events:none;'
    document.body.appendChild(iframe)

    const doc = iframe.contentDocument ?? iframe.contentWindow?.document
    if (!doc) {
      document.body.removeChild(iframe)
      resolve()
      return
    }

    // Use CSS inches directly — no dpi arithmetic needed in the @page rule
    doc.open()
    doc.write(`<!doctype html>
<html>
<head>
<meta charset="UTF-8">
<style>
  @page {
    margin: 0;
    size: ${wIn}in ${hIn}in;
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${wIn}in;
    height: ${hIn}in;
    overflow: hidden;
  }
  img {
    display: block;
    width: ${wIn}in;
    height: ${hIn}in;
    object-fit: fill;
  }
</style>
</head>
<body><img src="${dataUrl}" /></body>
</html>`)
    doc.close()

    const win = iframe.contentWindow!
    const img = doc.querySelector('img')!

    function doPrint() {
      try {
        win.focus()
        win.print()
      } finally {
        // Remove after 4 s — gives print dialog time to open
        setTimeout(() => {
          try { document.body.removeChild(iframe) } catch { /* already gone */ }
          resolve()
        }, 4000)
      }
    }

    if (img.complete) {
      doPrint()
    } else {
      img.onload = doPrint
      // If the data-URL fails somehow, print anyway so the dialog still opens
      img.onerror = doPrint
    }
  })
}
