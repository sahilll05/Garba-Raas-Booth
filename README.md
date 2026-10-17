# Garba Raas Photobooth

A browser-based photobooth app: live camera capture, countdown, template
selection, filters, and a downloadable photo strip (PNG + PDF). Built as an
original design for the Garba Raas event.

## Features implemented & tested

- Landing screen with start action
- Template gallery, 7 layouts, category filters (All / Classic / Retro / Modern / Custom)
  - 6 Photo Vertical Strip (6 shots)
  - Classic 3-Photo Strip (3 shots)
  - Film Frame 4-Strip (4 shots)
  - Polaroid Postcard (2 shots)
  - Dual Strip, 3 Shots (landscape, 6 total frames)
  - 4 Shots Grid
  - Studio Collage (3 shots, one large + two small)
- Real camera access via `getUserMedia`, live preview, 3-second countdown,
  actual frame capture (mirrored for a natural selfie view)
- Retake last shot during a session
- Camera permission-denied and no-camera states are handled with a message
  instead of a blank screen
- Camera track is stopped when leaving the camera screen
- Darkroom editor: 6 color-grade presets (Normal, B&W, Retro, Warm, Cool,
  Vintage) and an editable handwritten caption, with a live canvas preview
- Final strip composed with HTML Canvas at 300 DPI (1200x1800px portrait,
  1800x1200px for the landscape dual-strip layout)
- Garba Raas logo watermark placed small in the top-right corner of every
  generated strip (and the brand name in the footer caption)
- Download as PNG and download as PDF (sized to the template's true 4x6"
  at 300 DPI dimensions) both produce a real file, no placeholders
- "Done - Next Guest" resets the whole session for the next person
- No payment step and no QR code, downloads are free and local

## Not included on purpose

- Payment/checkout and physical printer integration: there is no payment
  screen and nothing pretends to print
- Email delivery of the strip: not requested; PDF/PNG download covers
  taking it home digitally. Easy to add later if wanted.

## Project structure

```
src/
  config/
    brand.ts        change the event name or colors here
    templates.ts     template definitions: shots, paper size, layout
  lib/
    compose.ts       canvas compositing and logo watermark placement
    exportPdf.ts      PNG and PDF export
  screens/
    Landing.tsx
    Templates.tsx
    TemplatePreview.tsx
    CameraCapture.tsx
    Editor.tsx
    Final.tsx
  App.tsx            screen routing and session state
  types.ts
public/
  logo.png           Garba Raas logo, used in the UI and burned into prints
```

To rename the event or swap the logo later, edit `src/config/brand.ts` and
replace `public/logo.png`, nothing else needs to change.

## Run it locally

Requires Node.js 18+.

```bash
npm install
npm run dev
```

Open the printed local URL, typically http://localhost:5173. Allow camera
access when prompted. For a touchscreen kiosk, open the same URL in kiosk or
full-screen mode on the kiosk machine.

## Build for production

```bash
npm run build
npm run preview
```

The production files land in `dist/`.

## Deploy to Vercel

Easiest path, from the project folder:

```bash
npm install -g vercel
vercel
vercel --prod
```

Vercel auto-detects this as a Vite project (build command `npm run build`,
output directory `dist`), no extra configuration needed. Alternatively, push
this folder to a GitHub repo and import it in the Vercel dashboard for
git-based deploys.

Camera access requires HTTPS in production, which Vercel provides by
default, so no extra setup is needed there.

## Notes on camera and filters

- Filters (B&W, Retro, Warm, Cool, Vintage) are applied with canvas filter
  compositing at export time, not just a CSS preview, so what shows in the
  editor is what ends up in the download.
- If a guest's browser blocks camera access entirely, the camera screen
  shows a clear message instead of a frozen or blank preview.
