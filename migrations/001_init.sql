CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  google_id TEXT UNIQUE,
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.pets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID,
  name TEXT,
  species TEXT,
  breed TEXT,
  gender TEXT,
  birthday DATE,
  weight DOUBLE PRECISION,
  color TEXT,
  notes TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.pet_health_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  record_type TEXT,
  description TEXT,
  doctor_notes TEXT,
  record_date DATE,
  attachment_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.vaccinations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  vaccine_name TEXT,
  status TEXT,
  date_administered DATE,
  next_due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.medications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  medicine_name TEXT,
  dosage TEXT,
  frequency TEXT,
  start_date DATE,
  end_date DATE,
  notes TEXT,
  reminder_enabled BOOLEAN DEFAULT false,
  reminder_times JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.weight_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  weight DOUBLE PRECISION,
  record_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.behavior_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  activity_type TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  logged_at TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.food_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  product_name TEXT,
  food_score INT,
  risk_level TEXT,
  analysis_result JSONB,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.mood_analysis (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pet_id UUID,
  mood TEXT,
  mood_score INT,
  confidence_score REAL,
  analysis_result JSONB,
  image_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  pet_id UUID,
  question TEXT,
  response TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  pet_id UUID,
  clinic_id TEXT,
  clinic_name TEXT,
  appointment_type TEXT,
  status TEXT,
  appointment_date TIMESTAMPTZ,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.pet_service_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_name TEXT,
  service_type TEXT,
  contact_number TEXT,
  email TEXT,
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  business_hours JSONB,
  rating REAL,
  verification_status TEXT,
  photo_url TEXT,
  place_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.veterinary_clinics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_name TEXT,
  contact_number TEXT,
  email TEXT,
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  emergency_supported BOOLEAN,
  rating REAL,
  place_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sync_status TEXT NOT NULL DEFAULT 'pending',
  deleted_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.app_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.pettitude_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.updated_at IS NULL OR NEW.updated_at = OLD.updated_at THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_pets_updated_at ON public.pets;
CREATE TRIGGER trg_pets_updated_at BEFORE UPDATE ON public.pets FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_pet_health_records_updated_at ON public.pet_health_records;
CREATE TRIGGER trg_pet_health_records_updated_at BEFORE UPDATE ON public.pet_health_records FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_vaccinations_updated_at ON public.vaccinations;
CREATE TRIGGER trg_vaccinations_updated_at BEFORE UPDATE ON public.vaccinations FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_medications_updated_at ON public.medications;
CREATE TRIGGER trg_medications_updated_at BEFORE UPDATE ON public.medications FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_weight_records_updated_at ON public.weight_records;
CREATE TRIGGER trg_weight_records_updated_at BEFORE UPDATE ON public.weight_records FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_behavior_logs_updated_at ON public.behavior_logs;
CREATE TRIGGER trg_behavior_logs_updated_at BEFORE UPDATE ON public.behavior_logs FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_food_analysis_updated_at ON public.food_analysis;
CREATE TRIGGER trg_food_analysis_updated_at BEFORE UPDATE ON public.food_analysis FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_mood_analysis_updated_at ON public.mood_analysis;
CREATE TRIGGER trg_mood_analysis_updated_at BEFORE UPDATE ON public.mood_analysis FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_ai_conversations_updated_at ON public.ai_conversations;
CREATE TRIGGER trg_ai_conversations_updated_at BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_appointments_updated_at ON public.appointments;
CREATE TRIGGER trg_appointments_updated_at BEFORE UPDATE ON public.appointments FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_pet_service_providers_updated_at ON public.pet_service_providers;
CREATE TRIGGER trg_pet_service_providers_updated_at BEFORE UPDATE ON public.pet_service_providers FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

DROP TRIGGER IF EXISTS trg_veterinary_clinics_updated_at ON public.veterinary_clinics;
CREATE TRIGGER trg_veterinary_clinics_updated_at BEFORE UPDATE ON public.veterinary_clinics FOR EACH ROW EXECUTE FUNCTION public.pettitude_touch_updated_at();

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users (email);
CREATE INDEX IF NOT EXISTS idx_pets_owner_updated_at ON public.pets (owner_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_pet_health_records_pet_updated_at ON public.pet_health_records (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_vaccinations_pet_updated_at ON public.vaccinations (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_medications_pet_updated_at ON public.medications (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_weight_records_pet_updated_at ON public.weight_records (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_behavior_logs_pet_updated_at ON public.behavior_logs (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_food_analysis_pet_updated_at ON public.food_analysis (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_mood_analysis_pet_updated_at ON public.mood_analysis (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user_updated_at ON public.ai_conversations (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_appointments_user_updated_at ON public.appointments (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_appointments_pet_updated_at ON public.appointments (pet_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_pet_service_providers_updated_at ON public.pet_service_providers (updated_at);
CREATE INDEX IF NOT EXISTS idx_veterinary_clinics_updated_at ON public.veterinary_clinics (updated_at);
CREATE INDEX IF NOT EXISTS idx_app_uploads_user_created_at ON public.app_uploads (user_id, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pet_service_providers_place_id ON public.pet_service_providers (place_id) WHERE place_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_veterinary_clinics_place_id ON public.veterinary_clinics (place_id) WHERE place_id IS NOT NULL;
