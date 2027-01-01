# 4Game

Rugby tournaments: team registration, fixtures, live scores, standings and a knockout bracket.

- `server.js`, `src/`: the API (Express and MongoDB), hosted on Render
- `admin/`: the website (React), hosted on Vercel. One address, three parts:
  - `/`: the app for fans, teams and referees. It installs on a phone from the browser.
  - `/#/dashboard`: the dashboard for organisers and admins
  - `/#/screen/ID`: a big screen for the field, opened from the dashboard
- `android/`: the Android app, a small shell that opens the website. Build it with `android/build.sh`. Website changes reach it without a new APK.

Referees can score without internet. Taps wait on the phone and are sent when it is back.

Texts are in English in the code. Bahasa Melayu is in `admin/src/ms.json`, and a test fails if a text is missing there.

## Settings on Render

| Name | Value |
| --- | --- |
| `MONGODB_URI` | Connection string from MongoDB Atlas |
| `JWT_SECRET` | A long random text, at least 16 characters. Without it, everyone must sign in again after each restart. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first admin account, made when the server starts. Changing the password here resets that account. |

The website finds the API through `REACT_APP_API_URL` in `admin/.env.production`. A value set on Vercel wins over it.

## Before a public launch

Set these on Vercel. The privacy notice and the terms (`admin/src/Legal.jsx`) show them.

| Name | Value |
| --- | --- |
| `REACT_APP_OPERATOR_NAME` | The person or business that runs the site |
| `REACT_APP_OPERATOR_CONTACT` | An email or phone number for questions about personal data |

Adding adverts, analytics or payments changes the privacy notice too.

## Run it on your computer

Put the settings above in a file named `.env`, then:

    npm install && npm run dev
    cd admin && npm install && npm start

The API uses port 3000, so accept the other port that the website offers.

## Tests

`npm test` starts its own temporary MongoDB. The first run downloads it.
