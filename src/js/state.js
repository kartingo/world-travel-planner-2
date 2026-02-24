// src/js/state.js
// Hybrid state: in-memory (fast UI) + Supabase sync (persistent)

import {
  getProfile, upsertProfile,
  getAllCountryEdits, upsertCountryEdit,
  getTrips, upsertTrip, deleteTrip as dbDeleteTrip,
  upsertItinerarySlot, deleteItinerarySlot as dbDeleteSlot,
  upsertExpense, deleteExpense as dbDeleteExpense,
  supabase,
} from './supabase.js';

// ─── GLOBAL STATE ────────────────────────────────────────────

export let currentUser = null;
export let state = createEmptyState();

function createEmptyState() {
  return {
    edits: {},          // { countryName: { s, y, w, notes, rating } }
    trips: [],
    goalTargets: {},
    passportExp: '',
    homeAirport: 'DEL',
    darkMode: false,
    onboarded: false,
    importantDates: [],
    dreamText: 'Visit all 7 continents',
    dreamTarget: 100,
  };
}

// Debounce helper
function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ─── INIT ─────────────────────────────────────────────────────

/**
 * Load all user data from Supabase into local state.
 * Falls back to localStorage on error (offline support).
 */
export async function initState(user) {
  currentUser = user;

  if (!user) {
    // Not logged in: try localStorage fallback
    const raw = localStorage.getItem('wtp_v3');
    if (raw) {
      try { state = { ...createEmptyState(), ...JSON.parse(raw) }; } catch {}
    }
    return;
  }

  try {
    // Load profile
    const profile = await getProfile(user.id);
    if (profile) {
      state.homeAirport    = profile.home_airport || 'DEL';
      state.passportExp    = profile.passport_exp || '';
      state.darkMode       = profile.dark_mode || false;
      state.onboarded      = profile.onboarded || false;
      state.goalTargets    = profile.goal_targets || {};
      state.importantDates = profile.important_dates || [];
      state.dreamText      = profile.dream_text || state.dreamText;
      state.dreamTarget    = profile.dream_target || 100;
    }

    // Load country edits
    const editsMap = await getAllCountryEdits(user.id);
    state.edits = {};
    for (const [country, row] of Object.entries(editsMap)) {
      state.edits[country] = {
        s:      row.status,
        y:      row.visit_year,
        w:      row.traveled_with,
        notes:  row.notes,
        rating: row.rating,
      };
    }

    // Load trips (with nested data)
    const tripsRaw = await getTrips(user.id);
    state.trips = tripsRaw.map(dbTripToLocal);

    console.log(`✅ State loaded: ${Object.keys(state.edits).length} country edits, ${state.trips.length} trips`);
  } catch (err) {
    console.error('State load error:', err);
    // Fallback to localStorage
    const raw = localStorage.getItem('wtp_v3');
    if (raw) {
      try { Object.assign(state, JSON.parse(raw)); } catch {}
    }
  }
}

// ─── SAVE HELPERS ─────────────────────────────────────────────

// Debounced profile saver (100ms — burst protection)
const _saveProfile = debounce(async () => {
  if (!currentUser) return;
  try {
    await upsertProfile(currentUser.id, {
      home_airport:    state.homeAirport,
      passport_exp:    state.passportExp || null,
      dark_mode:       state.darkMode,
      onboarded:       state.onboarded,
      goal_targets:    state.goalTargets,
      important_dates: state.importantDates,
      dream_text:      state.dreamText,
      dream_target:    state.dreamTarget,
    });
  } catch (err) { console.error('Profile save error:', err); }
}, 500);

export async function saveCountryEdit(country) {
  // Always update local state immediately
  const edit = state.edits[country] || {};

  if (!currentUser) {
    localStorage.setItem('wtp_v3', JSON.stringify(state));
    return;
  }

  try {
    await upsertCountryEdit(currentUser.id, country, edit);
  } catch (err) {
    console.error('Country edit save error:', err);
    // Optimistic: already in memory, user won't notice
  }
}

export function saveProfile() {
  if (!currentUser) {
    localStorage.setItem('wtp_v3', JSON.stringify(state));
    return;
  }
  _saveProfile();
}

