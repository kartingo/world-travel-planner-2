// netlify/functions/ai.js
// Proxies requests to Anthropic — keeps API key server-side

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  if (!ANTHROPIC_API_KEY) {
    return { statusCode: 500, body: JSON.stringify({ error: 'AI not configured' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { messages, system, context } = body;

  if (!messages || !Array.isArray(messages)) {
    return { statusCode: 400, body: JSON.stringify({ error: 'messages array required' }) };
  }

  // Build system prompt from context
  const systemPrompt = system || buildSystemPrompt(context);

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-5',
        max_tokens: 1024,
        system: systemPrompt,
        messages,
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('Anthropic error:', data);
      return {
        statusCode: response.status,
        body: JSON.stringify({ error: data.error?.message || 'AI error' }),
      };
    }

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: data.content?.[0]?.text || '',
        usage: data.usage,
      }),
    };
  } catch (err) {
    console.error('AI function error:', err);
    return { statusCode: 500, body: JSON.stringify({ error: 'AI request failed' }) };
  }
};

function buildSystemPrompt(ctx) {
  if (!ctx) return 'You are an expert travel planner for Indian travelers.';
  const { country, startDate, endDate, budget, travelers, intelData, healthData } = ctx;
  return `You are an expert travel planner for Indian travelers.
The user is planning a trip to ${country || 'an unknown destination'} from ${startDate || '?'} to ${endDate || '?'} (${travelers || 1} traveler${travelers > 1 ? 's' : ''}) with an estimated budget of ₹${budget || 'unknown'}.

${intelData ? `DESTINATION INTEL:
- SIM: ${intelData.sim || 'N/A'}
- Currency: ${intelData.forex || 'N/A'}
- Indian food: ${intelData.indian_food ? 'Yes' : 'Limited'}
- Jain food: ${intelData.jain || 'Limited'}
- Cash vs card: ${intelData.cash || 'Unknown'}` : ''}

${healthData ? `HEALTH: Water: ${healthData.water} | Vaccinations: ${healthData.vaccinations} | Mosquito risk: ${healthData.mosquito}` : ''}

Respond helpfully and concisely. Use **bold** headings and bullet points where useful.
Tailor advice for Indian travelers — mention INR costs, vegetarian/Jain food availability, and visa/safety for Indian passport holders.
Keep responses under 400 words unless a detailed itinerary is requested.`;
}
