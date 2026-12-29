export function esc(value) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function plural(n, one, many = one + 's') {
  return n + ' ' + (n > 1 ? many : one);
}

export function when(model) {
  return new Date(model.created).toLocaleString('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function estimate(s, font) {
  let width = 0;
  for (const c of s) {
    if ("ljiItf.:| -_()/,[]'".includes(c)) width += 0.36;
    else if ('MWQO%mw@'.includes(c)) width += 0.88;
    else if (/[A-Z]/.test(c)) width += 0.72;
    else width += c.charCodeAt(0) > 0x2fff ? 1 : 0.60;
  }
  return width * font;
}

export function compact(value, max, font) {
  if (estimate(value, font) < max) return value;
  const chars = Array.from(value);
  let lo = 0, hi = chars.length;
  const fit = count => chars.slice(0, Math.ceil(count * 0.6)).join('') + '…' + chars.slice(chars.length - Math.floor(count * 0.4)).join('');
  while (lo < hi) {
    const m = Math.ceil((lo + hi) / 2);
    if (estimate(fit(m), font) <= max) lo = m;
    else hi = m - 1;
  }
  return fit(lo);
}

export function cornerPath(points) {
  let path = 'M' + points[0].join(' ');
  const towards = (a, b, d) => [a[0] + Math.sign(b[0] - a[0]) * d, a[1] + Math.sign(b[1] - a[1]) * d].join(' ');
  const length = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const d = Math.min(8, length(a, b) / 2, length(b, c) / 2);
    path += ' L' + towards(b, a, d) + ' Q' + b.join(' ') + ' ' + towards(b, c, d);
  }
  return path + ' L' + points.at(-1).join(' ');
}
