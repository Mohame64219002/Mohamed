# StarApp

StarApp is a Node.js web messaging prototype with WhatsApp-like functionality, a unique visual identity, and bilingual Arabic/English UX. It intentionally avoids copying WhatsApp branding while covering the same major product areas: chats, groups, status, calls, communities, settings, media attachments, voice notes, typing feedback, pinned/archive affordances, and read-receipt style indicators.

## Features

- Phone-number OTP login for development (`123456` by default).
- Browser-side AES-GCM encryption before message payloads are sent to the server.
- In-memory backend APIs for auth, bootstrap data, encrypted messages, statuses, and calls.
- Realtime-style updates using Server-Sent Events without third-party dependencies.
- Responsive three-column web UI with chats, statuses, calls, communities, settings, conversation view, and privacy information.
- Arabic/English language toggle with RTL support.

## Run locally

```bash
npm install
npm start
```

Open <http://localhost:3000>, request the OTP, and use `123456` to log in.

## Test

```bash
npm test
```

## Security note

This prototype demonstrates client-side encryption by deriving a local AES-GCM key from the phone number and encrypting messages before API submission. Production end-to-end encryption should replace this demo key derivation with per-device identity keys, signed prekeys, one-time prekeys, group sender keys, robust key verification, metadata minimization, audited cryptography, abuse controls, and persistent storage.
