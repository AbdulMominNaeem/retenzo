from datetime import date
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import xml.etree.ElementTree as ET

OUT = Path(__file__).with_name('Retenzo_Project_Submission_Report.docx')
W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PR = 'http://schemas.openxmlformats.org/package/2006/relationships'
CT = 'http://schemas.openxmlformats.org/package/2006/content-types'
ET.register_namespace('w', W)
ET.register_namespace('r', R)

def q(ns, tag):
    return f'{{{ns}}}{tag}'

def el(parent, ns, tag, attrs=None, text=None):
    node = ET.SubElement(parent, q(ns, tag), attrs or {})
    if text is not None:
        node.text = text
    return node

doc = ET.Element(q(W, 'document'))
body = el(doc, W, 'body')
relationships = []
rel_count = 0

NAVY = '17365D'
BLUE = '245A81'
TEAL = '00A6A6'
PALE = 'EAF2F8'
LIGHT = 'F4F7FA'
GRAY = '526171'
DARK = '1F2937'
GOLD = 'D8A84E'


def run(p, text, bold=False, color=None, size=None, font='Aptos', italic=False):
    r = el(p, W, 'r')
    rp = el(r, W, 'rPr')
    el(rp, W, 'rFonts', {q(W, 'ascii'): font, q(W, 'hAnsi'): font})
    if bold:
        el(rp, W, 'b')
    if italic:
        el(rp, W, 'i')
    if color:
        el(rp, W, 'color', {q(W, 'val'): color})
    if size:
        el(rp, W, 'sz', {q(W, 'val'): str(size)})
    el(r, W, 't', {q('http://www.w3.org/XML/1998/namespace', 'space'): 'preserve'}, text)
    return r


def para(text='', style=None, bold=False, color=None, size=None, before=0, after=6, align=None, italic=False):
    p = el(body, W, 'p')
    pp = el(p, W, 'pPr')
    if style:
        el(pp, W, 'pStyle', {q(W, 'val'): style})
    spacing = {q(W, 'before'): str(before * 20), q(W, 'after'): str(after * 20)}
    el(pp, W, 'spacing', spacing)
    if align:
        el(pp, W, 'jc', {q(W, 'val'): align})
    if text:
        run(p, text, bold=bold, color=color, size=size, italic=italic)
    return p


def hyperlink(p, text, url):
    global rel_count
    rel_count += 1
    rid = f'rId{rel_count}'
    relationships.append((rid, url))
    h = el(p, W, 'hyperlink', {q(R, 'id'): rid})
    r = el(h, W, 'r')
    rp = el(r, W, 'rPr')
    el(rp, W, 'rStyle', {q(W, 'val'): 'Hyperlink'})
    el(rp, W, 'color', {q(W, 'val'): '0563C1'})
    el(rp, W, 'u', {q(W, 'val'): 'single'})
    el(r, W, 't', text=text)


def heading(text, level=1):
    p = para(text, style=f'Heading{level}', after=8, before=10 if level == 1 else 6)
    return p


def bullet(text, level=0):
    p = para(text, after=3)
    pp = p.find(q(W, 'pPr'))
    el(pp, W, 'ind', {q(W, 'left'): str(360 + level * 240), q(W, 'hanging'): '180'})
    run(p, '• ', bold=True, color=TEAL)
    run(p, text, color=DARK)
    return p


def numbered(n, text):
    p = para(after=4)
    pp = p.find(q(W, 'pPr'))
    el(pp, W, 'ind', {q(W, 'left'): '420', q(W, 'hanging'): '300'})
    run(p, f'{n}. ', bold=True, color=TEAL)
    run(p, text, color=DARK)
    return p


def code(text):
    p = para(after=5)
    pp = p.find(q(W, 'pPr'))
    el(pp, W, 'shd', {q(W, 'fill'): 'F1F5F9', q(W, 'val'): 'clear'})
    el(pp, W, 'ind', {q(W, 'left'): '160', q(W, 'right'): '120'})
    run(p, text, color='183153', size=19, font='Consolas')
    return p


