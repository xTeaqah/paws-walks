# Wags & Walks

A phone-first web app for a dog walking business. It is designed to be added to an iPhone Home Screen and used like an app.

## What it does

- **Today**: next walk, access notes, medical alerts, call/maps, and a daily wrap-up
- **Schedule**: week planner plus regular weekly walks
- **Clients**: profiles with contact details, access notes, emergency/vet info, and dog notes
- **Agreements**: create a signing link, send it to the customer, and the signed copy comes back to their profile
- **Money**: collected income, unpaid walks, expenses, and profit

Sample data is loaded the first time you open the app. You can restore or clear it in Settings.

When the app is hosted, clients, walks, money, and signed agreements are saved in Postgres. The phone keeps a local copy so the app still opens offline.

## Run locally

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the app and the signing-link server together.

Open the local URL on your iPhone, or use the same Wi-Fi and visit the network address shown in the terminal.

## Add to iPhone Home Screen

1. Open the app in Safari
2. Tap Share
3. Tap **Add to Home Screen**

Signing links are stored by the app server so a customer can open them and send the signed agreement back. Hosted installs keep the business records in Postgres.

For a customer to open a link, the app must be reachable from their phone. On the same Wi-Fi, use the Network address. For customers elsewhere, host the app on a public URL such as Railway. Once it is hosted, customer links use that public address automatically.

## Deploy on Railway

Railway builds the app, serves the website, and runs the signing-link server. Connect Postgres with `DATABASE_URL` so client records, walks, finances, and signed agreements persist. A volume at `/data` is still useful as a fallback if the database is unavailable.

