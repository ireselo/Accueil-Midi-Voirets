-- ============================================================================
-- Accueil Midi-Voirets — Composition du groupe CLI : 2 Adultes + 4 Élèves
-- Pointage en groupe & facturation détaillée (2 adultes × 10 CHF + 4 élèves × 8 CHF)
-- ============================================================================

-- 1. Ajouter la catégorie (adult / student) sur cli_members
ALTER TABLE public.cli_members
  ADD COLUMN IF NOT EXISTS member_category text NOT NULL DEFAULT 'student'
  CHECK (member_category IN ('adult', 'student'));

-- Mettre à jour les 6 places permanentes : places 1-2 = Adultes (10 CHF), places 3-6 = Élèves (8 CHF)
UPDATE public.cli_members
SET
  member_category = 'adult',
  display_name = 'CLI — Adulte ' || seat_number::text,
  meal_price_chf = 10.00
WHERE seat_number IN (1, 2);

UPDATE public.cli_members
SET
  member_category = 'student',
  display_name = 'CLI — Élève ' || (seat_number - 2)::text,
  meal_price_chf = 8.00
WHERE seat_number BETWEEN 3 AND 6;

-- 2. Ajouter les tarifs distincts adulte/élève CLI dans app_settings
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS cli_adult_price_chf numeric(6,2) NOT NULL DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS cli_student_price_chf numeric(6,2) NOT NULL DEFAULT 8.00;

-- 3. Ajouter le détail adulte/élève sur les factures CLI
ALTER TABLE public.cli_invoices
  ADD COLUMN IF NOT EXISTS adult_meals_attended integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS adult_unit_price_chf numeric(6,2) NOT NULL DEFAULT 10.00,
  ADD COLUMN IF NOT EXISTS student_meals_attended integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS student_unit_price_chf numeric(6,2) NOT NULL DEFAULT 8.00;

-- 4. Mettre à jour la fonction RPC generate_cli_invoice pour distinguer 2 adultes + 4 élèves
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
  v_adult_meals integer := 0;
  v_student_meals integer := 0;
  v_total_meals integer := 0;
  v_adult_price numeric(6,2) := 10.00;
  v_student_price numeric(6,2) := 8.00;
  v_total_chf numeric(8,2) := 0.00;
  v_invoice_num text;
  v_invoice public.cli_invoices%ROWTYPE;
BEGIN
  IF NOT (public.has_staff_role(v_caller, 'comptable') OR public.has_staff_role(v_caller, 'administrateur')) THEN
    RAISE EXCEPTION 'Accès refusé : seuls le comptable ou l''administrateur peuvent générer une facture CLI.';
  END IF;

  SELECT
    COALESCE(cli_adult_price_chf, 10.00),
    COALESCE(cli_student_price_chf, 8.00)
  INTO v_adult_price, v_student_price
  FROM public.app_settings
  WHERE id = 1;

  SELECT
    count(*) FILTER (WHERE cm.member_category = 'adult')::integer,
    count(*) FILTER (WHERE cm.member_category = 'student')::integer
  INTO v_adult_meals, v_student_meals
  FROM public.reservations r
  JOIN public.cli_members cm ON cm.id = r.cli_member_id
  WHERE r.is_cli = true
    AND r.status = 'confirmed'
    AND r.attended = true
    AND r.meal_date BETWEEN p_period_start AND p_period_end
    AND NOT EXISTS (
      SELECT 1 FROM public.service_closures sc WHERE sc.meal_date = r.meal_date
    );

  v_total_meals := v_adult_meals + v_student_meals;
  v_total_chf := round((v_adult_meals * v_adult_price) + (v_student_meals * v_student_price), 2);
  v_invoice_num := 'CLI-' || to_char(p_period_start, 'YYYYMMDD') || '-' || substr(gen_random_uuid()::text, 1, 4);

  INSERT INTO public.cli_invoices (
    invoice_number,
    period_start,
    period_end,
    total_meals_attended,
    adult_meals_attended,
    adult_unit_price_chf,
    student_meals_attended,
    student_unit_price_chf,
    unit_price_chf,
    total_amount_chf,
    status,
    notes_fr,
    created_by
  ) VALUES (
    upper(v_invoice_num),
    p_period_start,
    p_period_end,
    v_total_meals,
    v_adult_meals,
    v_adult_price,
    v_student_meals,
    v_student_price,
    v_student_price,
    v_total_chf,
    'issued',
    COALESCE(
      p_notes_fr,
      format(
        'Facture CLI : %s repas adulte × %.2f CHF + %s repas élève × %.2f CHF (jours annulés exclus).',
        v_adult_meals, v_adult_price, v_student_meals, v_student_price
      )
    ),
    v_caller
  )
  RETURNING * INTO v_invoice;

  RETURN v_invoice;
END;
$$;
