import { brandColors as c } from './designSystem.ts';

export const authEmailCopy = {
  confirmation: {
    subject: 'Confirm your TailorMade account',
    title: 'Your studio starts here.',
    text: 'Confirm your email to finish creating your TailorMade account.',
    action: 'Confirm email',
  },
  invite: {
    subject: 'Your TailorMade invitation',
    title: 'A place in the studio.',
    text: 'You have been invited to TailorMade. Accept your invitation to finish setting up your account.',
    action: 'Accept invitation',
  },
  recovery: {
    subject: 'Reset your TailorMade password',
    title: 'Let’s get you back in.',
    text: 'Use the secure link below to choose a new password for your TailorMade account.',
    action: 'Reset password',
  },
  magic_link: {
    subject: 'Sign in to TailorMade',
    title: 'Your studio is ready.',
    text: 'Use this secure, one-time link to sign in to TailorMade.',
    action: 'Sign in',
  },
  email_change: {
    subject: 'Confirm your TailorMade email change',
    title: 'A new address for your studio.',
    text: 'Confirm this email address change for your TailorMade account.',
    action: 'Confirm email change',
  },
  reauthentication: {
    subject: 'Verify your TailorMade identity',
    title: 'A quick security check.',
    text: 'Enter this code in TailorMade to continue the account action you requested.',
    action: '',
  },
} as const;
export type AuthEmailKind = keyof typeof authEmailCopy;
const escape = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const safety =
  'If you did not request this email, you can ignore it. Never share your sign-in link.';
const codeSafety = 'Never share this code. If you did not request it, ignore this email.';

/** Static, image-free email shell: shared colors, system font fallbacks and inline table layout. */
export function emailShell(
  title: string,
  text: string,
  content: string,
  footer: string,
  preheader = title,
) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>TailorMade</title></head>
<body style="margin:0;padding:0;background:${c.bg};color:${c.ink};font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escape(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.bg};"><tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="560"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border:1px solid ${c.line};border-radius:24px;background:${c.surface};">
<tr><td style="padding:28px 24px 24px;border-bottom:1px solid ${c.line};"><div aria-label="TailorMade" style="font-family:Georgia,'Times New Roman',serif;font-size:30px;font-weight:bold;letter-spacing:-1.5px;line-height:36px;color:${c.ink};">tailormade</div><p style="margin:8px 0 0;font-size:14px;line-height:20px;color:${c.accent};">Made for you.</p></td></tr>
<tr><td style="padding:28px 24px 32px;"><p style="margin:0 0 12px;font-size:11px;line-height:18px;font-weight:bold;letter-spacing:1.5px;color:${c.accent};">YOUR PERSONAL STUDIO</p><h1 style="margin:0 0 18px;font-family:Georgia,'Times New Roman',serif;font-size:30px;line-height:38px;font-weight:bold;letter-spacing:-0.5px;color:${c.ink};">${escape(title)}</h1><p style="margin:0 0 24px;font-size:16px;line-height:26px;color:${c.ink};">${escape(text)}</p>${content}</td></tr>
<tr><td style="padding:22px 24px;background:${c.soft};border-radius:0 0 24px 24px;"><p style="margin:0;font-size:13px;line-height:22px;color:${c.muted};">${escape(footer)}</p></td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="max-width:480px;margin:22px 0 0;font-size:12px;line-height:20px;color:${c.muted};">TailorMade &middot; Thoughtfully made, together.</p>
</td></tr></table></body></html>\n`;
}
export function authEmail(kind: AuthEmailKind) {
  const copy = authEmailCopy[kind],
    code = kind === 'reauthentication';
  const content = code
    ? `<p style="margin:0;padding:20px 12px;background:${c.soft};border-radius:16px;font-family:monospace;font-size:30px;font-weight:bold;line-height:42px;letter-spacing:4px;text-align:center;color:${c.ink};">{{ .Token }}</p>`
    : `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${c.accent}" height="48" style="border-radius:16px;text-align:center;"><a href="{{ .ConfirmationURL }}" style="display:inline-block;min-height:48px;padding:0 22px;color:${c.surface};font-size:16px;font-weight:bold;line-height:48px;text-align:center;text-decoration:none;border-radius:16px;">${escape(copy.action)}</a></td></tr></table>`;
  return {
    subject: copy.subject,
    html: emailShell(copy.title, copy.text, content, code ? codeSafety : safety, copy.subject),
    text: `${copy.title}\n\n${copy.text}\n\n${code ? '{{ .Token }}' : '{{ .ConfirmationURL }}'}\n\n${code ? codeSafety : safety}\n`,
  };
}
export function orderEmail() {
  const text =
    'There is an update to your TailorMade order. Open the TailorMade app to review its current status. If you need help, use your order conversation.';
  return {
    subject: 'Your TailorMade order has an update',
    text,
    html: emailShell(
      'Your outfit has an update.',
      'There is an update to your TailorMade order.',
      `<div style="padding:18px;background:${c.soft};border-radius:16px;font-size:16px;line-height:26px;color:${c.ink};">Open the TailorMade app to review its current status.</div>`,
      'If you need help, use your order conversation.',
      'Your order has an update. Open TailorMade to see the latest.',
    ),
  };
}
