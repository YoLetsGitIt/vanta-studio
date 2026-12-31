// Studio's staff pages (sign-in and the dashboard) must never show inside another site's
// frame, where a hidden frame could trick a signed-in studio into clicking something.
// GitHub Pages can't send a frame-blocking header, so these pages hide themselves when
// another site frames them. Client pages (booking forms, consent, walk-in) stay
// embeddable, and Studio can still frame its own pages.

// Staff pages: the sign-in page at /, /signin, /signup, /reset-password, /view (the
// founder's view-as pass), /dashboard and the internal design pages.
export const STAFF_PATH = '^/(?:$|index\\.html$|(?:dashboard|signin|signup|reset-password|view|design|design-system)(?:/|\\.html$|$))';

const HIDE_CSS = 'html[data-framed] body{display:none!important}';

// Runs in <head> before the page is drawn.
export function getFrameGuardScript() {
  return `(function () {
  try {
    if (window.top === window.self) return;
    try { if (window.top.location.origin === location.origin) return; } catch (e) {}
    if (!new RegExp(${JSON.stringify(STAFF_PATH)}).test(location.pathname)) return;
    document.documentElement.setAttribute('data-framed', '');
    var s = document.createElement('style');
    s.textContent = ${JSON.stringify(HIDE_CSS)};
    document.head.appendChild(s);
  } catch (e) {}
})();`;
}

export function framedByAnotherSite(win = typeof window === 'undefined' ? null : window) {
  if (!win || win.top === win.self) return false;
  try {
    return win.top.location.origin !== win.location.origin;
  } catch {
    return true;
  }
}

// For staff pages reached without a full page load (a client page in a frame that links
// on to the dashboard): hides the page the same way the head script does.
export function guardStaffPage() {
  if (!framedByAnotherSite()) return;
  const root = document.documentElement;
  root.setAttribute('data-framed', '');
  if (!document.getElementById('vanta-frame-guard')) {
    const style = document.createElement('style');
    style.id = 'vanta-frame-guard';
    style.textContent = HIDE_CSS;
    document.head.appendChild(style);
  }
}
