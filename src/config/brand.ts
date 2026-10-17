// Central brand configuration — change the event name/colors here only.
export const BRAND = {
  name: 'Garba Raas',
  tagline: 'Spin. Smile. Snap.',
  studioLabel: 'Festival Photobooth',
  logoPath: '/logo.png',
  accent: '#f5a623',
  footerCaption: 'Garba Raas',
}

/**
 * Global print/paper size defaults.
 * All templates fall back to this unless they override printWidthIn/printHeightIn.
 * Change ONLY here to affect every template at once.
 * The orientation is derived automatically (landscape when width > height).
 */
export const PRINT = {
  paperWidthIn: 4,   // inches
  paperHeightIn: 6,  // inches
} as const
