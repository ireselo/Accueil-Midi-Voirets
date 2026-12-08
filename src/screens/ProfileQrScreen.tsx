import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { QrCodeMatrix } from '../components/QrCodeMatrix';
import { useCafeteria } from '../context/CafeteriaContext';
import { stitchTheme } from '../theme/stitchTheme';
import { Reservation } from '../types/database';
import {
  STAFF_ROLE_LABELS_FR,
  USER_CATEGORY_LABELS_FR,
  USER_CATEGORY_PRICES_CHF,
  formatChf,
} from '../utils/cafeteriaRules';
import { formatDateDmy, toLocalIsoDate } from '../utils/dateUtils';

export const ProfileQrScreen: React.FC = () => {
  const { currentUser, reservations, payments, mealCredits } = useCafeteria();
  const [showHistory, setShowHistory] = useState(false);

  if (!currentUser) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyTitle}>Aucun utilisateur connecté.</Text>
      </View>
    );
  }

  const todayIso = toLocalIsoDate();
  const userReservations = reservations.filter(
    (r) => r.user_id === currentUser.id && r.status === 'confirmed'
  );
  const userCredits = mealCredits.filter((mc) => mc.user_id === currentUser.id);
  const availableUserCredits = userCredits.filter((mc) => mc.status === 'available');

  // Codes QR actifs (non utilisés et date du jour ou future), du plus proche au plus lointain
  const activeReservations = userReservations
    .filter((r) => !r.attended && r.meal_date >= todayIso)
    .sort((a, b) => a.meal_date.localeCompare(b.meal_date));

  // Codes QR déjà utilisés ou dates passées, du plus récent au plus ancien
  const historyReservations = userReservations
    .filter((r) => r.attended || r.meal_date < todayIso)
    .sort((a, b) => b.meal_date.localeCompare(a.meal_date));

  const renderQrTicket = (res: Reservation, isHistory: boolean) => {
    const payment = payments.find((p) => p.reservation_id === res.id);
    const badgeBg = res.attended
      ? stitchTheme.colors.successLight
      : isHistory
      ? stitchTheme.colors.surfaceMuted
      : stitchTheme.colors.warningLight;
    const badgeColor = res.attended
      ? stitchTheme.colors.success
      : isHistory
      ? stitchTheme.colors.textMuted
      : stitchTheme.colors.warning;
    const badgeLabel = res.attended
      ? 'Présence validée'
      : isHistory
      ? 'Date passée'
      : 'À présenter';

    return (
      <View
        key={res.id}
        style={[styles.qrTicketCard, isHistory && styles.qrTicketCardHistory]}
      >
        <View style={styles.qrHeader}>
          <View>
            <Text style={styles.qrDateText}>
              Repas du {formatDateDmy(res.meal_date)}
            </Text>
            <Text style={styles.qrServiceText}>
              Service de {res.service} — {formatChf(res.price_chf)}
            </Text>
          </View>
          <View style={[styles.attendanceBadge, { backgroundColor: badgeBg }]}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: badgeColor }}>
              {badgeLabel}
            </Text>
          </View>
        </View>

        {/* Code QR personnel scannable */}
        <View style={styles.qrCodeBox}>
          <View style={styles.qrVisualSquare}>
            <QrCodeMatrix value={res.qr_code_token ?? res.id} size={172} />
            <Text style={styles.qrTokenMono}>{res.qr_code_token}</Text>
          </View>
          <Text style={styles.emailSentNote}>
            ✉️ E-mail de confirmation avec ce code QR envoyé à {currentUser.email}
            {payment?.payment_method === 'meal_credit'
              ? ' • Payé par crédit repas'
              : payment?.payrexx_transaction_id
              ? ` • Réf. Twint : ${payment.payrexx_transaction_id}`
              : ''}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Informations du profil */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Mon Profil Personnel</Text>
        <View style={styles.infoGrid}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Nom complet :</Text>
            <Text style={styles.infoValue}>
              {currentUser.first_name} {currentUser.last_name}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>E-mail :</Text>
            <Text style={styles.infoValue}>{currentUser.email}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Catégorie :</Text>
            <Text style={styles.infoValue}>
              {USER_CATEGORY_LABELS_FR[currentUser.category]}
            </Text>
          </View>
          {currentUser.class_number && (
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Numéro de classe :</Text>
              <Text style={styles.infoValue}>{currentUser.class_number}</Text>
            </View>
          )}
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Tarif repas :</Text>
            <Text style={[styles.infoValue, { color: stitchTheme.colors.primaryDark }]}>
              {formatChf(USER_CATEGORY_PRICES_CHF[currentUser.category])}
            </Text>
          </View>
        </View>

        {currentUser.staff_roles.length > 0 && (
          <View style={styles.staffBox}>
            <Text style={styles.staffBoxTitle}>
              Membre de la cafétéria — Rôles actifs ({currentUser.staff_roles.length}) :
            </Text>
            <View style={styles.rolesWrap}>
              {currentUser.staff_roles.map((r) => (
                <View key={r} style={styles.rolePill}>
                  <Text style={styles.rolePillText}>{STAFF_ROLE_LABELS_FR[r].title}</Text>
                </View>
              ))}
            </View>
          </View>
        )}
      </View>

      {/* Crédits repas suite à une annulation de service */}
      {userCredits.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            🎟️ Mes Crédits Repas ({availableUserCredits.length} disponible
            {availableUserCredits.length > 1 ? 's' : ''})
          </Text>
          <Text style={styles.subtitle}>
            Lorsqu’un repas déjà payé est annulé par l’administration, il est automatiquement
            placé en crédit pour vous réinscrire gratuitement (0.00 CHF) un autre jour.
          </Text>
          {userCredits.map((mc) => (
            <View key={mc.id} style={styles.infoRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.infoValue}>
                  Report du {formatDateDmy(mc.source_meal_date)} ({formatChf(mc.amount_chf)})
                </Text>
                <Text style={styles.infoLabel}>
                  {mc.status === 'available'
                    ? 'Utilisable gratuitement dans « Menu & Inscription »'
                    : `Utilisé pour le repas du ${
                        mc.used_meal_date ? formatDateDmy(mc.used_meal_date) : ''
                      }`}
                </Text>
              </View>
              <View
                style={[
                  styles.attendanceBadge,
                  {
                    backgroundColor:
                      mc.status === 'available'
                        ? stitchTheme.colors.successLight
                        : stitchTheme.colors.surfaceMuted,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    color:
                      mc.status === 'available'
                        ? stitchTheme.colors.success
                        : stitchTheme.colors.textMuted,
                  }}
                >
                  {mc.status === 'available' ? 'Disponible' : 'Utilisé'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Liste des inscriptions actives et Codes QR personnels à présenter */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Mes Codes QR à présenter ({activeReservations.length})
        </Text>
        <Text style={styles.subtitle}>
          Chaque réservation confirmée génère un code QR personnel unique envoyé par e-mail et
          accessible ci-dessous pour présentation aux surveillants.
        </Text>

        {activeReservations.length === 0 ? (
          <Text style={styles.emptySubtitle}>
            Vous n’avez aucun code QR actif à présenter. Rendez-vous dans l’onglet « Menu &
            Inscription » pour réserver un repas.
          </Text>
        ) : (
          activeReservations.map((res) => renderQrTicket(res, false))
        )}

        {/* Section pliable : Historique des codes QR déjà utilisés ou passés */}
        {historyReservations.length > 0 && (
          <View style={styles.historySection}>
            <Pressable
              onPress={() => setShowHistory((prev) => !prev)}
              style={styles.historyToggleHeader}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.historyToggleTitle}>
                  🕒 Historique des codes utilisés ({historyReservations.length})
                </Text>
                <Text style={styles.historyToggleSub}>
                  {showHistory
                    ? 'Appuyer pour masquer les anciens codes QR'
                    : 'Appuyer pour afficher les codes déjà validés ou passés'}
                </Text>
              </View>
              <Text style={styles.historyChevron}>{showHistory ? '▾' : '▸'}</Text>
            </Pressable>

            {showHistory && (
              <View style={styles.historyList}>
                {historyReservations.map((res) => renderQrTicket(res, true))}
              </View>
            )}
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchTheme.colors.background },
  content: { padding: stitchTheme.spacing.md, gap: stitchTheme.spacing.md },
  emptyWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: stitchTheme.colors.textSecondary },
  card: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    padding: stitchTheme.spacing.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 13,
    color: stitchTheme.colors.textSecondary,
    marginBottom: 12,
    lineHeight: 18,
  },
  emptySubtitle: { fontSize: 13, color: stitchTheme.colors.textMuted },
  infoGrid: { gap: 8 },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: stitchTheme.colors.surfaceMuted,
  },
  infoLabel: { fontSize: 13, color: stitchTheme.colors.textSecondary },
  infoValue: { fontSize: 14, fontWeight: '700', color: stitchTheme.colors.textPrimary },
  staffBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: '#F0FDFA',
    borderWidth: 1,
    borderColor: '#99F6E4',
  },
  staffBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchTheme.colors.primaryDark,
    marginBottom: 8,
  },
  rolesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rolePill: {
    backgroundColor: stitchTheme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  rolePillText: { color: '#FFF', fontSize: 12, fontWeight: '700' },
  qrTicketCard: {
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.border,
    borderRadius: stitchTheme.radius.md,
    padding: 14,
    marginTop: 10,
    backgroundColor: '#FAFAFA',
  },
  qrTicketCardHistory: {
    opacity: 0.85,
    backgroundColor: stitchTheme.colors.surfaceMuted,
  },
  qrHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  qrDateText: { fontSize: 15, fontWeight: '800', color: stitchTheme.colors.textPrimary },
  qrServiceText: { fontSize: 13, color: stitchTheme.colors.textSecondary, marginTop: 2 },
  attendanceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: stitchTheme.radius.pill,
  },
  qrCodeBox: {
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  qrVisualSquare: {
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.border,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  qrTokenMono: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.primaryDark,
    textAlign: 'center',
  },
  emailSentNote: {
    marginTop: 10,
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    textAlign: 'center',
  },
  historySection: {
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.border,
  },
  historyToggleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  historyToggleTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  historyToggleSub: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    marginTop: 2,
  },
  historyChevron: {
    fontSize: 18,
    fontWeight: '800',
    color: stitchTheme.colors.textSecondary,
  },
  historyList: {
    marginTop: 4,
  },
});
