import { orderUpdateEmail } from './orderEmail.ts';
/** Provider configuration is server-owned; an unavailable provider never falls back. */
export function emailProvider() {
  const provider = Deno.env.get('EMAIL_PROVIDER') || 'resend';
  const from = Deno.env.get('EMAIL_FROM');
  const named = from?.match(/^([^<>\r\n]+)\s*<([^<>\r\n]+)>$/);
  const senderEmail = (named?.[2] || from || '').trim();
  const senderName = named?.[1].trim() || 'TailorMade';
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(senderEmail))
    throw new Error('Verified email sender is not configured');
  const template = orderUpdateEmail();
  if (provider === 'mailjet') {
    const key = Deno.env.get('MAILJET_API_KEY'),
      secret = Deno.env.get('MAILJET_SECRET_KEY');
    if (!key || !secret) throw new Error('Mailjet credentials are not configured');
    return async (job: { id: string; email: string }) => {
      const identity = `tailormade-${job.id}`;
      if (identity.length > 64) throw new Error('Invalid email identity');
      const response = await fetch('https://api.mailjet.com/v3.1/send', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${btoa(`${key}:${secret}`)}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          Messages: [
            {
              From: { Email: senderEmail, Name: senderName },
              To: [{ Email: job.email }],
              Subject: template.subject,
              TextPart: template.text,
              HTMLPart: template.html,
              CustomID: identity,
              CustomCampaign: identity,
              DeduplicateCampaign: true,
              TrackOpens: 'disabled',
              TrackClicks: 'disabled',
            },
          ],
        }),
        signal: AbortSignal.timeout(15000),
        redirect: 'error',
      });
      const result = await response.json();
      const message = result.Messages?.[0];
      if (
        !response.ok ||
        result.Messages?.length !== 1 ||
        message?.Status !== 'success' ||
        !message.To?.some(
          (recipient: { Email?: string; MessageID?: number; MessageUUID?: string }) =>
            recipient.Email === job.email && (recipient.MessageID || recipient.MessageUUID),
        )
      )
        throw new Error('Mailjet delivery was not accepted');
    };
  }
  if (provider !== 'resend') throw new Error('Unsupported email provider');
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw new Error('Resend credentials are not configured');
  return async (job: { id: string; email: string }) => {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `tailormade-${job.id}`,
      },
      body: JSON.stringify({ from, to: [job.email], ...template }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Email delivery was not accepted');
  };
}
