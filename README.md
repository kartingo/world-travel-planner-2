# ✈ Our World Journey — Travel Planner
### Supabase + Netlify Edition

A feature-rich travel planner for Indian globetrotters — now with cloud sync, multi-device support, and live enrichment from Wikipedia, Unsplash, news feeds, and Claude AI.

---

## 🏗 Architecture

```
world-travel-planner/
├── public/                   # Static files served by Netlify
│   └── index.html            # Main app (migrated from single HTML file)
├── netlify/
│   └── functions/            # Serverless API proxies (keep keys safe)
│       ├── ai.js             # → Anthropic Claude
│       ├── wikipedia.js      # → Wikipedia REST API
│       ├── photos.js         # → Unsplash API
│       ├── news.js           # → NewsAPI / GNews
│       └── rates.js          # → ExchangeRate-API / OpenExchangeRates
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql   # Full DB schema with RLS
├── src/
│   └── js/
│       ├── supabase.js       # Auth + all DB operations
│       ├── state.js          # Hybrid state (memory + Supabase sync)
│       └── api.js            # Wikipedia, photos, news, rates helpers
├── netlify.toml              # Build + function + redirect config
└── .env.example              # All environment variables documented
```

---

## 🚀 Quick Setup

### 1. Supabase

1. Go to [app.supabase.com](https://app.supabase.com) → New project
2. **SQL Editor** → paste the entire contents of `supabase/migrations/001_initial_schema.sql` → **Run**
3. Enable **Google OAuth** (optional): Authentication → Providers → Google
4. Copy your **Project URL** and **anon public key** from: Project Settings → API

### 2. Netlify

1. Push this project to GitHub/GitLab
2. **Netlify** → New site from Git → select your repo
3. Build settings:
   - **Build command**: *(leave blank — static site)*
   - **Publish directory**: `public`
   - **Functions directory**: `netlify/functions` *(auto-detected from netlify.toml)*
4. **Environment Variables** (Site Settings → Environment Variables):

```
SUPABASE_URL              = https://xxxxx.supabase.co
SUPABASE_ANON_KEY         = your_anon_key
ANTHROPIC_API_KEY         = sk-ant-api03-...
UNSPLASH_ACCESS_KEY       = your_key          (optional)
NEWS_API_KEY              = your_key          (optional)
GNEWS_API_KEY             = your_key          (optional)
EXCHANGERATE_API_KEY      = your_key          (optional)
```

5. Also set `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `public/index.html`:

```html
<script>
  window.SUPABASE_URL      = 'https://xxxxx.supabase.co';
  window.SUPABASE_ANON_KEY = 'your_anon_key';
</script>
```

> ⚠️ **SUPABASE_ANON_KEY** is safe to expose in the browser — it's a public key. Row Level Security handles access control.

### 3. Local Development

```bash
npm install -g netlify-cli
netlify login
cp .env.example .env   # fill in your keys
netlify dev            # starts on http://localhost:8888
```

---

## 🔌 New API Features

### Wikipedia Integration
- **What it does**: Loads a rich country/city summary card with thumbnail and extract when you open a country detail or trip.
- **API**: Wikipedia REST API (no key needed, free forever)
- **Rate limit**: Generous — 200 req/s per IP
- **How to use**:
  ```js
  import { renderWikipediaCard } from '/src/js/api.js';
  await renderWikipediaCard('Japan', document.getElementById('wiki-container'));
  ```

### Destination Photos (Unsplash)
- **What it does**: Populates a gorgeous photo gallery in country modals and trip headers.
- **API**: Unsplash API (free: 50 req/hour)
- **Fallback**: Uses `source.unsplash.com` random photos when no key is set
- **How to use**:
  ```js
  import { renderPhotoGallery } from '/src/js/api.js';
  await renderPhotoGallery('Kyoto Japan', document.getElementById('gallery'), { count: 6 });
  ```

### Travel News Feed
- **What it does**: Shows relevant travel news, visa updates, and safety advisories for each destination.
- **API**: NewsAPI + GNews fallback + static fallback
- **News types**: `'travel'` | `'visa'` | `'safety'` | `'news'`
- **How to use**:
  ```js
  import { renderNewsFeed } from '/src/js/api.js';
  await renderNewsFeed(document.getElementById('news'), 'Japan', 'travel');
  ```

### Live Exchange Rates
- **What it does**: Replaces hardcoded exchange rates with live data updated hourly.
- **API**: ExchangeRate-API or Open Exchange Rates (both free tiers available)
- **Fallback**: Built-in approximate rates (Feb 2026)
- **How to use**:
  ```js
  import { convertCurrency } from '/src/js/api.js';
  const { amount, rate } = await convertCurrency(10000, 'JPY'); // ₹10,000 to yen
  ```

### AI Planner (Now Secure)
- **What changed**: API key is now server-side only (Netlify function) — no more exposed keys in browser source
- **Same interface**: `/api/ai` → `/.netlify/functions/ai`

---

## 🗄 Database Schema

| Table | Description |
|-------|-------------|
| `profiles` | User preferences, passport, home airport, goals |
| `country_edits` | Per-user visited/planned/wishlist + ratings |
| `trips` | Trip records with dates, budget, travelers |
| `itinerary_slots` | Per-day activities within a trip |
| `day_notes` | Free text notes per day |
| `expenses` | Categorized expense tracking |
| `trip_docs` | Flight PNRs, hotel, emergency contacts |
| `packing_items` | Packing lists per trip |
| `memories` | Photos, highlights, trip rating |
| `journal_entries` | Per-day journal text |
| `ai_conversations` | Optional: persist AI chat history |
| `routes` | Flight routes for stats |

All tables have **Row Level Security** — users can only read/write their own data.

---

## 🔐 Security

- All API keys are **server-side only** (Netlify env vars)
- Supabase uses **RLS policies** — no user can access another user's data
- `anon` key is intentionally public — it only allows reading what RLS permits
- Content Security Policy headers block XSS vectors

---

## 📦 Adding to the Existing HTML

To integrate the new API features into your existing `index.html`:

1. Add Supabase JS SDK before your script:
```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
```

2. Add a `<div id="wiki-info"></div>` to your country modal and call:
```js
import { renderWikipediaCard } from '/src/js/api.js';
// In openModal():
renderWikipediaCard(countryName, document.getElementById('wiki-info'));
```

3. Add photo gallery to trip detail:
```html
<div id="trip-gallery"></div>
```
```js
import { renderPhotoGallery } from '/src/js/api.js';
renderPhotoGallery(trip.country, document.getElementById('trip-gallery'));
```

4. Add news to a new "News" tab:
```html
<div id="destination-news"></div>
```
```js
import { renderNewsFeed } from '/src/js/api.js';
renderNewsFeed(document.getElementById('destination-news'), trip.country);
```

---

## 🗺 Migration Path (localStorage → Supabase)

The `state.js` module handles the migration automatically:
- **If logged in**: loads from Supabase, saves to Supabase
- **If not logged in**: uses localStorage (backwards compatible)
- **First login after using offline**: the app can import your localStorage data to Supabase

To trigger a one-time import of existing localStorage data:
```js
import { importFromLocalStorage } from '/src/js/state.js';
await importFromLocalStorage(); // reads wtp_v3 and uploads to Supabase
```
