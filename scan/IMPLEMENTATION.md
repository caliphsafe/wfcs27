# Waterfront Card Shop private Card Comp Lab

This is a staff-only integration at /scan. It inherits the existing Waterfront brand fonts, colors, and logo and does not appear in public navigation.

The login is implemented by /api/scan-auth.js and signed HttpOnly cookies. Pricing at /api/scan-lookup.js checks the signed session server-side before calling CompSniper. The password, session signing secret and API key must never be committed to the public repository.

Required Vercel env variables:
- WFCS_SCAN_PASSWORD (configured by site owner, do not commit it)
- WFCS_SCAN_SESSION_SECRET (random 32+ character secret)
- COMPSNIPER_API_KEY (not yet provided)

The provided keyless build can scan barcodes and validate staff login, but live monetary values are unavailable until a provider key is configured. Scanning and photo decoding happen in the browser via ZXing; no photos are uploaded to the backend.

Card Ladder values are displayed separately from the mean of the 3 newest completed sale prices returned by the provider. The data source is an independent third-party API, not an official Card Ladder API. Check subscription and permitted uses.
