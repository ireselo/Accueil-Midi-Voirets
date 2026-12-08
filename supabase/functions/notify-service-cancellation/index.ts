// Supabase Edge Function : notify-service-cancellation
// Envoie un e-mail en français à toutes les personnes inscrites lorsqu'un
// administrateur annule le service d'une journée, en précisant si les élèves
// peuvent apporter un pique-nique de la maison ou si la cafétéria est totalement fermée.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const REASON_LABELS_FR: Record<string, string> = {
  holidays: 'Vacances scolaires',
  no_staff: 'Absence de l’équipe de la cafétéria',
  other: 'Fermeture exceptionnelle',
};

function formatDateDmy(dateIso: string): string {
  const parts = dateIso.split('-');
  if (parts.length !== 3) return dateIso;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    const body = await req.json();
    const mealDate: string = body?.mealDate ?? '';
    const closureType: 'picnic_allowed' | 'full_closure' =
      body?.closureType === 'picnic_allowed' ? 'picnic_allowed' : 'full_closure';
    const reason: string = body?.reason ?? 'other';
    const customMessageFr: string = (body?.customMessageFr ?? '').trim();
    const explicitRecipients: Array<{ firstName?: string; lastName?: string; email: string }> =
      Array.isArray(body?.recipients) ? body.recipients : [];

    if (!mealDate) {
      return new Response(
        JSON.stringify({ error: 'Le paramètre mealDate (YYYY-MM-DD) est obligatoire.' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Récupérer les inscrits confirmés en base pour cette date
    const { data: dbReservations } = await supabaseAdmin
      .from('reservations')
      .select('id, user_id, profiles:user_id(first_name, last_name, email)')
      .eq('meal_date', mealDate)
      .in('status', ['confirmed', 'pending_payment']);

    const recipientsMap = new Map<string, { firstName: string; lastName: string; email: string }>();

    if (dbReservations) {
      for (const r of dbReservations as Array<{
        profiles?: { first_name?: string; last_name?: string; email?: string } | null;
      }>) {
        const email = r.profiles?.email?.trim().toLowerCase();
        if (email) {
          recipientsMap.set(email, {
            firstName: r.profiles?.first_name ?? '',
            lastName: r.profiles?.last_name ?? '',
            email,
          });
        }
      }
    }

    for (const rec of explicitRecipients) {
      const email = rec.email?.trim().toLowerCase();
      if (email && !recipientsMap.has(email)) {
        recipientsMap.set(email, {
          firstName: rec.firstName ?? '',
          lastName: rec.lastName ?? '',
          email,
        });
      }
    }

    const recipients = Array.from(recipientsMap.values());
    const dateFr = formatDateDmy(mealDate);
    const reasonLabel = REASON_LABELS_FR[reason] ?? REASON_LABELS_FR.other;

    const subject =
      closureType === 'picnic_allowed'
        ? `Annulation du repas du ${dateFr} — Pique-nique de la maison autorisé`
        : `Fermeture totale de la cafétéria le ${dateFr} — Aucun service`;

    const mainNoticeHtml =
      closureType === 'picnic_allowed'
        ? `<div style="background:#FFF7ED;border:1px solid #FDBA74;border-radius:10px;padding:14px;margin:16px 0;">
             <strong style="color:#C2410C;">🧺 Pique-nique de la maison autorisé</strong>
             <p style="margin:6px 0 0;">Aucun repas chaud ne sera servi par la cafétéria le <strong>${dateFr}</strong>, mais <strong>les élèves peuvent venir avec un pique-nique préparé à la maison</strong>.</p>
           </div>`
        : `<div style="background:#FEF2F2;border:1px solid #FCA5A5;border-radius:10px;padding:14px;margin:16px 0;">
             <strong style="color:#B91C1C;">🔒 Fermeture totale — Aucun service</strong>
             <p style="margin:6px 0 0;">La cafétéria est <strong>entièrement fermée le ${dateFr}</strong>. Il n’y aura aucun repas servi ni aucun accueil (pas de pique-nique sur place).</p>
           </div>`;

    const customNoteHtml = customMessageFr
      ? `<p style="background:#F8FAFC;border-left:3px solid #15803D;padding:10px 12px;margin:14px 0;"><strong>Information complémentaire :</strong> ${customMessageFr}</p>`
      : '';

    const creditNoticeHtml = `
      <div style="background:#F0FDF4;border:1px solid #86EFAC;border-radius:10px;padding:14px;margin:16px 0;">
        <strong style="color:#166534;">🎟️ Repas placé en crédit</strong>
        <p style="margin:6px 0 0;">Si vous avez déjà payé ce repas, il a été automatiquement ajouté en <strong>crédit sur votre compte</strong>. Vous pouvez choisir un autre jour dans l’application et vous y inscrire <strong>gratuitement (0.00 CHF)</strong>.</p>
      </div>`;

    let sentCount = 0;

    if (resendApiKey && recipients.length > 0) {
      for (const rec of recipients) {
        const greeting = rec.firstName
          ? `Bonjour ${rec.firstName} ${rec.lastName},`.trim()
          : 'Bonjour,';

        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: 'Cafétéria Scolaire <noreply@accueil-midi-voirets.ch>',
            to: [rec.email],
            subject,
            html: `
              <div style="font-family: sans-serif; max-width: 560px; margin: 0 auto; color: #1e293b;">
                <h2>${greeting}</h2>
                <p>Nous vous informons que le service de repas initialement prévu le <strong>${dateFr}</strong> à l’<strong>Accueil Midi-Voirets</strong> est annulé.</p>
                <p><strong>Motif :</strong> ${reasonLabel}</p>
                ${mainNoticeHtml}
                ${creditNoticeHtml}
                ${customNoteHtml}
                <p style="font-size: 13px; color: #475569;">Nous vous remercions de votre compréhension.<br/>L’équipe de la Cafétéria Scolaire des Voirets</p>
              </div>
            `,
          }),
        });

        if (res.ok) sentCount++;
      }
    }

    const nowIso = new Date().toISOString();
    await supabaseAdmin
      .from('service_closures')
      .update({
        notified_emails: recipients.map((r) => r.email),
        notified_count: recipients.length,
        email_sent_at: recipients.length > 0 ? nowIso : null,
        updated_at: nowIso,
      })
      .eq('meal_date', mealDate);

    return new Response(
      JSON.stringify({
        ok: true,
        mealDate,
        closureType,
        recipientsCount: recipients.length,
        sentViaResend: sentCount,
        emails: recipients.map((r) => r.email),
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Erreur interne' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
