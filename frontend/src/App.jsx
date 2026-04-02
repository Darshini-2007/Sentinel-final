
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  BrowserRouter,
  NavLink,
  Outlet,
  Route,
  Routes,
  useNavigate
} from "react-router-dom";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";
const OPENWEATHER_KEY = import.meta.env.VITE_OPENWEATHER_API_KEY || "";
const AUTO_WA_COOLDOWN_MS = 5 * 60 * 1000;
const LAST_DEVICE_COORDS_KEY = "sentinelLastDeviceCoords";

const riverLabels = ["low", "medium", "high"];

const initialLive = {
  rainfall: 120,
  riverLevel: "medium",
  windSpeed: 55,
  humidity: 60
};

const fallbackCoords = {
  lat: 0,
  lon: 0,
  label: "Location not set"
};

const computeRiskScore = ({ rainfall, riverLevel, windSpeed, humidity = 60 }) => {
  const rainScore = Math.min(rainfall / 250, 1);
  const windScore = Math.min(windSpeed / 120, 1);
  const riverScore = riverLevel === "high" ? 1 : riverLevel === "medium" ? 0.6 : 0.2;
  const drynessScore = Math.min((100 - humidity) / 100, 1);
  return 0.45 * rainScore + 0.3 * windScore + 0.15 * riverScore + 0.1 * drynessScore;
};

const computeRiskLevel = (score) => {
  if (score >= 0.7) return "HIGH";
  if (score >= 0.45) return "MEDIUM";
  return "LOW";
};

const computeProbability = (score) => Math.max(0.15, Math.min(0.95, 0.2 + score * 0.75));

const ruleBasedRisk = ({ rainfall, riverLevel, windSpeed, humidity }) => {
  const score = computeRiskScore({ rainfall, riverLevel, windSpeed, humidity });
  return { risk: computeRiskLevel(score), probability: computeProbability(score) };
};

const chooseDisasterType = ({ rainfall, windSpeed, riverLevel, humidity }) => {
  if (windSpeed > 80) return "Cyclone";
  if (rainfall > 170 || riverLevel === "high") return "Flood";
  if (humidity < 30 && rainfall < 20) return "Wildfire";
  if (rainfall < 60 && windSpeed < 35 && humidity > 35 && humidity < 70) return "Earthquake";
  return "Drought";
};

const riskScoreFromLive = (rainfall, windSpeed, riverLevel) =>
  Math.round(
    (rainfall / 300) * 60 +
      (windSpeed / 120) * 30 +
      (riverLevel === "high" ? 10 : riverLevel === "medium" ? 6 : 2)
  );

const deriveRiverLevel = (rainfall) => {
  if (rainfall > 200) return "high";
  if (rainfall > 100) return "medium";
  return "low";
};

const capabilities = [
  {
    title: "Sensor Mesh",
    description: "River gauges, rainfall radars, and wind buoys stream data every 60 seconds.",
    metric: "2,450 sensors"
  },
  {
    title: "Weather Models",
    description: "Forecasted precipitation, wind, and humidity fused into a risk signal.",
    metric: "Hourly feeds"
  },
  {
    title: "AI Prediction",
    description: "Ensemble risk scoring with continuous calibration and alerts.",
    metric: "< 2s latency"
  }
];

const responseTeams = [
  {
    title: "Emergency Broadcast",
    description: "WhatsApp, siren, and app notifications with localized instructions."
  },
  {
    title: "Infrastructure Control",
    description: "Dynamic dam release, gate control, and evacuation routing."
  },
  {
    title: "Incident Command",
    description: "Unified coordination dashboard for state agencies and NGOs."
  }
];

const emergencyKitBase = [
  "Drinking water (3 days)",
  "Non-perishable food (3 days)",
  "Flashlight and batteries",
  "First aid kit and medicines",
  "Power bank and charging cable",
  "ID copies and emergency cash"
];

const emergencyKitByDisaster = {
  Flood: ["Waterproof bag", "Rubber boots", "Life jacket", "Portable radio"],
  Cyclone: ["Helmet", "Whistle", "Tarpaulin sheet", "Battery radio"],
  Wildfire: ["N95 masks", "Safety goggles", "Fire blanket", "Long-sleeve clothing"],
  Earthquake: ["Sturdy shoes", "Emergency whistle", "Dust masks", "Gloves"],
  Drought: ["Water storage cans", "ORS packets", "Sun hats", "Water purifier tablets"]
};

const highRiskKitExtras = ["Emergency contact list", "Child care essentials", "Backup SIM card"];

const getEmergencyKit = (disasterType, risk) => {
  const specific = emergencyKitByDisaster[disasterType] || [];
  const merged = [
    ...emergencyKitBase,
    ...specific,
    ...(risk === "HIGH" ? highRiskKitExtras : [])
  ];
  return merged.filter((item, index) => merged.indexOf(item) === index);
};

const buildAssistantGuidance = (
  question,
  { risk = "LOW", disasterType = "Flood", locationLabel = "Current location", userName = "User" }
) => {
  const input = question.toLowerCase();
  const riskLine = `Current risk is ${risk} for ${disasterType} in ${locationLabel}.`;

  if (input.includes("evac") || input.includes("leave") || input.includes("route")) {
    return `${riskLine} Follow official evacuation routes, move with essentials only, and avoid low-lying roads. Keep family members together and share your live location with one trusted contact.`;
  }
  if (input.includes("kit") || input.includes("bag") || input.includes("pack")) {
    return `${riskLine} Start with water, food, torch, medicines, and ID copies. Add ${disasterType.toLowerCase()}-specific items from the Emergency Kit panel and keep one small grab-bag ready near your exit door.`;
  }
  if (input.includes("safe") || input.includes("now") || input.includes("do")) {
    if (risk === "HIGH") {
      return `${riskLine} Act now: shift to safer shelter, charge phones, keep emergency kit ready, and monitor alerts every 15 minutes.`;
    }
    if (risk === "MEDIUM") {
      return `${riskLine} Stay prepared: review your response plan, keep transport and power backup ready, and avoid unnecessary travel in vulnerable zones.`;
    }
    return `${riskLine} You are in a safer window. Keep monitoring updates, keep emergency numbers handy, and maintain a ready kit.`;
  }
  if (input.includes("family") || input.includes("contact") || input.includes("children")) {
    return `${riskLine} Set one family check-in point, one out-of-area emergency contact, and a simple message code (SAFE / NEED HELP / MOVING).`;
  }

  return `${riskLine} ${userName}, I recommend: 1) verify alerts and weather updates, 2) keep emergency kit near, 3) follow local authority guidance first.`;
};

const weatherSources = [
  {
    hazard: "Flood",
    name: "OpenWeather Current Weather API",
    source: "OpenWeather",
    description: "Current precipitation observations used to detect extreme rainfall and flood triggers.",
    link: "https://openweathermap.org/current",
    inputs: "Rain volume (1h), precipitation"
  },
  {
    hazard: "Cyclone",
    name: "OpenWeather Current Weather API",
    source: "OpenWeather",
    description: "Current wind speed observations for cyclone intensity monitoring.",
    link: "https://openweathermap.org/current",
    inputs: "Wind speed"
  },
  {
    hazard: "Wildfire",
    name: "OpenWeather Current Weather API",
    source: "OpenWeather",
    description: "Temperature, humidity, and wind inputs to estimate fire-weather risk.",
    link: "https://openweathermap.org/current",
    inputs: "Temperature, humidity, wind speed"
  },
  {
    hazard: "Drought",
    name: "OpenWeather Current Weather API",
    source: "OpenWeather",
    description: "Current precipitation and temperature snapshots used to estimate drought stress.",
    link: "https://openweathermap.org/current",
    inputs: "Rain volume, temperature"
  }
];