def table(rows, widths=None, header=True):
    t = el(body, W, 'tbl')
    pr = el(t, W, 'tblPr')
    borders = el(pr, W, 'tblBorders')
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        el(borders, W, edge, {q(W, 'val'): 'single', q(W, 'sz'): '4', q(W, 'color'): 'D6E0E8'})
    if widths:
        grid = el(t, W, 'tblGrid')
        for width in widths:
            el(grid, W, 'gridCol', {q(W, 'w'): str(width)})
    for ri, row in enumerate(rows):
        tr = el(t, W, 'tr')
        for ci, value in enumerate(row):
            tc = el(tr, W, 'tc')
            tcp = el(tc, W, 'tcPr')
            if widths and ci < len(widths):
                el(tcp, W, 'tcW', {q(W, 'w'): str(widths[ci]), q(W, 'type'): 'dxa'})
            fill = NAVY if header and ri == 0 else (PALE if ri % 2 == (1 if header else 0) else 'FFFFFF')
            el(tcp, W, 'shd', {q(W, 'fill'): fill, q(W, 'val'): 'clear'})
            p = el(tc, W, 'p')
            pp = el(p, W, 'pPr')
            el(pp, W, 'spacing', {q(W, 'before'): '40', q(W, 'after'): '40'})
            run(p, str(value), bold=(header and ri == 0) or ci == 0, color='FFFFFF' if header and ri == 0 else DARK, size=19)
    para('', after=2)
    return t


def page_break():
    p = el(body, W, 'p')
    run_node = el(p, W, 'r')
    el(run_node, W, 'br', {q(W, 'type'): 'page'})

# Cover
para('PROJECT SUBMISSION REPORT', bold=True, color=TEAL, size=22, after=22, before=44)
para('RETENZO', bold=True, color=NAVY, size=52, after=3)
para('Restaurant CRM  •  Orders  •  Guest engagement', color=BLUE, size=24, after=24)
para('A multi-tenant restaurant platform for managing customers, orders, loyalty, and automated follow-ups.', color=GRAY, size=23, after=26)
table([
    ['PROJECT', 'TEAM'],
    ['Retenzo', 'Sheikh Abdul Momin  |  Haider Farook'],
    ['REPORT DATE', date.today().strftime('%B %d, %Y')],
], widths=[2300, 6900])
para('', after=28)
para('SUBMISSION STATUS', bold=True, color=NAVY, size=20, after=6)
para('Repository details and local installation instructions are included. Demonstration-video, thumbnail, and public deployment links must be added by the team before final submission; they have not been supplied and are not represented as completed.', color=GRAY, size=20, after=10)
para('Prepared for BerryBuilds project submission', color=BLUE, size=18, italic=True, after=12)
page_break()

heading('1. Project Overview')
para('Retenzo is a full-stack, multi-tenant restaurant CRM and operations application. It supports customer profiles, order tracking, a built-in point-of-sale mode, deals, campaign automations, and integration endpoints for external POS systems. Email is available for development; WhatsApp can be routed through WAHA or Twilio, subject to configuration, consent, and administrator enablement.', color=DARK, size=21, after=8)
heading('Key capabilities', 2)
for text in [
    'Restaurant-scoped accounts and data isolation.',
    'Customer CRM with visit/spend statistics, consent fields, and loyalty tracking.',
    'Restaurant orders, built-in POS, and external order ingestion with API-key authentication and idempotency.',
    'Automations for first visit, inactivity, spending thresholds, and birthdays.',
    'Email and configurable WhatsApp/SMS channels; WAHA, Twilio, and Chatwoot integration points.',
    'Administrator controls for restaurants, users, and communication-channel availability.',
    'Optional local Docker stack with MongoDB, WAHA, Chatwoot, PostgreSQL, Redis, and n8n.'
]: bullet(text)
heading('2. Group Members')
table([
    ['Member', 'Full name', 'Student ID', 'Mobile number'],
    ['1', 'Sheikh Abdul Momin', 'fa24-bse-120@cuilahore.edu.pk', '03348050644'],
    ['2', 'Haider Farook', 'fa24-bse-045@cuilahore.edu.pk', '+92 336 4510772'],
], widths=[700, 2400, 4000, 2100])
heading('3. GitHub Repository')
p = para('Repository: ')
hyperlink(p, 'https://github.com/AbdulMominNaeem/retenzo', 'https://github.com/AbdulMominNaeem/retenzo')
para('Confirm the repository is public and contains the latest source, README, and non-secret example environment files before submission.', color=GRAY, size=19)
heading('4. Demonstration Video and Thumbnail')
table([
    ['Submission item', 'Status / link'],
    ['Demonstration video', 'https://drive.google.com/file/d/1gAjrzbGm_jDjHu2Q0LxjifBIHJhH8zxP/view?usp=sharing'],
    ['Video thumbnail', '[CREATE/ADD THUMBNAIL FILE OR PUBLIC LINK]'],
], widths=[2600, 6600])
video_p = para('Demonstration video: ')
hyperlink(video_p, 'Open the project demonstration video on Google Drive', 'https://drive.google.com/file/d/1gAjrzbGm_jDjHu2Q0LxjifBIHJhH8zxP/view?usp=sharing')
para('Suggested demo flow: sign in, show dashboard and customer profiles, create/view an order, demonstrate an automation, show the Chatwoot website widget, and explain the optional WAHA/n8n integrations. Use test data and do not expose API keys, passwords, or customer personal data in the recording.', color=GRAY, size=19)

