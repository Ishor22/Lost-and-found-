# Test plan (spec §17)

Automated = runs in CI on every push (`backend/test`, `app/test`). Manual = must be done on a real device before each release; tick them off in the release PR/issue.

| # | Area | How | Status |
|---|---|---|---|
| 1 | Registration & login (incl. refresh rotation, bad password, suspended user) | Automated `api.test.ts › auth`, `admin` | Automated |
| 2 | Browsing without login | Automated (`browsing and posting`, widget test) | Automated |
| 3 | Both listing types | Automated (lost/found posting, matching) | Automated |
| 4 | Optional location fields (none / custom / recognised) | Automated | Automated |
| 5 | Location sorting & distance (Haversine, tiers, no invented distance) | Automated `unit.test.ts`, `api.test.ts › location sorting` | Automated |
| 6 | Image uploads (valid, fake file, > 4 MB, thumbnails, EXIF re-encode) | Automated; **also test camera + gallery on a device** | Automated + manual |
| 7 | Listing ownership (other user 403, anonymous 401, admin allowed) | Automated | Automated |
| 8 | Editing and deletion | Automated API; **manual** through the app UI | Both |
| 9 | Phone & private messaging (privacy, block, report, phone-only) | Automated API; **manual**: Call button opens dialer | Both |
| 10 | Status changes and visibility | Automated | Automated |
| 11 | Screen sizes (small 360×640, large phone, tablet; font scale 1.3; landscape) | **Manual** | Manual |
| 12 | Signed release APK installs and runs; no location permission | CI verifies signature + permissions; **manual install on a device** | Both |
| 13 | Pre-production DB backup | `npm run migrate:prod` makes a `pg_dump` first — **verify the dump file restores** (`pg_restore --list`) | Manual |
| 14 | Website and admin view in Chrome (role-based start page, view switching, lost role, lists, menu, search, distance, details, login, posting with photo, contact options, 320 px to desktop, demo removal) | Automated `website.test.ts` | Automated |
| 15 | Admin view in the app (same login, switching, role read from the server, lost role, demo deletion, 320 px to tablet) | Automated `app/test/admin_test.dart` | Automated |
| 16 | Demo listings (labels, no contact, not counted, single and bulk removal, real listings untouched) and first-time production setup | Automated `demo.test.ts` | Automated |
| 17 | Select Area, + button, Message and Call | Automated `website.test.ts`, `api.test.ts`, `app/test/area_post_contact_test.dart`; **camera, dialer and keyboard on a real phone are manual** | Both |
| 18 | District + specific location, posting before login (cancel, log in, register, ended session, double tap), sample pictures | Automated `api.test.ts`, `website.test.ts`, `app/test/area_post_contact_test.dart`, `api_and_screens_test.dart` | Automated |
| 19 | Download App page, QR code (decoded), version, APK redirect | Automated `website.test.ts`, `api.test.ts`; **installing on a phone is manual** | Both |

## Manual device checklist
- [ ] Fresh install → lists load without login; drawer shows only *Found Item* and *Lost Item*.
- [ ] Set browsing location "Thamel" → nearest items first, distances shown, items without location last with no distance.
- [ ] Register, post a lost item with photo + phone; post a found item with no photo or description (sample picture marked SAMPLE).
- [ ] Signed out: fill in the form with a camera photo → Post Item → log in → the item is posted with its photo.
- [ ] Second account: open the first account's listing → Call opens dialer; message arrives; first account sees bell badge.
- [ ] Second account cannot see edit/delete controls on someone else's listing.
- [ ] Mark returned → disappears from the default list; still visible under *My account › My listings*.
- [ ] Block and report from a conversation; an admin sees it under Reports.
- [ ] Android settings → App permissions shows **no** permissions (no location).
