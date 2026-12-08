-- ============================================================================
-- Accueil Midi-Voirets — Solde de compte (recharges multiples du tarif repas)
-- et paiements groupés par panier
-- ============================================================================

-- 1. Ajouter la colonne solde (CHF) au profil utilisateur
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS wallet_balance_chf numeric(8,2) NOT NULL DEFAULT 0.00
  CHECK (wallet_balance_chf >= 0);

-- 2. Étendre les moyens de paiement acceptés dans public.payments
ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_payment_method_check;

ALTER TABLE public.payments
  ADD CONSTRAINT payments_payment_method_check CHECK (
    payment_method IN (
      'twint_payrexx',
      'free_subsidy',
      'manual_on_site',
      'cli_invoice',
      'meal_credit',
      'wallet_balance',
      'wallet_topup_twint'
    )
  );

-- 3. Historique des mouvements du solde (recharges Twint en multiples du tarif & débits repas)
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tx_type text NOT NULL CHECK (tx_type IN ('topup_twint', 'meal_debit')),
  amount_chf numeric(8,2) NOT NULL,
  meals_count integer NOT NULL CHECK (meals_count > 0),
  description_fr text NOT NULL,
  payrexx_transaction_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_user ON public.wallet_transactions(user_id, created_at DESC);

ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lecture de son propre historique de solde ou par comptable/admin" ON public.wallet_transactions;
CREATE POLICY "Lecture de son propre historique de solde ou par comptable/admin"
  ON public.wallet_transactions FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_staff_role(auth.uid(), 'comptable')
    OR public.has_staff_role(auth.uid(), 'administrateur')
  );

DROP POLICY IF EXISTS "Création d'un mouvement de solde par l'utilisateur ou admin" ON public.wallet_transactions;
CREATE POLICY "Création d'un mouvement de solde par l'utilisateur ou admin"
  ON public.wallet_transactions FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.has_staff_role(auth.uid(), 'administrateur')
  );
