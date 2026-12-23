// Small helpers for answers. Nothing here may be cached: every answer depends on who is asking.

const COMMON = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...COMMON, ...headers } });

export const empty = () => new Response(null, { status: 204, headers: COMMON });

export const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, ...COMMON } });

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** A plain page for the few addresses a person opens directly. */
export const page = (status: number, title: string, text: string, link?: { href: string; label: string }) =>
  new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>` +
    `<body style="font:18px system-ui;padding:24px"><h1 style="font-size:22px">${esc(title)}</h1><p>${esc(text)}</p>` +
    (link ? `<p><a href="${esc(link.href)}">${esc(link.label)}</a></p>` : '') + '</body></html>',
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'", ...COMMON } });

/** The body as text, or null when it is longer than allowed. Stops reading there, whatever length was announced. */
export async function readText(req: Request, maxBytes: number): Promise<string | null> {
  if (Number(req.headers.get('Content-Length') ?? 0) > maxBytes) return null;
  if (!req.body) return '';
  const reader = req.body.getReader(), decoder = new TextDecoder();
  let text = '', bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBytes) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

/** Reads a small JSON object from the body, or null. */
export async function readObject(req: Request, maxBytes = 4096): Promise<Record<string, unknown> | null> {
  const text = await readText(req, maxBytes);
  if (text === null) return null;
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

export function cookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get('Cookie') ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/**
 * The __Host- name makes the browser refuse the cookie unless it is Secure, for this host only and
 * for every path, so no other versluys.us site can set or read it.
 */
export const setCookie = (name: string, value: string, maxAgeS: number) =>
  `${name}=${value}; Path=/; Max-Age=${maxAgeS}; HttpOnly; Secure; SameSite=Lax`;

export const toB64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64url = (s: string) => {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b + '='.repeat((4 - (b.length % 4)) % 4)), c => c.charCodeAt(0));
};
/** 256 random bits as text. */
export const randomToken = () => toB64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (s: string) => toB64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
