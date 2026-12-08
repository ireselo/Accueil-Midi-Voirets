import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { WeekDatePicker } from '../components/WeekDatePicker';
import { useCafeteria } from '../context/CafeteriaContext';
import { stitchTheme } from '../theme/stitchTheme';
import { ServiceSlot } from '../types/database';
import {
  CLOSURE_REASON_LABELS_FR,
  CLOSURE_TYPE_LABELS_FR,
  USER_CATEGORY_LABELS_FR,
  USER_CATEGORY_PRICES_CHF,
  WALLET_TOPUP_MEAL_PRESETS,
  formatChf,
  isRegistrationOpenNow,
} from '../utils/cafeteriaRules';
import {
  addMonthsIso,
  formatDateDmy,
  getDayMeta,
  getFridayOfWeekIso,
  getInitialOpenDate,
  getMondayOfWeekIso,
  toLocalIsoDate,
} from '../utils/dateUtils';

export const MenuBookingScreen: React.FC<{ onGoToProfileQr: () => void }> = ({
  onGoToProfileQr,
}) => {
  const {
    settings,
    currentUser,
    selectedDate,
    setSelectedDate,
    availableDates,
    menus,
    reservations,
    closures,
    cartItems,
    getDailyConfirmedCount,
    getRemainingDailyPlaces,
    getClosureForDate,
    getAvailableCreditsForUser,
    addToCart,
    removeFromCart,
    clearCart,
    topUpWallet,
    checkoutCart,
    bookWithWallet,
    bookAndPayWithTwint,
  } = useCafeteria();

  const [selectedService, setSelectedService] = useState<ServiceSlot>('12h50');
  const [bookingFeedback, setBookingFeedback] = useState<{
    ok: boolean;
    messageFr: string;
  } | null>(null);
  const [showTopUpPanel, setShowTopUpPanel] = useState(false);
  const [topUpMealsCount, setTopUpMealsCount] = useState<number>(4);
  const [walletFeedback, setWalletFeedback] = useState<{
    ok: boolean;
    messageFr: string;
  } | null>(null);
  const [cartFeedback, setCartFeedback] = useState<{
    ok: boolean;
    messageFr: string;
  } | null>(null);

  const isStudentLimited = Boolean(currentUser && currentUser.category !== 'adult');
  const initialOpenDate = useMemo(() => getInitialOpenDate(), []);
  const studentMinDate = useMemo(
    () => (isStudentLimited ? getMondayOfWeekIso(initialOpenDate) : undefined),
    [isStudentLimited, initialOpenDate]
  );
  const studentMaxDate = useMemo(
    () =>
      isStudentLimited
        ? getFridayOfWeekIso(addMonthsIso(toLocalIsoDate(), 1))
        : undefined,
    [isStudentLimited]
  );

  // Si un élève se connecte alors qu'une date hors fenêtre d'un mois était sélectionnée, revenir à la semaine courante
  useEffect(() => {
    if (!isStudentLimited) return;
    if (
      (studentMinDate && selectedDate < studentMinDate) ||
      (studentMaxDate && selectedDate > studentMaxDate)
    ) {
      setSelectedDate(initialOpenDate);
    }
  }, [isStudentLimited, studentMinDate, studentMaxDate, selectedDate, initialOpenDate, setSelectedDate]);

  const menuDates = useMemo(() => new Set(menus.map((m) => m.meal_date)), [menus]);
  const closedDates = useMemo(() => new Set(closures.map((c) => c.meal_date)), [closures]);
  const cartDatesSet = useMemo(
    () => new Set(cartItems.map((item) => item.meal_date)),
    [cartItems]
  );

  const currentMenu = menus.find((m) => m.meal_date === selectedDate);
  const currentClosure = getClosureForDate(selectedDate);
  const confirmedTotal = getDailyConfirmedCount(selectedDate);
  const remainingPlaces = getRemainingDailyPlaces(selectedDate);
  const isRegistrationOpen = !currentClosure && isRegistrationOpenNow(selectedDate);
  const cliCountToday = reservations.filter(
    (r) => r.meal_date === selectedDate && r.is_cli && r.status === 'confirmed'
  ).length;

  const userReservationToday = reservations.find(
    (r) =>
      r.meal_date === selectedDate &&
      r.user_id === currentUser?.id &&
      r.status === 'confirmed'
  );
  const cartItemToday = cartItems.find((item) => item.meal_date === selectedDate);

  const userPriceChf = currentUser
    ? USER_CATEGORY_PRICES_CHF[currentUser.category]
    : 8.0;
  const walletBalanceChf = currentUser?.wallet_balance_chf ?? 0;
  const walletRemainingMeals =
    userPriceChf > 0 ? Math.floor((walletBalanceChf + 0.0001) / userPriceChf) : 0;
  const topUpTotalChf = Number((topUpMealsCount * userPriceChf).toFixed(2));

  const availableCredits = currentUser ? getAvailableCreditsForUser(currentUser.id) : [];
  const willUseMealCredit = userPriceChf > 0 && availableCredits.length > 0;
  const effectivePriceChf = willUseMealCredit ? 0.0 : userPriceChf;
  const canPayTodayWithWallet =
    !willUseMealCredit && userPriceChf > 0 && walletBalanceChf + 0.0001 >= userPriceChf;

  // Calculs du panier multi-jours
  const cartCreditsApplied =
    userPriceChf > 0 ? Math.min(availableCredits.length, cartItems.length) : 0;
  const cartPaidMealsCount =
    userPriceChf > 0 ? Math.max(0, cartItems.length - cartCreditsApplied) : 0;
  const cartTotalToPayChf = Number((cartPaidMealsCount * userPriceChf).toFixed(2));
  const canPayCartWithWallet =
    cartTotalToPayChf > 0 && walletBalanceChf + 0.0001 >= cartTotalToPayChf;

  const dayMeta = useMemo(() => getDayMeta(selectedDate), [selectedDate]);

  const handleBookAndPay = () => {
    const result = bookAndPayWithTwint(selectedDate, selectedService);
    setBookingFeedback({
      ok: result.ok,
      messageFr: result.messageFr,
    });
  };

  const handleBookWithWallet = () => {
    const result = bookWithWallet(selectedDate, selectedService);
    setBookingFeedback({
      ok: result.ok,
      messageFr: result.messageFr,
    });
  };

  const handleToggleCartToday = () => {
    if (cartItemToday && cartItemToday.service === selectedService) {
      removeFromCart(selectedDate);
      setBookingFeedback({
        ok: true,
        messageFr: `Repas du ${formatDateDmy(selectedDate)} retiré du panier.`,
      });
      return;
    }
    const result = addToCart(selectedDate, selectedService);
    setBookingFeedback(result);
    setCartFeedback(null);
  };

  const handleTopUp = () => {
    const result = topUpWallet(topUpMealsCount);
    setWalletFeedback(result);
    if (result.ok) {
      setCartFeedback(null);
    }
  };

  const handleCheckoutCart = (paymentMode: 'twint' | 'wallet') => {
    const result = checkoutCart(paymentMode);
    setCartFeedback({
      ok: result.ok,
      messageFr: result.messageFr,
    });
    if (result.ok) {
      setBookingFeedback(null);
    }
  };

  const handleOpenTopUpForCart = () => {
    if (userPriceChf > 0 && cartTotalToPayChf > walletBalanceChf) {
      const missingChf = cartTotalToPayChf - walletBalanceChf;
      const neededMeals = Math.max(1, Math.min(50, Math.ceil(missingChf / userPriceChf)));
      setTopUpMealsCount(neededMeals);
    }
    setShowTopUpPanel(true);
    setWalletFeedback(null);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* 1. Bandeau Utilisateur style Stitch */}
      {currentUser && (
        <View style={styles.userBannerCard}>
          <View style={styles.userAvatarBig}>
            <Text style={styles.userAvatarBigText}>
              {currentUser.first_name[0]}
              {currentUser.last_name[0]}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.userBannerName}>
              {currentUser.first_name} {currentUser.last_name}
            </Text>
            <Text style={styles.userBannerClass}>
              {currentUser.class_number
                ? `🎓 Classe ${currentUser.class_number} • ${
                    USER_CATEGORY_LABELS_FR[currentUser.category]
                  }`
                : `👤 ${USER_CATEGORY_LABELS_FR[currentUser.category]}`}
            </Text>
          </View>
          <View style={styles.pricePillRight}>
            <Text style={styles.pricePillSmallLabel}>
              {willUseMealCredit ? 'Crédit actif' : 'Tarif repas'}
            </Text>
            <Text style={styles.pricePillAmount}>
              {willUseMealCredit ? '0.00 CHF' : formatChf(userPriceChf)}
            </Text>
          </View>
        </View>
      )}

      {/* 1b. Barre Solde du compte + bouton Recharger (uniquement pour tarifs > 0 CHF) */}
      {currentUser && userPriceChf > 0 && (
        <View style={styles.walletStripCard}>
          <View style={styles.walletStripTopRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.walletStripLabel}>💳 Mon solde cafétéria</Text>
              <Text style={styles.walletStripBalance}>
                {formatChf(walletBalanceChf)}{' '}
                <Text style={styles.walletStripMeals}>
                  ({walletRemainingMeals} repas)
                </Text>
              </Text>
            </View>
            {cartItems.length > 0 && (
              <View style={styles.cartCountPill}>
                <Text style={styles.cartCountPillText}>
                  🛒 {cartItems.length}
                </Text>
              </View>
            )}
            <Pressable
              onPress={() => {
                setShowTopUpPanel((prev) => !prev);
                setWalletFeedback(null);
              }}
              style={[
                styles.topUpToggleBtn,
                showTopUpPanel && styles.topUpToggleBtnActive,
              ]}
            >
              <Text
                style={[
                  styles.topUpToggleBtnText,
                  showTopUpPanel && { color: stitchTheme.colors.primaryDark },
                ]}
              >
                {showTopUpPanel ? 'Fermer' : '+ Recharger'}
              </Text>
            </Pressable>
          </View>

          {showTopUpPanel && (
            <View style={styles.topUpDrawer}>
              <Text style={styles.topUpDrawerTitle}>
                Recharger mon compte (multiples de {formatChf(userPriceChf)})
              </Text>
              <Text style={styles.topUpDrawerHint}>
                Choisissez un nombre de repas à créditer : le montant est toujours un multiple
                exact de votre tarif ({formatChf(userPriceChf)} / repas).
              </Text>

              <View style={styles.topUpPresetsRow}>
                {WALLET_TOPUP_MEAL_PRESETS.map((count) => {
                  const isSelected = topUpMealsCount === count;
                  return (
                    <Pressable
                      key={count}
                      onPress={() => setTopUpMealsCount(count)}
                      style={[
                        styles.topUpPresetChip,
                        isSelected && styles.topUpPresetChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.topUpPresetMeals,
                          isSelected && { color: '#FFFFFF' },
                        ]}
                      >
                        {count} repas
                      </Text>
                      <Text
                        style={[
                          styles.topUpPresetChf,
                          isSelected && { color: '#DCFCE7' },
                        ]}
                      >
                        {formatChf(count * userPriceChf)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => setTopUpMealsCount((c) => Math.max(1, c - 1))}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>−</Text>
                </Pressable>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={styles.stepperCountText}>
                    {topUpMealsCount} repas × {formatChf(userPriceChf)}
                  </Text>
                  <Text style={styles.stepperTotalText}>
                    = {formatChf(topUpTotalChf)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setTopUpMealsCount((c) => Math.min(50, c + 1))}
                  style={styles.stepperBtn}
                >
                  <Text style={styles.stepperBtnText}>+</Text>
                </Pressable>
              </View>

              <Pressable onPress={handleTopUp} style={styles.topUpConfirmBtn}>
                <Text style={styles.topUpConfirmBtnText}>
                  ▣ Recharger via Twint (+{formatChf(topUpTotalChf)})
                </Text>
              </Pressable>

              {walletFeedback && (
                <View
                  style={[
                    styles.feedbackBanner,
                    {
                      backgroundColor: walletFeedback.ok
                        ? stitchTheme.colors.successLight
                        : stitchTheme.colors.dangerLight,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: walletFeedback.ok
                        ? stitchTheme.colors.primaryDark
                        : stitchTheme.colors.danger,
                      fontWeight: '700',
                      fontSize: 12,
                    }}
                  >
                    {walletFeedback.messageFr}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Bandeau Crédit Repas disponible (report gratuit suite à une annulation) */}
      {willUseMealCredit && (
        <View style={styles.mealCreditBanner}>
          <Text style={styles.mealCreditBannerTitle}>
            🎟️ {availableCredits.length} repas en crédit disponible
            {availableCredits.length > 1 ? 's' : ''}
          </Text>
          <Text style={styles.mealCreditBannerText}>
            Suite à une annulation de service, votre repas déjà payé est en crédit.
            Choisissez un autre jour pour vous inscrire gratuitement (0.00 CHF).
          </Text>
        </View>
      )}

      {/* 2. Sélecteur de semaine / date (Lundi, Mardi, Jeudi, Vendredi) */}
      <WeekDatePicker
        selectedDate={selectedDate}
        onSelectDate={(dateIso) => {
          setSelectedDate(dateIso);
          setBookingFeedback(null);
        }}
        menuDates={menuDates}
        closedDates={closedDates}
        minDate={studentMinDate}
        maxDate={studentMaxDate}
        limitHintFr={
          isStudentLimited
            ? 'Pour les élèves, le calendrier est accessible jusqu’à 1 mois à l’avance.'
            : undefined
        }
      />

      <View style={styles.dayPillsRow}>
        {availableDates.map((d) => {
          const isSelected = d.date === selectedDate;
          const dayClosure = getClosureForDate(d.date);
          const isUserBooked = reservations.some(
            (r) =>
              r.meal_date === d.date &&
              r.user_id === currentUser?.id &&
              r.status === 'confirmed'
          );
          const isInCart = cartDatesSet.has(d.date);
          const isDayOpen = !dayClosure && isRegistrationOpenNow(d.date);
          const isOutOfStudentRange =
            isStudentLimited &&
            ((studentMinDate && d.date < studentMinDate) ||
              (studentMaxDate && d.date > studentMaxDate));

          return (
            <Pressable
              key={d.date}
              disabled={Boolean(isOutOfStudentRange)}
              onPress={() => {
                setSelectedDate(d.date);
                setBookingFeedback(null);
              }}
              style={[
                styles.dayVerticalPill,
                dayClosure && !isSelected && styles.dayVerticalPillClosed,
                isInCart && !isSelected && styles.dayVerticalPillInCart,
                isSelected && styles.dayVerticalPillActive,
                isOutOfStudentRange && { opacity: 0.45 },
              ]}
            >
              <Text
                style={[
                  styles.dayPillShort,
                  dayClosure && !isSelected && { color: stitchTheme.colors.danger },
                  isSelected && styles.dayPillTextActive,
                ]}
              >
                {d.shortDay}
              </Text>
              <Text
                style={[
                  styles.dayPillNumber,
                  dayClosure && !isSelected && { color: stitchTheme.colors.danger },
                  isSelected && styles.dayPillTextActive,
                ]}
              >
                {d.dayNum}
              </Text>
              <Text
                style={[
                  styles.dayPillStatus,
                  isSelected
                    ? styles.dayPillTextActive
                    : dayClosure
                    ? { color: stitchTheme.colors.danger, fontWeight: '700' }
                    : isUserBooked
                    ? { color: stitchTheme.colors.primary, fontWeight: '700' }
                    : isInCart
                    ? { color: stitchTheme.colors.accentDark, fontWeight: '800' }
                    : !isDayOpen
                    ? { color: stitchTheme.colors.textMuted }
                    : null,
                ]}
              >
                {dayClosure
                  ? 'Annulé'
                  : isUserBooked
                  ? '✓ Inscrit'
                  : isInCart
                  ? '🛒 Panier'
                  : isDayOpen
                  ? 'Ouvert'
                  : 'Clôturé'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Bandeau d'alerte si le service de ce jour a été annulé par l'administrateur */}
      {currentClosure && (
        <View
          style={[
            styles.closureAlertCard,
            currentClosure.closure_type === 'picnic_allowed'
              ? styles.closureAlertPicnic
              : styles.closureAlertFull,
          ]}
        >
          <Text
            style={[
              styles.closureAlertTitle,
              {
                color:
                  currentClosure.closure_type === 'picnic_allowed'
                    ? stitchTheme.colors.accentDark
                    : stitchTheme.colors.danger,
              },
            ]}
          >
            {currentClosure.closure_type === 'picnic_allowed' ? '🧺 ' : '🔒 '}
            {CLOSURE_TYPE_LABELS_FR[currentClosure.closure_type].bannerTitle}
          </Text>
          <Text style={styles.closureAlertMeta}>
            Motif : {CLOSURE_REASON_LABELS_FR[currentClosure.reason]}
          </Text>
          <Text style={styles.closureAlertBody}>
            {CLOSURE_TYPE_LABELS_FR[currentClosure.closure_type].emailBodyFr}
          </Text>
          {currentClosure.custom_message_fr && (
            <Text style={styles.closureAlertNote}>
              ↳ {currentClosure.custom_message_fr}
            </Text>
          )}
        </View>
      )}

      {/* 3. Carte Menu Unique du Jour avec Timeline (Style Stitch) */}
      <View style={styles.menuShowcaseCard}>
        {/* Visuel Hero du plat */}
        <View style={styles.heroFoodBanner}>
          <View style={styles.heroOverlayBadge}>
            <View style={styles.greenDot} />
            <Text style={styles.heroOverlayText}>
              MENU DU JOUR • {dayMeta.fullBanner}
            </Text>
          </View>
          <Text style={styles.heroFoodIllustration}>🥘 🥗 🍽️</Text>
        </View>

        {/* Badges qualité : uniquement Fait Maison et la formule du menu */}
        <View style={styles.qualityTagsRow}>
          <View style={[styles.qTag, { backgroundColor: '#DCFCE7' }]}>
            <Text style={[styles.qTagText, { color: '#15803D' }]}>
              🌿 Fait Maison
            </Text>
          </View>
          {currentMenu && (
            <View style={[styles.qTag, { backgroundColor: '#FFEDD5' }]}>
              <Text style={[styles.qTagText, { color: '#C2410C' }]}>
                {currentMenu.composition_type === 'starter_main'
                  ? 'Entrée + Plat principal'
                  : 'Plat principal + Dessert'}
              </Text>
            </View>
          )}
        </View>

        {/* Timeline verticale des plats */}
        {currentMenu ? (
          <View style={styles.timelineWrap}>
            {currentMenu.composition_type === 'starter_main' && (
              <View style={styles.timelineItem}>
                <View style={styles.timelineLeftCol}>
                  <View
                    style={[
                      styles.timelineIconCircle,
                      { backgroundColor: '#DCFCE7' },
                    ]}
                  >
                    <Text style={{ fontSize: 13 }}>🥗</Text>
                  </View>
                  <View style={styles.timelineVerticalLine} />
                </View>
                <View style={styles.timelineRightCol}>
                  <Text style={styles.timelineCourseLabel}>ENTRÉE</Text>
                  <Text style={styles.timelineCourseTitle}>
                    {currentMenu.starter_fr}
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.timelineItem}>
              <View style={styles.timelineLeftCol}>
                <View
                  style={[
                    styles.timelineIconCircle,
                    { backgroundColor: '#FFEDD5' },
                  ]}
                >
                  <Text style={{ fontSize: 13 }}>🍲</Text>
                </View>
                {currentMenu.composition_type === 'main_dessert' && (
                  <View style={styles.timelineVerticalLine} />
                )}
              </View>
              <View style={styles.timelineRightCol}>
                <Text style={styles.timelineCourseLabel}>PLAT PRINCIPAL</Text>
                <Text style={styles.timelineCourseTitle}>
                  {currentMenu.main_course_fr}
                </Text>
                {currentMenu.notes_fr && (
                  <View style={styles.subNoteBox}>
                    <Text style={styles.subNoteText}>
                      ↳ {currentMenu.notes_fr}
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {currentMenu.composition_type === 'main_dessert' && (
              <View style={styles.timelineItem}>
                <View style={styles.timelineLeftCol}>
                  <View
                    style={[
                      styles.timelineIconCircle,
                      { backgroundColor: '#FEF3C7' },
                    ]}
                  >
                    <Text style={{ fontSize: 13 }}>🍎</Text>
                  </View>
                </View>
                <View style={styles.timelineRightCol}>
                  <Text style={styles.timelineCourseLabel}>DESSERT</Text>
                  <Text style={styles.timelineCourseTitle}>
                    {currentMenu.dessert_fr || 'Dessert du jour'}
                  </Text>
                </View>
              </View>
            )}
          </View>
        ) : (
          <Text style={styles.emptyMenuText}>
            Le menu de ce jour sera publié prochainement par les cuisiniers.
          </Text>
        )}
      </View>

      {/* 4. Carte "Inscription du jour" (Style Stitch) */}
      <View style={styles.bookingCard}>
        <View style={styles.bookingHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={styles.bookingIconCircle}>
              <Text style={{ color: stitchTheme.colors.primary, fontWeight: '900' }}>
                ✓
              </Text>
            </View>
            <Text style={styles.bookingCardTitle}>Inscription du jour</Text>
          </View>
          <View style={styles.deadlinePill}>
            <Text style={styles.deadlinePillText}>{dayMeta.deadlineShort}</Text>
          </View>
        </View>

        {/* Jauge sur 40 personnes max au total (incluant les 6 personnes de la CLI) */}
        <View style={styles.capacityNoticeBox}>
          <View style={styles.capacityRowBetween}>
            <Text style={styles.capacityLabel}>
              Places inscrites (max {settings.max_capacity} au total)
            </Text>
            <Text style={styles.capacityNumbers}>
              {confirmedTotal} / {settings.max_capacity} ({remainingPlaces}{' '}
              restantes)
            </Text>
          </View>
          <View style={styles.capacityBarTrack}>
            <View
              style={[
                styles.capacityBarFill,
                {
                  width: `${Math.min(
                    100,
                    (confirmedTotal / settings.max_capacity) * 100
                  )}%`,
                },
              ]}
            />
          </View>
          <Text style={styles.cliFootnote}>
            Inclut {cliCountToday} places permanentes réservées pour le groupe CLI.
          </Text>
        </View>

        {/* Sélecteur des deux services : 12h00 et 12h50 (Style Stitch) */}
        <Text style={styles.chooseSlotLabel}>Choisir l’horaire de service :</Text>
        <View style={styles.serviceCardsRow}>
          {(['12h00', '12h50'] as ServiceSlot[]).map((slot) => {
            const isSelected = selectedService === slot;
            const slotCount = reservations.filter(
              (r) =>
                r.meal_date === selectedDate &&
                r.service === slot &&
                r.status === 'confirmed'
            ).length;

            return (
              <Pressable
                key={slot}
                onPress={() => setSelectedService(slot)}
                style={[
                  styles.serviceSlotCard,
                  isSelected && styles.serviceSlotCardSelected,
                ]}
              >
                <View style={styles.serviceSlotTopRow}>
                  <View
                    style={[
                      styles.radioCircle,
                      isSelected && styles.radioCircleSelected,
                    ]}
                  >
                    {isSelected && <Text style={styles.radioCheck}>✓</Text>}
                  </View>
                  {isSelected ? (
                    <View style={styles.selectedPillBadge}>
                      <Text style={styles.selectedPillBadgeText}>Sélectionné</Text>
                    </View>
                  ) : (
                    <Text style={styles.serviceOrderLabel}>
                      {slot === '12h00' ? '1er service' : '2ème service'}
                    </Text>
                  )}
                </View>

                <Text
                  style={[
                    styles.serviceSlotBigTime,
                    isSelected && { color: '#FFFFFF' },
                  ]}
                >
                  {slot}
                </Text>
                <Text
                  style={[
                    styles.serviceSlotFooter,
                    isSelected && { color: '#DCFCE7' },
                  ]}
                >
                  {slot === '12h00' ? '1er service' : '2ème service'} • {slotCount}{' '}
                  inscrits
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Boutons d'action : Ajouter au panier + Validation directe (Solde / Crédit / Twint) */}
        {userReservationToday ? (
          <View style={styles.alreadyRegisteredBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.alreadyRegTitle}>
                ✓ Inscrit(e) au service de {userReservationToday.service}
              </Text>
              <Text style={styles.alreadyRegSub}>
                Code QR : {userReservationToday.qr_code_token}
              </Text>
            </View>
            <Pressable style={styles.viewQrBtn} onPress={onGoToProfileQr}>
              <Text style={styles.viewQrBtnText}>Voir mon QR</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {/* Bouton Ajouter / Retirer du panier (uniquement si jour ouvert & places disponibles) */}
            {!currentClosure && isRegistrationOpen && remainingPlaces > 0 && (
              <Pressable
                onPress={handleToggleCartToday}
                style={[
                  styles.addToCartBtn,
                  cartItemToday &&
                    cartItemToday.service === selectedService &&
                    styles.addToCartBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.addToCartBtnText,
                    cartItemToday &&
                      cartItemToday.service === selectedService && {
                        color: stitchTheme.colors.accentDark,
                      },
                  ]}
                >
                  {cartItemToday
                    ? cartItemToday.service === selectedService
                      ? `✓ Dans le panier (${cartItemToday.service}) — Retirer`
                      : `🛒 Mettre à jour dans le panier (${selectedService})`
                    : `🛒 Ajouter ce jour au panier (${selectedService})`}
                </Text>
              </Pressable>
            )}

            {/* Paiement direct avec le solde du compte si suffisant */}
            {canPayTodayWithWallet && !currentClosure && isRegistrationOpen && remainingPlaces > 0 && (
              <Pressable
                onPress={handleBookWithWallet}
                style={styles.validateMainBtn}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <Text style={styles.validateBtnIcon}>💳</Text>
                  <Text style={styles.validateBtnText}>
                    Payer ce jour avec mon solde
                  </Text>
                </View>
                <View style={styles.validateBtnPriceBox}>
                  <Text style={styles.validateBtnPriceText}>
                    {formatChf(userPriceChf)}
                  </Text>
                </View>
              </Pressable>
            )}

            {/* Bouton principal Twint / Crédit / Subvention 0 CHF */}
            <Pressable
              onPress={handleBookAndPay}
              disabled={remainingPlaces <= 0 || !isRegistrationOpen}
              style={[
                canPayTodayWithWallet ? styles.validateSecondaryBtn : styles.validateMainBtn,
                (remainingPlaces <= 0 || !isRegistrationOpen) && { opacity: 0.5 },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <Text
                  style={[
                    styles.validateBtnIcon,
                    canPayTodayWithWallet && { color: stitchTheme.colors.primaryDark },
                  ]}
                >
                  {willUseMealCredit ? '🎟️' : '▣'}
                </Text>
                <Text
                  style={[
                    styles.validateBtnText,
                    canPayTodayWithWallet && { color: stitchTheme.colors.primaryDark },
                  ]}
                >
                  {currentClosure
                    ? currentClosure.closure_type === 'picnic_allowed'
                      ? 'Service annulé (pique-nique)'
                      : 'Cafétéria fermée'
                    : !isRegistrationOpen
                    ? 'Inscriptions clôturées'
                    : remainingPlaces <= 0
                    ? 'Complet (40 / 40)'
                    : willUseMealCredit
                    ? 'Utiliser mon crédit repas (Gratuit)'
                    : userPriceChf === 0
                    ? 'Valider l’inscription (Gratuit)'
                    : 'Payer ce jour via Twint'}
                </Text>
              </View>
              <View
                style={[
                  styles.validateBtnPriceBox,
                  canPayTodayWithWallet && { backgroundColor: stitchTheme.colors.primaryLight },
                ]}
              >
                <Text
                  style={[
                    styles.validateBtnPriceText,
                    canPayTodayWithWallet && { color: stitchTheme.colors.primaryDark },
                  ]}
                >
                  {formatChf(effectivePriceChf)}
                </Text>
              </View>
            </Pressable>
          </View>
        )}

        {/* Barre d'infos sous le bouton (comme sur le design Stitch) */}
        <View style={styles.bottomMicroInfoRow}>
          <Text style={styles.microInfoItem}>💳 Solde ou Twint</Text>
          <Text style={styles.microInfoItem}>🛒 Paiement groupé</Text>
          <Text style={styles.microInfoItem}>▣ QR Direct</Text>
        </View>

        {bookingFeedback && (
          <View
            style={[
              styles.feedbackBanner,
              {
                backgroundColor: bookingFeedback.ok
                  ? stitchTheme.colors.successLight
                  : stitchTheme.colors.dangerLight,
              },
            ]}
          >
            <Text
              style={{
                color: bookingFeedback.ok
                  ? stitchTheme.colors.primaryDark
                  : stitchTheme.colors.danger,
                fontWeight: '700',
                fontSize: 12,
              }}
            >
              {bookingFeedback.messageFr}
            </Text>
          </View>
        )}
      </View>

      {/* 4b. Carte "Mon Panier" (paiement groupé de plusieurs jours en 1 fois ou via solde) */}
      {(cartItems.length > 0 || cartFeedback) && (
        <View style={styles.cartCard}>
          <View style={styles.cartHeaderRow}>
            <Text style={styles.cartTitle}>
              🛒 Mon Panier ({cartItems.length} repas)
            </Text>
            {cartItems.length > 0 && (
              <Pressable
                onPress={() => {
                  clearCart();
                  setCartFeedback(null);
                }}
              >
                <Text style={styles.cartClearLink}>Vider</Text>
              </Pressable>
            )}
          </View>

          {cartItems.length > 0 && (
            <>
              <Text style={styles.cartSubtitle}>
                Payez toutes vos inscriptions en une seule transaction Twint ou avec votre solde.
              </Text>

              <View style={styles.cartItemsList}>
                {cartItems.map((item) => {
                  const meta = getDayMeta(item.meal_date);
                  return (
                    <View key={item.meal_date} style={styles.cartItemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cartItemDate}>
                          {meta.shortDay} {formatDateDmy(item.meal_date)}
                        </Text>
                        <Text style={styles.cartItemService}>
                          Service de {item.service} • {formatChf(userPriceChf)}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => removeFromCart(item.meal_date)}
                        style={styles.cartRemoveBtn}
                      >
                        <Text style={styles.cartRemoveBtnText}>✕</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              <View style={styles.cartSummaryBox}>
                <View style={styles.cartSummaryRow}>
                  <Text style={styles.cartSummaryLabel}>
                    Repas sélectionnés ({cartItems.length})
                  </Text>
                  <Text style={styles.cartSummaryValue}>
                    {formatChf(cartItems.length * userPriceChf)}
                  </Text>
                </View>
                {cartCreditsApplied > 0 && (
                  <View style={styles.cartSummaryRow}>
                    <Text style={[styles.cartSummaryLabel, { color: stitchTheme.colors.primaryDark }]}>
                      🎟️ Crédits repas appliqués ({cartCreditsApplied})
                    </Text>
                    <Text style={[styles.cartSummaryValue, { color: stitchTheme.colors.primaryDark }]}>
                      −{formatChf(cartCreditsApplied * userPriceChf)}
                    </Text>
                  </View>
                )}
                <View style={[styles.cartSummaryRow, styles.cartTotalRow]}>
                  <Text style={styles.cartTotalLabel}>Total à payer</Text>
                  <Text style={styles.cartTotalValue}>
                    {formatChf(cartTotalToPayChf)}
                  </Text>
                </View>
              </View>

              <View style={{ gap: 8, marginTop: 10 }}>
                {cartTotalToPayChf === 0 ? (
                  <Pressable
                    onPress={() => handleCheckoutCart('twint')}
                    style={styles.validateMainBtn}
                  >
                    <Text style={styles.validateBtnText}>
                      ✓ Confirmer les {cartItems.length} inscriptions
                    </Text>
                    <View style={styles.validateBtnPriceBox}>
                      <Text style={styles.validateBtnPriceText}>0.00 CHF</Text>
                    </View>
                  </Pressable>
                ) : (
                  <>
                    {canPayCartWithWallet && (
                      <Pressable
                        onPress={() => handleCheckoutCart('wallet')}
                        style={styles.validateMainBtn}
                      >
                        <Text style={styles.validateBtnText}>
                          💳 Payer le panier avec mon solde
                        </Text>
                        <View style={styles.validateBtnPriceBox}>
                          <Text style={styles.validateBtnPriceText}>
                            {formatChf(cartTotalToPayChf)}
                          </Text>
                        </View>
                      </Pressable>
                    )}

                    <Pressable
                      onPress={() => handleCheckoutCart('twint')}
                      style={
                        canPayCartWithWallet
                          ? styles.validateSecondaryBtn
                          : styles.validateMainBtn
                      }
                    >
                      <Text
                        style={[
                          styles.validateBtnText,
                          canPayCartWithWallet && { color: stitchTheme.colors.primaryDark },
                        ]}
                      >
                        ▣ Payer en 1 fois via Twint
                      </Text>
                      <View
                        style={[
                          styles.validateBtnPriceBox,
                          canPayCartWithWallet && {
                            backgroundColor: stitchTheme.colors.primaryLight,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.validateBtnPriceText,
                            canPayCartWithWallet && { color: stitchTheme.colors.primaryDark },
                          ]}
                        >
                          {formatChf(cartTotalToPayChf)}
                        </Text>
                      </View>
                    </Pressable>

                    {!canPayCartWithWallet && (
                      <Pressable
                        onPress={handleOpenTopUpForCart}
                        style={styles.cartTopUpHintBtn}
                      >
                        <Text style={styles.cartTopUpHintText}>
                          Solde actuel : {formatChf(walletBalanceChf)} • Appuyer pour recharger
                          en multiples de {formatChf(userPriceChf)}
                        </Text>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
            </>
          )}

          {cartFeedback && (
            <View
              style={[
                styles.feedbackBanner,
                {
                  backgroundColor: cartFeedback.ok
                    ? stitchTheme.colors.successLight
                    : stitchTheme.colors.dangerLight,
                },
              ]}
            >
              <Text
                style={{
                  color: cartFeedback.ok
                    ? stitchTheme.colors.primaryDark
                    : stitchTheme.colors.danger,
                  fontWeight: '700',
                  fontSize: 12,
                }}
              >
                {cartFeedback.messageFr}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* 5. Section "Jours suivants" (Style Stitch) */}
      <View style={styles.nextDaysCard}>
        <View style={styles.nextDaysHeader}>
          <Text style={styles.nextDaysTitle}>📅 Jours d’ouverture de la semaine</Text>
          <Text style={styles.nextDaysHint}>Clôture ven. 18h / mer. 18h</Text>
        </View>

        {availableDates.map((d) => {
          const m = menus.find((item) => item.meal_date === d.date);
          const dayClosure = getClosureForDate(d.date);
          const isBooked = reservations.some(
            (r) =>
              r.meal_date === d.date &&
              r.user_id === currentUser?.id &&
              r.status === 'confirmed'
          );
          const isInCart = cartDatesSet.has(d.date);

          return (
            <Pressable
              key={d.date}
              onPress={() => {
                setSelectedDate(d.date);
                setBookingFeedback(null);
              }}
              style={styles.nextDayRow}
            >
              <View
                style={[
                  styles.nextDayNumBox,
                  dayClosure && { backgroundColor: stitchTheme.colors.dangerLight },
                ]}
              >
                <Text
                  style={[
                    styles.nextDayNumText,
                    dayClosure && { color: stitchTheme.colors.danger },
                  ]}
                >
                  {d.dayNum}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.nextDayLabel}>{d.labelFr}</Text>
                <Text
                  style={[
                    styles.nextDayDish,
                    dayClosure && { color: stitchTheme.colors.danger, fontWeight: '600' },
                  ]}
                  numberOfLines={1}
                >
                  {dayClosure
                    ? CLOSURE_TYPE_LABELS_FR[dayClosure.closure_type].shortTitle
                    : m?.main_course_fr ?? 'Menu à venir'}
                </Text>
              </View>
              <View
                style={[
                  styles.nextDayStatusPill,
                  dayClosure
                    ? { backgroundColor: stitchTheme.colors.dangerLight }
                    : isBooked
                    ? { backgroundColor: '#DBEAFE' }
                    : isInCart
                    ? { backgroundColor: stitchTheme.colors.accentSoft }
                    : null,
                ]}
              >
                <Text
                  style={[
                    styles.nextDayStatusText,
                    dayClosure
                      ? { color: stitchTheme.colors.danger }
                      : isBooked
                      ? { color: '#1D4ED8' }
                      : isInCart
                      ? { color: stitchTheme.colors.accentDark }
                      : null,
                  ]}
                >
                  {dayClosure
                    ? 'Annulé'
                    : isBooked
                    ? '✓ Inscrit'
                    : isInCart
                    ? '🛒 Panier'
                    : 'Voir'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchTheme.colors.background },
  content: { padding: stitchTheme.spacing.md, gap: 14 },
  userBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: stitchTheme.colors.surface,
    padding: 12,
    borderRadius: stitchTheme.radius.lg,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  userAvatarBig: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: stitchTheme.colors.primaryLight,
    borderWidth: 2,
    borderColor: stitchTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarBigText: {
    color: stitchTheme.colors.primaryDark,
    fontWeight: '800',
    fontSize: 15,
  },
  userBannerName: {
    fontSize: 16,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  userBannerClass: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    marginTop: 2,
  },
  pricePillRight: {
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primaryLight,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'flex-end',
  },
  pricePillSmallLabel: {
    fontSize: 10,
    color: stitchTheme.colors.textMuted,
    fontWeight: '600',
  },
  pricePillAmount: {
    fontSize: 14,
    fontWeight: '900',
    color: stitchTheme.colors.primary,
  },
  dayPillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dayVerticalPill: {
    flex: 1,
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  dayVerticalPillActive: {
    backgroundColor: stitchTheme.colors.primary,
    borderColor: stitchTheme.colors.primary,
  },
  dayVerticalPillClosed: {
    backgroundColor: stitchTheme.colors.dangerLight,
    borderColor: '#FECACA',
  },
  closureAlertCard: {
    borderRadius: stitchTheme.radius.lg,
    padding: 14,
    borderWidth: 1.5,
    gap: 4,
  },
  closureAlertPicnic: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderColor: '#FDBA74',
  },
  closureAlertFull: {
    backgroundColor: stitchTheme.colors.dangerLight,
    borderColor: '#FCA5A5',
  },
  closureAlertTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  closureAlertMeta: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  closureAlertBody: {
    fontSize: 12,
    color: stitchTheme.colors.textPrimary,
    lineHeight: 17,
    marginTop: 2,
  },
  closureAlertNote: {
    fontSize: 12,
    fontWeight: '600',
    color: stitchTheme.colors.textSecondary,
    marginTop: 4,
  },
  mealCreditBanner: {
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.primary,
    borderRadius: stitchTheme.radius.lg,
    padding: 12,
    gap: 3,
  },
  mealCreditBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  mealCreditBannerText: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    lineHeight: 17,
  },
  dayPillShort: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textMuted,
  },
  dayPillNumber: {
    fontSize: 18,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
    marginVertical: 2,
  },
  dayPillStatus: {
    fontSize: 10,
    fontWeight: '600',
    color: stitchTheme.colors.textMuted,
  },
  dayPillTextActive: {
    color: '#FFFFFF',
  },
  menuShowcaseCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    paddingBottom: 14,
  },
  heroFoodBanner: {
    height: 110,
    backgroundColor: '#1E293B',
    justifyContent: 'space-between',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  heroOverlayBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: stitchTheme.radius.pill,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  heroOverlayText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heroFoodIllustration: {
    fontSize: 28,
  },
  qualityTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  qTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  qTagText: {
    fontSize: 11,
    fontWeight: '700',
  },
  timelineWrap: {
    paddingHorizontal: 14,
    paddingTop: 8,
  },
  timelineItem: {
    flexDirection: 'row',
    gap: 12,
  },
  timelineLeftCol: {
    alignItems: 'center',
    width: 30,
  },
  timelineIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineVerticalLine: {
    width: 2,
    flex: 1,
    backgroundColor: stitchTheme.colors.border,
    marginVertical: 4,
    minHeight: 18,
  },
  timelineRightCol: {
    flex: 1,
    paddingBottom: 12,
  },
  timelineCourseLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: stitchTheme.colors.textMuted,
    letterSpacing: 0.5,
  },
  timelineCourseTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
    marginTop: 2,
  },
  subNoteBox: {
    marginTop: 6,
    backgroundColor: stitchTheme.colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.sm,
  },
  subNoteText: {
    fontSize: 12,
    color: stitchTheme.colors.primaryDark,
    fontWeight: '600',
  },
  emptyMenuText: {
    padding: 14,
    fontSize: 13,
    color: stitchTheme.colors.textMuted,
  },
  bookingCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  bookingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  bookingIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: stitchTheme.colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookingCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  deadlinePill: {
    backgroundColor: stitchTheme.colors.accentLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.sm,
  },
  deadlinePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.accentDark,
  },
  capacityNoticeBox: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    padding: 12,
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    marginBottom: 14,
  },
  capacityRowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  capacityLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  capacityNumbers: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.primary,
  },
  capacityBarTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: stitchTheme.radius.pill,
    overflow: 'hidden',
  },
  capacityBarFill: {
    height: '100%',
    backgroundColor: stitchTheme.colors.primary,
  },
  cliFootnote: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    marginTop: 6,
  },
  chooseSlotLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
    marginBottom: 8,
  },
  serviceCardsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  serviceSlotCard: {
    flex: 1,
    padding: 12,
    borderRadius: stitchTheme.radius.lg,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.border,
    backgroundColor: stitchTheme.colors.surface,
  },
  serviceSlotCardSelected: {
    backgroundColor: stitchTheme.colors.primary,
    borderColor: stitchTheme.colors.primary,
  },
  serviceSlotTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioCircleSelected: {
    borderColor: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  radioCheck: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  selectedPillBadge: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: stitchTheme.radius.pill,
  },
  selectedPillBadgeText: {
    color: stitchTheme.colors.primary,
    fontSize: 10,
    fontWeight: '800',
  },
  serviceOrderLabel: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    fontWeight: '600',
  },
  serviceSlotBigTime: {
    fontSize: 20,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
  },
  serviceSlotFooter: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    marginTop: 2,
  },
  validateMainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: stitchTheme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: stitchTheme.radius.lg,
  },
  validateBtnIcon: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  validateBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  validateBtnPriceBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.md,
  },
  validateBtnPriceText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  alreadyRegisteredBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primary,
    padding: 12,
    borderRadius: stitchTheme.radius.lg,
    gap: 10,
  },
  alreadyRegTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  alreadyRegSub: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    marginTop: 2,
  },
  viewQrBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
  },
  viewQrBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 12,
  },
  bottomMicroInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
  },
  microInfoItem: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    fontWeight: '600',
  },
  feedbackBanner: {
    marginTop: 12,
    padding: 12,
    borderRadius: stitchTheme.radius.md,
  },
  nextDaysCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  nextDaysHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  nextDaysTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  nextDaysHint: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
  },
  nextDayRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
  },
  nextDayNumBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextDayNumText: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  nextDayLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  nextDayDish: {
    fontSize: 12,
    color: stitchTheme.colors.textMuted,
  },
  nextDayStatusPill: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: stitchTheme.radius.pill,
  },
  nextDayStatusText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  walletStripCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 10,
  },
  walletStripTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletStripLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textMuted,
  },
  walletStripBalance: {
    fontSize: 16,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
    marginTop: 1,
  },
  walletStripMeals: {
    fontSize: 12,
    fontWeight: '600',
    color: stitchTheme.colors.textSecondary,
  },
  cartCountPill: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: stitchTheme.radius.pill,
  },
  cartCountPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.accentDark,
  },
  topUpToggleBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
  },
  topUpToggleBtnActive: {
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primary,
  },
  topUpToggleBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
  topUpDrawer: {
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
    paddingTop: 10,
    gap: 10,
  },
  topUpDrawerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  topUpDrawerHint: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    lineHeight: 16,
  },
  topUpPresetsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  topUpPresetChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    alignItems: 'center',
  },
  topUpPresetChipActive: {
    backgroundColor: stitchTheme.colors.primary,
    borderColor: stitchTheme.colors.primary,
  },
  topUpPresetMeals: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  topUpPresetChf: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchTheme.colors.textSecondary,
    marginTop: 2,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    padding: 8,
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnText: {
    fontSize: 18,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
  },
  stepperCountText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  stepperTotalText: {
    fontSize: 15,
    fontWeight: '900',
    color: stitchTheme.colors.primaryDark,
  },
  topUpConfirmBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  topUpConfirmBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  dayVerticalPillInCart: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderColor: '#FDBA74',
  },
  addToCartBtn: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.border,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: stitchTheme.radius.lg,
    alignItems: 'center',
  },
  addToCartBtnActive: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderColor: '#FDBA74',
  },
  addToCartBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  validateSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.primary,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: stitchTheme.radius.lg,
  },
  cartCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.primary,
  },
  cartHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  cartTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
  },
  cartClearLink: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.danger,
  },
  cartSubtitle: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    marginBottom: 10,
  },
  cartItemsList: {
    gap: 6,
    marginBottom: 10,
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  cartItemDate: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  cartItemService: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    marginTop: 1,
  },
  cartRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: stitchTheme.colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartRemoveBtnText: {
    color: stitchTheme.colors.danger,
    fontWeight: '900',
    fontSize: 12,
  },
  cartSummaryBox: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    padding: 10,
    borderRadius: stitchTheme.radius.md,
    gap: 4,
  },
  cartSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cartSummaryLabel: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    fontWeight: '600',
  },
  cartSummaryValue: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  cartTotalRow: {
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.border,
    paddingTop: 6,
    marginTop: 4,
  },
  cartTotalLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  cartTotalValue: {
    fontSize: 16,
    fontWeight: '900',
    color: stitchTheme.colors.primaryDark,
  },
  cartTopUpHintBtn: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  cartTopUpHintText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.accentDark,
    textAlign: 'center',
  },
});
