# Tidal Studio dashboard — setup checklist

The lean client CRM is built into this site. Marketing stays on `/`; the app lives under `/pages/`.

## URLs

| Page | Path |
|---|---|
| Login / accept invite | `/pages/login.html` |
| Admin dashboard | `/pages/admin.html` (role: `admin`) |
| Client portal | `/pages/portal.html` (role: `admin` or `client`) |

## One-time Netlify dashboard steps

1. Open **Identity** for the site:  
   `https://app.netlify.com/projects/<your-site>/identity` → **Enable Identity**
2. **Registration** → set to **Invite only** (disable open signup).
3. Create **your** user (invite yourself or sign up once if needed), then set role **`admin`**:
   - Identity → Users → your user → App metadata / roles → `admin`
   - Or after first login, use a Function with `admin.updateUser` if preferred.
4. Deploy this repo so:
   - `@netlify/database` can provision Netlify Database (credit-based plan required)
   - migrations under `netlify/database/migrations/` apply
5. Confirm SSL is active on the custom domain before relying on Identity cookies.
6. **Identity emails** (recommended): Identity → Emails → Invitation / Recovery templates.  
   Point links at the login page so tokens never land on the marketing homepage only:
   ```
   {{ .SiteURL }}/pages/login.html#invite_token={{ .Token }}
   {{ .SiteURL }}/pages/login.html#recovery_token={{ .Token }}
   ```
   The homepage also redirects these tokens to `/pages/login.html` automatically.

## How to onboard a client

1. Sign in at `/pages/login.html` as admin.
2. **Add client** (name + email).
3. **Add project** linked to that client.
4. Open the client → **Invite to portal**.
   - Creates/links an Identity user with role `client`
   - Sends a password-setup email to the client
5. Client opens the email, sets a password on `/pages/login.html`, then uses `/pages/portal.html` to upload files.

## Local notes

- Identity **does not work** under `netlify dev`. Test login/invite on a Deploy Preview or production deploy.
- Database and Blobs also need a linked Netlify site context for full end-to-end tests.

## What this MVP includes

- Clients list + notes
- Projects with workflow statuses
- Client document uploads (max 10MB; pdf/images/Word/zip/txt)
- Admin view/download of uploads

## Not in v1

Payments, calendars, quote-form sync, email notifications, revision counters.