page_break()
heading('5. Installation and Execution')
heading('Prerequisites', 2)
for text in ['Windows 10/11 with PowerShell.', 'Node.js 20 or newer with npm.', 'Docker Desktop with the Linux container engine and WSL 2 enabled.', 'Git (optional, for cloning the repository).']:
    bullet(text)
heading('A. Get the project', 2)
code('git clone https://github.com/AbdulMominNaeem/retenzo.git\ncd retenzo')
para('If the project is already downloaded, open PowerShell in the repository root instead.', color=GRAY, size=19)
heading('B. Configure and start local supporting services', 2)
numbered(1, 'Copy the stack template and replace its example secrets with strong private values:')
code('Copy-Item .env.stack.example .env')
numbered(2, 'Set a private WAHA_API_KEY and the WAHA dashboard credentials in the root .env. Never commit this file.')
numbered(3, 'Prepare Chatwoot’s database, then start the Compose services:')
code('docker compose run --rm chatwoot bundle exec rails db:chatwoot_prepare\ndocker compose up -d\ndocker compose ps')
numbered(4, 'Create the Chatwoot and n8n owner accounts in the browser on first use. Pair WAHA by starting the default session and scanning its QR code.')
para('Local service addresses: Retenzo client http://localhost:5173; Retenzo API http://localhost:4000; WAHA http://localhost:3000/dashboard; Chatwoot http://localhost:3001; n8n http://localhost:5678.', color=BLUE, size=19)
heading('C. Configure and run Retenzo API', 2)
code('Copy-Item server/.env.example server/.env')
para('Edit server/.env: set a strong JWT_SECRET; set MONGO_URI=mongodb://127.0.0.1:27017/retenzo when using Compose MongoDB; set WAHA_API_KEY to exactly the same key as in the root .env if using WAHA. Configure email/Twilio only if needed.', color=GRAY, size=19)
code('Set-Location server\nnpm install\nnpm test\nnpm run seed   # optional: creates demo data/admin\nnpm run dev')
heading('D. Run the React client', 2)
code('Set-Location client\nnpm install\nnpm run dev')
para('Open http://localhost:5173. Register a restaurant account or sign in. For a demo dataset, run the seed command and use the demo account information documented in README.md; set SUPERADMIN_PASSWORD in server/.env before seeding.', color=GRAY, size=19)
heading('E. Optional Chatwoot website widget', 2)
para('Create a Website inbox in Chatwoot, copy its Website Token, and create client/.env.local with the following values. Restart the client after editing environment variables:', color=DARK, size=19)
code('VITE_CHATWOOT_BASE_URL=http://localhost:3001\nVITE_CHATWOOT_WEBSITE_TOKEN=<Chatwoot Website Token>')
para('The Website Token is intended for the browser widget; never put Chatwoot admin credentials or private API tokens in VITE_ variables.', color=GRAY, size=18)
heading('F. Optional tests and stopping services', 2)
code('Set-Location server\nnpm test\n# From project root, stop containers but retain their data:\ndocker compose down')
para('Warning: docker compose down -v permanently deletes local databases, WAHA pairing data, and n8n workflows.', color='A33A3A', size=18)

