# Account deletion

**Web link for Google Play Console:** https://found-and-lost-red.vercel.app/delete-account

## How a user deletes their account

**In the app:** open the app → profile icon (top right) → **Delete account** → enter the password → tick the box → **Delete my account**.

**On the web (no app needed):** open the link above → enter email and password → tick the box → **Delete my account**.

**Forgot the password:** the page asks the user to write from the account's email address to the developer email on Google Play. The app has no password reset, so such requests are yours to handle: check that the email comes from the account's address, then delete the account.

## What is deleted (immediately)

Name, email, password hash, phone number, the user's listings and photos, their conversations and messages (for both people), notifications, blocks, login sessions, reports they sent and reports about them or their listings.

## What can remain, and for how long

- Nothing is kept on purpose.
- An encrypted database backup, if one was made before a database change: up to 30 days.
- Hosting and database provider logs, recovery history and caches: until the provider removes them automatically.

## Not covered

Administrator accounts cannot be deleted this way, so that the service is not left without an administrator.
