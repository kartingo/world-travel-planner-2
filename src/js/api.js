// src/js/api.js
// All external API calls go through Netlify serverless functions

const BASE = '/.netlify/functions';

// ─── GENERIC FETCH HELPER ────────────────────────────────────

async function apiFetch(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || `API error ${res.status}`);
  }
  return res.json();
}

// ─── AI PLANNER ──────────────────────────────────────────────

export async function askAI(messages, context) {
  return apiFetch('/ai', {
    method: 'POST',
    body: JSON.stringify({ messages, context }),
  });
}

// ─── WIKIPEDIA ───────────────────────────────────────────────

const wikiCache = new Map();

export async function getWikipedia(query) {
  if (wikiCache.has(query)) return wikiCache.get(query);
  const data = await apiFetch(`/wikipedia?query=${encodeURIComponent(query)}`);
  wikiCache.set(query, data);
  return data;
}

/**
 * Renders a Wikipedia card into a container element
 * @param {string} country - Country name
 * @param {HTMLElement} container - Where to render
 */
export async function renderWikipediaCard(country, container) {
  if (!container) return;
  container.innerHTML = `<div class="wiki-loading"><span class="wiki-spinner"></span> Loading info…</div>`;

  try {
    const data = await getWikipedia(country);
    container.innerHTML = `
      <div class="wiki-card">
        ${data.thumbnail ? `
          <div class="wiki-thumb-wrap">
            <img src="${data.thumbnail}" alt="${data.title}" class="wiki-thumb" loading="lazy">
          </div>` : ''}
        <div class="wiki-body">
          <div class="wiki-title">${data.title}</div>
          ${data.description ? `<div class="wiki-desc">${data.description}</div>` : ''}
          <div class="wiki-summary">${data.summary}</div>
          <a href="${data.wikiUrl}" target="_blank" rel="noopener noreferrer" class="wiki-link">
            Read on Wikipedia ↗
          </a>
        </div>
      </div>`;
  } catch {
    container.innerHTML = `<div class="wiki-error">Could not load Wikipedia info for ${country}.</div>`;
  }
}

// ─── DESTINATION PHOTOS ──────────────────────────────────────

const photoCache = new Map();

export async function getPhotos(destination, count = 6) {
  const key = `${destination}_${count}`;
  if (photoCache.has(key)) return photoCache.get(key);
  const data = await apiFetch(`/photos?destination=${encodeURIComponent(destination)}&count=${count}`);
  photoCache.set(key, data.photos || []);
  return data.photos || [];
}

/**
 * Renders a photo gallery into a container
 */
export async function renderPhotoGallery(destination, container, options = {}) {
  if (!container) return;
  const { count = 6, lightbox = true, caption = true } = options;

  container.innerHTML = `<div class="gallery-loading"><span class="gallery-spinner"></span> Loading photos…</div>`;

  try {
    const photos = await getPhotos(destination, count);

    if (!photos.length) {
      container.innerHTML = `<div class="gallery-empty">No photos found for ${destination}</div>`;
      return;
    }

    container.innerHTML = `
      <div class="photo-gallery" data-destination="${destination}">
        ${photos.map((p, i) => `
          <figure class="gallery-item" data-idx="${i}" ${lightbox ? 'onclick="openPhotoLightbox(this)"' : ''}>
            <img
              src="${p.url_small}"
              data-full="${p.url_regular}"
              alt="${p.alt}"
              class="gallery-img"
              loading="lazy"
              style="background:${p.color || '#e0d5c8'}"
            >
            ${caption ? `
              <figcaption class="gallery-caption">
                Photo by <a href="${p.photographer_url}" target="_blank" rel="noopener">${p.photographer}</a>
                on <a href="${p.unsplash_url}" target="_blank" rel="noopener">Unsplash</a>
              </figcaption>` : ''}
          </figure>`).join('')}
      </div>`;

    // Register lightbox data
    if (lightbox) window._galleryPhotos = photos;
  } catch {
    container.innerHTML = `<div class="gallery-error">Photos unavailable for ${destination}.</div>`;
  }
}

// Simple lightbox
window.openPhotoLightbox = function (figEl) {
  const idx = parseInt(figEl.dataset.idx, 10);
  const photos = window._galleryPhotos || [];
  if (!photos[idx]) return;

  const lb = document.createElement('div');
  lb.className = 'lightbox-overlay';
  lb.innerHTML = `
    <div class="lightbox-box">
      <button class="lb-close" onclick="this.closest('.lightbox-overlay').remove()">✕</button>
      <button class="lb-prev" onclick="lbNav(${idx - 1})">‹</button>
      <img src="${photos[idx].url_regular}" alt="${photos[idx].alt}" class="lb-img" id="lb-img">
      <button class="lb-next" onclick="lbNav(${idx + 1})">›</button>
      <div class="lb-credit">
        📸 <a href="${photos[idx].photographer_url}" target="_blank">${photos[idx].photographer}</a> · Unsplash
      </div>
    </div>`;
  document.body.appendChild(lb);
  lb.onclick = (e) => { if (e.target === lb) lb.remove(); };
};

window.lbNav = function (idx) {
  const photos = window._galleryPhotos || [];
  const clamped = Math.max(0, Math.min(photos.length - 1, idx));
  const img = document.getElementById('lb-img');
  if (img && photos[clamped]) img.src = photos[clamped].url_regular;
};

// ─── TRAVEL NEWS ─────────────────────────────────────────────

export async function getTravelNews(country, type = 'travel') {
  const params = new URLSearchParams({ type });
  if (country) params.set('country', country);
  return apiFetch(`/news?${params}`);
}

/**
 * Renders a news feed into a container
 */
export async function renderNewsFeed(container, country, type = 'travel') {
  if (!container) return;
  container.innerHTML = `<div class="news-loading">📰 Loading travel news…</div>`;

  try {
    const { articles } = await getTravelNews(country, type);

    if (!articles?.length) {
      container.innerHTML = `<div class="news-empty">No news found. Check back later.</div>`;
      return;
    }

    container.innerHTML = `
      <div class="news-feed">
        ${articles.map(a => `
          <a href="${a.url}" target="_blank" rel="noopener noreferrer" class="news-card">
            ${a.image ? `<img src="${a.image}" alt="" class="news-img" loading="lazy" onerror="this.style.display='none'">` : ''}
            <div class="news-body">
              <div class="news-source">${a.source}</div>
              <div class="news-title">${a.title}</div>
              ${a.description ? `<div class="news-desc">${a.description}</div>` : ''}
              <div class="news-date">${formatNewsDate(a.publishedAt)}</div>
            </div>
          </a>`).join('')}
      </div>`;
  } catch {
    container.innerHTML = `<div class="news-error">News unavailable. Try again later.</div>`;
  }
}

function formatNewsDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return ''; }
}

// ─── EXCHANGE RATES ──────────────────────────────────────────

let _ratesData = null;
let _ratesTs = 0;
const RATES_TTL = 60 * 60 * 1000;

export async function getRates(targets) {
  if (_ratesData && Date.now() - _ratesTs < RATES_TTL) return _ratesData;

  const params = targets ? `?targets=${targets.join(',')}` : '';
  const data = await apiFetch(`/rates${params}`);
  _ratesData = data.rates;
  _ratesTs = Date.now();
  return _ratesData;
}

export async function convertCurrency(amountInr, targetCurrency) {
  const rates = await getRates([targetCurrency]);
  const rate = rates[targetCurrency];
  if (!rate) throw new Error(`Rate not found for ${targetCurrency}`);
  return { amount: amountInr * rate, rate, currency: targetCurrency };
}
