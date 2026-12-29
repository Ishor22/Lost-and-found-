# Found & Lost

An Android app (Flutter) and REST backend (Node.js + TypeScript + PostgreSQL) that helps people in Nepal report lost items, report found items, and get belongings back to their owners.

```
app/       Flutter Android app
backend/   REST API (Vercel serverless), PostgreSQL migrations, public website (public/) with the admin view (public/admin)
docs/      Test plan and release checklist
.github/   CI (tests) and APK build workflows
```

## What it does

* **Two menu entries only:** *Found Item* and *Lost Item* (identical full-screen lists). The same two sections are in the bottom bar. Posting, messages, notifications and the user's own listings are behind the profile icon; sorting, browsing area and category filter behind the sort label.
* **Browse without an account.** Registration/login is needed to post, edit, delete, mark returned, or send private messages.
* **Cards:** small photo on the left; name, location, short description and approximate distance on the right. Lists page with infinite scroll.
* **Location without GPS.** The app has no location permission at all. Users pick a browsing location (search or Province › District › Municipality › Place); the server computes the Haversine distance to each listing and sorts by priority tier (same place → nearby ≤ 5 km → same municipality → same district → other districts → not specified), then by real distance, then newest. Without a browsing location the list is newest-first. If either side lacks coordinates **no distance is shown**; the place name is shown instead.
* **Contact:** phone (owner decides whether the number is public) and private in-app messages, with block and report.
* **Listing status:** Active / Returned / Closed. Returned and closed items are hidden from default lists but stay available to the owner and admins.
* **Possible matches:** when a listing is created, similar opposite-type listings (name, category, description, recognised location) are suggested to both owners — clearly labelled as suggestions.
* **Website** with the same green and white design, screens and API as the Android app.
* **Select Area** (website and app): a district from the list, and optionally words of the specific location. Filters both lists (`districtId` and `place` of `GET /listings`; capitals and spaces do not matter), is remembered on the device and can be cleared. Separate from "Nearby first", which only sorts.
* **Green + button:** opens the form of the open list (Post Found Item / Post Lost Item) without a question or a login. A login or registration is only asked for when the finished form is sent; the form with its photo is kept in memory and then posted by itself. Every form has its own id (`submissionId`), so sending it twice gives one listing.
* **Location of an item:** a district and a specific location (typed). When the text starts with a place or municipality the database knows in that district, the listing is linked to it for distances. Listings from earlier versions keep their location as it is.
* **Sample pictures:** one picture for each of 62 common items (`backend/src/samples.ts`, files in `backend/public/samples/`). The server chooses it from the item name; names it does not know get none. Used only when there is no photo, always marked SAMPLE, and stored as `sample:<key>`, so the API can tell it from a photo (`imageType`). To add one: put `<key>.webp` (800×640) in the folder and a line in `samples.ts`; the tests check that both exist. Sources: `backend/public/samples/LICENSE.txt`.
* **Message and Call:** every opened item shows both. Message continues the earlier conversation about that item. Call opens the phone app with the number the poster chose to show; it is greyed out without one. Lists never contain phone numbers.
* **Download App:** public page `/download` (menu item for everybody) with the APK button and a QR code. The QR code (`public/download-qr.svg`, also on the printed poster) contains only the address of that page, so it never changes; **keep the addresses `/download` and `/download/apk` working**. `/download/apk` forwards to the APK named in `backend/src/appRelease.ts`. For a new version change `version` (and `apkUrl` if it differs) there, the version in `public/download.html` and `app/pubspec.yaml`; the tests compare the three. The release must be publicly downloadable: making this repository private breaks the download. Poster: `backend/poster/poster.html`, made into `public/poster/` with `node poster/make.cjs`.
* **Demo listings:** 10 found and 10 lost examples (`backend/src/demoData.ts`), stored in the database with `is_demo = true` and labelled DEMO everywhere. They have no phone number, cannot be contacted, never match real reports and are not counted as activity. An admin can delete them one by one or use *Demo Listings → Delete all demo listings*, which only ever deletes rows with `is_demo`. Once removed they are not added again. Photos are CC BY 2.0, see `backend/demo/PHOTO_CREDITS.md`.
* **One website, one app, one login.** The server returns the account's role. Users get the normal pages; administrators land in the admin view (overview, found/lost listings, demo listings, users, reports) and can switch between *User view* and *Admin view* in the menu or on the account page. The role only selects the screens: every `/api/v1/admin/*` request is checked on the server, and the app never stores the role. Website: `public/admin/admin.js`, fetched only after the server confirmed the role, using the shared `site.css` and `common.js`. App: `lib/screens/admin/`, using the shared widgets in `lib/widgets/`. The old address `/admin` forwards to the website.

## Security & privacy design