const locationOptions = [
  { id: "andhra-pradesh", label: "Andhra Pradesh (Amaravati), IN", lat: 16.5062, lon: 80.648 },
  { id: "arunachal-pradesh", label: "Arunachal Pradesh (Itanagar), IN", lat: 27.0844, lon: 93.6053 },
  { id: "assam", label: "Assam (Dispur), IN", lat: 26.1433, lon: 91.7898 },
  { id: "bihar", label: "Bihar (Patna), IN", lat: 25.5941, lon: 85.1376 },
  { id: "chhattisgarh", label: "Chhattisgarh (Raipur), IN", lat: 21.2514, lon: 81.6296 },
  { id: "goa", label: "Goa (Panaji), IN", lat: 15.4909, lon: 73.8278 },
  { id: "gujarat", label: "Gujarat (Gandhinagar), IN", lat: 23.2156, lon: 72.6369 },
  { id: "haryana", label: "Haryana (Chandigarh), IN", lat: 30.7333, lon: 76.7794 },
  { id: "himachal-pradesh", label: "Himachal Pradesh (Shimla), IN", lat: 31.1048, lon: 77.1734 },
  { id: "jharkhand", label: "Jharkhand (Ranchi), IN", lat: 23.3441, lon: 85.3096 },
  { id: "karnataka", label: "Karnataka (Bengaluru), IN", lat: 12.9716, lon: 77.5946 },
  { id: "kerala", label: "Kerala (Thiruvananthapuram), IN", lat: 8.5241, lon: 76.9366 },
  { id: "madhya-pradesh", label: "Madhya Pradesh (Bhopal), IN", lat: 23.2599, lon: 77.4126 },
  { id: "maharashtra", label: "Maharashtra (Mumbai), IN", lat: 19.076, lon: 72.8777 },
  { id: "manipur", label: "Manipur (Imphal), IN", lat: 24.817, lon: 93.9368 },
  { id: "meghalaya", label: "Meghalaya (Shillong), IN", lat: 25.5788, lon: 91.8933 },
  { id: "mizoram", label: "Mizoram (Aizawl), IN", lat: 23.7271, lon: 92.7176 },
  { id: "nagaland", label: "Nagaland (Kohima), IN", lat: 25.6747, lon: 94.11 },
  { id: "odisha", label: "Odisha (Bhubaneswar), IN", lat: 20.2961, lon: 85.8245 },
  { id: "punjab", label: "Punjab (Chandigarh), IN", lat: 30.7333, lon: 76.7794 },
  { id: "rajasthan", label: "Rajasthan (Jaipur), IN", lat: 26.9124, lon: 75.7873 },
  { id: "sikkim", label: "Sikkim (Gangtok), IN", lat: 27.3389, lon: 88.6065 },
  { id: "tamil-nadu", label: "Tamil Nadu (Chennai), IN", lat: 13.0827, lon: 80.2707 },
  { id: "telangana", label: "Telangana (Hyderabad), IN", lat: 17.385, lon: 78.4867 },
  { id: "tripura", label: "Tripura (Agartala), IN", lat: 23.8315, lon: 91.2868 },
  { id: "uttar-pradesh", label: "Uttar Pradesh (Lucknow), IN", lat: 26.8467, lon: 80.9462 },
  { id: "uttarakhand", label: "Uttarakhand (Dehradun), IN", lat: 30.3165, lon: 78.0322 },
  { id: "west-bengal", label: "West Bengal (Kolkata), IN", lat: 22.5726, lon: 88.3639 }
];

const regions = [
  { id: "andhra-pradesh", name: "Andhra Pradesh" },
  { id: "arunachal-pradesh", name: "Arunachal Pradesh" },
  { id: "assam", name: "Assam" },
  { id: "bihar", name: "Bihar" },
  { id: "chhattisgarh", name: "Chhattisgarh" },
  { id: "goa", name: "Goa" },
  { id: "gujarat", name: "Gujarat" },
  { id: "haryana", name: "Haryana" },
  { id: "himachal-pradesh", name: "Himachal Pradesh" },
  { id: "jharkhand", name: "Jharkhand" },
  { id: "karnataka", name: "Karnataka" },
  { id: "kerala", name: "Kerala" },
  { id: "madhya-pradesh", name: "Madhya Pradesh" },
  { id: "maharashtra", name: "Maharashtra" },
  { id: "manipur", name: "Manipur" },
  { id: "meghalaya", name: "Meghalaya" },
  { id: "mizoram", name: "Mizoram" },
  { id: "nagaland", name: "Nagaland" },
  { id: "odisha", name: "Odisha" },
  { id: "punjab", name: "Punjab" },
  { id: "rajasthan", name: "Rajasthan" },
  { id: "sikkim", name: "Sikkim" },
  { id: "tamil-nadu", name: "Tamil Nadu" },
  { id: "telangana", name: "Telangana" },
  { id: "tripura", name: "Tripura" },
  { id: "uttar-pradesh", name: "Uttar Pradesh" },
  { id: "uttarakhand", name: "Uttarakhand" },
  { id: "west-bengal", name: "West Bengal" }
];

const buildInitialRegionData = () => {
  const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return regions.reduce((acc, region) => {
    const rainfall = Number((40 + Math.random() * 220).toFixed(1));
    const windSpeed = Number((10 + Math.random() * 90).toFixed(1));
    const humidity = Number((30 + Math.random() * 60).toFixed(0));
    const riverLevel = riverLabels[Math.floor(Math.random() * riverLabels.length)];
    const riskScore = riskScoreFromLive(rainfall, windSpeed, riverLevel);

    acc[region.id] = {
      live: { rainfall, windSpeed, riverLevel, humidity },
      riskData: [{ time: timestamp, risk: riskScore }],
      rainData: [{ time: timestamp, rainfall }],
      windData: [{ time: timestamp, windSpeed }],
      humidityData: [{ time: timestamp, humidity }]
    };
    return acc;
  }, {});
};

const fetchLocationOnce = (options) =>
  new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });

const explainLocationError = (error) => {
  if (!error) return "Unable to get current location.";
  if (error.code === 1) {
    return "Location permission denied. Allow location access for this site and retry.";
  }
  if (error.code === 2) {
    return "Location unavailable. Turn on GPS and internet, then retry.";
  }
  if (error.code === 3) {
    return "Location request timed out. Retry once in open sky for better GPS lock.";
  }
  return error.message || "Unable to get current location.";
};

const readCachedDeviceCoords = () => {
  try {
    const cached = localStorage.getItem(LAST_DEVICE_COORDS_KEY);
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    const lat = Number(parsed?.lat);
    const lon = Number(parsed?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return { lat, lon, label: "Last Known Device Location" };
  } catch (error) {
    return null;
  }
};

const persistDeviceCoords = (coords) => {
  try {
    localStorage.setItem(
      LAST_DEVICE_COORDS_KEY,
      JSON.stringify({ lat: coords.lat, lon: coords.lon, ts: Date.now() })
    );
  } catch (error) {
    // Ignore storage write failures in private/incognito contexts.
  }
};

const fetchDeviceLocation = async () => {
  if (!navigator.geolocation) {
    throw new Error("Geolocation is not supported on this device/browser.");
  }

  if (
    !window.isSecureContext &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    throw new Error("Current location needs HTTPS (or localhost).");
  }

  try {
    return await fetchLocationOnce({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 0
    });
  } catch (firstError) {
    if (firstError?.code === 1) {
      throw firstError;
    }
    return fetchLocationOnce({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 5 * 60 * 1000
    });
  }
};

const getCoordsForMode = async (mode, manualChoice) => {
  if (mode === "manual" && manualChoice) {
    return {
      coords: {
        lat: manualChoice.lat,
        lon: manualChoice.lon,
        label: `Manual: ${manualChoice.label}`
      },
      source: "manual",
      notice: "Manual location selected."
    };
  }

  try {
    const position = await fetchDeviceLocation();
    const liveCoords = {
      lat: position.coords.latitude,
      lon: position.coords.longitude,
      label: "Device Location"
    };
    persistDeviceCoords(liveCoords);
    return {
      coords: liveCoords,
      source: "device",
      notice: "Using device GPS."
    };
  } catch (error) {
    const cachedCoords = readCachedDeviceCoords();
    if (cachedCoords) {
      return {
        coords: cachedCoords,
        source: "device-cache",
        notice: "Live GPS unavailable. Using last known device location."
      };
    }
    throw new Error(explainLocationError(error));
  }
};

const fetchWeatherSample = async (coords) => {
  if (!OPENWEATHER_KEY) {
    throw new Error("Missing OpenWeather API key.");
  }
  const url = `https://api.openweathermap.org/data/2.5/weather?lat=${coords.lat}&lon=${coords.lon}&appid=${OPENWEATHER_KEY}&units=metric`;
  const { data } = await axios.get(url, { timeout: 8000 });

  const rainfall = data?.rain?.["1h"] ?? data?.rain?.["3h"] ?? 0;
  const windSpeedMs = data?.wind?.speed ?? 0;
  const windSpeed = windSpeedMs * 3.6;
  const humidity = data?.main?.humidity ?? 0;
  const locationName = data?.name ? `${data.name}${data?.sys?.country ? `, ${data.sys.country}` : ""}` : coords.label;

  return {
    rainfall: Number(rainfall.toFixed(1)),
    windSpeed: Number(windSpeed.toFixed(1)),
    humidity: Number(humidity.toFixed(0)),
    timestamp: data?.dt ? new Date(data.dt * 1000).toISOString() : new Date().toISOString(),
    coords: {
      ...coords,
      label: locationName
    }
  };
};

const buildSyntheticForecast = (sample) => {
  const baseTime = Date.now();
  return Array.from({ length: 8 }, (_, index) => {
    const drift = (Math.random() * 8 - 4) * index;
    const rainfall = Math.max(0, sample.rainfall + drift);
    const windSpeed = Math.max(0, sample.windSpeed + drift);
    const humidity = Math.max(10, Math.min(95, sample.humidity + drift));
    return {
      time: new Date(baseTime + index * 3 * 60 * 60 * 1000).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit"
      }),
      rainfall: Number(rainfall.toFixed(1)),
      windSpeed: Number(windSpeed.toFixed(1)),
      humidity: Number(humidity.toFixed(0))
    };
  });
};

