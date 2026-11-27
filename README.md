# 🧭 Watch Compass

> **Movie, TV Series & Anime Finder & Decision Maker**
> Inspired by *"There is Nothing to Watch"*, built with a modern cinematic dark UI, TMDB, and AniList.

---

## 🌟 Key Features

1. **🧭 Decision Compass ("There is Nothing to Watch" Mode)**
   - Designed for when you don't know what to watch and want an instant decision.
   - Interactive format selector: **Movies 🎬**, **TV Shows 📺**, or **Anime ⛩️**.
   - Curated Vibe & Mood choices:
     - 🧠 *Mind Bending* (Sci-Fi, mystery & twists)
     - 🍿 *Edge of Your Seat* (Suspense & high adrenaline)
     - ☀️ *Feel-Good* (Uplifting & comfort)
     - 😂 *Laugh Out Loud* (Pure comedy)
     - 🔪 *Dark & Gritty* (Noir, true crime)
     - 💥 *Adrenaline Rush* (Action blockbusters)
     - 😭 *Tearjerker* (Emotional dramas)
     - 👻 *Nightmare Fuel* (Chilling horror)
     - 🐉 *Epic Escapes* (High fantasy & adventure)
   - Fine-tuning controls for **Era (2020s, 2010s, 2000s, 90s, Classics)**, **Minimum Rating Slider**, and **Language**.
   - **Interactive Compass Spinning Animation** with instant recommendation spotlight, trailer player embed, and a quick **"Try Another"** (or press <kbd>Spacebar</kbd>) cycle without page reload!

2. **🔍 Universal Search & Editorial Spotlight**
   - Clean, intentional search trigger: searches only execute on button submit or pressing Enter, preventing disruptive live typing interruptions.
   - Comprehensive editorial movie details modal: viewing title details highlights the director, tagline, synopsis, format, language, critic reviews, and trailer preview (identical to the Premieres news layout).
   - Responsive card grid layout with uniform 2:3 aspect ratio posters and streaming platform badges.
   - Filter chips to toggle between **All Types**, **Movies**, **TV Series**, and **Anime**.
   - Sort by relevance, top-rated, or newest release.

3. **🔥 Trending Showcase**
   - Worldwide Top 10 movies updated daily via TMDb.
   - Best-of-genre filter matrix supporting English, Hindi, Tamil, Telugu, and Malayalam cinema.
   - Editorial popup modals and quick trailer previews.

4. **📅 Upcoming Premieres**
   - Featured blockbuster premiere showcase with high-res backdrops and rating highlights.
   - Latest premieres stack and upcoming release carousels.

5. **🎯 Advanced Global Finder**
   - Detailed multi-filter discovery: multi-select genres, streaming providers (Netflix, Prime Video, Disney+, Crunchyroll, Apple TV, Max), rating thresholds, year range, and sorting.
   - Direct AniList GraphQL integration for comprehensive anime catalog browsing.

6. **🎬 Cinematic Title Details**
   - Dynamic backdrop banner with gradient glow.
   - Full metadata: rating, release date, runtime, genres, synopsis, cast & character carousel.
   - Streaming provider availability (**Flatrate Stream, Rent, Buy**).
   - Embedded video trailer modal.
   - Related recommendations grid.

7. **📚 Watchlist & Episode Tracker (Personal Library)**
   - Status tracking: *Watching*, *Plan to Watch*, *Completed*, *Favorites*, *Dropped*.
   - **Episode Tracker**: Quick **`+1 Ep`** button to log TV episodes or anime progress.
   - Stat summary strip showing total saved, watching, completed, and favorite counts.

8. **🔐 User Authentication & Persistence**
   - JWT-based authentication stored in secure cookies.
   - Bcrypt password hashing and Mongoose data models.
   - One-click demo login button for testing.

---

## 🚀 Running the Project Locally

### 1. Backend Server Setup

```bash
cd server
npm install
```

Configure your `server/.env` file:
```env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/watchcompass
JWT_SECRET=your_jwt_secret_key_here
JWT_EXPIRES_IN=7d
TMDB_API_KEY=your_tmdb_api_key_here
TMDB_BASE_URL=https://api.themoviedb.org/3
ANILIST_BASE_URL=https://graphql.anilist.co
CLIENT_URL=http://localhost:5173
```

Start the backend server:
```bash
npm run dev
```

### 2. Frontend Client Setup

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## 🛠️ Tech Stack

- **Frontend**: React 19, TypeScript, Vite, React Router v7, Vanilla CSS Design System with Glassmorphism, React Icons.
- **Backend**: Node.js, Express, TypeScript, Mongoose, Zod, JWT, Axios, Helmet, CORS, Rate Limiting.
- **External Data Providers**: 
  - [The Movie Database (TMDB) v3 API](https://developer.themoviedb.org/) for Movies and TV Series.
  - [AniList GraphQL API](https://anilist.gitbook.io/anilist-apiv2-docs/) for Anime discovery, genres, and metadata.
