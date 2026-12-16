# 🧭 Watch Compass

**Full-stack Movie, TV Series & Anime Discovery Platform** built with React 19, TypeScript, Express, TMDB, AniList, and Supabase — featuring an interactive 60 FPS fisheye poster universe inspired by *"Nothing to Watch?"*.

[![Live App](https://img.shields.io/badge/Live%20Demo-Vercel-000000?style=flat-square&logo=vercel)](https://watch-compass-web.vercel.app)
[![API Status](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render&logoColor=000)](https://watch-compass.onrender.com/api/health)
[![TypeScript](https://img.shields.io/badge/TypeScript-React%2019%20%2B%20Express%205-3178C6?style=flat-square&logo=typescript&logoColor=fff)](https://www.typescriptlang.org/)

- **Live Frontend**: https://watch-compass-web.vercel.app
- **Backend API**: https://watch-compass.onrender.com

---

## ✨ Key Features

### 🌌 Global Finder (Interactive Fisheye Poster Universe)
- **Full-Screen Canvas Mosaic**: Pre-rounded sprite atlas (`10,000` slots) + time-sliced background buffer rendering `10k`, `25k`, or `50k` miniature posters across the entire viewport with smooth 60 FPS spherical lens magnification.
- **Cinema Industry & Era Separation**: Filter the universe by **All Cinema**, **Hollywood**, **Kollywood**, **Bollywood**, **Tollywood**, **Mollywood**, **Korean**, or **Japanese** across **90s**, **2000s**, **2010s**, and **2020s–Now** (up to 6,800–8,100+ unique films loaded progressively).
- **Hardware-Aware Adaptive Smoothness**: Automatically probes CPU cores, RAM, and WebGL GPU tier and monitors active FPS to step down quality (`Auto`, `Battery Saver`, `Standard`, `High Detail`) if frame rates dip.
- **Live Floating Inspector Card**: Hover to preview title, genres, and score ring; click any poster to pin the backdrop inspector card, view trailers/details, or save straight to **My List**.

### 🧭 Decision Compass ("Nothing to Watch" Mode)
- Pick **Movies**, **TV Shows**, or **Anime**, streaming platform, mood/vibe, era, minimum score, and language, then spin the compass for an instant pick without repeats (<kbd>Spacebar</kbd> for next recommendation).

### 🎯 Preference Finder, Trending & Upcoming Premieres
- **Preference Finder**: Multi-filter discovery across Movies, TV Shows, and Anime, regional cinema languages, streaming platforms (**Netflix**, **Prime Video**, **Disney+**, **Apple TV**, **Crunchyroll**, **HBO Max**, **Paramount+**, **ZEE5**, **SonyLIV**), year/decade (`2010s`, `2000s`), sorting, 20-per-page pagination, and 3D **Roll Random** dice picker.
- **Title Details & Media Galleries**: Official trailers, cast & crew credits, streaming providers, and expandable **Scene Clip Screenshots** + **Official Posters** lightbox galleries.
- **Trending & Premieres**: Daily Worldwide Top 10, regional language genre matrix, and upcoming theatrical premieres.

### 📚 Cross-Device Auth, My List & Requests
- **Post-Login Entry & Auth**: Stylized entry page (`/`) linking directly to `/finder`, Sign Up with **Confirm Password**, and dual cookie + `Authorization: Bearer` token session handling so accounts and cloud libraries sync seamlessly across devices.
- **My List**: 3-column organizer (**Watching**, **Completed**, **Favourite**) with per-account storage isolation (`wc_my_list_<account>`) synced with `/api/library` (Supabase PostgreSQL `library_entries` + resilient fallback).
- **Requests & Queries (`/requests`)**: Users can request missing movies, series, anime, or report issues with `/api/requests` persistence and an owner inbox for replies/status updates.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, React Router v7, TanStack Query, Axios, Recharts, Vanilla CSS, HTML5 2D Canvas |
| **Backend** | Node.js, Express 5, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, `node-cache`, Helmet, CORS, Rate Limiting |
| **Database & Auth** | Supabase (Auth + PostgreSQL `library_entries`, `user_requests`), Mongoose / MongoDB fallback |
| **APIs** | TMDB v3 API (Movies & TV), AniList GraphQL API (Anime) |
| **Hosting** | Vercel (Frontend), Render (Backend) |

---

## 🚀 Running Locally

### 1. Backend (`/server`)
```bash
cd server
npm install
```

Create `server/.env`:
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/watchcompass
JWT_SECRET=your_jwt_secret_key
JWT_EXPIRES_IN=7d
TMDB_API_KEY=your_tmdb_api_key
TMDB_BASE_URL=https://api.themoviedb.org/3
ANILIST_BASE_URL=https://graphql.anilist.co
CLIENT_URL=http://localhost:5173
ALLOWED_ORIGINS=https://watch-compass-web.vercel.app
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_secret_or_service_role_key
OWNER_EMAIL=owner@example.com
```

Run [server/supabase-schema.sql](server/supabase-schema.sql) in your Supabase **SQL Editor** to enable persistent `library_entries` and `user_requests` tables, then start the server:
```bash
npm run dev
```

### 2. Frontend (`/client`)
```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.
