-- ============================================================================
-- Accueil Midi-Voirets — Paiements d'inscription manuelle par les surveillants
-- (Espèces, Twint sur place, Solde/Crédit compte, À payer plus tard)
-- ============================================================================

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_method_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_method_check CHECK (
    payment_method IN (
      'twint_payrexx',
      'free_subsidy',
      'manual_on_site',
      'manual_cash',
      'manual_twint',
      'manual_pending',
      'cli_invoice',
      'meal_credit',
      'wallet_balance',
      'wallet_topup_twint'
    )
  );

-- Autoriser les surveillants, comptables et administrateurs à enregistrer / encaisser un paiement sur place
DROP POLICY IF EXISTS "Gestion des paiements sur place par surveillant, comptable ou admin" ON public.payments;
CREATE POLICY "Gestion des paiements sur place par surveillant, comptable ou admin"
  ON public.payments FOR ALL
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_staff_role(auth.uid(), 'surveillant')
    OR public.has_staff_role(auth.uid(), 'comptable')
    OR public.has_staff_role(auth.uid(), 'administrateur')
  )
  WITH CHECK (
    public.has_staff_role(auth.uid(), 'surveillant')
    OR public.has_staff_role(auth.uid(), 'comptable')
    OR public.has_staff_role(auth.uid(), 'administrateur')
  );
