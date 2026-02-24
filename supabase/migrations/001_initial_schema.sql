-- ============================================================
-- World Travel Planner — Supabase Schema
-- Run this in: Supabase Dashboard > SQL Editor
-- ============================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================
-- PROFILES (extends Supabase auth.users)
-- ============================================================
CREATE TABLE public.profiles (
  id            UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  display_name  TEXT,
  avatar_url    TEXT,
  home_airport  TEXT DEFAULT 'DEL',
  passport_exp  DATE,
  dark_mode     BOOLEAN DEFAULT FALSE,
  onboarded     BOOLEAN DEFAULT FALSE,
  goal_targets  JSONB DEFAULT '{}',
  important_dates JSONB DEFAULT '[]',
  dream_text    TEXT DEFAULT 'Visit all 7 continents',
  dream_target  INTEGER DEFAULT 100,
  created_at    TIMESTAMPTZ DEFAULT NOW(),
  updated_at    TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (new.id, new.raw_user_meta_data->>'full_name');
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- ============================================================
-- COUNTRY EDITS (user-specific country data overrides)
-- ============================================================
CREATE TABLE public.country_edits (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  country     TEXT NOT NULL,
  status      TEXT CHECK (status IN ('visited', 'planned', 'wishlist')) DEFAULT 'wishlist',
  visit_year  INTEGER,
  traveled_with TEXT DEFAULT '',
  notes       TEXT DEFAULT '',
  rating      INTEGER CHECK (rating BETWEEN 0 AND 5) DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, country)
);

-- ============================================================
-- TRIPS
-- ============================================================
CREATE TABLE public.trips (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  country         TEXT NOT NULL,
  start_date      DATE,
  end_date        DATE,
  travelers       INTEGER DEFAULT 1,
  traveled_with   TEXT DEFAULT '',
  budget          BIGINT DEFAULT 0,
  status          TEXT CHECK (status IN ('upcoming', 'ongoing', 'completed', 'cancelled')) DEFAULT 'upcoming',
  notes           TEXT DEFAULT '',
  created_at      TIMESTAMPTZ DEFAULT NOW(),
  updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- ITINERARY SLOTS (per-day activities within a trip)
-- ============================================================
CREATE TABLE public.itinerary_slots (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  slot_date   DATE NOT NULL,
  time_str    TEXT DEFAULT '',
  type        TEXT CHECK (type IN ('activity', 'food', 'transport', 'hotel', 'note')) DEFAULT 'activity',
  note        TEXT NOT NULL DEFAULT '',
  sort_order  INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- DAY NOTES (free text per day per trip)
-- ============================================================
CREATE TABLE public.day_notes (
  id        UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id   UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id   UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  note_date DATE NOT NULL,
  content   TEXT DEFAULT '',
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (trip_id, note_date)
);

-- ============================================================
-- EXPENSES
-- ============================================================
CREATE TABLE public.expenses (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  expense_date DATE NOT NULL,
  category    TEXT CHECK (category IN ('flights', 'hotels', 'food', 'transport', 'activities', 'shopping', 'visa', 'insurance', 'other')) DEFAULT 'other',
  description TEXT DEFAULT '',
  amount_inr  NUMERIC(12, 2) NOT NULL DEFAULT 0,
  currency    TEXT DEFAULT 'INR',
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- DOCUMENTS & EMERGENCY INFO (per trip)
-- ============================================================
CREATE TABLE public.trip_docs (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id         UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  -- Outbound flight
  out_pnr         TEXT DEFAULT '',
  out_flight      TEXT DEFAULT '',
  out_dep         TEXT DEFAULT '',
  out_arr         TEXT DEFAULT '',
  out_terminal    TEXT DEFAULT '',
  -- Return flight
  ret_pnr         TEXT DEFAULT '',
  ret_flight      TEXT DEFAULT '',
  ret_dep         TEXT DEFAULT '',
  ret_arr         TEXT DEFAULT '',
  -- Hotel
  hotel_name      TEXT DEFAULT '',
  hotel_addr      TEXT DEFAULT '',
  hotel_checkin   DATE,
  hotel_checkout  DATE,
  hotel_conf      TEXT DEFAULT '',
  -- Emergency
  emer_contact    TEXT DEFAULT '',
  emer_phone      TEXT DEFAULT '',
  local_emer      TEXT DEFAULT '',
  travel_ins      TEXT DEFAULT '',
  passport_num    TEXT DEFAULT '',
  -- Extra notes
  extra_notes     TEXT DEFAULT '',
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (trip_id)
);

-- ============================================================
-- PACKING LIST
-- ============================================================
CREATE TABLE public.packing_items (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  category    TEXT DEFAULT 'General',
  item_name   TEXT NOT NULL,
  packed      BOOLEAN DEFAULT FALSE,
  sort_order  INTEGER DEFAULT 0,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- MEMORIES
-- ============================================================
CREATE TABLE public.memories (
  id              UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id         UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id         UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  photo_url       TEXT DEFAULT '',
  highlights      TEXT DEFAULT '',
  rating          INTEGER CHECK (rating BETWEEN 0 AND 5) DEFAULT 0,
  updated_at      TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (trip_id)
);

-- ============================================================
-- JOURNAL ENTRIES
-- ============================================================
CREATE TABLE public.journal_entries (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  entry_date  DATE NOT NULL,
  content     TEXT DEFAULT '',
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (trip_id, entry_date)
);

-- ============================================================
-- AI CHAT HISTORY (optional, stores last N messages per trip)
-- ============================================================
CREATE TABLE public.ai_conversations (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  messages    JSONB DEFAULT '[]',
  updated_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (trip_id, user_id)
);

-- ============================================================
-- ROUTES (flight routes for stats)
-- ============================================================
CREATE TABLE public.routes (
  id          UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  trip_id     UUID REFERENCES public.trips(id) ON DELETE CASCADE NOT NULL,
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  from_code   TEXT NOT NULL,
  to_code     TEXT NOT NULL,
  flight_date DATE,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================
ALTER TABLE public.profiles          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.country_edits     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.itinerary_slots   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.day_notes         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_docs         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.packing_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memories          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entries   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routes            ENABLE ROW LEVEL SECURITY;

-- Generic "users own their rows" policies
DO $$ 
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'country_edits','trips','itinerary_slots','day_notes',
    'expenses','trip_docs','packing_items','memories',
    'journal_entries','ai_conversations','routes'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY "%s_user_isolation" ON public.%s
       FOR ALL USING (user_id = auth.uid())
       WITH CHECK (user_id = auth.uid());', tbl, tbl
    );
  END LOOP;
END $$;

-- Profile: user can only read/write their own
CREATE POLICY "profiles_user_isolation" ON public.profiles
  FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_country_edits_user    ON public.country_edits(user_id);
CREATE INDEX idx_trips_user            ON public.trips(user_id);
CREATE INDEX idx_trips_country         ON public.trips(country);
CREATE INDEX idx_itinerary_trip        ON public.itinerary_slots(trip_id, slot_date);
CREATE INDEX idx_expenses_trip         ON public.expenses(trip_id);
CREATE INDEX idx_packing_trip          ON public.packing_items(trip_id);
CREATE INDEX idx_journal_trip          ON public.journal_entries(trip_id);

-- ============================================================
-- UPDATED_AT trigger helper
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles','country_edits','trips','day_notes',
    'trip_docs','memories','journal_entries','ai_conversations'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER set_%s_updated_at
       BEFORE UPDATE ON public.%s
       FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl
    );
  END LOOP;
END $$;
