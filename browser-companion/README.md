# Waterfront Card Shop Chrome companion
## Install once on each desktop Chrome profile
1. Download the ZIP from the private Card Comp Lab’s Download companion button in Connections.
2. Extract the ZIP to a permanent folder on your computer.
3. Open chrome://extensions in desktop Chrome, enable Developer mode, and select Load unpacked.
4. Select the extracted folder containing manifest.json. Keep this folder on your computer.
5. Open https://wfcs27.vercel.app/scan and sign in to the staff workspace. Reload if already open.
6. Click Connect Card Ladder. Sign in normally on the official Card Ladder tab with your authorized Pro account. Complete any verification on Card Ladder. Return to the workspace.
7. Select the grading company, enter a certification number and click Get card comps. The result is saved to the private Google Sheet. The extension opens or reuses its official Sales History tab in the background, runs a certificate search, and verifies same-grade records without switching away from the workspace. Account sign-in or required verification brings Card Ladder forward. A failed verification or unrecognized layout never produces invented pricing.
8. The owner must connect the Google Sheet receiver once using [the setup guide](../scripts/GOOGLE-SHEETS.md).

The extension uses your Chrome session; it never reads or stores Card Ladder passwords or cookies. If Card Ladder expires the session, sign in again. No mobile Chrome support. The extension is intended for authorized, individual user-triggered lookups, not bulk scraping. Each release must be tested with the actual signed-in Card Ladder layout.

## Direct spreadsheet entry (version 1.1.0)
The existing Google Sheet needs the [updated Apps Script](../scripts/GOOGLE-SHEETS.md). Once the owner updates the existing web app deployment, open the staff workspace, sign in, and click Enable spreadsheet lookups. This pairs this Chrome profile using a scoped private queue credential; no Gmail or Card Ladder password is stored. Keep Chrome running. The workspace does not have to remain open. Enter certs in column A of the Card Ladder sheet, with grader in column B (PSA default). Each queued row is processed individually in the background. If Card Ladder asks for sign-in or verification, complete it normally. Click Pause spreadsheet lookups in the workspace to stop this Chrome profile from claiming more rows.

## Updating an installed companion
Download the current ZIP from https://wfcs27.vercel.app/scan/downloads/waterfront-card-companion.zip. Extract it and replace the contents of the original unpacked extension folder (the folder containing manifest.json). Open chrome://extensions, click Reload on Waterfront Card Shop Companion, and refresh the workspace. The Connections panel displays the installed version. Version 1.1.1 recognizes the actual CL Value wordmark in both themes and waits for a fresh Sales History navigation for every scanner or spreadsheet lookup. It retries a transient result-verification failure once. No Apps Script change is needed if version 1.1.0 spreadsheet lookups are already configured.

Version 1.1.2 also expands displayed K/M prices into numeric dollars (for example, $917.39k becomes 917390). Abbreviated values preserve the precision displayed by Card Ladder. No spreadsheet setup changes are needed.
