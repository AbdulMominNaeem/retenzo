# Retenzo

Multi-tenant restaurant CRM + automated follow-ups. MERN stack.

## Run
```
# 1. API (needs MongoDB running locally or an Atlas URI)
cd server && npm install
cp .env.example .env        # set MONGO_URI/MONGODB_URI and a long JWT_SECRET
npm test                    # tenant-isolation + automation tests
npm run seed                # creates the Super Admin from .env
npm run dev                 # http://localhost:4000

# 2. Dashboard
cd ../client && npm install && npm run dev   # http://localhost:5173
```

## Local WAHA + Chatwoot + n8n stack

The optional Docker Compose stack runs MongoDB, WAHA, Chatwoot, and n8n on your computer. It does not require
deploying these services to a hosting provider. Install Docker Desktop first, then in PowerShell from the project
root:

```
Copy-Item .env.stack.example .env
```

Change the example secrets in `.env`, then start Chatwoot's database setup and the stack:

```
docker compose run --rm chatwoot bundle exec rails db:chatwoot_prepare
docker compose up -d
```

If you copied `.env.stack.example` before the WAHA dashboard credential entries were added, add
`WAHA_DASHBOARD_USERNAME=admin` and `WAHA_DASHBOARD_PASSWORD=local-waha-dashboard-change-me` to the root `.env`
yourself. The WAHA **dashboard password** is not the `WAHA_API_KEY`.

In a second PowerShell window, prepare the Retenzo API and client:

```
Copy-Item server/.env.example server/.env
Copy-Item client/.env.example client/.env.local
```

Edit `server/.env`: keep `MONGO_URI=mongodb://127.0.0.1:27017/retenzo`, set a private `JWT_SECRET`, and set
`WAHA_API_KEY` to the same value as the project-root `.env`. Then install dependencies and run the API:

```
Set-Location server
npm install
npm run dev
```

In another PowerShell window, start the client:

```
Set-Location client
npm install
npm run dev
```

Local service URLs:

- Retenzo web client: http://localhost:5173
- Retenzo API: http://localhost:4000
- WAHA dashboard/API: http://localhost:3000
- Chatwoot: http://localhost:3001
- n8n: http://localhost:5678

All container ports are bound to loopback for local development. The first Chatwoot startup can take a few minutes.
Create your Chatwoot account at http://localhost:3001 and your n8n owner account at http://localhost:5678.

### Connect WhatsApp and Chatwoot

1. Start WAHA, open http://localhost:3000/dashboard, create/start the `default` session, and scan its QR code with
	the WhatsApp account you intend to use. Keep this session data private and persistent.
2. WAHA dashboard login uses `WAHA_DASHBOARD_USERNAME` and `WAHA_DASHBOARD_PASSWORD` in the project-root `.env`
	(local defaults: `admin` / `local-waha-dashboard-change-me`). After logging in, configure the API key in the
	dashboard's server/API-key settings using the value of `WAHA_API_KEY` from the root `.env`; browser Basic Auth
	only logs into the dashboard and does not authorize its API requests. If the console shows 401 for
	`/api/server/status` or `/api/sessions`, this API key has not been set or does not match. Change credentials
	before using a real account, then recreate WAHA with `docker compose up -d --force-recreate waha`.
3. In Chatwoot, create an inbox for your channel. Configure the WAHA-to-Chatwoot connection in WAHA's session or
	integrations settings if supported by the WAHA edition you are running. Otherwise, use WAHA webhooks and n8n
	with Chatwoot's API to route inbound messages. WAHA and Chatwoot features vary by release/edition; this setup
	does not bypass their account, QR pairing, or channel requirements.
4. To show Chatwoot's **website chat** on Retenzo's public landing page, create a Chatwoot Website inbox and copy
	its Website Token. Create `client/.env.local` with `VITE_CHATWOOT_BASE_URL=http://localhost:3001` and
	`VITE_CHATWOOT_WEBSITE_TOKEN=<your-token>`, then restart the Vite client. Visit http://localhost:5173 and use
	the Chatwoot bubble; visitor messages and agent replies appear in that Website inbox. This widget is separate
	from the WhatsApp inbox.