const fetchForecastSeries = async (coords) => {
  if (!OPENWEATHER_KEY) {
    throw new Error("Missing OpenWeather API key.");
  }
  const url = `https://api.openweathermap.org/data/2.5/forecast?lat=${coords.lat}&lon=${coords.lon}&appid=${OPENWEATHER_KEY}&units=metric`;
  const { data } = await axios.get(url, { timeout: 8000 });
  const list = data?.list || [];
  return list.slice(0, 8).map((entry) => ({
    time: new Date(entry.dt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    rainfall: Number(((entry.rain && entry.rain["3h"]) || 0).toFixed(1)),
    windSpeed: Number(((entry.wind?.speed || 0) * 3.6).toFixed(1)),
    humidity: Number((entry.main?.humidity || 0).toFixed(0))
  }));
};

const simulateWeatherSample = (coordsOverride) => {
  const rainfall = Math.max(0, Math.min(280, 50 + Math.random() * 220));
  const windSpeed = Math.max(0, Math.min(120, 10 + Math.random() * 110));
  const humidity = Math.max(10, Math.min(95, 20 + Math.random() * 70));
  return {
    rainfall: Number(rainfall.toFixed(1)),
    windSpeed: Number(windSpeed.toFixed(1)),
    humidity: Number(humidity.toFixed(0)),
    timestamp: new Date().toISOString(),
    coords: coordsOverride || fallbackCoords
  };
};

function Shell({ offline }) {
  const navigate = useNavigate();
  const navItems = [
    { to: "/", label: "Home" },
    { to: "/data-sources", label: "Data Sources" },
    { to: "/dashboard", label: "Live Dashboard" },
    { to: "/prediction-lab", label: "Prediction Lab" },
    { to: "/assistant", label: "Assistant" },
    { to: "/alerts", label: "Alerts" },
    { to: "/about", label: "About" },
    { to: "/login", label: "Profile" }
  ];

  return (
    <div className="min-h-screen text-white">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-32 -left-32 h-80 w-80 rounded-full bg-cyan-500/20 blur-3xl animate-glow" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-blue-700/20 blur-3xl animate-float" />
      </div>

      <header className="relative z-10">
        <div className="status-strip">
          <span>Global Readiness: ACTIVE</span>
          <span>Last sync {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
        </div>
        <nav className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-6">
          <div>
            <p className="text-xs uppercase tracking-[0.4em] text-ice">Sentinel AI</p>
            <h1 className="text-2xl font-semibold">Disaster Prediction & Early Warning</h1>
          </div>
          <div className="hidden flex-wrap items-center gap-5 text-sm text-slate-300 md:flex">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `nav-link ${isActive ? "nav-link-active" : ""}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
          <button
            onClick={() => navigate("/dashboard")}
            className="rounded-full bg-glow/20 px-5 py-2 text-sm font-semibold text-glow shadow-neon transition hover:bg-glow/30"
          >
            Launch Console
          </button>
        </nav>
        <div className="mx-auto flex max-w-6xl gap-2 overflow-x-auto px-6 pb-4 md:hidden">
          {navItems.map((item) => (
            <NavLink
              key={`mobile-${item.to}`}
              to={item.to}
              className={({ isActive }) =>
                `rounded-full border border-ice/20 px-3 py-1 text-xs uppercase tracking-[0.2em] ${
                  isActive ? "text-glow border-glow/40" : "text-slate-300"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </div>
      </header>

      <main className="relative z-10">
        <Outlet context={{ offline }} />
      </main>

      <footer className="relative z-10 border-t border-ice/10 bg-abyss/40">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-slate-500">Sentinel AI</p>
            <p className="mt-2 text-sm text-slate-400">
              Disaster Prediction & Early Warning System • v2.1 Weather AI Edition
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm text-slate-400">
            <span>Contact: operations@sentinel.ai</span>
            <span>Emergency Hotline: +1 555 0199</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function HomePage({ offline }) {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="glass grid gap-8 rounded-3xl p-10 md:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-6">
          <p className="section-title">Sentinel AI Platform</p>
          <h2 className="text-4xl font-semibold leading-tight">
            Real-time intelligence for flood, cyclone, wildfire, and drought risk.
          </h2>
          <p className="text-slate-300">
            Sentinel AI fuses precipitation, wind, and humidity forecasts into operational alerts. The
            platform mirrors how emergency operations centers monitor and respond to disasters.
          </p>
          <div className="flex flex-wrap gap-4">
            <NavLink
              to="/dashboard"
              className="rounded-full bg-glow px-6 py-3 text-sm font-semibold text-midnight shadow-neon"
            >
              Go to Dashboard
            </NavLink>
            <NavLink
              to="/data-sources"
              className="rounded-full border border-ice/40 px-6 py-3 text-sm font-semibold text-ice"
            >
              View OpenWeather Data
            </NavLink>
            <NavLink
              to="/assistant"
              className="rounded-full border border-ice/40 px-6 py-3 text-sm font-semibold text-ice"
            >
              AI Assistant & Kit
            </NavLink>
            <button className="rounded-full border border-ice/40 px-6 py-3 text-sm font-semibold text-ice">
              SOS Emergency Button
            </button>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
              <p className="text-xs uppercase text-slate-400">Coverage</p>
              <p className="mt-2 text-lg font-semibold text-ice">23 Regions</p>
            </div>
            <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
              <p className="text-xs uppercase text-slate-400">Avg Response</p>
              <p className="mt-2 text-lg font-semibold text-ice">2.4 min</p>
            </div>
            <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
              <p className="text-xs uppercase text-slate-400">Predictions</p>
              <p className="mt-2 text-lg font-semibold text-ice">96% confidence</p>
            </div>
          </div>
        </div>
        <div className="glass rounded-2xl p-6">
          <p className="section-title">System Status</p>
          <div className="mt-4 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Sensor Grid</span>
              <span className="text-emerald-300">Online</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Weather Feeds</span>
              <span className="text-emerald-300">Synced</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-300">Prediction Engine</span>
              <span className={offline ? "text-amber-300" : "text-emerald-300"}>
                {offline ? "Fallback" : "ML Active"}
              </span>
            </div>
          </div>
          <div className="glow-divider mt-6" />
          <p className="mt-6 text-sm text-slate-400">
            Live updates every 3.5 seconds • Alerts trigger on high risk detection.
          </p>
        </div>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-3">
        {capabilities.map((item) => (
          <div key={item.title} className="glass rounded-2xl p-6">
            <p className="section-title">{item.title}</p>
            <p className="mt-4 text-lg font-semibold text-ice">{item.metric}</p>
            <p className="mt-2 text-sm text-slate-400">{item.description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function DataSourcesPage() {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="mb-8">
        <p className="section-title">OpenWeather Data</p>
        <h2 className="text-3xl font-semibold">Data Sources & Inputs</h2>
        <p className="mt-2 text-sm text-slate-400">
          Sentinel AI ingests OpenWeather API feeds to simulate real disaster early warning.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        {weatherSources.map((dataset) => (
          <div key={`${dataset.hazard}-${dataset.name}`} className="glass rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <p className="section-title">{dataset.hazard}</p>
              <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
                OpenWeather
              </span>
            </div>
            <h3 className="mt-3 text-xl font-semibold text-ice">{dataset.name}</h3>
            <p className="mt-2 text-sm text-slate-300">{dataset.description}</p>
            <div className="mt-4 space-y-2 text-xs text-slate-400">
              <p>Source: {dataset.source}</p>
              <p>Model Inputs: {dataset.inputs}</p>
              <a
                href={dataset.link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-ice hover:text-glow"
              >
                OpenWeather API docs
              </a>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

const getFloodStatus = (rainfall, riverLevel) => {
  const score =
    rainfall > 200 ? "HIGH" : rainfall > 120 || riverLevel === "high" ? "MEDIUM" : "LOW";
  const color =
    score === "HIGH" ? "text-red-400" : score === "MEDIUM" ? "text-amber-300" : "text-emerald-300";
  return { score, color };
};

const getCycloneStatus = (windSpeed) => {
  const score = windSpeed > 90 ? "HIGH" : windSpeed > 55 ? "MEDIUM" : "LOW";
  const color =
    score === "HIGH" ? "text-red-400" : score === "MEDIUM" ? "text-amber-300" : "text-emerald-300";
  return { score, color };
};

const getEarthquakeStatus = (riskData = []) => {
  const lastRisk = riskData[riskData.length - 1]?.risk ?? 20;
  const magnitude = Number((2.1 + (lastRisk / 100) * 4.2).toFixed(1));
  const score = magnitude >= 5 ? "HIGH" : magnitude >= 4 ? "MEDIUM" : "LOW";
  const color =
    score === "HIGH" ? "text-red-400" : score === "MEDIUM" ? "text-amber-300" : "text-emerald-300";
  return { score, color, magnitude };
};

function DashboardPage({
  regions,
  selectedRegion,
  onRegionChange,
  liveData,
  livePrediction,
  riskData,
  rainData,
  windData,
  humidityData
}) {
  const riskColor = useMemo(() => {
    if (livePrediction.risk === "HIGH") return "text-red-400";
    if (livePrediction.risk === "MEDIUM") return "text-amber-300";
    return "text-emerald-300";
  }, [livePrediction.risk]);

  const regionName = useMemo(() => {
    return regions.find((region) => region.id === selectedRegion)?.name || "Region";
  }, [regions, selectedRegion]);

  const floodStatus = useMemo(
    () => getFloodStatus(liveData.rainfall, liveData.riverLevel),
    [liveData.rainfall, liveData.riverLevel]
  );
  const cycloneStatus = useMemo(
    () => getCycloneStatus(liveData.windSpeed),
    [liveData.windSpeed]
  );
  const earthquakeStatus = useMemo(() => getEarthquakeStatus(riskData), [riskData]);

  const disasterChart = useMemo(() => {
    if (livePrediction.disasterType === "Cyclone") {
      return {
        title: "Cyclone Signal (Wind Speed)",
        data: windData,
        dataKey: "windSpeed",
        stroke: "#f59e0b",
        gradient: "windGradient"
      };
    }
    if (livePrediction.disasterType === "Wildfire") {
      return {
        title: "Wildfire Signal (Dryness Index)",
        data: humidityData.map((point) => ({
          time: point.time,
          dryness: Math.max(0, 100 - point.humidity)
        })),
        dataKey: "dryness",
        stroke: "#f97316",
        gradient: "drynessGradient"
      };
    }
    if (livePrediction.disasterType === "Drought") {
      return {
        title: "Drought Signal (Dryness Index)",
        data: humidityData.map((point) => ({
          time: point.time,
          dryness: Math.max(0, 100 - point.humidity)
        })),
        dataKey: "dryness",
        stroke: "#eab308",
        gradient: "drynessGradient"
      };
    }
    if (livePrediction.disasterType === "Earthquake") {
      return {
        title: "Earthquake Signal (Seismic Index)",
        data: riskData.map((point) => ({
          time: point.time,
          magnitude: Number((2.1 + (point.risk / 100) * 4.2).toFixed(1))
        })),
        dataKey: "magnitude",
        stroke: "#f87171",
        gradient: "seismicGradient"
      };
    }
    return {
      title: "Flood Signal (Rainfall)",
      data: rainData,
      dataKey: "rainfall",
      stroke: "#60a5fa",
      gradient: "rainGradient"
    };
  }, [livePrediction.disasterType, windData, humidityData, riskData, rainData]);

  const [activePlan, setActivePlan] = useState(null);
  const responsePlans = useMemo(
    () => ({
      "Flood Watch": [
        "Activate flood barriers and river gate controls.",
        "Notify low-lying wards and deploy rescue teams.",
        "Pre-position medical and relief supplies."
      ],
      "Cyclone Tracker": [
        "Issue wind advisories and coastal evacuation notices.",
        "Secure critical infrastructure and ports.",
        "Open emergency shelters and activate backup power."
      ],
      "Earthquake Monitor": [
        "Inspect bridges, hospitals, and utilities.",
        "Test public siren and emergency broadcast systems.",
        "Prepare rapid response medical teams."
      ]
    }),
    []
  );

  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="section-title">Dashboard</p>
          <h3 className="text-3xl font-semibold">Live Situation Room</h3>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-full border border-ice/30 px-3 py-2 text-xs text-ice">
            {regions.length} States
          </div>
          <label className="flex items-center gap-2 rounded-full border border-ice/30 px-3 py-2 text-xs text-ice">
            <span>State</span>
            <select
              value={selectedRegion}
              onChange={(event) => onRegionChange(event.target.value)}
              className="bg-transparent text-xs text-ice focus:outline-none"
            >
              {regions.map((region) => (
                <option key={region.id} value={region.id} className="text-midnight">
                  {region.name}
                </option>
              ))}
            </select>
          </label>
          <div className="rounded-full border border-ice/30 px-4 py-2 text-xs text-ice">
            Updated {new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {[
          { label: "Rainfall", value: `${liveData.rainfall} mm`, trend: "Rising" },
          { label: "River Level", value: liveData.riverLevel.toUpperCase(), trend: "Stable" },
          { label: "Wind Speed", value: `${liveData.windSpeed} km/h`, trend: "Variable" }
        ].map((card) => (
          <div key={card.label} className="glass fade-in rounded-2xl p-6">
            <p className="section-title">{card.label}</p>
            <h4 className="mt-4 text-2xl font-semibold">{card.value}</h4>
            <p className="mt-2 text-sm text-slate-400">Trend: {card.trend}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <p className="section-title">Live AI Prediction</p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">Auto</span>
          </div>
          <div className="mt-4 grid gap-6 md:grid-cols-3">
            <div>
              <p className="text-sm text-slate-400">Risk Level</p>
              <p className={`mt-2 text-3xl font-semibold ${riskColor}`}>{livePrediction.risk}</p>
            </div>
            <div>
              <p className="text-sm text-slate-400">Probability</p>
              <p className="mt-2 text-3xl font-semibold text-ice">
                {(livePrediction.probability * 100).toFixed(1)}%
              </p>
            </div>
            <div>
              <p className="text-sm text-slate-400">Disaster Type</p>
              <p className="mt-2 text-3xl font-semibold text-slate-200">
                {livePrediction.disasterType}
              </p>
            </div>
          </div>
          <p className="mt-5 text-xs uppercase tracking-[0.3em] text-slate-500">
            Source: Live Sensor Fusion
          </p>
        </div>

        <div className="glass rounded-3xl p-6">
          <p className="section-title">Geo-Intelligence Map</p>
          <div className="map-panel mt-4">
            <div className="map-grid">
              <div>
                <p className="text-sm font-semibold text-ice">North Delta</p>
                <p className="text-xs text-slate-400">Flood Watch</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-ice">Coastal Belt</p>
                <p className="text-xs text-slate-400">Cyclone Advisory</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-ice">Mountain Pass</p>
                <p className="text-xs text-slate-400">Wildfire Risk</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        {[
          {
            title: "Flood Watch",
            status: floodStatus.score,
            color: floodStatus.color,
            detail: `Rainfall ${liveData.rainfall} mm • River ${liveData.riverLevel.toUpperCase()}`
          },
          {
            title: "Cyclone Tracker",
            status: cycloneStatus.score,
            color: cycloneStatus.color,
            detail: `Wind ${liveData.windSpeed} km/h • Pressure stable`
          },
          {
            title: "Earthquake Monitor",
            status: earthquakeStatus.score,
            color: earthquakeStatus.color,
            detail: `Tremor M${earthquakeStatus.magnitude} • Seismic baseline`
          }
        ].map((card) => (
          <div key={card.title} className="glass rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <p className="section-title">{card.title}</p>
              <span className={`text-sm font-semibold ${card.color}`}>{card.status}</span>
            </div>
            <p className="mt-4 text-sm text-slate-300">{card.detail}</p>
            <button
              onClick={() => setActivePlan(card.title)}
              className="mt-4 w-full rounded-xl border border-ice/20 px-3 py-2 text-xs uppercase tracking-[0.2em] text-ice hover:border-glow/60"
            >
              View Response Plan
            </button>
          </div>
        ))}
      </div>

      {activePlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-6">
          <div className="glass w-full max-w-xl rounded-3xl p-6">
            <div className="flex items-center justify-between">
              <p className="section-title">Response Plan</p>
              <button
                onClick={() => setActivePlan(null)}
                className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice"
              >
                Close
              </button>
            </div>
            <h3 className="mt-3 text-2xl font-semibold text-ice">{activePlan}</h3>
            <div className="mt-4 space-y-3">
              {(responsePlans[activePlan] || []).map((step, index) => (
                <p key={step} className="text-sm text-slate-300">
                  {index + 1}. {step}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="glass rounded-3xl p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <p className="section-title">Risk Over Time</p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
              {regionName}
            </span>
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={riskData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="time" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #38bdf8" }} />
                <Line type="monotone" dataKey="risk" stroke="#2ee7ff" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <p className="section-title">{disasterChart.title}</p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
              {regionName}
            </span>
          </div>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={disasterChart.data}>
                <defs>
                  <linearGradient id="rainGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="windGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="drynessGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="seismicGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f87171" stopOpacity={0.7} />
                    <stop offset="95%" stopColor="#f87171" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="time" stroke="#94a3b8" />
                <YAxis stroke="#94a3b8" />
                <Tooltip contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #38bdf8" }} />
                <Area
                  type="monotone"
                  dataKey={disasterChart.dataKey}
                  stroke={disasterChart.stroke}
                  fill={`url(#${disasterChart.gradient})`}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}

function AlertsPage({ alertLog, smsNumber, onSmsSend, smsMessage }) {
  const navigate = useNavigate();
  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="mb-8">
        <p className="section-title">Alerts</p>
        <h2 className="text-3xl font-semibold">High-Risk Notifications</h2>
        <p className="mt-2 text-sm text-slate-400">
          WhatsApp alerts open a prefilled message for the logged-in user.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <p className="section-title">Alert Feed</p>
            <span className="rounded-full border border-red-400/40 px-3 py-1 text-xs text-red-300">
              Priority
            </span>
          </div>
          <div className="mt-4 space-y-3">
            {alertLog.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm"
              >
                <p className="font-semibold text-red-300">{alert.message}</p>
                <p className="text-xs text-red-200/70">{alert.time}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="glass rounded-3xl p-6">
          <p className="section-title">Distribution</p>
          <div className="mt-4 space-y-4 text-sm text-slate-300">
            <div className="flex items-center justify-between">
              <span>WhatsApp Alerts</span>
              <span className="text-emerald-300">Armed</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Notification Popup</span>
              <span className="text-emerald-300">Enabled</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Emergency Broadcast</span>
              <span className="text-amber-300">Standby</span>
            </div>
          </div>
          <div className="glow-divider my-5" />
          <div className="text-xs text-slate-400">
            Alert templates synced to FEMA, NDMA, and local authority playbooks.
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <p className="section-title">WhatsApp Alert</p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
              Manual Send
            </span>
          </div>
          <p className="mt-3 text-sm text-slate-300">
            WhatsApp will open with a prefilled message for the phone number on file.
          </p>
          <div className="mt-4 rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-white">
            {smsNumber || "No phone number on file"}
          </div>
          <button
            onClick={() => navigate("/login")}
            className="mt-3 w-full rounded-xl border border-ice/30 px-3 py-2 text-sm text-ice hover:border-glow/60"
          >
            Edit Profile
          </button>
          <button
            onClick={onSmsSend}
            className="mt-4 w-full rounded-xl bg-glow px-4 py-3 text-sm font-semibold text-midnight shadow-neon"
          >
            Send WhatsApp Alert
          </button>
        </div>
        <div className="glass rounded-3xl p-6">
          <p className="section-title">Message Preview</p>
          <div className="mt-4 rounded-2xl border border-ice/20 bg-abyss/60 p-4 text-sm text-slate-200">
            {smsMessage}
          </div>
        </div>
      </div>
    </section>
  );
}

function LoginPage({ initialProfile, onSave, mode = "onboarding" }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: initialProfile?.name || "",
    phone: initialProfile?.phone || ""
  });
  const [error, setError] = useState("");

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (!form.name || !form.phone) {
      setError("Please fill name and phone number.");
      return;
    }
    setError("");
    onSave(form);
    navigate("/");
  };

  return (
    <div className="min-h-screen text-white">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-32 -left-32 h-80 w-80 rounded-full bg-cyan-500/20 blur-3xl animate-glow" />
        <div className="absolute bottom-0 right-0 h-96 w-96 rounded-full bg-blue-700/20 blur-3xl animate-float" />
      </div>
      <section className="relative z-10 mx-auto flex min-h-screen max-w-3xl items-center px-6">
        <div className="glass w-full rounded-3xl p-10">
          <p className="section-title">Sentinel AI Access</p>
          <h2 className="mt-3 text-3xl font-semibold">
            {mode === "edit" ? "Update Profile" : "Enter Your Details"}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            We use this information to personalize alerts and send WhatsApp notifications.
          </p>
          <form onSubmit={handleSubmit} className="mt-8 grid gap-4">
            <div>
              <label className="text-xs uppercase text-slate-400">Name</label>
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                className="mt-2 w-full rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-white focus:border-glow focus:outline-none"
                placeholder="Your name"
              />
            </div>
            <div>
              <label className="text-xs uppercase text-slate-400">Phone Number</label>
              <input
                name="phone"
                value={form.phone}
                onChange={handleChange}
                className="mt-2 w-full rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-white focus:border-glow focus:outline-none"
                placeholder="Country code + number"
              />
            </div>
            {error && <p className="text-sm text-amber-300">{error}</p>}
            <button
              type="submit"
              className="mt-2 w-full rounded-xl bg-glow px-4 py-3 text-sm font-semibold text-midnight shadow-neon"
            >
              {mode === "edit" ? "Save Profile" : "Continue to Dashboard"}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
function PredictionLabPage({
  simulation,
  offline,
  weatherSample,
  weatherStatus,
  forecastSeries,
  forecastStatus,
  locationLabel,
  locationMode,
  manualLocation,
  locationOptions,
  onLocationModeChange,
  onManualLocationChange,
  locationSource,
  locationNotice,
  onUseCurrentLocation,
  onPredict
}) {
  const statusLabel =
    weatherStatus === "loading"
      ? "Fetching live forecast..."
      : weatherStatus === "ready"
      ? "Forecast updated"
      : weatherStatus === "error"
      ? "Forecast unavailable — check location or API key"
      : "Ready";

  const activeCoords =
    locationMode === "manual" && manualLocation
      ? { lat: manualLocation.lat, lon: manualLocation.lon }
      : weatherSample.coords;

  const activeLabel =
    locationMode === "manual" && manualLocation ? manualLocation.label : locationLabel;

  const forecastChart = useMemo(() => {
    if (!forecastSeries.length) {
      return null;
    }
    if (simulation.disasterType === "Cyclone") {
      return {
        title: "Cyclone Forecast (Wind Speed)",
        data: forecastSeries,
        dataKey: "windSpeed",
        stroke: "#f59e0b",
        gradient: "windGradient"
      };
    }
    if (simulation.disasterType === "Wildfire" || simulation.disasterType === "Drought") {
      return {
        title: "Dryness Forecast (100 - Humidity)",
        data: forecastSeries.map((point) => ({
          time: point.time,
          dryness: Math.max(0, 100 - point.humidity)
        })),
        dataKey: "dryness",
        stroke: "#f97316",
        gradient: "drynessGradient"
      };
    }
    if (simulation.disasterType === "Earthquake") {
      return {
        title: "Seismic Index (Simulated)",
        data: forecastSeries.map((point, idx) => ({
          time: point.time,
          seismic: Number((2.5 + idx * 0.15).toFixed(1))
        })),
        dataKey: "seismic",
        stroke: "#f87171",
        gradient: "seismicGradient"
      };
    }
    return {
      title: "Flood Forecast (Rainfall)",
      data: forecastSeries,
      dataKey: "rainfall",
      stroke: "#60a5fa",
      gradient: "rainGradient"
    };
  }, [forecastSeries, simulation.disasterType]);

  return (
    <section className="mx-auto max-w-6xl px-6 pb-20 pt-10">
      <div className="glass rounded-3xl p-8">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="section-title">Simulation Lab</p>
            <h3 className="text-2xl font-semibold">Run a Forecast Scenario</h3>
            <p className="mt-2 text-sm text-slate-400">
              Live weather AI forecast powers the risk prediction and alert engine.
            </p>
          </div>
          {offline && (
            <div className="rounded-full border border-amber-300/40 px-4 py-2 text-xs text-amber-200">
              Backend offline — using rule-based logic
            </div>
          )}
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-[1.2fr_0.8fr]">
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-5">
            <p className="text-xs uppercase text-slate-400">Forecast Inputs</p>
            <p className="mt-2 text-lg font-semibold text-ice">{activeLabel}</p>
            <p className="mt-1 text-xs text-slate-500">
              Lat {activeCoords.lat.toFixed(3)} • Lon {activeCoords.lon.toFixed(3)}
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <p className="text-xs uppercase text-slate-400">Rainfall</p>
                <p className="mt-2 text-lg font-semibold text-ice">{weatherSample.rainfall} mm</p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-400">Wind Speed</p>
                <p className="mt-2 text-lg font-semibold text-ice">{weatherSample.windSpeed} km/h</p>
              </div>
              <div>
                <p className="text-xs uppercase text-slate-400">Humidity</p>
                <p className="mt-2 text-lg font-semibold text-ice">{weatherSample.humidity}%</p>
              </div>
            </div>
            <div className="glow-divider my-4" />
            <p className="text-xs text-slate-400">{statusLabel}</p>
            <p className="mt-1 text-xs text-slate-500">
              Location source: {locationSource.toUpperCase()}
            </p>
            {locationNotice && (
              <p className="mt-1 text-xs text-slate-500">{locationNotice}</p>
            )}
          </div>
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-5">
            <p className="text-xs uppercase text-slate-400">Scenario Control</p>
            <p className="mt-2 text-sm text-slate-300">
              Forecast inputs are fetched from OpenWeather using either your current GPS location or a
              manually selected city.
            </p>
            <div className="mt-4 space-y-3 text-sm text-slate-300">
              <button
                onClick={() => {
                  onLocationModeChange("auto");
                  onUseCurrentLocation();
                }}
                className="w-full rounded-xl border border-ice/30 px-3 py-2 text-sm text-ice hover:border-glow/60"
              >
                Use Current Location
              </button>
              <div>
                <label className="text-xs uppercase text-slate-400">Choose Location</label>
                <select
                  value={manualLocation?.id || locationOptions[0]?.id}
                  onChange={(event) => {
                    onLocationModeChange("manual");
                    onManualLocationChange(event.target.value);
                  }}
                  className="mt-2 w-full rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-white focus:border-glow focus:outline-none"
                >
                  {locationOptions.map((option) => (
                    <option key={option.id} value={option.id} className="text-midnight">
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-slate-500">
                Source: {locationMode === "manual" ? "Manual selection" : "Device location"}
              </p>
            </div>
            <button
              onClick={onPredict}
              className="mt-5 w-full rounded-xl bg-glow px-4 py-3 text-sm font-semibold text-midnight shadow-neon"
            >
              Run Forecast Scenario
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
            <p className="text-xs uppercase text-slate-400">Risk Level</p>
            <p
              className={`mt-2 text-xl font-semibold ${
                simulation.risk === "HIGH"
                  ? "text-red-400"
                  : simulation.risk === "MEDIUM"
                  ? "text-amber-300"
                  : "text-emerald-300"
              }`}
            >
              {simulation.risk}
            </p>
          </div>
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
            <p className="text-xs uppercase text-slate-400">Probability</p>
            <p className="mt-2 text-xl font-semibold text-ice">
              {(simulation.probability * 100).toFixed(1)}%
            </p>
          </div>
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
            <p className="text-xs uppercase text-slate-400">Alert Message</p>
            <p className="mt-2 text-sm text-slate-200">
              {simulation.risk === "HIGH"
                ? "High risk detected. Alerts dispatched to subscribers."
                : "Monitoring conditions. No alerts sent."}
            </p>
          </div>
          <div className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
            <p className="text-xs uppercase text-slate-400">Disaster Type</p>
            <p className="mt-2 text-sm text-slate-200">{simulation.disasterType}</p>
            <p className="mt-2 text-xs text-slate-500">Source: {simulation.source}</p>
          </div>
        </div>

        <div className="mt-6 glass rounded-3xl p-6">
          <div className="flex items-center justify-between">
            <p className="section-title">
              {forecastChart ? forecastChart.title : "Forecast Trend"}
            </p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
              {activeLabel}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {forecastStatus === "loading"
              ? "Fetching forecast series..."
              : forecastStatus === "error"
              ? "Forecast series unavailable. Showing simulated trend."
              : "Forecast series loaded."}
          </p>
          {forecastChart ? (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={forecastChart.data}>
                  <defs>
                    <linearGradient id="rainGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.1} />
                    </linearGradient>
                    <linearGradient id="windGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.1} />
                    </linearGradient>
                    <linearGradient id="drynessGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f97316" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="#f97316" stopOpacity={0.1} />
                    </linearGradient>
                    <linearGradient id="seismicGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f87171" stopOpacity={0.7} />
                      <stop offset="95%" stopColor="#f87171" stopOpacity={0.1} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="time" stroke="#94a3b8" />
                  <YAxis stroke="#94a3b8" />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0f172a", border: "1px solid #38bdf8" }}
                  />
                  <Area
                    type="monotone"
                    dataKey={forecastChart.dataKey}
                    stroke={forecastChart.stroke}
                    fill={`url(#${forecastChart.gradient})`}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-ice/20 bg-abyss/60 p-4 text-sm text-slate-400">
              Run a forecast scenario to generate the trend chart.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function AssistantPage({ simulation, livePrediction, locationLabel, userProfile, onRunForecast }) {
  const activeRisk = simulation?.risk || livePrediction?.risk || "LOW";
  const activeDisaster = simulation?.disasterType || livePrediction?.disasterType || "Flood";
  const kitItems = useMemo(
    () => getEmergencyKit(activeDisaster, activeRisk),
    [activeDisaster, activeRisk]
  );
  const [checkedKit, setCheckedKit] = useState({});
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState(() => [
    {
      role: "assistant",
      text: `Hello ${userProfile?.name || "Responder"}. I am Sentinel Guide. Ask me anything about safety, evacuation, or preparedness.`
    }
  ]);

  const packedCount = kitItems.reduce((count, item) => count + (checkedKit[item] ? 1 : 0), 0);
  const quickPrompts = [
    "What should I do now?",
    "Give me evacuation guidance",
    "What should be in my emergency kit?",
    "How should my family communicate during emergency?"
  ];

  const actionSteps = useMemo(() => {
    if (activeDisaster === "Flood") {
      return ["Move to higher ground", "Avoid waterlogged roads", "Switch off main power supply"];
    }
    if (activeDisaster === "Cyclone") {
      return ["Stay indoors away from glass", "Secure loose outdoor items", "Track official wind alerts"];
    }
    if (activeDisaster === "Wildfire") {
      return ["Seal windows and vents", "Use mask and eye protection", "Keep evacuation route clear"];
    }
    if (activeDisaster === "Earthquake") {
      return ["Drop, Cover, and Hold", "Move away from buildings after shaking", "Check gas and electric lines"];
    }
    return ["Conserve water strictly", "Avoid daytime heat exposure", "Store clean drinking water"];
  }, [activeDisaster]);

  useEffect(() => {
    setCheckedKit({});
    setMessages((prev) => [
      ...prev.slice(-5),
      {
        role: "assistant",
        text: `Risk update detected: ${activeRisk} ${activeDisaster} risk near ${locationLabel}.`
      }
    ]);
  }, [activeRisk, activeDisaster, locationLabel]);

  const sendMessage = (rawText) => {
    const text = String(rawText || "").trim();
    if (!text) return;
    setMessages((prev) => [...prev, { role: "user", text }]);
    const reply = buildAssistantGuidance(text, {
      risk: activeRisk,
      disasterType: activeDisaster,
      locationLabel,
      userName: userProfile?.name
    });
    setMessages((prev) => [...prev, { role: "assistant", text: reply }]);
    setDraft("");
  };

  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="mb-8">
        <p className="section-title">AI Guidance Console</p>
        <h2 className="text-3xl font-semibold">Assistant & Emergency Kit</h2>
        <p className="mt-2 text-sm text-slate-400">
          Smart preparedness guidance based on live risk and disaster type.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="glass rounded-3xl p-6">
          <div className="mb-4 flex items-center justify-between">
            <p className="section-title">Sentinel Assistant</p>
            <span className="rounded-full border border-ice/30 px-3 py-1 text-xs text-ice">
              {activeDisaster} • {activeRisk}
            </span>
          </div>

          <div className="h-72 space-y-3 overflow-y-auto rounded-2xl border border-ice/20 bg-abyss/60 p-4">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`rounded-xl px-3 py-2 text-sm ${
                  message.role === "assistant"
                    ? "border border-ice/20 bg-sky-500/10 text-slate-200"
                    : "border border-cyan-300/30 bg-cyan-500/20 text-white"
                }`}
              >
                {message.text}
              </div>
            ))}
          </div>

          <div className="mt-4 flex gap-2">
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") sendMessage(draft);
              }}
              className="w-full rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-white focus:border-glow focus:outline-none"
              placeholder="Ask: Is evacuation needed now?"
            />
            <button
              onClick={() => sendMessage(draft)}
              className="rounded-xl bg-glow px-4 py-2 text-sm font-semibold text-midnight"
            >
              Ask
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                onClick={() => sendMessage(prompt)}
                className="rounded-full border border-ice/20 px-3 py-1 text-xs text-slate-300 hover:border-glow/40 hover:text-ice"
              >
                {prompt}
              </button>
            ))}
          </div>

          <button
            onClick={onRunForecast}
            className="mt-5 rounded-xl border border-ice/30 px-4 py-2 text-sm font-semibold text-ice hover:border-glow/40"
          >
            Refresh Forecast Context
          </button>
        </div>

        <div className="space-y-6">
          <div className="glass rounded-3xl p-6">
            <div className="mb-3 flex items-center justify-between">
              <p className="section-title">Emergency Kit</p>
              <span className="text-xs text-slate-300">
                Packed {packedCount}/{kitItems.length}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-800">
              <div
                className="h-2 rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                style={{ width: `${Math.round((packedCount / kitItems.length) * 100)}%` }}
              />
            </div>
            <div className="mt-4 space-y-2">
              {kitItems.map((item) => (
                <label
                  key={item}
                  className="flex cursor-pointer items-center gap-3 rounded-xl border border-ice/15 bg-abyss/50 px-3 py-2 text-sm text-slate-200"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedKit[item])}
                    onChange={() =>
                      setCheckedKit((prev) => ({
                        ...prev,
                        [item]: !prev[item]
                      }))
                    }
                    className="h-4 w-4 accent-cyan-400"
                  />
                  <span>{item}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="glass rounded-3xl p-6">
            <p className="section-title">Immediate Playbook</p>
            <h3 className="mt-2 text-xl font-semibold">
              {activeDisaster} Response ({activeRisk})
            </h3>
            <div className="mt-4 space-y-2">
              {actionSteps.map((step) => (
                <div
                  key={step}
                  className="rounded-xl border border-ice/20 bg-abyss/60 px-3 py-2 text-sm text-slate-200"
                >
                  {step}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function AboutPage() {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-16 pt-10">
      <div className="glass rounded-3xl p-8">
        <p className="section-title">About Sentinel AI</p>
        <h2 className="mt-2 text-3xl font-semibold">Mission-Ready Disaster Intelligence</h2>
        <p className="mt-4 text-slate-300">
          Sentinel AI is a simulated early warning system inspired by operational weather forecasting.
          It merges precipitation, wind, humidity, and rainfall history to help authorities prioritize
          response during floods, cyclones, wildfires, and droughts.
        </p>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {responseTeams.map((item) => (
            <div key={item.title} className="rounded-2xl border border-ice/20 bg-abyss/60 p-4">
              <p className="text-sm font-semibold text-ice">{item.title}</p>
              <p className="mt-2 text-xs text-slate-400">{item.description}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
export default function App() {
  const [userProfile, setUserProfile] = useState(() => {
    const stored = localStorage.getItem("sentinelUser");
    if (!stored) return null;
    try {
      return JSON.parse(stored);
    } catch (error) {
      return null;
    }
  });
  const [regionData, setRegionData] = useState(buildInitialRegionData);
  const [selectedRegion, setSelectedRegion] = useState(regions[0].id);
  const [livePrediction, setLivePrediction] = useState({
    risk: "LOW",
    probability: 0.3,
    disasterType: "Flood"
  });
  const [simulation, setSimulation] = useState({
    risk: "LOW",
    probability: 0.3,
    disasterType: "Flood",
    source: "Waiting"
  });
  const [alertLog, setAlertLog] = useState([
    { id: 1, message: "Flood Risk HIGH", time: "Now" },
    { id: 2, message: "Alert Sent to Users", time: "Now" }
  ]);
  const [toast, setToast] = useState(null);
  const [offline, setOffline] = useState(false);
  const [locationMode, setLocationMode] = useState("auto");
  const [manualLocationId, setManualLocationId] = useState(locationOptions[0].id);
  const [locationSource, setLocationSource] = useState("fallback");
  const [locationNotice, setLocationNotice] = useState("");
  const [weatherSample, setWeatherSample] = useState({
    rainfall: 0,
    windSpeed: 0,
    humidity: 0,
    timestamp: new Date().toISOString(),
    coords: fallbackCoords
  });
  const [weatherStatus, setWeatherStatus] = useState("idle");
  const [forecastSeries, setForecastSeries] = useState([]);
  const [forecastStatus, setForecastStatus] = useState("idle");
  const [locationLabel, setLocationLabel] = useState(fallbackCoords.label);
  const lastAutoSendRef = useRef({ time: 0, risk: null });

  const handleProfileSave = (profile) => {
    setUserProfile(profile);
    localStorage.setItem("sentinelUser", JSON.stringify(profile));
  };

  const smsNumber = userProfile?.phone || "";

  const manualLocation = useMemo(
    () => locationOptions.find((option) => option.id === manualLocationId) || locationOptions[0],
    [manualLocationId]
  );

  const selectedRegionData = useMemo(() => {
    return (
      regionData[selectedRegion] || {
        live: initialLive,
        riskData: [],
        rainData: [],
        windData: [],
        humidityData: []
      }
    );
  }, [regionData, selectedRegion]);

  const buildAlertMessage = (risk, disasterType, probability) => {
    if (risk === "LOW") {
      return `Sentinel AI Update: You are safe. Current ${disasterType} risk is LOW (${(
        probability * 100
      ).toFixed(1)}%). Continue normal activities but stay informed.`;
    }
    return `Sentinel AI ALERT: ${disasterType} risk ${risk} (${(probability * 100).toFixed(
      1
    )}%). Stay alert and follow local guidance.`;
  };

  const smsMessage = useMemo(() => {
    return buildAlertMessage(simulation.risk, simulation.disasterType, simulation.probability);
  }, [simulation]);

  useEffect(() => {
    const interval = setInterval(() => {
      const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setRegionData((prev) => {
        const next = { ...prev };
        regions.forEach((region) => {
          const prevRegion = prev[region.id] || {
            live: initialLive,
            riskData: [],
            rainData: [],
            windData: [],
            humidityData: []
          };
          const rainfall = Math.max(
            0,
            Math.min(300, (prevRegion.live?.rainfall ?? 100) + (Math.random() * 40 - 20))
          );
          const windSpeed = Math.max(
            0,
            Math.min(120, (prevRegion.live?.windSpeed ?? 50) + (Math.random() * 20 - 10))
          );
          const humidity = Math.max(
            20,
            Math.min(95, (prevRegion.live?.humidity ?? 60) + (Math.random() * 10 - 5))
          );
          const riverLevel = riverLabels[Math.floor(Math.random() * riverLabels.length)];
          const riskScore = riskScoreFromLive(rainfall, windSpeed, riverLevel);
          const rainValue = Number(rainfall.toFixed(1));

          next[region.id] = {
            live: {
              rainfall: rainValue,
              windSpeed: Number(windSpeed.toFixed(1)),
              riverLevel,
              humidity: Number(humidity.toFixed(0))
            },
            riskData: [...prevRegion.riskData, { time: timestamp, risk: riskScore }].slice(-12),
            rainData: [...prevRegion.rainData, { time: timestamp, rainfall: rainValue }].slice(-12),
            windData: [
              ...prevRegion.windData,
              { time: timestamp, windSpeed: Number(windSpeed.toFixed(1)) }
            ].slice(-12),
            humidityData: [
              ...prevRegion.humidityData,
              { time: timestamp, humidity: Number(humidity.toFixed(0)) }
            ].slice(-12)
          };
        });
        return next;
      });
    }, 3500);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const selectedLive = selectedRegionData.live || initialLive;
    const fallback = ruleBasedRisk({
      rainfall: selectedLive.rainfall,
      windSpeed: selectedLive.windSpeed,
      riverLevel: selectedLive.riverLevel,
      humidity: selectedLive.humidity
    });

    setLivePrediction({
      risk: fallback.risk,
      probability: fallback.probability,
      disasterType: chooseDisasterType({
        rainfall: selectedLive.rainfall,
        windSpeed: selectedLive.windSpeed,
        riverLevel: selectedLive.riverLevel,
        humidity: selectedLive.humidity
      })
    });
  }, [selectedRegionData]);

  useEffect(() => {
    if (livePrediction.risk === "HIGH") {
      setToast("High risk detected. WhatsApp alert triggered.");
      const id = Date.now();
      setAlertLog((prev) =>
        [
          { id, message: `${livePrediction.disasterType} Risk HIGH`, time: "Now" },
          { id: id + 1, message: "Alert Sent to Users", time: "Now" },
          ...prev
        ].slice(0, 4)
      );
    }
  }, [livePrediction]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(timer);
  }, [toast]);

  const handlePredict = async (override = {}) => {
    const effectiveMode = override.mode || locationMode;
    const effectiveManualId = override.manualId || manualLocationId;
    const manualChoice =
      locationOptions.find((option) => option.id === effectiveManualId) || manualLocation;

    setWeatherStatus("loading");
    try {
      const locationResult = await getCoordsForMode(effectiveMode, manualChoice);
      setLocationSource(locationResult.source);
      setLocationNotice(locationResult.notice);

      const sample = await fetchWeatherSample(locationResult.coords);
      setWeatherSample(sample);
      setLocationLabel(sample.coords.label);
      setWeatherStatus("ready");

      setForecastStatus("loading");
      try {
        const series = await fetchForecastSeries(locationResult.coords);
        setForecastSeries(series);
        setForecastStatus("ready");
      } catch (forecastError) {
        setForecastSeries(buildSyntheticForecast(sample));
        setForecastStatus("error");
      }

      const riverLevel = deriveRiverLevel(sample.rainfall);
      const payload = {
        rainfall: sample.rainfall,
        river_level: riverLevel,
        wind_speed: sample.windSpeed
      };

      let riskResult = null;
      try {
        const response = await axios.post(`${API_BASE}/predict`, payload, { timeout: 2000 });
        const { risk } = response.data;
        const computed = ruleBasedRisk({
          rainfall: payload.rainfall,
          windSpeed: payload.wind_speed,
          riverLevel: payload.river_level,
          humidity: sample.humidity
        });
        riskResult = {
          risk: String(risk).toUpperCase(),
          probability: computed.probability,
          source: "OpenWeather + ML API"
        };
        setOffline(false);
      } catch (predictError) {
        const fallback = ruleBasedRisk({
          rainfall: payload.rainfall,
          windSpeed: payload.wind_speed,
          riverLevel: payload.river_level,
          humidity: sample.humidity
        });
        riskResult = {
          risk: fallback.risk,
          probability: fallback.probability,
          source: "Rule Fallback"
        };
        setOffline(true);
      }

      const disasterType = chooseDisasterType({
        rainfall: payload.rainfall,
        windSpeed: payload.wind_speed,
        riverLevel: payload.river_level,
        humidity: sample.humidity
      });
      setSimulation({
        risk: riskResult.risk,
        probability: riskResult.probability,
        disasterType,
        source: riskResult.source
      });

      const digits = smsNumber.replace(/\\D/g, "");
      if (digits) {
        const now = Date.now();
        const last = lastAutoSendRef.current;
        const withinCooldown = now - last.time < AUTO_WA_COOLDOWN_MS;
        const sameRisk = last.risk === riskResult.risk;
        if (withinCooldown && sameRisk) {
          setToast("Auto WhatsApp throttled to avoid spam.");
        } else {
          const message = buildAlertMessage(
            riskResult.risk,
            disasterType,
            riskResult.probability
          );
          await sendWhatsAppMessage(digits, `Auto (${riskResult.risk})`, message);
          lastAutoSendRef.current = { time: now, risk: riskResult.risk };
        }
      } else {
        setToast("Complete your profile to add a phone number.");
      }
    } catch (error) {
      setWeatherStatus("error");
      setLocationSource("error");
      setLocationNotice(error?.message || "Weather API unavailable.");
      setLocationLabel((prev) => prev || fallbackCoords.label);
      setSimulation((prev) => ({ ...prev, source: "Weather API Error" }));
      setOffline(false);
    }
  };

  const sendWhatsAppMessage = async (digits, reason = "Manual", messageOverride) => {
    const message = messageOverride || smsMessage;
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const cleanDigits = digits.replace(/\D/g, "");
    const waUrl = `https://wa.me/${cleanDigits}?text=${encodeURIComponent(message)}`;
    setAlertLog((prev) =>
      [
        { id: Date.now(), message: `WhatsApp Ready (${reason}) for +${digits}`, time },
        ...prev
      ].slice(0, 5)
    );
    const opened = window.open(waUrl, "_blank", "noopener,noreferrer");
    if (opened) {
      setToast(`WhatsApp opened for +${digits}.`);
    } else {
      setToast("Popup blocked. Please allow popups to open WhatsApp.");
    }
  };

  const handleSmsSend = async () => {
    const digits = smsNumber.replace(/\D/g, "");
    if (!digits) {
      setToast("Complete your profile to add a phone number.");
      return;
    }
    await sendWhatsAppMessage(digits, "Manual");
  };

  useEffect(() => {
    handlePredict({ mode: locationMode, manualId: manualLocationId });
  }, []);

  if (!userProfile) {
    return (
      <BrowserRouter>
        <Routes>
          <Route
            path="*"
            element={<LoginPage initialProfile={userProfile} onSave={handleProfileSave} />}
          />
        </Routes>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Shell offline={offline} />}>
          <Route path="/" element={<HomePage offline={offline} />} />
          <Route path="/data-sources" element={<DataSourcesPage />} />
          <Route
            path="/dashboard"
            element={
              <DashboardPage
                regions={regions}
                selectedRegion={selectedRegion}
                onRegionChange={setSelectedRegion}
                liveData={selectedRegionData.live}
                livePrediction={livePrediction}
                riskData={selectedRegionData.riskData}
                rainData={selectedRegionData.rainData}
                windData={selectedRegionData.windData}
                humidityData={selectedRegionData.humidityData}
              />
            }
          />
          <Route
            path="/alerts"
            element={
              <AlertsPage
                alertLog={alertLog}
                smsNumber={smsNumber}
                onSmsSend={handleSmsSend}
                smsMessage={smsMessage}
              />
            }
          />
          <Route
            path="/prediction-lab"
            element={
              <PredictionLabPage
                simulation={simulation}
                offline={offline}
                weatherSample={weatherSample}
                weatherStatus={weatherStatus}
                forecastSeries={forecastSeries}
                forecastStatus={forecastStatus}
                locationLabel={locationLabel}
                locationMode={locationMode}
                manualLocation={manualLocation}
                locationOptions={locationOptions}
                onLocationModeChange={setLocationMode}
                onManualLocationChange={setManualLocationId}
                locationSource={locationSource}
                locationNotice={locationNotice}
                onUseCurrentLocation={() => handlePredict({ mode: "auto" })}
                onPredict={handlePredict}
              />
            }
          />
          <Route
            path="/assistant"
            element={
              <AssistantPage
                simulation={simulation}
                livePrediction={livePrediction}
                locationLabel={locationLabel}
                userProfile={userProfile}
                onRunForecast={() => handlePredict({ mode: locationMode, manualId: manualLocationId })}
              />
            }
          />
          <Route path="/about" element={<AboutPage />} />
          <Route
            path="/login"
            element={
              <LoginPage
                initialProfile={userProfile}
                onSave={handleProfileSave}
                mode="edit"
              />
            }
          />
        </Route>
      </Routes>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl border border-glow/40 bg-abyss/90 px-4 py-3 text-sm text-ice shadow-neon">
          {toast}
        </div>
      )}
    </BrowserRouter>
  );
}
