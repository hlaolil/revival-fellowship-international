# Revival Fellowship International – Website

Express + EJS website for Revival Fellowship International (Butha-Buthe, Lesotho), with a password-protected admin panel backed by MongoDB.

## Running locally

```bash
npm install
npm run dev      # or: npm start
```

The site runs on http://localhost:3000. Styles are pre-built with Tailwind: after changing classes in `views/`, run `npm run build:css` (or `npm run watch:css` while editing) and commit `public/styles/site.css`. Vercel also runs this automatically through the `vercel-build` script. Without `MONGODB_URI` the public pages fall back to the JSON files in `data/` (read-only); the admin panel and enquiry form need MongoDB.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string. Empty collections are seeded from `data/*.json` on first connect. |
| `ADMIN_PASSWORD` | Password for `/admin`. **Set this in production** – the built-in default is only for local use. |
| `DISCIPLES_PASSWORD` | Password members use to read the sessions at `/disciples`. **Set this in production.** |
| `FACILITATOR_PASSWORD` | Password facilitators use for the register and the rubric scores. **Set this in production.** |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Optional: email a notification for each enquiry. |
| `NOTIFY_EMAIL` | Address that receives enquiry notifications. |

## Pages

| Public | Admin (`/admin`) |
| --- | --- |
| `/` Home, `/visit` Plan Your Visit, `/about`, `/ministries` (+ detail pages), `/events` church calendar, `/sermons`, `/news` (+ articles), `/gallery`, `/join` → `/inquire`, `/give` (when switched on) | Dashboard, Enquiries (filter, mark handled, CSV export), Events (incl. monthly repeats such as "1st Sunday"), Ministries, Testimonials, News, Sermons, Gallery, Home page content (announcement banner, scripture, pastor's message), Site Settings (contact details, social links, service times, giving details) |

`/sitemap.xml` and `/robots.txt` are generated automatically.

## Growing as Disciples (`/disciples`)

The 116-session discipleship course, for members to read on their phones and for facilitators to
keep the register. It is password-protected and excluded from search engines.

Three levels of access, each a signed cookie that lasts 30 days:

| Level | Password | Can do |
| --- | --- | --- |
| Member | `DISCIPLES_PASSWORD` | Read every session, the schedule and the rubric |
| Facilitator | `FACILITATOR_PASSWORD` | The above, plus fill in the register and enter rubric scores |
| Admin | `ADMIN_PASSWORD` (the normal `/admin` login) | The above, plus create life groups and their rosters |

### The content

All 116 sessions live in `data/curriculum/` as JSON, extracted from the Word originals:
`adult.json`, `children-en.json`, `children-se.json`, plus `components.json`, `schedule.json` and
`rubric.json`. The course content is fixed, so it is kept in files rather than the database.
Re-generate these only if the Word books change.

Each session can be read in three books — adult, children's (English) and *Buka ea Bana* (Sesotho).
Knowledge-check questions are answerable on screen and show the right answer. The adult book has
questions for sessions 1–29 only; sessions 30–116 show a short note instead, until those are written.

### Life groups and the register

Set groups up in the admin panel under **Life Groups**: give the group a name and facilitator, then
type the members in, or import them from the membership forms that already name that life group.

Facilitators then open `/disciples/register`, pick their group and the session, and tick the boxes
from the printed register — Present (not engaged 1, engaged 2, visitor 1), Absent (read or heard 1,
responded 1), plus one point if the meeting started on time. Totals add up as they tick.

`/disciples/scores` shows all eleven components for a group. Criteria A, B and C are typed in at the
end of each component; criterion D adds itself up from that component's registers.

Collections used: `groups` (with their members), `registers`, `rubric_scores`.

## Images

Admin forms have an **Upload Photo** button: the browser resizes the photo (max 1600px) and it is stored in MongoDB (`media` collection) and served from `/media/<id>`. Uploaded photos are removed when the item using them is deleted or given a new photo. You can also type a filename from `public/images/` (e.g. `service.jpg`) or paste a full `https://` image link.

## Admin login

Sessions last 8 hours. After 5 wrong passwords from the same address, login is blocked for 15 minutes.

## Deployment

Configured for Vercel (`vercel.json`). Set the environment variables above in the Vercel project settings.