5. To route WAHA WhatsApp conversations into Chatwoot, the Website inbox alone is not enough. Follow WAHA's
	[Chatwoot integration guide](https://waha.devlike.pro/docs/integrations/chatwoot/) and import/configure its
	n8n workflow template. From one Compose container to another, use `http://n8n:5678` for n8n and
	`http://chatwoot:3000` for Chatwoot; `localhost` inside a container refers to that same container. WAHA's
	Chatwoot workflow may require the PostgreSQL relation store described in that integration guide.

### Connect Retenzo automations to WAHA

Retenzo can send automation WhatsApp messages directly through WAHA. The server configuration is in
`server/.env.example`; set `WHATSAPP_PROVIDER=waha`, `WAHA_BASE_URL=http://127.0.0.1:3000`, and the matching
`WAHA_API_KEY` (copy the same value from the project-root `.env`) in `server/.env`, then restart the API. Retenzo
sends to the WAHA `default` session. Phone numbers must include the country code. For real messages, obtain
customer WhatsApp consent and enable the WhatsApp channel for the restaurant as Super Admin. The WAHA account
must be paired and online.

### Connect WAHA events and Retenzo with n8n

1. Create an n8n workflow starting with a **Webhook** trigger and activate it. Use its production URL in WAHA's
	webhook settings. Since both are in this Compose network, use `http://n8n:5678/webhook/<path>` as the callback
	from WAHA to n8n (not `localhost` inside the container).
2. Add filters for the WAHA event types you want, then use n8n's **HTTP Request** node to call Chatwoot or
	Retenzo. From n8n, the Retenzo API on the Windows host is available at `http://host.docker.internal:4000`.
3. To send POS orders into Retenzo, create an API key in Retenzo's **Integrations** page and POST JSON to
	`http://host.docker.internal:4000/api/ingest/orders`, with the `x-api-key` header. Include a unique `externalId`,
	`total`, and customer details. Use `externalId` to make retries idempotent. If you enable HMAC signing on that
	key, n8n must also calculate and send `x-retenzo-signature` for the exact raw request body.
4. Test each workflow using a non-customer/test number first. Keep n8n credentials in its credential store, not
	directly in workflow text.

Stop containers while preserving data with `docker compose down`. To erase all local service data, use
`docker compose down -v` (this permanently deletes the local databases, WAHA sessions, and workflow data).

## Three modes (chosen at signup, changeable by Super Admin)
- **builtin_pos**: Retenzo POS (menu, cart, checkout, order status, receipts).
- **external_pos**: your POS posts orders to `POST /api/ingest/orders` (API key, optional HMAC signature).
- **automation_only**: CRM + follow-ups; feed customers via CSV import, the ingest API, or manual entry.

## Channels
Email is on by default (prints to the console until SMTP_* is set). WhatsApp can use WAHA (`WHATSAPP_PROVIDER=waha`)
or Twilio; SMS uses Twilio. Both WhatsApp and SMS remain disabled until the Super Admin enables them per restaurant.

## Tenant safety
Every tenant model uses `plugins/tenantScope.js`: queries without a tenant context throw, and any `restaurantId`
supplied by a caller is overridden. The only bypass is the explicit, greppable `runAsSystem()`.

## Demo data

Run MongoDB locally on `mongodb://127.0.0.1:27017`, then:

```
cd server
npm run seed
npm run dev
```

In another terminal:

```
cd client
npm run dev
```

Demo super admin:
- `admin@retenzo.local`
- password from `SUPERADMIN_PASSWORD` in `server/.env` (default: `change-this-password`)

Demo restaurant owners use:
- `owner@harbor.demo` / `Harbor123!`
- `owner@saffron.demo` / `Saffron123!`
- `owner@northpier.demo` / `NorthPier123!`
- `owner@suspended.demo` / `Suspended123!`

The seed creates 4 restaurants, menu products, 40 customers, 96 orders, automations, message logs, staff users, and audit entries. Re-running the seed refreshes the demo accounts and tenant demo data.
