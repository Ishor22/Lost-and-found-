# Data safety form – answers and why

Based on the source code of version 1.4.0. Read each answer before you enter it: you are responsible for the form.

## First questions

| Question | Answer | Why (source) |
|---|---|---|
| Does your app collect or share user data? | **Yes** | Accounts, listings and messages are sent to the server |
| Is all collected data encrypted in transit? | **Yes** | The app uses `https://found-and-lost-red.vercel.app` (`app/lib/config.dart`); release builds do not allow unencrypted traffic |
| Account creation methods | **Username and password** (email + password) | `backend/src/routes/auth.ts` |
| Account deletion URL | `https://found-and-lost-red.vercel.app/delete-account` | Page and in-app screen call `POST /auth/delete-account` |
| Can users ask for some data to be deleted without deleting the account? | **Yes** (optional question) | Users can delete listings; other requests by email to Baaghchal0@gmail.com |

## Data types to tick

All are **Collected: yes, Shared: no, processed ephemerally: no**.

| Play category → type | Required or optional | Purposes | What it is |
|---|---|---|---|
| Personal info → Name | Required | App functionality, Account management | Display name |
| Personal info → Email address | Required | Account management | Login |
| Personal info → User IDs | Required | App functionality, Account management | Internal account ID |
| Personal info → Phone number | Optional | App functionality | Only if the user adds it |
| Photos and videos → Photos | Optional | App functionality | Item photo chosen by the user |
| Messages → Other in-app messages | Optional | App functionality | Private messages about items |
| App activity → Other user-generated content | Optional | App functionality, Fraud prevention, security and compliance | Item descriptions, typed district and place, reports |

## Do not tick

- **Location (approximate or precise):** the app has no location permission and reads no device location. District and place describe an *item* and are typed by the user, so they are listed as user-generated content.
- **Device or other IDs, App activity → interactions, App info and performance:** there are no analytics, advertising or crash-reporting libraries (`app/pubspec.yaml`).
- **Financial info, Health, Contacts, Calendar, Audio, Files, Web browsing:** not used.

## Why "Shared: no"

Google does not count as sharing: service providers that process data for you (Vercel hosting and photo storage, Neon database), or information a user deliberately publishes or sends (public listings, a shown phone number, messages). Data is not sold and not used for ads.

## One thing to know

The server sees IP addresses (hosting logs and short-lived limits against abuse). They are not used to identify or locate people, and are described in the privacy policy.
