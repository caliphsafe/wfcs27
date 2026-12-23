# Waterfront private Google Sheet receiver

Both the staff Card Comp Lab and direct spreadsheet entries use the same authorized Chrome Card Ladder companion. The spreadsheet remains private; its web app accepts only authenticated server requests and exposes only the pending jobs, not general spreadsheet reads.

## Upgrade the existing Google Sheet (one time)
1. Open the existing card log Google Sheet. Click Extensions > Apps Script.
2. Replace the current editor contents with [WaterfrontCardLadder.gs](./WaterfrontCardLadder.gs), then Save.
3. Choose setupCompanionReceiver and click Run. Authorize the script if asked. Switch back to the original Sheet and dismiss the confirmation dialog. The already-configured private key hash is reused. The setup creates hidden queue columns S–V only if those columns are empty, and leaves existing card records unchanged.
4. Click Deploy > Manage deployments. Select the existing web app, click Edit (pencil), and under Version select New version. Keep Execute as Me and access Anyone. Click Deploy. This preserves the existing /exec URL, so no Vercel environment change is needed.
5. Download the latest companion from https://wfcs27.vercel.app/scan/downloads/waterfront-card-companion.zip, replace the files in the unpacked extension folder, and reload the extension using chrome://extensions.
6. Visit https://wfcs27.vercel.app/scan, sign in with the staff password, and click Enable spreadsheet lookups. Sign in to the official Card Ladder tab if needed. The valuation workspace can now be closed.

## Daily use
Open the Card Ladder tab in Google Sheets. Enter a certificate in column A. Select the grader in column B (PSA is the default when left blank). The row shows Queued, Looking up, then Complete or Partial Card Ladder data. The desktop Chrome companion checks for a job about every 30 seconds while Chrome runs; it keeps the scanner or spreadsheet in view. The prices and grade are retrieved solely from Card Ladder. Each row's job is individually leased and checked against current inputs before writing. No Card Ladder password or browser cookie is stored in the sheet. For an expired Card Ladder session, complete sign-in and the waiting job will retry. To retry a failed row, select it and choose Card Ladder > Retry selected certificates. To stop processing on this computer, click Pause spreadsheet lookups from the Connections panel.

## First-time setup on a new client-owned sheet
Follow steps 1–3 above. If prompted, open Google Sheet setup in the Connections panel and click Get private sheet key. Click Deploy > New deployment > Web app (Execute as Me, access Anyone). Copy the /exec URL and configure it as WFCS_SHEET_WEBHOOK_URL on the production Vercel project. The existing WFCS_SHEET_TOKEN is used. Then follow steps 5–6. Keep the Sheet private and never share the connection token or login credentials.

The worker's scoped authorization is stored only in the installed companion; disabling it removes that authorization from the local browser. Rotate the private sheet key if worker authorization must be revoked centrally (and reconnect the sheet after rotation).

## Show inventory on the valuation workspace
To enable the read-only inventory table on /scan, replace the existing Apps Script editor contents with the latest WaterfrontCardLadder.gs, save, and update the existing web app via Deploy > Manage deployments > Edit > New version > Deploy. Keep the same /exec URL, execution account, access setting, and private key. Do not run setup again for an already-configured sheet. The staff-only workspace reads up to 50 rows at a time from visible columns A–R of the Card Ladder tab; no hidden queue data is exposed. The table refreshes after a successful workspace save, or when Refresh is clicked.
