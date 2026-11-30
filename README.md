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

## Three modes (chosen at signup, changeable by Super Admin)
- **builtin_pos**: Retenzo POS (menu, cart, checkout, order status, receipts).
- **external_pos**: your POS posts orders to `POST /api/ingest/orders` (API key, optional HMAC signature).
- **automation_only**: CRM + follow-ups; feed customers via CSV import, the ingest API, or manual entry.

## Channels
Email is on by default (prints to the console until SMTP_* is set). WhatsApp and SMS are built (Twilio) but stay
disabled until the Super Admin switches them on per restaurant.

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
