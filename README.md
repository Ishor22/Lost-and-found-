# Found & Lost

An Android app (Flutter) and REST backend (Node.js + TypeScript + PostgreSQL) that helps people in Nepal report lost items, report found items, and get belongings back to their owners.

```
app/       Flutter Android app
backend/   REST API, PostgreSQL migrations, admin dashboard (static web page at /admin)
docs/      Test plan and release checklist
.github/   CI (tests) and APK build workflows
```

## What it does

* **Two menu entries only:** *Found Item* and *Lost Item* (identical full-screen lists). Posting, account, messages and notifications live in the app bar / floating button, not the menu.
* **Browse without an account.** Registration/login is needed to post, edit, delete, mark returned, or send private messages.
* **Cards:** small photo on the left; name, location, short description and approximate distance on the right. Lists page with infinite scroll.
* **Location without GPS.** The app has no location permission at all. Users pick a browsing location (search or Province › District › Municipality › Place); the server computes the Haversine distance to each listing and sorts by priority tier (same place → nearby ≤ 5 km → same municipality → same district → other districts → not specified), then by real distance, then newest. Without a browsing location the list is newest-first. If either side lacks coordinates **no distance is shown**; the place name is shown instead.
* **Contact:** phone (owner decides whether the number is public) and private in-app messages, with block and report.
* **Listing status:** Active / Returned / Closed. Returned and closed items are hidden from default lists but stay available to the owner and admins.
* **Possible matches:** when a listing is created, similar opposite-type listings (name, category, description, recognised location) are suggested to both owners — clearly labelled as suggestions.
* **Admin dashboard** at `/admin` on the API host (separate page, not part of the app): stats, users (suspend/reinstate), lost/found listings (remove/restore/status), reports.

## Security & privacy design

| Concern | How it is handled |
|---|---|
| Passwords | bcrypt (cost 12) |
| Auth | 30-min JWT access token + rotating 30-day refresh token (stored hashed); suspension/role checked against the DB on every request |
| Ownership | Enforced in the API: edit/delete/status queries include `owner_id = caller` (admin bypass is explicit). Covered by tests |
| Phone numbers | Returned only if the owner enabled "show", or to the owner/admin |
| Messages | Only the two participants can read a conversation (others get 404); blocked users cannot message; no email/ID of the other party is exposed |
| Images | Decoded and re-encoded to WebP (JPEG/PNG/WebP only, ≤ 5 MB, ≤ 40 MP); EXIF/GPS metadata is stripped; thumbnail generated; random file names |
| Abuse | Rate limits on auth, posting (10/h), messages (20/min), reports; duplicate-post guard (same title in 10 min) |
| Location | No GPS permission, no background location, no tracking. Browsing location is chosen manually and stored on the device |
| Transport | Release APK requires `https://` (cleartext only allowed in debug builds) |

## Local development

Requirements: Node 20+, PostgreSQL 14+, Flutter 3.50.x (Android SDK for device builds).

```bash
# Backend
cd backend
npm ci
createdb foundlost
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/foundlost
npm run migrate && npm run seed:locations
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='at-least-12-chars' npm run create-admin
npm run dev                 # http://localhost:8080  (admin: /admin)
createdb foundlost_test && npm test

# App (Android emulator reaches the host as 10.0.2.2)
cd app
flutter pub get
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:8080
```

Test data: use throw-away accounts/listings; never copy production listings into development.

## Deploying the backend

See `backend/.env.example` for all settings. `Dockerfile` builds a production image.

```bash
npm run build
npm run migrate:prod          # takes a pg_dump backup into ./backups first, aborts if the backup fails
npm run seed:locations:prod   # idempotent
ADMIN_EMAIL=… ADMIN_PASSWORD=… npm run create-admin:prod
npm start
```

* Put it behind HTTPS (reverse proxy / platform). Set `TRUST_PROXY`, `PUBLIC_BASE_URL`, a 32+ char `JWT_SECRET`.
* Images: `STORAGE_DRIVER=s3` for S3 / Cloudflare R2 / MinIO (bucket should be publicly readable or fronted by a CDN, via `S3_PUBLIC_BASE_URL`). `local` writes to `UPLOAD_DIR` and suits a single server only.
* `pg_dump` must be installed where `migrate:prod` runs (the Docker image includes it).

## Releasing the Android APK (GitHub Actions)

1. Create an upload keystore once and keep it safe (losing it means you cannot update the app):
   `keytool -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
2. Repository **Secrets**: `ANDROID_KEYSTORE_BASE64` (`base64 -w0 upload-keystore.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. Repository **Variable**: `API_BASE_URL` = `https://your-api-host`.
4. Push a tag `v1.0.0` (or run *Build APK* manually). The workflow tests, builds, verifies the signature, checks that **no location permission** is present, and uploads `app-release.apk` (also attached to the GitHub release for tags).
5. Complete `docs/TESTING.md` on a real device before announcing the release.

## Known limitations / next steps

* **Notifications are in-app** (listed in the bell menu, refreshed every minute while the app is open). OS push notifications need a Firebase project (`google-services.json`) and an FCM sender hooked into `backend/src/lib/notify.ts`.
* The **location dataset is a starter set**: all 7 provinces and 77 districts, 59 municipalities and 43 popular places with approximate coordinates (provinces deliberately have none). Nepal has 753 local levels — add rows to `backend/src/locationData.ts` and re-run the seed (idempotent). Unlisted places can be typed as a custom place name (no distance is computed for those).
* No email verification or password reset yet.
* Admin accounts are created from the command line (`create-admin`), never through the app.
