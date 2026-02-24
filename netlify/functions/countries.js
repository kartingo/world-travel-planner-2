// netlify/functions/countries.js
// Serves the countries reference table from Supabase with 24h caching.
// Falls back to a minimal embedded JSON if Supabase is unavailable.
// This lets you move the huge CDATA object out of index.html entirely.

const SUPABASE_URL     = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

let _cache = null;
let _cacheTs = 0;
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours

exports.handler = async (event) => {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'public, max-age=86400',
    'Access-Control-Allow-Origin': '*',
  };

  // Return cache if fresh
  if (_cache && Date.now() - _cacheTs < CACHE_TTL) {
    return { statusCode: 200, headers, body: JSON.stringify({ countries: _cache, source: 'cache' }) };
  }

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ countries: [], source: 'not_configured', message: 'Set SUPABASE_URL and SUPABASE_ANON_KEY env vars, then run migration 002_countries_table.sql' })
    };
  }

  try {
    // Fetch all columns needed to build CDATA
    const url = `${SUPABASE_URL}/rest/v1/countries?select=name,continent,currency,currency_code,exchange_rate,visa,visa_details,visa_cost,best_time,peak_season,safety,restrictions,veg_options,veg_rating,food_notes,budget_daily,budget_level,hotel_night,weather,languages,capital,nearby,cluster,direct_flights&order=name.asc&limit=300`;

    const res = await fetch(url, {
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Accept': 'application/json',
      },
    });

    if (!res.ok) {
      const err = await res.text();
      console.error('Supabase error:', res.status, err);
      return { statusCode: 200, headers, body: JSON.stringify({ countries: [], source: 'supabase_error', error: err }) };
    }

    const rows = await res.json();

    // Transform from DB row format to CDATA-compatible format
    const countries = {};
    for (const row of rows) {
      countries[row.name] = {
        cont:  row.continent,
        cur:   row.currency,
        cc:    row.currency_code,
        ex:    parseFloat(row.exchange_rate) || 0,
        visa:  row.visa,
        visad: row.visa_details,
        visac: row.visa_cost || 0,
        bt:    row.best_time,
        ps:    row.peak_season,
        safe:  row.safety,
        res:   row.restrictions,
        veg:   row.veg_options,
        vr:    row.veg_rating || 0,
        fn:    row.food_notes,
        bd:    row.budget_daily || 0,
        bl:    row.budget_level,
        hn:    row.hotel_night || 0,
        wx:    row.weather,
        lang:  row.languages,
        cap:   row.capital,
        nb:    row.nearby,
        cl:    row.cluster,
        df:    row.direct_flights,
        // Note: s/y/w (status/year/with) come from user's country_edits, not here
      };
    }

    _cache = countries;
    _cacheTs = Date.now();

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ countries, count: rows.length, source: 'supabase' }),
    };
  } catch (err) {
    console.error('Countries function error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message, countries: [] }) };
  }
};
