# Google Play checklist

Nothing has been sent to Google Play. You submit it yourself.

## A. Create your permanent signing key (once, on your own computer)

This key is your **upload key**. Every update must be signed with it. Google keeps the final app signing key (Play App Signing, on by default); if you lose the upload key you can ask Google to reset it, but do not rely on that.

1. Install Java: https://adoptium.net (Temurin 17).
2. Open Terminal (Windows: PowerShell) and run:

       keytool -genkeypair -v -keystore foundlost-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload

   It asks for a password (choose a strong one) and your name and country. Press Enter if asked for a separate key password, so both are the same.
3. Turn the file into text and copy it:
   - Windows PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\foundlost-upload.jks")) | Set-Clipboard`
   - Mac: `base64 -i foundlost-upload.jks | pbcopy`
   - Linux: `base64 -w0 foundlost-upload.jks` and copy the output
4. Open https://github.com/Ishor22/Lost-and-found-/settings/secrets/actions → **New repository secret**, four times:

   | Name | Value |
   |---|---|
   | `ANDROID_KEYSTORE_BASE64` | the copied text |
   | `ANDROID_KEYSTORE_PASSWORD` | your password |
   | `ANDROID_KEY_ALIAS` | `upload` |
   | `ANDROID_KEY_PASSWORD` | the same password |

5. **Back up** `foundlost-upload.jks` and the password in two safe places (for example a password manager and a USB drive). Never put them in the repository, a chat or an email.

## B. Build the signed files

1. https://github.com/Ishor22/Lost-and-found-/actions/workflows/build-apk.yml → **Run workflow** → tick *release* → **Run workflow**.
2. When it is green, download from the release `v1.4.0`:
   - https://github.com/Ishor22/Lost-and-found-/releases/download/v1.4.0/app-release.aab (for Google Play)
   - https://github.com/Ishor22/Lost-and-found-/releases/download/v1.4.0/app-release.apk (for testing)
3. Install the APK on your phone (uninstall the older test app first: it has a different signature) and try: register, log in, post with a photo, message, call, delete a test account.

For later updates raise `version:` in `app/pubspec.yaml`; the number after `+` must be higher each upload.

## C. Play Console

- [ ] Developer account and identity verification done
- [ ] Create app: name **Found & Lost**, language English, App, Free. Package name: `np.foundlost.found_and_lost`
- [ ] Store listing: texts from `store-description.txt`, `play-store-icon-512.png`, `play-store-feature-graphic-1024x500.png`, screenshots
- [ ] Contact email (Store settings → Store listing contact details): **Baaghchal0@gmail.com**. The website tells users to write there, so read it
- [ ] Website: https://found-and-lost-red.vercel.app
- [ ] Privacy policy: https://found-and-lost-red.vercel.app/privacy-policy
- [ ] Ads: **No** (no advertising library in the app)
- [ ] App access: **Some functionality is restricted**. Create a normal (not administrator) account only for reviewers and enter its email and password in Play Console only. Instructions: "Browsing needs no login. To post or message, tap the profile icon and log in. To message, open a real listing posted by another user."
- [ ] Before review, post one or two clearly labelled test listings from a second account so the reviewer can try messaging (remove them afterwards)
- [ ] Data safety: follow `data-safety-guide.md`
- [ ] Account deletion URL: https://found-and-lost-red.vercel.app/delete-account
- [ ] Content rating (IARC): category *Social / communication*; users can interact and exchange content: **Yes**; shares the user's current physical location: **No**; digital purchases: **No**; violence, sexual content, gambling, drugs, strong language provided by the app: **No**. Users can report and block: **Yes**
- [ ] Target audience: **18 and over** (matches the privacy policy)
- [ ] Category: **Lifestyle**
- [ ] News app, health app, financial features, government app: **No**
- [ ] Countries: Nepal (add others if you want)

## D. Testing rule for new personal accounts

If your developer account is **personal** and was created after 13 November 2023, Google requires a **closed test with at least 12 testers, opted in for 14 days in a row**, before you can ask for production access. Organisation accounts are exempt. Upload the AAB to *Testing → Closed testing* first.
https://support.google.com/googleplay/android-developer/answer/14151465

## E. Ongoing duties

Check reported listings and users in the admin view and act on them. Google requires apps with user content to moderate it.
