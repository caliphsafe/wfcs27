# Waterfront Card Shop: private Card Ladder Google Sheet

## Client setup (one time)

1. Sign in at https://sheets.google.com with the client's own Gmail account. Create a blank spreadsheet or use a client-owned private spreadsheet. Keep General access **Restricted**; share only with authorized staff.
2. On https://wfcs27.vercel.app/scan sign in with the existing staff password. Under Save Your Scans, click **Connect Private Google Sheet**, then **Copy Key**. This is a limited read-only lookup key, not a Card Ladder password. Never paste it into a cell, public file, GitHub or chat.
3. In Google Sheets choose **Extensions > Apps Script**. Replace the blank script with the contents of [WaterfrontCardLadder.gs](./WaterfrontCardLadder.gs) (the code has no credentials). Save.
4. From the function dropdown choose `setupWaterfront`, click **Run**, and authorize the Google spreadsheet and external HTTP request permissions for your own script. Paste the private lookup key into the prompt back in the sheet. The script creates the Card Ladder tab and installs an edit trigger. Reopen the sheet to see the Card Ladder menu.
5. Type the cert into column A (or use a barcode reader that acts like a keyboard). Select the grading company in B, or leave B blank for PSA. The script fills the existing row automatically. No Gmail password, Google Cloud project, shared public web app, or Card Ladder credentials belong in the sheet.

The client owns the resulting sheet. It contains card, grade, Card Ladder value if available, up to three dated sales, their average and count, source, check time, link, and status. Card Ladder's sales can include transactions from marketplaces in its own database; the software never queries eBay or PSA for prices. The average uses only the returned sales, never zeros for missing prices.

## Status and troubleshooting

- **Complete:** three verified direct sales plus an explicitly labeled Card Ladder value were returned.
- **Partial Card Ladder data:** one or more verified sales returned, but fewer than three sales or no separately labeled Card Ladder value. Blank prices mean unavailable.
- **Pending - retry:** login, provider, or parsing did not complete. Certification is preserved, dates and prices remain blank, and the Details column provides the reason. Select the affected row(s), then **Card Ladder > Retry selected rows**.
- **Not connected:** run the setup again and paste the private key. If the private sheet key rotates, reconnect the sheet.
- A large paste is intentionally limited to small batches; remaining rows are marked pending. Use the retry menu for each group.
- Staff scanner website remains private. Its local worksheet is separate from the Google Sheet. For instant spreadsheet entry, type the cert or use a keyboard-compatible scanner directly on the Sheet.
- Direct Card Ladder automation uses the website's normal sign-in and cert search. A verification challenge, changed layout, unsupported card, or inaccessible account can prevent a lookup. The system rejects unverified results; it cannot promise continuous Card Ladder availability.

## Vercel configuration

Production requires CARDLADDER_USERNAME, CARDLADDER_PASSWORD, WFCS_SCAN_PASSWORD and WFCS_SCAN_SESSION_SECRET (at least 32 characters). Keep them server-only. The private sheet key (WFCS_SHEET_TOKEN) is generated and stored as a server-only secret. It is only revealed to an authenticated scanner staff session. If no dedicated token is configured, the server derives one from the scanner session secret. Rotate the dedicated token if exposed and reconnect the sheet. No additional Google credentials are required for the spreadsheet entry workflow.
