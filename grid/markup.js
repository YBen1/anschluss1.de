export const escapeHTML = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export function verifiedLink(url) {
  if (typeof url !== 'string' || /[{}\\\s\x00-\x1f\x7f]|%7[bd]|%(?![0-9a-f]{2})/i.test(url)) return null;
  try {
    const u = new URL(url);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port && u.hostname.includes('.'))
      return u.href;
  } catch {}
  return null;
}
export function external(url, label) {
  const href = verifiedLink(url);
  if (!href) return escapeHTML(label);
  return (
    '<a href="' +
    escapeHTML(href) +
    '" target="_blank" rel="noopener noreferrer">' +
    escapeHTML(label) +
    ' <span aria-hidden="true">↗</span></a>'
  );
}
