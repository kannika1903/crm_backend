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
    process.env.SMTP_HOST?.trim()
    && process.env.SMTP_PORT?.trim()
    && process.env.SMTP_USER?.trim()
    && process.env.SMTP_PASS?.trim()
  );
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

export async function sendRecordedDemoEmail(demo: RecordedDemoEmail) {
  if (!isEmailDeliveryConfigured()) {
    return { sent: false, reason: 'Email delivery is not configured.' };
  }

  const port = Number(process.env.SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid SMTP port.');
  }
  const secure = process.env.SMTP_SECURE?.trim().toLowerCase() !== 'false';
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST!.trim(),
    port,
    secure,
    auth: {
      user: process.env.SMTP_USER!.trim(),
      pass: process.env.SMTP_PASS!,
    },
  });
  const { subject, text, html } = recordedDemoEmail(demo);
  const from = process.env.MAIL_FROM?.trim() || process.env.SMTP_USER!.trim();
  const fromName = process.env.MAIL_FROM_NAME?.trim();
  await transporter.sendMail({
    from: fromName ? `"${fromName}" <${from}>` : from,
    to: demo.recipient_email,
    subject,
    text,
    html,
  });
  return { sent: true };
}
