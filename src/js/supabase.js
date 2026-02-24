// src/js/supabase.js
// Supabase client + auth helpers
// Requires: https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2

// ─── CONFIG ─────────────────────────────────────────────────
// Set these in your Netlify environment variables AND in public/index.html
// as window.SUPABASE_URL and window.SUPABASE_ANON_KEY
const SUPABASE_URL      = window.SUPABASE_URL      || 'https://YOUR_PROJECT.supabase.co';
const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || 'YOUR_ANON_KEY';

export const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ─── AUTH ────────────────────────────────────────────────────

export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

export async function signInWithEmail(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signUpWithEmail(email, password, displayName) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: displayName } },
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

export function onAuthChange(callback) {
  return supabase.auth.onAuthStateChange(callback);
}

export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

// ─── PROFILE ─────────────────────────────────────────────────

export async function getProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error && error.code !== 'PGRST116') throw error;
  return data;
}

export async function upsertProfile(userId, updates) {
  const { data, error } = await supabase
    .from('profiles')
    .upsert({ id: userId, ...updates }, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── COUNTRY EDITS ───────────────────────────────────────────

export async function getAllCountryEdits(userId) {
  const { data, error } = await supabase
    .from('country_edits')
    .select('*')
    .eq('user_id', userId);
  if (error) throw error;
  // Convert array to map: { countryName: rowData }
  return Object.fromEntries((data || []).map(r => [r.country, r]));
}

export async function upsertCountryEdit(userId, country, edits) {
  const { data, error } = await supabase
    .from('country_edits')
    .upsert({
      user_id: userId,
      country,
      status:        edits.s    || 'wishlist',
      visit_year:    edits.y    || null,
      traveled_with: edits.w    || '',
      notes:         edits.notes || '',
      rating:        edits.rating || 0,
    }, { onConflict: 'user_id,country' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

// ─── TRIPS ───────────────────────────────────────────────────

export async function getTrips(userId) {
  const { data, error } = await supabase
    .from('trips')
    .select(`
      *,
      expenses(*),
      itinerary_slots(*),
      day_notes(*),
      trip_docs(*),
      packing_items(*),
      memories(*),
      journal_entries(*),
      routes(*)
    `)
    .eq('user_id', userId)
    .order('start_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function upsertTrip(userId, trip) {
  const row = {
    user_id:      userId,
    country:      trip.country,
    start_date:   trip.start || null,
    end_date:     trip.end   || null,
    travelers:    trip.travelers || 1,
    traveled_with: trip.with || '',
    budget:       trip.budget || 0,
    status:       trip.status || 'upcoming',
    notes:        trip.notes || '',
  };
  if (trip.id) row.id = trip.id;

  const { data, error } = await supabase
    .from('trips')
    .upsert(row, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTrip(tripId, userId) {
  const { error } = await supabase
    .from('trips')
    .delete()
    .eq('id', tripId)
    .eq('user_id', userId);
  if (error) throw error;
}

// ─── ITINERARY SLOTS ─────────────────────────────────────────

export async function upsertItinerarySlot(userId, tripId, date, slot) {
  const { data, error } = await supabase
    .from('itinerary_slots')
    .upsert({
      id:         slot.id,
      trip_id:    tripId,
      user_id:    userId,
      slot_date:  date,
      time_str:   slot.time   || '',
      type:       slot.type   || 'activity',
      note:       slot.note   || '',
      sort_order: slot.order  || 0,
    }, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteItinerarySlot(slotId, userId) {
  const { error } = await supabase
    .from('itinerary_slots')
    .delete()
    .eq('id', slotId)
    .eq('user_id', userId);
  if (error) throw error;
}

// ─── EXPENSES ────────────────────────────────────────────────

export async function upsertExpense(userId, tripId, expense) {
  const { data, error } = await supabase
    .from('expenses')
    .upsert({
      id:           expense.id,
      trip_id:      tripId,
      user_id:      userId,
      expense_date: expense.date,
      category:     expense.cat  || 'other',
      description:  expense.note || '',
      amount_inr:   expense.amt  || 0,
      currency:     expense.cur  || 'INR',
    }, { onConflict: 'id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteExpense(expenseId, userId) {
  const { error } = await supabase
    .from('expenses')
    .delete()
    .eq('id', expenseId)
    .eq('user_id', userId);
  if (error) throw error;
}

// ─── REAL-TIME SUBSCRIPTIONS ─────────────────────────────────

export function subscribeToTrips(userId, callback) {
  return supabase
    .channel('trips_changes')
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'trips',
      filter: `user_id=eq.${userId}`,
    }, callback)
    .subscribe();
}

export function subscribeToItinerary(tripId, callback) {
  return supabase
    .channel(`itinerary_${tripId}`)
    .on('postgres_changes', {
      event: '*',
      schema: 'public',
      table: 'itinerary_slots',
      filter: `trip_id=eq.${tripId}`,
    }, callback)
    .subscribe();
}