export async function saveTrip(trip) {
  if (!currentUser) {
    // Update in local array
    const idx = state.trips.findIndex(t => t.id === trip.id);
    if (idx >= 0) state.trips[idx] = trip; else state.trips.push(trip);
    localStorage.setItem('wtp_v3', JSON.stringify(state));
    return trip;
  }

  try {
    const saved = await upsertTrip(currentUser.id, trip);
    const local = dbTripToLocal(saved);
    const idx = state.trips.findIndex(t => t.id === local.id);
    if (idx >= 0) state.trips[idx] = { ...state.trips[idx], ...local };
    else state.trips.push(local);
    return local;
  } catch (err) {
    console.error('Trip save error:', err);
    throw err;
  }
}

export async function deleteTrip(tripId) {
  state.trips = state.trips.filter(t => t.id !== tripId);
  if (!currentUser) {
    localStorage.setItem('wtp_v3', JSON.stringify(state));
    return;
  }
  try {
    await dbDeleteTrip(tripId, currentUser.id);
  } catch (err) {
    console.error('Trip delete error:', err);
  }
}

// ─── CONVERSION HELPERS ──────────────────────────────────────

function dbTripToLocal(row) {
  // Build itinerary map from flat itinerary_slots array
  const itinerary = {};
  for (const slot of row.itinerary_slots || []) {
    const d = slot.slot_date;
    if (!itinerary[d]) itinerary[d] = [];
    itinerary[d].push({ id: slot.id, time: slot.time_str, type: slot.type, note: slot.note });
  }
  for (const dn of row.day_notes || []) {
    itinerary[dn.note_date + '_note'] = dn.content;
  }

  // Expenses
  const expenses = (row.expenses || []).map(e => ({
    id: e.id, date: e.expense_date, cat: e.category, note: e.description, amt: Number(e.amount_inr),
  }));

  // Packing
  const packing = (row.packing_items || []).map(p => ({
    id: p.id, cat: p.category, item: p.item_name, packed: p.packed,
  }));

  // Memories
  const mem = row.memories?.[0];
  const memories = mem ? { photoUrl: mem.photo_url, highlights: mem.highlights, rating: mem.rating } : {};

  // Journal
  const journal = {};
  for (const je of row.journal_entries || []) journal[je.entry_date] = je.content;

  // Docs
  const doc = row.trip_docs?.[0];
  const docs = doc ? {
    'doc-out-pnr': doc.out_pnr, 'doc-out-flight': doc.out_flight,
    'doc-ret-pnr': doc.ret_pnr, 'doc-ret-flight': doc.ret_flight,
    'doc-hotel': doc.hotel_name, 'doc-hotel-addr': doc.hotel_addr,
    'doc-emer-name': doc.emer_contact, 'doc-emer-phone': doc.emer_phone,
    'doc-ins': doc.travel_ins, 'doc-passport': doc.passport_num,
    'doc-extra': doc.extra_notes,
  } : {};

  return {
    id:        row.id,
    country:   row.country,
    start:     row.start_date,
    end:       row.end_date,
    travelers: row.travelers,
    with:      row.traveled_with,
    budget:    Number(row.budget),
    status:    row.status,
    notes:     row.notes,
    itinerary,
    expenses,
    packing,
    memories,
    journal,
    docs,
  };
}

// ─── REAL-TIME (optional — enable in production) ─────────────

export function enableRealtimeSync() {
  if (!currentUser) return;

  supabase
    .channel('state_sync')
    .on('postgres_changes', {
      event: '*', schema: 'public', table: 'country_edits',
      filter: `user_id=eq.${currentUser.id}`,
    }, async () => {
      const editsMap = await getAllCountryEdits(currentUser.id);
      state.edits = {};
      for (const [country, row] of Object.entries(editsMap)) {
        state.edits[country] = { s: row.status, y: row.visit_year, w: row.traveled_with, notes: row.notes, rating: row.rating };
      }
      document.dispatchEvent(new CustomEvent('state:country_edits_updated'));
    })
    .subscribe();
}
