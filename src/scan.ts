/** The page's own scripts and styles, as paths on the site. */
export function filesIn(html: string, page: string): string[] {
  const dir = page.slice(0, page.lastIndexOf('/') + 1);
  const out: string[] = [];
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["']/g)) {
    const ref = m[1].split(/[?#]/)[0];
    if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(ref) || !/\.(js|mjs|css)$/.test(ref)) continue;
    out.push(ref.startsWith('/') ? ref.slice(1) : dir + ref.replace(/^\.\//, ''));
  }
  return [...new Set(out)];
}
/** Google splits each font by alphabet; the games only use the basic Latin part. */
export function fontsIn(css: string): string[] {
  const latin = [...css.matchAll(/\/\*\s*latin\s*\*\/\s*@font-face\s*\{[^}]*\}/g)].map((m) => m[0]);
  return [...new Set((latin.length ? latin : [css]).flatMap((b) => [...b.matchAll(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)].map((m) => m[1].replace('https://', '_ext/'))))];
}