| Concern | How it is handled |
|---|---|
| Passwords | bcrypt (cost 12) |
| Auth | 30-min JWT access token + rotating 30-day refresh token (stored hashed); suspension/role checked against the DB on every request |
| Ownership | Enforced in the API: edit/delete/status queries include `owner_id = caller` (admin bypass is explicit). Covered by tests |
| Phone numbers | Returned only if the owner enabled "show", or to the owner/admin |
| Messages | Only the two participants can read a conversation (others get 404); blocked users cannot message; no email/ID of the other party is exposed |
| Images | Decoded and re-encoded to WebP (JPEG/PNG/WebP only, ≤ 4 MB, ≤ 40 MP); EXIF/GPS metadata is stripped; thumbnail generated; random file names |
| Abuse | Rate limits on auth, posting (10/h), messages (20/min), reports; duplicate-post guard (same title in 10 min) |
| Location | No GPS permission, no background location, no tracking. Browsing location and area are chosen manually and stored on the device |
| Transport | Release APK requires `https://` (cleartext only allowed in debug builds) |

## Local development

Requirements: Node 20+, PostgreSQL 14+, Flutter 3.50.x (Android SDK for device builds).

```bash
# Backend
cd backend
npm ci
createdb foundlost
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/foundlost
npm run migrate && npm run seed:locations && npm run seed:demo
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at-least-12-chars' npm run create-admin
npm run dev                 # http://localhost:8080  (log in as the admin to see the admin view)
createdb foundlost_test && npm test   # website tests need Chrome, or CHROME_PATH=/path/to/chromium

# App (Android emulator reaches the host as 10.0.2.2)
cd app
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080
```

Test data: use throw-away accounts/listings; never copy production listings into development.

## Hosting (Vercel + Neon + Vercel Blob)

| Piece | Service |
|---|---|
| Website, REST API (`/api/v1/*`), admin view | Vercel project `found-and-lost` (root directory `backend`, API runs as one serverless function: `backend/api/index.ts`) |
| PostgreSQL | Neon (use the **pooled** `DATABASE_URL`) |
| Item photos | Vercel Blob (public store; write access only on the server) |

Environment variables (Vercel → Project → Settings → Environment Variables):

| Name | Source |
|---|---|
| `DATABASE_URL` | added automatically when the Neon integration is connected to the project |
| `BLOB_STORE_ID` (or `BLOB_READ_WRITE_TOKEN` on older stores) | added automatically when a public Blob store is connected to the project; with `BLOB_STORE_ID` the server uses short-lived Vercel OIDC credentials, so there is no write token to leak |
| `JWT_SECRET` | 32+ random characters (already set as a sensitive variable) |
| `TRUST_PROXY=1` | set |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | your admin login (12+ characters, mark as Sensitive); only used to create the first admin, delete both afterwards |

Photos are uploaded to the API (multipart, max 4 MB because of Vercel Hobby's 4.5 MB request limit; the apps downscale first), validated and re-encoded with `sharp` (EXIF stripped), then stored with `@vercel/blob` using server-side credentials. Blob URLs are stored in PostgreSQL and the images are deleted from Blob when a listing is deleted or its photo is replaced.

Deployments: pushing to the repository's production branch deploys automatically (Vercel Git integration). Database changes go through `.github/workflows/migrate-db.yml` (backup → verify → encrypt → migrate → seed); it needs the repository secrets `DATABASE_URL_UNPOOLED` and `BACKUP_PASSPHRASE`. Backups are encrypted because this repository is public.

**First-time setup is automatic.** Connect an empty Neon database and a public Blob store to the project, set the two admin variables and redeploy. The production build (`backend/src/vercelBuild.ts`) then creates the tables, adds the locations and demo listings and creates the admin. It never touches a database that has other tables in it, and once there is data it refuses new migrations until the backup workflow above has run. Without a database the site still deploys, and the lists show an error.

## Releasing the Android APK (GitHub Actions)

1. Create an upload keystore once and keep it safe (losing it means you cannot update the app):
   `keytool -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Repository **Secrets**: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload-keystore.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. (Optional) Repository **Variable** `API_BASE_URL`; the default is the production Vercel URL.
4. Push a tag `v1.0.0` (or run *Build APK* manually). The workflow tests, builds, verifies the signature, checks that **no location permission** is present, and uploads `app-release.apk` (also attached to the GitHub release for tags).
5. Complete `docs/TESTING.md` on a real device before announcing the release.

## Known limitations / next steps

* **Notifications are in-app** (listed under the profile icon, which shows the unread count, refreshed every minute while the app is open). OS push notifications need a Firebase project (`google-services.json`) and an FCM sender hooked into `backend/src/lib/notify.ts`.
* **Location dataset:** all 7 provinces, 77 districts and 753 local levels, plus 61 well-known places. The list of places is not complete; unlisted ones can be typed as a custom place name (no distance is computed for those). Local-level coordinates are centre points, so distances are approximate. Boundary data: © OKNP LocalBoundaries, CC BY 4.0. Add places in `backend/src/locationData.ts` and re-run the seed (idempotent).
* No email verification or password reset yet.
* Admin accounts are created from the command line (`npm run create-admin`) or by the first production build, never through the app.
