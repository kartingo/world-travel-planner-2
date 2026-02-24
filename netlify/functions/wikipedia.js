// netlify/functions/wikipedia.js
// Fetches Wikipedia summary + thumbnail for a destination country/city

const CACHE = new Map(); // in-memory, lives for the function lifetime

exports.handler = async (event) => {
  const { query } = event.queryStringParameters || {};

  if (!query) {
    return { statusCode: 400, body: JSON.stringify({ error: 'query param required' }) };
  }

  const cacheKey = query.toLowerCase().trim();
  if (CACHE.has(cacheKey)) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
      body: JSON.stringify(CACHE.get(cacheKey)),
    };
  }

  try {
    // Wikipedia REST API — summary endpoint
    const encodedQuery = encodeURIComponent(query);
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodedQuery}`;

    const res = await fetch(url, {
      headers: { 'User-Agent': 'WorldTravelPlanner/1.0 (travel@example.com)' },
    });

    if (!res.ok) {
      // Try search fallback
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodedQuery}&srlimit=1&format=json&origin=*`;
      const searchRes = await fetch(searchUrl);
      const searchData = await searchRes.json();
      const firstResult = searchData?.query?.search?.[0];

      if (!firstResult) {
        return { statusCode: 404, body: JSON.stringify({ error: 'No Wikipedia article found' }) };
      }

      const titleEncoded = encodeURIComponent(firstResult.title.replace(/ /g, '_'));
      const fallbackRes = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${titleEncoded}`,
        { headers: { 'User-Agent': 'WorldTravelPlanner/1.0' } }
      );
      const fallbackData = await fallbackRes.json();
      const result = formatWikipediaResult(fallbackData);
      CACHE.set(cacheKey, result);
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
        body: JSON.stringify(result),
      };
    }

    const data = await res.json();
    const result = formatWikipediaResult(data);
    CACHE.set(cacheKey, result);

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400' },
      body: JSON.stringify(result),
    };
  } catch (err) {
    console.error('Wikipedia fetch error:', err);
    return { statusCode: 500, body: JSON.stringify({ error: 'Wikipedia fetch failed' }) };
  }
};

function formatWikipediaResult(data) {
  return {
    title: data.title || '',
    description: data.description || '',
    extract: data.extract || '',
    // Truncate to 3 sentences for display
    summary: truncateSentences(data.extract || '', 3),
    thumbnail: data.thumbnail?.source || null,
    thumbnailWidth: data.thumbnail?.width || null,
    thumbnailHeight: data.thumbnail?.height || null,
    wikiUrl: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(data.title || '')}`,
    coordinates: data.coordinates || null,
  };
}

function truncateSentences(text, maxSentences) {
  if (!text) return '';
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [];
  return sentences.slice(0, maxSentences).join(' ').trim();
}
