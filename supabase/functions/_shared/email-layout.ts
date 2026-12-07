// One look for every email Hiba sends (HPD-207, owner, 7 Dec 2026): a green band with the white Hiba
// logo, a white card on a soft green background, and a footer with the green logo.
// Table layout and inline styles only, because email programs ignore most CSS.
// The logos are served by the web app (public/email/).

export const DEFAULT_APP_URL = 'https://hiba-neon.vercel.app'

export const escapeEmail = (v: string) =>
  v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

/** A green button. `href` and `label` are escaped here. */
export const emailButton = (href: string, label: string) =>
  `<a href="${escapeEmail(href)}" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:12px 22px;border-radius:10px">${escapeEmail(label)}</a>`

/**
 * The full email page. `content` is trusted HTML built by the caller (escape any data first).
 * `ignoreLine` is the closing "if you did not ask for this" sentence.
 */
export function brandedEmail({ appUrl = DEFAULT_APP_URL, heading, content, ignoreLine }: {
  appUrl?: string
  heading: string
  content: string
  ignoreLine?: string
}) {
  const base = appUrl.replace(/\/+$/, '')
  const font = 'font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif'
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeEmail(heading)}</title></head>
<body style="margin:0;padding:0;background:#eef7f1">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef7f1;padding:28px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;${font}">
<tr><td align="center" style="background:#15803d;padding:22px">
<img src="${base}/email/hiba-logo-white.png" width="96" height="31" alt="Hiba" style="display:block;border:0;color:#ffffff;font-size:22px;font-weight:700">
</td></tr>
<tr><td style="padding:28px 28px 8px;color:#0f172a;font-size:16px;line-height:1.55">
<h1 style="margin:0 0 12px;font-size:21px;line-height:1.3;color:#0f172a">${escapeEmail(heading)}</h1>
${content}
${ignoreLine ? `<p style="margin:18px 0 0;color:#475569;font-size:14px">${escapeEmail(ignoreLine)}</p>` : ''}
</td></tr>
<tr><td style="padding:18px 28px 24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e2e8f0"><tr><td style="padding-top:16px;color:#64748b;font-size:12px;${font}">
<img src="${base}/email/hiba-logo-green.png" width="56" height="18" alt="Hiba" style="display:block;border:0;margin-bottom:6px;color:#15803d;font-weight:700">
Hiba. Your Professional Brand Manager.
</td></tr></table>
</td></tr>
</table>
</td></tr>
</table>
</body></html>`
}
