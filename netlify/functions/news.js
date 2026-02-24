// netlify/functions/news.js
// Fetches travel news using NewsAPI (or GNews fallback)

const NEWS_API_KEY  = process.env.NEWS_API_KEY;   // https://newsapi.org
const GNEWS_API_KEY = process.env.GNEWS_API_KEY;  // https://gnews.io (free fallback)

const NEWS_CACHE = new Map();
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

exports.handler = async (event) => {
  const { country, type = 'travel', page = 1 } = event.queryStringParameters || {};

  const cacheKey = `${country || 'general'}_${type}_${page}`;
  const cached = NEWS_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' },
      body: JSON.stringify(cached.data),
    };
  }

  // Build search query
  let searchQuery = 'travel tourism India';
  if (country) {
    if (type === 'visa')      searchQuery = `${country} India visa 2025 2026`;
    else if (type === 'safety') searchQuery = `${country} travel safety advisory`;
    else if (type === 'news')  searchQuery = `${country} tourism news`;
    else                       searchQuery = `${country} India travel tips`;
  }

  try {
    let articles = [];

    // Try NewsAPI first
    if (NEWS_API_KEY) {
      const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]; // 30 days ago
      const url = `https://newsapi.org/v2/everything?q=${encodeURIComponent(searchQuery)}&from=${from}&sortBy=relevancy&pageSize=10&page=${page}&language=en&apiKey=${NEWS_API_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        articles = (data.articles || []).map(normaliseNewsArticle);
      }
    }

    // Fallback: GNews
    if (articles.length === 0 && GNEWS_API_KEY) {
      const url = `https://gnews.io/api/v4/search?q=${encodeURIComponent(searchQuery)}&lang=en&country=any&max=10&apikey=${GNEWS_API_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        articles = (data.articles || []).map(normaliseGNewsArticle);
      }
    }

    // Last fallback: curated static news (no API key)
    if (articles.length === 0) {
      articles = getStaticFallback(country);
    }

    const result = { articles, query: searchQuery, source: articles[0]?.source || 'unknown' };
    NEWS_CACHE.set(cacheKey, { data: result, ts: Date.now() });

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' },
      body: JSON.stringify(result),
    };
  } catch (err) {
    console.error('News function error:', err);
    const fallback = getStaticFallback(country);
    return {
      statusCode: 200,
      body: JSON.stringify({ articles: fallback, source: 'static_fallback' }),
    };
  }
};

function normaliseNewsArticle(a) {
  return {
    title: a.title || '',
    description: a.description || '',
    url: a.url || '',
    image: a.urlToImage || null,
    publishedAt: a.publishedAt || null,
    source: a.source?.name || 'NewsAPI',
  };
}

function normaliseGNewsArticle(a) {
  return {
    title: a.title || '',
    description: a.description || '',
    url: a.url || '',
    image: a.image || null,
    publishedAt: a.publishedAt || null,
    source: a.source?.name || 'GNews',
  };
}

function getStaticFallback(country) {
  const year = new Date().getFullYear();
  const base = [
    {
      title: `Best time to visit ${country || 'your destination'} in ${year}`,
      description: 'A comprehensive seasonal guide with weather, crowds, and local festivals to help Indian travelers plan their perfect trip.',
      url: 'https://www.touristindia.com',
      image: null,
      publishedAt: new Date().toISOString(),
      source: 'Travel Guide',
    },
    {
      title: `Visa requirements for Indian passport holders — ${year} update`,
      description: 'Updated visa-on-arrival, e-visa, and visa-free entry information for Indian passport holders travelling internationally.',
      url: 'https://www.mea.gov.in',
      image: null,
      publishedAt: new Date().toISOString(),
      source: 'MEA India',
    },
    {
      title: 'Top travel insurance plans for Indian travelers abroad',
      description: 'Compare coverage, premiums, and claim processes for the best travel insurance options available to Indian travelers in 2025-26.',
      url: 'https://www.coverfox.com',
      image: null,
      publishedAt: new Date().toISOString(),
      source: 'CoverFox',
    },
    {
      title: 'Indian vegetarian food guide for international destinations',
      description: 'Finding veg and Jain food options around the world — restaurants, apps, and tips from experienced Indian travelers.',
      url: 'https://happycow.net',
      image: null,
      publishedAt: new Date().toISOString(),
      source: 'HappyCow',
    },
  ];
  return country
    ? [
        {
          title: `What Indian travelers need to know about ${country} in ${year}`,
          description: `Practical travel tips, cultural insights, visa information, and budget guidance for Indian travelers visiting ${country}.`,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(country)}`,
          image: null,
          publishedAt: new Date().toISOString(),
          source: 'Wikipedia',
        },
        ...base.slice(0, 3),
      ]
    : base;
}
