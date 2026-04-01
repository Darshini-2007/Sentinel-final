# Sentinel AI – Disaster Prediction & Early Warning System

Full-stack demo that simulates AI-powered disaster prediction with live dashboards, alerting, and weather API data sources.

## Project Structure

```
/sentinel-ai
  /frontend   React + Tailwind + Recharts
  /backend    Flask API
  /model      ML training scripts
  /dataset    Sample CSV data
```

## Pages

- Home
- Data Sources (Weather API)
- Live Dashboard
- Prediction Lab
- Alerts
- About
- Login (collects name and phone before access)

## Frontend

From `frontend`:

```
npm install
npm run dev
```

Create a `.env` file in `frontend` if your backend runs on a different host:

```
VITE_API_URL=http://localhost:8000
VITE_OPENWEATHER_API_KEY=YOUR_OPENWEATHER_KEY
```

## Backend (Lite Mode)

From `backend`:

```
py -m pip install -r requirements.txt
py app.py
```

## WhatsApp Alerts (Client-Side Link)

Alerts open WhatsApp Web with a prefilled message using the phone number saved at login.
This requires the browser to allow popups for the site.

## Weather API Sources (used in UI)

- OpenWeather Current Weather API (precipitation, wind, humidity)

## Deployment

- Frontend: Netlify
- Backend: Render or Railway

```
POST /predict
{
  "rainfall": 250,
  "river_level": "high",
  "wind_speed": 80
}

Response:
{
  "risk": "HIGH",
  "probability": 0.87
}
```
