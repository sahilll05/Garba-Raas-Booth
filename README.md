# Garba Raas Photobooth — Operator Guide

Live Garba-event photo booth kiosk. Guests choose a template, take photos with a 3-2-1 countdown, edit filters/caption, then print or save.

---

## Install & Dev Run

```bash
cd garba-raas-booth
npm install
npm run dev          # opens http://localhost:5173
```

---

## Connect the Phone as the Main Camera (Iriun Webcam over USB)

The **main camera** is an Android phone running Iriun Webcam — it appears in Chrome as a normal webcam named **"Iriun Webcam"**.

1. **On the phone:**
   - Install [Iriun Webcam](https://iriun.com/) from the Play Store.
   - In Android Settings → Developer Options → enable USB Debugging.
   - Connect the phone to the laptop with a USB cable.
   - When prompted for USB connection type, choose **File Transfer (MTP)**.
   - Open the Iriun app on the phone. It should say *"USB connected"*.
   - Keep the screen on (set screen timeout to Never or use a stand).
   - Use **landscape** orientation for the widest field of view; mount it on a small stand facing the guests.

2. **On the laptop:**
   - Install [Iriun PC client](https://iriun.com/) (the Windows app). You only need to install it — the app launches automatically when the phone connects.
   - Open Chrome. When the photobooth requests camera access, select **Iriun Webcam** from the browser's camera permission dialog.
   - The app auto-selects Iriun if it sees the label. If not, use the camera picker dropdown in the capture screen.

3. **Built-in webcam** is available as an automatic fallback if Iriun is disconnected.

---

## Run in Production (Kiosk Mode)

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

Then open Chrome in **kiosk + silent printing** mode:

```
chrome.exe --kiosk-printing --app=http://localhost:4173
```

> Add `--kiosk` if you want full-screen with no browser chrome. Press **Alt+F4** to exit.

### Printer Setup

| Setting | Value |
|---|---|
| Default printer | Your USB photo printer |
| Paper size | Must match `PRINT` in `config/brand.ts` (default: **4 × 6 inches**) |
| Margins | **None** |
| Scale | **100 %** (do not fit to page) |
| Color | Color |

Set the printer as the Windows default printer **before** launching Chrome.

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
| **Camera not listed** | Allow camera in Chrome ▸ Settings ▸ Privacy ▸ Camera; reload |
| **Iriun shows black preview** | Ensure the Iriun PC app is installed and running; check USB is in MTP mode; re-plug the cable |
| **Print dialog still appears** | Make sure Chrome was launched with `--kiosk-printing` |
| **Strip is cut off at the edges** | In the print dialog: set Margins = None and Scale = 100% |
| **Camera freezes / goes black** | Use the camera picker to switch away and back; hot-plug is detected automatically |
| **Session stuck** | Idle watchdog resets after 60-90 s of inactivity; tap the screen to dismiss the "Still there?" warning |
| **Wrong camera selected** | Tap the camera-picker dropdown in the capture screen; preference is saved per session |

---

## Session Counter

A tiny `#N` counter in the top-right corner of the landing screen tracks total sessions (persisted in localStorage). Reset it by clearing site data in Chrome's Dev Tools if needed.
