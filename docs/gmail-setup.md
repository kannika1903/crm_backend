# Automatic recorded demo emails from Gmail on Render Free

The backend uses Google's Gmail API over HTTPS. It never opens an SMTP connection
and does not use the Gmail password or an app password. Nodemailer is used only
to format the MIME message. Only admins, sales managers and counsellors can send;
the recipient is always the saved open lead's email address.

## 1. Create a Google Cloud project and enable Gmail

Open https://console.cloud.google.com/ using the Google account that will own
the company's configuration. Create or select a project, for example Vell CRM.
Open APIs & Services → Library → Gmail API → Enable.

## 2. Configure Google OAuth consent

In Google Auth Platform, configure Branding (application name, support and
developer email), Audience and Data Access. Use External for a personal Gmail
account. Internal is available only for an eligible Google Workspace organisation.
For initial External testing, add the exact sender Gmail account as a test user.
Request only this scope:

```text
https://www.googleapis.com/auth/gmail.send
```

This grants email sending; the CRM does not request inbox-reading access.

## 3. Create your OAuth client

Create an OAuth client of type Web application in the same project. Name it
Vell CRM Gmail. Add this exact authorised redirect URI for the setup tool:

```text
https://developers.google.com/oauthplayground
```

Copy the Client ID and Client secret privately. They are backend credentials;
do not commit them or put them in frontend/VITE variables.

## 4. Authorise the company Gmail account once

Open https://developers.google.com/oauthplayground/ (Google's own tool).
Open the configuration gear, keep Google endpoints, Server-side flow, Offline
access and consent prompt. Enable Use your own OAuth credentials and enter
your Client ID and Client secret from step 3. Do not use Playground's default
credentials: its default refresh tokens are revoked after 24 hours.

In step 1, enter only the gmail.send scope above and choose Authorize APIs.
Sign in as the Gmail account that should send company emails and grant sending
permission. Check that you are authorising your own Cloud project and sender.
In step 2 choose Exchange authorization code for tokens. Copy the Refresh token
privately. The Access token is temporary; the backend refreshes it automatically.
Do not send any token or client secret in chat, screenshots or a shared URL.

Important: External apps left in Testing normally issue Gmail refresh tokens
that expire after seven days. Configure the appropriate production publishing
and any Google-required verification before relying on this for live operations.
Do not bypass Google's verification requirements. Workspace administrators may
need to allow the app. Reauthorise if access is revoked or expires.

## 5. Configure the backend

Add these to the Render BACKEND service's Environment settings (and backend/.env
only if testing locally). Use your actual values, without copying placeholders:

| Variable | Value |
| --- | --- |
| GMAIL_CLIENT_ID | OAuth client ID from step 3 |
| GMAIL_CLIENT_SECRET | OAuth client secret from step 3 |
| GMAIL_REFRESH_TOKEN | Refresh token from step 4 |
| GMAIL_SENDER | Exact Gmail/Workspace mailbox authorised in step 4 |
| MAIL_FROM_NAME | Vell Infotech (optional display name) |

GMAIL_SENDER is a plain email address, not a display name. It must match the
authorised mailbox. Old SMTP settings do not enable or configure this path.

## 6. Apply migrations and deploy matching code

Deploy this backend and matching frontend; the frontend supplies a stable
request key for each open send form. Build and migrate the database configured
in the Render backend, then restart the backend:

```powershell
npm install
npm run prisma:deploy
npm run build
npm start
```

New shares/delivery tables have RLS enabled with no public policies. Existing
Prepared/Sent shares are preserved if the table already exists. Never reset the
database. Local DATABASE_URL must target the same project if migrating locally.

## 7. Send and check

After authorisation and deployment, open an active lead → Share recorded demo.
Enter a title and actual HTTPS video sharing URL, then Send email automatically.
Confirm the recipient has permission to view the video at its hosting provider.
Check the sender's Gmail Sent folder and Recorded demos history.

- Prepared: Gmail API is not configured, so no automatic send was attempted.
- Sending: the request is recorded and awaiting confirmation. Refresh history.
- Sent: Gmail accepted the message, or staff explicitly confirmed a manual send;
  it is not proof of delivery to the recipient's inbox.
- Failed: authorisation/preparation failed, or Gmail rejected the request. Fix
  the indicated configuration or quota issue before creating a new send attempt.
- Unconfirmed: a send timed out or Google did not give a definitive response.
  Check Gmail Sent before any new attempt. Do not automatically resend.

Repeated submissions of the same open form return the existing attempt instead
of sending again. No retry is performed for ambiguous Gmail failures. If a
server stops after Gmail accepts the message, its record may remain Sending;
after two minutes staff can confirm it only after checking Gmail Sent.

OAuth is bounded to 8 seconds and sending to 10 seconds, within the frontend's
30-second deadline under normal database/network conditions. Emails are sent
outside database transactions. Prepared attempts are retained if sending fails.
No credentials, access tokens or raw provider errors are returned to the browser.

## Official references

- https://developers.google.com/workspace/gmail/api/guides/sending
- https://developers.google.com/workspace/gmail/api/auth/scopes
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/identity/protocols/oauth2#expiration
- https://developers.google.com/oauthplayground/
