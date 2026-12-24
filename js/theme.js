/*!
 * Mis sitios — applies the saved theme before the page is drawn, so it does not flash.
 * In its own file (not inline) so the Content Security Policy can forbid inline scripts.
 * Copyright (c) 2026 Victoria Carbonell Sánchez.
 * Licensed under the PolyForm Strict License 1.0.0. See LICENSE.
 */
try {
  const theme = JSON.parse(localStorage.getItem('mis-sitios-ui-v1') || '{}').theme;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch {
  // Unreadable settings: keep the theme that follows the device.
}
