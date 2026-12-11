# Freelance Tracker (PWA)

A simple app to track freelance work: client, project, status, deadline, price and payment.
It works on a computer and a phone, and it works offline. Data is saved on the device (localStorage).

## Run on your computer

```powershell
python -m http.server 5173 --directory freelance-tracker
```

Open http://localhost:5173. In Chrome or Edge, click the "Install" icon in the address bar to get a desktop app.

## Use on your phone

A phone needs an **HTTPS** address. Upload this folder to a free static host
(GitHub Pages, Netlify or Cloudflare Pages), open the link on the phone, and choose
"Add to Home screen" (iPhone: Share → Add to Home Screen).

## Features

- Board view (drag cards between Lead / In progress / Review / Done) and List view
- Quick add (+ button, or press **N**; press **/** to search)
- Deadline badges: overdue, due today, due soon
- Price, paid / unpaid, "Mark paid" button
- Summary: active, overdue, waiting for payment, earned this month
- Deadline reminders (browser notifications)
- Backup export/import (JSON), CSV export
- Offline mode, dark mode
- English and Russian (⚙️ → Language). Texts live in `i18n.js`
- Sync between devices with Supabase (fill in `config.js`, run `supabase-setup.sql`)

## Limits of version 1

- Sync needs an account (Settings -> Sync between devices). Without it, data stays in one browser; use Export/Import backup to move it.
- New project from a file: the app reads files in the browser and uploads nothing, but the file name and the first lines of text go into the notes, and notes sync.
- Reminders appear only when the app or browser is running. They are not server push messages.
- After you change the files, change `CACHE` in `sw.js` so installed apps update.
