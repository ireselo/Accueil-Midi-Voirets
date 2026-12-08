-- ============================================================================
-- Accueil Midi-Voirets — Annulation de service & jours de fermeture
-- Permet à l'administrateur d'annuler certains jours (vacances ou absence
-- d'équipe) et de tracer l'envoi d'e-mails aux inscrits (pique-nique autorisé
-- ou fermeture totale sans aucun service).
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'closure_reason') THEN
    CREATE TYPE public.closure_reason AS ENUM (
      'holidays',  -- Vacances scolaires
      'no_staff',  -- Absence de l'équipe de la cafétéria
      'other'      -- Autre motif
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'closure_type') THEN
    CREATE TYPE public.closure_type AS ENUM (
      'picnic_allowed', -- Pas de repas servi, les élèves peuvent apporter un pique-nique de la maison
      'full_closure'    -- Fermeture totale : aucun service
    );
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.service_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meal_date date NOT NULL UNIQUE,
  reason public.closure_reason NOT NULL DEFAULT 'holidays',
  closure_type public.closure_type NOT NULL DEFAULT 'full_closure',
  custom_message_fr text,
  notified_emails text[] NOT NULL DEFAULT '{}',
  notified_count integer NOT NULL DEFAULT 0,
  email_sent_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_closures_date ON public.service_closures(meal_date);

ALTER TABLE public.service_closures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture des fermetures pour tous" ON public.service_closures;
CREATE POLICY "Lecture des fermetures pour tous"
  ON public.service_closures FOR SELECT
  TO authenticated, anon
  USING (true);

DROP POLICY IF EXISTS "Gestion des fermetures par l'administrateur" ON public.service_closures;
CREATE POLICY "Gestion des fermetures par l'administrateur"
  ON public.service_closures FOR ALL
  TO authenticated
  USING (public.has_staff_role(auth.uid(), 'administrateur'));
