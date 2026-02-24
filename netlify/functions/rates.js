// netlify/functions/rates.js
// Live exchange rates via Open Exchange Rates or ExchangeRate-API

const OPENEXCHANGERATES_KEY = process.env.OPENEXCHANGERATES_KEY; // https://openexchangerates.org (free tier)
const EXCHANGERATE_API_KEY  = process.env.EXCHANGERATE_API_KEY;  // https://www.exchangerate-api.com (free tier)

let ratesCache = null;
let ratesCacheTs = 0;
const RATES_TTL_MS = 60 * 60 * 1000; // 1 hour

exports.handler = async (event) => {
  const { base = 'INR', targets } = event.queryStringParameters || {};

  // Return cached rates if fresh
  if (ratesCache && Date.now() - ratesCacheTs < RATES_TTL_MS) {
    const result = filterRates(ratesCache, base, targets);
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      body: JSON.stringify(result),
    };
  }

  try {
    let rates = null;

    // Try ExchangeRate-API (generous free tier: 1500 req/month)
    if (EXCHANGERATE_API_KEY) {
      const url = `https://v6.exchangerate-api.com/v6/${EXCHANGERATE_API_KEY}/latest/INR`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (data.result === 'success') {
          rates = data.conversion_rates; // already relative to INR
        }
      }
    }

    // Try Open Exchange Rates (free: USD base only, need to convert)
    if (!rates && OPENEXCHANGERATES_KEY) {
      const url = `https://openexchangerates.org/api/latest.json?app_id=${OPENEXCHANGERATES_KEY}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        // data.rates is USD-based; convert to INR-based
        const usdToInr = data.rates['INR'] || 84;
        rates = {};
        for (const [currency, usdRate] of Object.entries(data.rates)) {
          rates[currency] = usdRate / usdToInr;
        }
        rates['INR'] = 1;
      }
    }

    // Hardcoded fallback rates (approximate, updated Feb 2026)
    if (!rates) {
      rates = getFallbackRates();
    }

    ratesCache = rates;
    ratesCacheTs = Date.now();

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
      body: JSON.stringify(filterRates(rates, base, targets)),
    };
  } catch (err) {
    console.error('Rates error:', err);
    const fallback = getFallbackRates();
    return {
      statusCode: 200,
      body: JSON.stringify({ rates: fallback, base: 'INR', source: 'fallback', timestamp: Date.now() }),
    };
  }
};

function filterRates(allRates, base, targets) {
  const targetList = targets ? targets.split(',').map(t => t.trim().toUpperCase()) : null;
  const filtered = targetList
    ? Object.fromEntries(Object.entries(allRates).filter(([k]) => targetList.includes(k)))
    : allRates;

  return { rates: filtered, base: base.toUpperCase(), source: 'live', timestamp: Date.now() };
}

function getFallbackRates() {
  // 1 INR = X units (approximate, Feb 2026)
  return {
    INR: 1, USD: 0.0109, EUR: 0.0104, GBP: 0.00866,
    JPY: 1.67, AUD: 0.0174, CAD: 0.0156, SGD: 0.0146,
    AED: 0.04, SAR: 0.041, THB: 0.378, MYR: 0.0483,
    IDR: 178.5, VND: 280, KRW: 15.0, TWD: 0.356,
    HKD: 0.0851, CHF: 0.00975, SEK: 0.119, NOK: 0.119,
    DKK: 0.0776, NZD: 0.0191, ZAR: 0.20, TRY: 0.392,
    CNY: 0.0795, BRL: 0.0643, MXN: 0.221, MAD: 0.109,
    NPR: 1.60, LKR: 3.43, BDT: 1.31, PKR: 3.03,
    PEN: 0.0408, COP: 47.1, ARS: 11.5,
  };
}
