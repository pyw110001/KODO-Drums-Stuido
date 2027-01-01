// The LAN preview mounts one session under /s/<key>. Only resolve at the
// point of use: saved scores, draft URLs and render jobs must remain portable.
const mount = typeof document === 'undefined' ? '' : document.documentElement?.dataset?.studioMount ?? '';
export const isLanStudio = Boolean(mount);

export function studioUrl(url: string): string {
  return mount && /^\/(?:api|models|previews|sprites)\//.test(url) ? mount + url : url;
}