page_break()
heading('6. Environment Variables')
para('Use local .env files created from the example templates. Do not commit .env, .env.local, or any real keys/passwords. The tables list supported configuration names; values are intentionally omitted.', color=GRAY, size=19)
heading('Retenzo API — server/.env', 2)
table([
    ['Variable', 'Purpose'],
    ['MONGO_URI / MONGODB_URI', 'MongoDB connection string; provide at least one.'],
    ['JWT_SECRET', 'Required signing secret for Retenzo authentication tokens.'],
    ['PORT', 'API listening port; defaults to 4000.'],
    ['BASE_URL', 'Public/base API URL used for generated links.'],
    ['SMTP_HOST, SMTP_PORT', 'SMTP server host and port for sending email.'],
    ['SMTP_USER, SMTP_PASS', 'Optional SMTP authentication credentials.'],
    ['MAIL_FROM', 'Sender address displayed on outgoing email.'],
    ['WHATSAPP_PROVIDER', 'WhatsApp provider selector: waha or Twilio (Twilio default if not waha).'],
    ['WAHA_BASE_URL', 'WAHA server URL used by Retenzo, normally http://127.0.0.1:3000.'],
    ['WAHA_API_KEY', 'WAHA API key; must match the Compose root .env value.'],
    ['WAHA_SESSION', 'WAHA session name; defaults to default.'],
    ['TWILIO_SID, TWILIO_TOKEN', 'Twilio account ID and authentication token.'],
    ['TWILIO_SMS_FROM, TWILIO_WHATSAPP_FROM', 'Twilio sender numbers for SMS and WhatsApp.'],
    ['SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD', 'Credentials for the seeded Retenzo super-admin account.'],
], widths=[3150, 6050])
heading('Local service stack — project-root .env', 2)
table([
    ['Variable', 'Purpose'],
    ['WAHA_API_KEY', 'Protects WAHA API; also configure this key in the WAHA dashboard and server/.env.'],
    ['WAHA_DASHBOARD_USERNAME, WAHA_DASHBOARD_PASSWORD', 'HTTP Basic Auth credentials for the WAHA dashboard.'],
    ['CHATWOOT_DB_PASSWORD', 'Password used by Chatwoot to connect to its PostgreSQL database.'],
    ['CHATWOOT_SECRET_KEY_BASE', 'Chatwoot Rails secret key; use a strong private value.'],
    ['N8N_ENCRYPTION_KEY', 'Encrypts saved n8n credentials; keep stable and private.'],
], widths=[3400, 5800])
heading('Client — client/.env.local', 2)
table([
    ['Variable', 'Purpose'],
    ['VITE_CHATWOOT_BASE_URL', 'Chatwoot base URL for loading its Website widget.'],
    ['VITE_CHATWOOT_WEBSITE_TOKEN', 'Website inbox token for the public Chatwoot widget.'],
], widths=[3400, 5800])
para('Docker Compose also defines Chatwoot/PostgreSQL/Redis/n8n runtime variables directly in docker-compose.yml. Change secrets via the documented root .env values, not by committing credentials.', color=GRAY, size=18)

page_break()
heading('7. Live Deployment Link')
table([
    ['Item', 'Submission value'],
    ['Live website/application', '[NOT DEPLOYED — ADD PUBLIC HTTPS URL AFTER DEPLOYMENT]'],
    ['Current development client', 'http://localhost:5173 (local only; not publicly accessible)'],
], widths=[3000, 6200])
para('The project context currently provides local run instructions only; no public deployment URL was supplied. Do not submit a localhost link as a live deployment.', color=GRAY, size=19)
heading('8. Technology Stack')
table([
    ['Technology', 'Purpose in the project'],
    ['React 18', 'Component-based user interface for the Retenzo dashboard and landing page.'],
    ['Vite', 'Frontend development server and production bundler.'],
    ['Node.js', 'JavaScript runtime for the API and tooling.'],
    ['Express 4', 'REST API routing, middleware, and HTTP server.'],
    ['MongoDB + Mongoose', 'Document database and schema/model layer for tenants, customers, orders, and automations.'],
    ['JWT + bcryptjs', 'Authentication tokens and password hashing.'],
    ['Nodemailer', 'SMTP email delivery; development fallback logs message output.'],
    ['WAHA', 'Self-hosted WhatsApp Web API used by Retenzo’s WhatsApp channel adapter.'],
    ['Chatwoot', 'Customer conversation inbox and optional Website chat widget.'],
    ['n8n', 'Workflow automation and webhook orchestration between services.'],
    ['PostgreSQL + Redis', 'Persistent Chatwoot database and background/cache infrastructure.'],
    ['Docker Compose', 'Local orchestration of MongoDB, WAHA, Chatwoot, n8n, PostgreSQL, and Redis.'],
    ['Jest + Supertest + mongodb-memory-server', 'API integration and automated tests using an in-memory MongoDB.'],
], widths=[3100, 6100])
heading('9. Final Submission Checklist')
for text in [
    'Replace the video and thumbnail placeholders with real, publicly accessible deliverables.',
    'Deploy the application and add its public HTTPS URL, or clearly confirm that no deployment is required.',
    'Verify the GitHub repository visibility and ensure all secret environment files are excluded.',
    'Test the documented install steps on a clean environment and confirm all shared links open without access requests.'
]: bullet(text)

