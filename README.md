# Garba Raas Photobooth — Operator Guide

Live Garba-event photo booth kiosk. Guests choose a template, take photos with a 3-2-1 countdown, edit filters/caption, then print or save. Static build deployed on Vercel; no backend, no payments, no QR codes.

---

## Dev Run

```bash
cd garba-raas-booth
npm install
npm run dev          # opens http://localhost:5173
```

---

## Connect the Phone as the Main Camera (Iriun Webcam over USB)

The **main camera** is an Android phone running Iriun Webcam — it appears in Chrome as a normal webcam named **"Iriun Webcam"**.

### On the phone

1. Install [Iriun Webcam](https://iriun.com/) from the Play Store.
2. In Android Settings → **Developer Options** → enable **USB Debugging**.
3. Connect the phone to the laptop with a USB cable.
4. When prompted for USB connection type, choose **File Transfer (MTP)**.
5. Open the Iriun app on the phone. It should say *"USB connected"*.
6. Set screen timeout to **Never** or use a stand to keep the screen awake.
7. Mount the phone in **landscape** orientation on a stand facing the guests for the widest field of view.

### On the laptop

1. Install the [Iriun PC client](https://iriun.com/) (Windows app). You only need to install it once — it auto-starts when the phone connects.
2. Open Chrome. When the photobooth requests camera access, select **Iriun Webcam** from the browser's camera permission dialog.
3. The app auto-selects Iriun if it sees the label. If not, use the camera picker dropdown in the capture screen.
4. The **built-in webcam** is available as an automatic fallback if Iriun is disconnected.

---

## Production Run

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Then open Chrome in **kiosk + silent printing** mode:

```
chrome.exe --kiosk-printing --app=http://localhost:4173
```

> Add `--kiosk` if you want full-screen with no browser chrome. Press **Alt+F4** to exit.

---

## Vercel Deploy

| Setting | Value |
|---|---|
| Framework | **Vite** |
| Build command | `npm run build` |
| Output directory | `dist` |
| Root directory | `garba-raas-booth` |

No `vercel.json` is needed — it is a single-page app with no router (all navigation is in-app state).

---

## Printer Setup (Windows Silent Printing)

| Setting | Value |
|---|---|
| Default printer | Your USB photo printer |
| Paper size | Must match `PRINT` in `src/config/brand.ts` (default: **4 × 6 inches**) |
| Margins | **None** |
| Scale | **100 %** (do not fit to page) |
| Color | Color |

Set the printer as the Windows default printer **before** launching Chrome.

---

## One-Time: Choose Save Folder

After the first launch, tap the **"Choose save folder"** button in the top-right corner of the **Landing** screen. Chrome will ask you to pick a folder; select (or create) a folder like `Garba Photos`. PDFs will auto-save there for every session.

- The button shows **"Re-allow save folder"** if Chrome needs you to re-grant permission (this happens once per browser session after restart). Tap it to re-grant without picking a new folder.
- If no folder is chosen, PDFs fall back to the browser's **Downloads** folder.

---

## Where PDFs Are Saved

| Scenario | Location |
|---|---|
| Folder chosen + permission granted | The chosen folder |
| Folder not chosen, or permission expired | `Downloads` (browser default) |
| Write failed (rare) | Guest sees "Save failed — tap Download PDF" |

---

## Changing the Paper Size

1. **Global default** — edit `PRINT` in [`src/config/brand.ts`](src/config/brand.ts):
   ```ts
   export const PRINT = {
     paperWidthIn: 4,   // inches
     paperHeightIn: 6,  // inches
   }
   ```
2. **Per-template override** — add `printWidthIn` / `printHeightIn` to any entry in [`src/config/templates.ts`](src/config/templates.ts). The *Dual Strip* template is already set to `6 × 4` (landscape).
3. Rebuild (`npm run build`) after any change.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| **Camera not listed** | Allow camera in Chrome → Settings → Privacy → Camera; reload |
| **Iriun shows black preview** | Check the USB cable; open the Iriun app on the phone; allow camera access when Chrome prompts |
| **Image arrives rotated** | Use the **Rotate** button in the capture screen; it cycles 0 / 90 / 180 / 270° and is saved per camera |
| **Print dialog still appears** | Make sure Chrome was launched with `--kiosk-printing` |
| **Strip is cut off at the edges** | Set printer Margins = None and Scale = 100 % in the print dialog |
| **Camera freezes / goes black** | Use the camera picker to switch away and back; hot-plug is detected automatically |
| **Session stuck** | Idle watchdog resets after 60–90 s of inactivity; tap the screen to dismiss the "Still there?" warning |
| **Wrong camera selected** | Tap the camera-picker dropdown in the capture screen; Iriun is auto-selected if detected |
| **Preview failed in Editor** | Photos are data URLs and never expire; tap Retake if this appears |

---

## Session Counter

A tiny `#N` in the top-right corner of the landing screen tracks total sessions (persisted in localStorage). Reset it by clearing site data in Chrome's Dev Tools → Application → Storage if needed.
