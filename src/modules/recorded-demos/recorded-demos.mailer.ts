import nodemailer from 'nodemailer';

type RecordedDemoEmail = {
  recipient_email: string;
  recipient_name: string;
  recording_title: string;
  recording_url: string;
  course: string;
  personal_message: string;
};

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function isEmailDeliveryConfigured() {
  return Boolean(
    process.env.GMAIL_CLIENT_ID?.trim()
    && process.env.GMAIL_CLIENT_SECRET?.trim()
    && process.env.GMAIL_REFRESH_TOKEN?.trim()
    && process.env.GMAIL_SENDER?.trim()
  );
}

export class GmailDeliveryError extends Error {
  constructor(message: string, public uncertain = false) { super(message); }
}

export function recordedDemoEmail(demo: RecordedDemoEmail) {
  const subject = `Your ${demo.course} course demo recording`;
  const message = demo.personal_message.trim()
    || `Here is the recorded introduction to our ${demo.course} course:`;
  const text = [
    `Hi ${demo.recipient_name},`,
    '',
    message,
    demo.recording_url,
    '',
    'Please reply to this email if you have any questions.',
  ].join('\n');
  const html = [
    `<p>Hi ${escapeHtml(demo.recipient_name)},</p>`,
    `<p>${escapeHtml(message).replace(/\n/g, '<br>')}</p>`,
    `<p><a href="${escapeHtml(demo.recording_url)}">${escapeHtml(demo.recording_url)}</a></p>`,
    '<p>Please reply to this email if you have any questions.</p>',
  ].join('');
  return { subject, text, html };
}

export async function sendRecordedDemoEmail(demo: RecordedDemoEmail, request: typeof fetch = fetch) {
  return sendGmailEmail({ recipient_email: demo.recipient_email, ...recordedDemoEmail(demo) }, request);
}

export async function sendGmailEmail(message: { recipient_email: string; subject: string; text: string; html?: string }, request: typeof fetch = fetch) {
  if (!isEmailDeliveryConfigured()) {
    return { sent: false, reason: 'Gmail API is not configured. Add the Google OAuth credentials and sender address to the backend.' };
  }
  const sender = process.env.GMAIL_SENDER!.trim();
  if (![sender, message.recipient_email].every(value => /^[A-Z0-9.!#$%&'*+/=?^_{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+$/i.test(value))) {
    throw new GmailDeliveryError('Use valid Gmail sender and lead email addresses.');
  }
  let accessToken: string;
  try {
    const response = await request('https://oauth2.googleapis.com/token', {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: process.env.GMAIL_CLIENT_ID!.trim(), client_secret: process.env.GMAIL_CLIENT_SECRET!.trim(), refresh_token: process.env.GMAIL_REFRESH_TOKEN!.trim(), grant_type: 'refresh_token' }).toString(),
    });
    const token = await response.json();
    if (!response.ok || typeof token.access_token !== 'string' || !token.access_token) {
      throw new GmailDeliveryError('Gmail authorisation failed or expired. Check the Google OAuth settings and authorise the sender again.');
    }
    accessToken = token.access_token;
  } catch (error) {
    if (error instanceof GmailDeliveryError) throw error;
    throw new GmailDeliveryError('Unable to authorise Gmail in time. No email was sent. Check the backend connection and Google OAuth settings.');
  }

  // Nodemailer only builds MIME here. No SMTP connection is opened.
  const transporter = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const { subject, text, html } = message;
  const composed = await transporter.sendMail({
    from: { name: process.env.MAIL_FROM_NAME?.trim() || 'Vell Infotech', address: sender },
    to: message.recipient_email,
    subject,
    text,
    html,
  });
  if (!Buffer.isBuffer(composed.message)) throw new GmailDeliveryError('Unable to prepare the Gmail message. No email was sent.');
  try {
    const response = await request('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: composed.message.toString('base64url') }),
    });
    if (!response.ok) {
      if (response.status >= 500) throw new GmailDeliveryError('Gmail did not confirm the send. Check the sender’s Gmail Sent folder before sending again.', true);
      throw new GmailDeliveryError('Gmail rejected the email. Check Gmail API access, gmail.send permission, sender authorisation and sending limits.');
    }
    const sent = await response.json();
    if (typeof sent.id !== 'string' || !sent.id) throw new GmailDeliveryError('Gmail did not confirm the send. Check the sender’s Gmail Sent folder before sending again.', true);
    return { sent: true, messageId: sent.id };
  } catch (error) {
    if (error instanceof GmailDeliveryError) throw error;
    // Retrying a timed-out send could duplicate a message already accepted by Gmail.
    throw new GmailDeliveryError('Gmail send status is unconfirmed. Check the sender’s Gmail Sent folder before sending again.', true);
  }
}