# Section properties: A4 portrait, comfortable margins.
sect = el(body, W, 'sectPr')
el(sect, W, 'pgSz', {q(W, 'w'): '11906', q(W, 'h'): '16838'})
el(sect, W, 'pgMar', {q(W, 'top'): '900', q(W, 'right'): '1000', q(W, 'bottom'): '900', q(W, 'left'): '1000', q(W, 'header'): '400', q(W, 'footer'): '450', q(W, 'gutter'): '0'})

styles = ET.Element(q(W, 'styles'))
normal = el(styles, W, 'style', {q(W, 'type'): 'paragraph', q(W, 'styleId'): 'Normal'})
el(normal, W, 'name', {q(W, 'val'): 'Normal'})
rp = el(normal, W, 'rPr')
el(rp, W, 'rFonts', {q(W, 'ascii'): 'Aptos', q(W, 'hAnsi'): 'Aptos'})
el(rp, W, 'sz', {q(W, 'val'): '21'})
for lvl, size, color in [(1, 31, NAVY), (2, 24, BLUE)]:
    st = el(styles, W, 'style', {q(W, 'type'): 'paragraph', q(W, 'styleId'): f'Heading{lvl}'})
    el(st, W, 'name', {q(W, 'val'): f'heading {lvl}'})
    el(st, W, 'basedOn', {q(W, 'val'): 'Normal'})
    ppr = el(st, W, 'pPr')
    el(ppr, W, 'keepNext')
    srp = el(st, W, 'rPr')
    el(srp, W, 'b')
    el(srp, W, 'color', {q(W, 'val'): color})
    el(srp, W, 'sz', {q(W, 'val'): str(size)})
hyper = el(styles, W, 'style', {q(W, 'type'): 'character', q(W, 'styleId'): 'Hyperlink'})
el(hyper, W, 'name', {q(W, 'val'): 'Hyperlink'})

doc_rels = ET.Element(q(PR, 'Relationships'))
el(doc_rels, PR, 'Relationship', {'Id': 'rIdStyles', 'Type': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles', 'Target': 'styles.xml'})
for rid, target in relationships:
    el(doc_rels, PR, 'Relationship', {'Id': rid, 'Type': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink', 'Target': target, 'TargetMode': 'External'})

root_rels = ET.Element(q(PR, 'Relationships'))
el(root_rels, PR, 'Relationship', {'Id': 'rId1', 'Type': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument', 'Target': 'word/document.xml'})
content_types = ET.Element(q(CT, 'Types'))
el(content_types, CT, 'Default', {'Extension': 'rels', 'ContentType': 'application/vnd.openxmlformats-package.relationships+xml'})
el(content_types, CT, 'Default', {'Extension': 'xml', 'ContentType': 'application/xml'})
el(content_types, CT, 'Override', {'PartName': '/word/document.xml', 'ContentType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'})
el(content_types, CT, 'Override', {'PartName': '/word/styles.xml', 'ContentType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml'})

with ZipFile(OUT, 'w', ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', ET.tostring(content_types, encoding='utf-8', xml_declaration=True))
    z.writestr('_rels/.rels', ET.tostring(root_rels, encoding='utf-8', xml_declaration=True))
    z.writestr('word/document.xml', ET.tostring(doc, encoding='utf-8', xml_declaration=True))
    z.writestr('word/styles.xml', ET.tostring(styles, encoding='utf-8', xml_declaration=True))
    z.writestr('word/_rels/document.xml.rels', ET.tostring(doc_rels, encoding='utf-8', xml_declaration=True))

print(f'Created {OUT} ({OUT.stat().st_size:,} bytes)')
