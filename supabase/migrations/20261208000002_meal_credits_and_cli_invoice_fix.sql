-- ============================================================================
-- Accueil Midi-Voirets — Crédits repas suite aux annulations & exclusion CLI
-- 1. Table meal_credits : les inscrits (hors CLI) ayant payé un jour annulé
--    reçoivent un crédit repas leur permettant de s'inscrire gratuitement un autre jour.
-- 2. Exclusion explicite des jours annulés (service_closures) dans la génération
--    des places CLI et des factures CLI.
-- ============================================================================

-- 1. Ajouter 'meal_credit' aux moyens de paiement acceptés
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_method_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_method_check CHECK (
    payment_method IN ('twint_payrexx', 'free_subsidy', 'manual_on_site', 'cli_invoice', 'meal_credit')
  );

-- 2. Table des crédits repas
CREATE TABLE IF NOT EXISTS public.meal_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_reservation_id uuid NOT NULL UNIQUE REFERENCES public.reservations(id) ON DELETE CASCADE,
  source_meal_date date NOT NULL,
  amount_chf numeric(6,2) NOT NULL CHECK (amount_chf > 0),
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'used')),
  used_reservation_id uuid REFERENCES public.reservations(id) ON DELETE SET NULL,
  used_meal_date date,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meal_credits_user_status ON public.meal_credits(user_id, status);

ALTER TABLE public.meal_credits ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture de ses propres crédits repas ou par admin/comptable" ON public.meal_credits;
CREATE POLICY "Lecture de ses propres crédits repas ou par admin/comptable"
  ON public.meal_credits FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_staff_role(auth.uid(), 'administrateur')
    OR public.has_staff_role(auth.uid(), 'comptable')
  );

DROP POLICY IF EXISTS "Gestion des crédits repas par admin ou utilisation par l'utilisateur" ON public.meal_credits;
CREATE POLICY "Gestion des crédits repas par admin ou utilisation par l'utilisateur"
  ON public.meal_credits FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_staff_role(auth.uid(), 'administrateur')
    OR public.has_staff_role(auth.uid(), 'comptable')
  );

-- 3. Ne pas créer de places CLI sur un jour annulé dans service_closures
CREATE OR REPLACE FUNCTION public.ensure_cli_reservations_for_date(p_meal_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF EXTRACT(ISODOW FROM p_meal_date) NOT IN (1, 2, 4, 5) THEN
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.service_closures sc WHERE sc.meal_date = p_meal_date) THEN
    RETURN;
  END IF;

  INSERT INTO public.reservations (
    meal_date,
    service,
    cli_member_id,
    is_cli,
    price_chf,
    status,
    qr_code_token
  )
  SELECT
    p_meal_date,
    cm.default_service,
    cm.id,
    true,
    cm.meal_price_chf,
    'confirmed'::public.reservation_status,
    NULL
  FROM public.cli_members cm
  WHERE cm.is_active = true
  ON CONFLICT (cli_member_id, meal_date) DO NOTHING;
END;
$$;

-- 4. Exclure les jours annulés (service_closures) de la facturation CLI
CREATE OR REPLACE FUNCTION public.generate_cli_invoice(
  p_period_start date,
  p_period_end date,
  p_notes_fr text DEFAULT NULL
)
RETURNS public.cli_invoices
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_meals_count integer;
  v_total_chf numeric(8,2);
  v_unit_price numeric(6,2);
  v_invoice_num text;
  v_invoice public.cli_invoices%ROWTYPE;
BEGIN
  IF NOT (public.has_staff_role(v_caller, 'comptable') OR public.has_staff_role(v_caller, 'administrateur')) THEN
    RAISE EXCEPTION 'Accès refusé : seuls le comptable ou l''administrateur peuvent générer une facture CLI.';
  END IF;

  SELECT cli_meal_price_chf INTO v_unit_price FROM public.app_settings WHERE id = 1;

  SELECT
    count(*)::integer,
    COALESCE(sum(r.price_chf), 0.00)
  INTO v_meals_count, v_total_chf
  FROM public.reservations r
  WHERE r.is_cli = true
    AND r.status = 'confirmed'
    AND r.attended = true
    AND r.meal_date BETWEEN p_period_start AND p_period_end
    AND NOT EXISTS (
      SELECT 1 FROM public.service_closures sc WHERE sc.meal_date = r.meal_date
    );

  v_invoice_num := 'CLI-' || to_char(p_period_start, 'YYYYMMDD') || '-' || substr(gen_random_uuid()::text, 1, 4);

  INSERT INTO public.cli_invoices (
    invoice_number,
    period_start,
    period_end,
    total_meals_attended,
    unit_price_chf,
    total_amount_chf,
    status,
    notes_fr,
    created_by
  ) VALUES (
    upper(v_invoice_num),
    p_period_start,
    p_period_end,
    v_meals_count,
    v_unit_price,
    v_total_chf,
    'issued',
    p_notes_fr,
    v_caller
  )
  RETURNING * INTO v_invoice;

  RETURN v_invoice;
END;
$$;
