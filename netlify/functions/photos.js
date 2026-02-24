// netlify/functions/photos.js
// Fetches high-quality destination photos from Unsplash API

const UNSPLASH_ACCESS_KEY = process.env.UNSPLASH_ACCESS_KEY;

// Simple in-memory cache (resets on cold start)
const PHOTO_CACHE = new Map();

exports.handler = async (event) => {
  const { destination, count = 6, page = 1 } = event.queryStringParameters || {};

  if (!destination) {
    return { statusCode: 400, body: JSON.stringify({ error: 'destination param required' }) };
  }

  if (!UNSPLASH_ACCESS_KEY) {
    // Fallback: return curated Unsplash collection URLs (no API key needed for direct CDN)
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ photos: getFallbackPhotos(destination), source: 'fallback' }),
    };
  }

  const cacheKey = `${destination.toLowerCase()}_${count}_${page}`;
  if (PHOTO_CACHE.has(cacheKey)) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      body: JSON.stringify({ photos: PHOTO_CACHE.get(cacheKey), source: 'unsplash_cached' }),
    };
  }

  try {
    const searchQuery = encodeURIComponent(`${destination} travel landscape`);
    const url = `https://api.unsplash.com/search/photos?query=${searchQuery}&per_page=${Math.min(count, 12)}&page=${page}&orientation=landscape&content_filter=high`;

    const res = await fetch(url, {
      headers: {
        'Authorization': `Client-ID ${UNSPLASH_ACCESS_KEY}`,
        'Accept-Version': 'v1',
      },
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('Unsplash error:', res.status, errText);
      return {
        statusCode: 200,
        body: JSON.stringify({ photos: getFallbackPhotos(destination), source: 'fallback' }),
      };
    }

    const data = await res.json();

    const photos = (data.results || []).map((photo) => ({
      id: photo.id,
      url_small: photo.urls.small,
      url_regular: photo.urls.regular,
      url_full: photo.urls.full,
      url_thumb: photo.urls.thumb,
      alt: photo.alt_description || `${destination} photo`,
      photographer: photo.user.name,
      photographer_url: photo.user.links.html + '?utm_source=world_travel_planner&utm_medium=referral',
      unsplash_url: photo.links.html + '?utm_source=world_travel_planner&utm_medium=referral',
      color: photo.color,
      width: photo.width,
      height: photo.height,
      likes: photo.likes,
    }));

    PHOTO_CACHE.set(cacheKey, photos);

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      body: JSON.stringify({ photos, total: data.total, source: 'unsplash' }),
    };
  } catch (err) {
    console.error('Photos function error:', err);
    return {
      statusCode: 200,
      body: JSON.stringify({ photos: getFallbackPhotos(destination), source: 'fallback' }),
    };
  }
};

/**
 * Fallback: curated Unsplash Source URLs (no API key, no rate limit, random per-request)
 * Unsplash Source API: https://source.unsplash.com/1600x900/?{keyword}
 */
function getFallbackPhotos(destination) {
  const keywords = [destination, `${destination} travel`, `${destination} landscape`, `${destination} city`];
  const sizes = ['1600x900', '1280x720', '1024x576'];

  return keywords.slice(0, 4).map((kw, i) => ({
    id: `fallback_${i}`,
    url_small: `https://source.unsplash.com/${sizes[i % sizes.length]}/?${encodeURIComponent(kw)}`,
    url_regular: `https://source.unsplash.com/${sizes[i % sizes.length]}/?${encodeURIComponent(kw)}`,
    url_thumb: `https://source.unsplash.com/400x300/?${encodeURIComponent(kw)}`,
    alt: `${destination} travel photo`,
    photographer: 'Unsplash',
    photographer_url: 'https://unsplash.com',
    unsplash_url: `https://unsplash.com/s/photos/${encodeURIComponent(kw)}`,
    color: '#8b5e1a',
    source: 'unsplash_fallback',
  }));
}
