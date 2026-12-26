# 4Game

Rugby tournaments: team registration, fixtures, live scores, standings and a knockout bracket.

- `server.js`, `src/`: the API (Express and MongoDB), hosted on Render
- `admin/`: the website for fans, organisers and referees (React), hosted on Vercel

## Settings on Render

| Name | Value |
| --- | --- |
| `MONGODB_URI` | Connection string from MongoDB Atlas |
| `JWT_SECRET` | A long random text, at least 16 characters. Without it, everyone must sign in again after each restart. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first admin account, made when the server starts. Changing the password here resets that account. |

The website finds the API through `REACT_APP_API_URL` in `admin/.env.production`. A value set on Vercel wins over it.

## Run it on your computer

Put the settings above in a file named `.env`, then:

    npm install && npm run dev
    cd admin && npm install && npm start

The API uses port 3000, so accept the other port that the website offers.

## Tests

`npm test` starts its own temporary MongoDB. The first run downloads it.
