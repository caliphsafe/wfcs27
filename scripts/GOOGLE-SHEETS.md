# Waterfront private Google Sheet receiver
The scanner is the only lookup interface. Enter a cert or scan its barcode on /scan using the Chrome companion. The sheet is updated automatically, one row per grader and certificate. No separate marketplace provider is used.

## One-time setup on the client's dedicated Google account
1. Open the existing card log Google Sheet. Click Extensions > Apps Script.
2. Replace the current editor contents with [WaterfrontCardLadder.gs](./WaterfrontCardLadder.gs), then Save.
3. Choose setupCompanionReceiver and click Run. Authorize the script as the Google Sheet owner. If asked for a private key, open the password-protected scanner, expand Google Sheet setup and click Connect Private Google Sheet. Copy the key into the prompt. Never share the key or account passwords. Existing keys are reused.
4. Click Deploy > New deployment > Web app. Execute as Me. Who has access: Anyone. This receiver does not expose sheet reads; writes require the private 256-bit key in the request body. The Google Sheet itself remains private.
5. Copy the web app URL ending in /exec, not /dev. Add it as WFCS_SHEET_WEBHOOK_URL in the wfcs27 Vercel project (Production), then redeploy. The existing WFCS_SHEET_TOKEN is reused.
6. Run a Card Ladder lookup in the scanner and confirm it reports Saved to Google Sheet. Check that the row appears in the Card Ladder tab.

Existing rows and columns are preserved. The previous on-edit trigger is removed during setup. Failed lookups are marked pending and do not replace previously recorded prices. Start new lookups in the scanner, not by directly entering a cert in Sheets.
