import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebQrScanner } from '../components/WebQrScanner';
import { WeekDatePicker } from '../components/WeekDatePicker';
import { useCafeteria } from '../context/CafeteriaContext';
import { stitchTheme } from '../theme/stitchTheme';
import {
  ClosureReason,
  ClosureType,
  ManualPaymentMode,
  MenuCompositionType,
  ServiceSlot,
  StaffRole,
  UserCategory,
} from '../types/database';
import {
  CLOSURE_REASON_LABELS_FR,
  CLOSURE_TYPE_LABELS_FR,
  PAYMENT_METHOD_LABELS_FR,
  STAFF_ROLE_LABELS_FR,
  USER_CATEGORY_LABELS_FR,
  USER_CATEGORY_PRICES_CHF,
  formatChf,
} from '../utils/cafeteriaRules';
import {
  addDaysIso,
  formatDateDmy,
  getDayMeta,
  isOpenCafeteriaDayIso,
  parseDateDmyToIso,
} from '../utils/dateUtils';

const ALL_STAFF_ROLES: StaffRole[] = [
  'surveillant',
  'cuisinier',
  'civiliste',
  'comptable',
  'administrateur',
];

export const StaffDashboardScreen: React.FC = () => {
  const {
    settings,
    currentUser,
    users,
    selectedDate,
    setSelectedDate,
    availableDates,
    menus,
    reservations,
    payments,
    cliInvoices,
    cliMembers,
    closures,
    getDailyConfirmedCount,
    getClosureForDate,
    getAvailableCreditsForUser,
    confirmAttendanceByQr,
    toggleCliAttendanceManual,
    toggleCliGroupAttendance,
    registerClientManually,
    markManualPaymentPaid,
    saveDailyMenu,
    addRecipeIngredient,
    updateRecipeIngredient,
    deleteRecipeIngredient,
    toggleShoppingItemChecked,
    getScaledShoppingListForDate,
    toggleCliReservationCancelled,
    toggleCliGroupCancelled,
    updateCliSettings,
    generateCliInvoiceForPeriod,
    updateStudentSubsidy,
    toggleAdultStaffRole,
    cancelServiceForDates,
    reopenServiceForDate,
  } = useCafeteria();

  const userRoles = currentUser?.staff_roles ?? [];
  const [activeTab, setActiveTab] = useState<StaffRole>(
    userRoles[0] ?? 'surveillant'
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // États Réception & Pointage (Surveillant - Style Stitch)
  const [showQrInputBox, setShowQrInputBox] = useState(false);
  const [qrScanInput, setQrScanInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState<'ALL' | '12h00' | '12h50' | 'CLI'>('ALL');
  const [manualClientMode, setManualClientMode] = useState<'existing' | 'guest'>('existing');
  const [manualUserSearch, setManualUserSearch] = useState('');
  const [selectedManualUserId, setSelectedManualUserId] = useState<string | null>(null);
  const [manualGuestName, setManualGuestName] = useState('');
  const [manualService, setManualService] = useState<ServiceSlot>('12h00');
  const [manualCategory, setManualCategory] = useState<UserCategory>('student');
  const [manualPaymentMode, setManualPaymentMode] = useState<ManualPaymentMode>('manual_cash');

  // États Cuisine & Ajout (Cuisinier - Style Stitch)
  const currentMenu = menus.find((m) => m.meal_date === selectedDate);
  const [compType, setCompType] = useState<MenuCompositionType>(
    currentMenu?.composition_type ?? 'starter_main'
  );
  const [starterInput, setStarterInput] = useState(currentMenu?.starter_fr ?? '');
  const [mainInput, setMainInput] = useState(currentMenu?.main_course_fr ?? '');
  const [dessertInput, setDessertInput] = useState(
    currentMenu?.dessert_fr ?? 'Dessert du jour'
  );
  const [baseServingsInput, setBaseServingsInput] = useState(
    String(currentMenu?.recipe_base_servings ?? 20)
  );
  const [ingName, setIngName] = useState('');
  const [ingQty, setIngQty] = useState('');
  const [ingUnit, setIngUnit] = useState('kg');

  // États d'édition en ligne d'un ingrédient de la liste des courses
  const [editingIngId, setEditingIngId] = useState<string | null>(null);
  const [editIngName, setEditIngName] = useState('');
  const [editIngQty, setEditIngQty] = useState('');
  const [editIngUnit, setEditIngUnit] = useState('kg');

  // Synchroniser le formulaire du menu lorsque l'utilisateur change de date ou de semaine
  useEffect(() => {
    setCompType(currentMenu?.composition_type ?? 'starter_main');
    setStarterInput(currentMenu?.starter_fr ?? '');
    setMainInput(currentMenu?.main_course_fr ?? '');
    setDessertInput(currentMenu?.dessert_fr ?? 'Dessert du jour');
    setBaseServingsInput(String(currentMenu?.recipe_base_servings ?? 20));
    setEditingIngId(null);
  }, [selectedDate, currentMenu?.id]);

  // États Comptable (CLI & Paiements : 2 adultes + 4 élèves)
  const [cliAdultPriceInput, setCliAdultPriceInput] = useState(
    String(settings.cli_adult_price_chf)
  );
  const [cliStudentPriceInput, setCliStudentPriceInput] = useState(
    String(settings.cli_student_price_chf)
  );
  const [invoiceStart, setInvoiceStart] = useState('01-11-2026');
  const [invoiceEnd, setInvoiceEnd] = useState('30-11-2026');

  // Recherche d'utilisateurs dans l'onglet Administrateur
  const [adminUserSearch, setAdminUserSearch] = useState('');

  // États Annulation de service / Vacances (Administrateur — format JJ-MM-AAAA)
  const [closureScope, setClosureScope] = useState<'single' | 'range'>('single');
  const [closureRangeStart, setClosureRangeStart] = useState(
    formatDateDmy(selectedDate)
  );
  const [closureRangeEnd, setClosureRangeEnd] = useState(
    formatDateDmy(addDaysIso(selectedDate, 4))
  );
  const [closureReason, setClosureReason] = useState<ClosureReason>('no_staff');
  const [closureType, setClosureType] = useState<ClosureType>('picnic_allowed');
  const [closureNoteInput, setClosureNoteInput] = useState('');
  const [isCancellingService, setIsCancellingService] = useState(false);

  useEffect(() => {
    setClosureRangeStart(formatDateDmy(selectedDate));
    setClosureRangeEnd(formatDateDmy(addDaysIso(selectedDate, 4)));
  }, [selectedDate]);

  const menuDates = useMemo(() => new Set(menus.map((m) => m.meal_date)), [menus]);
  const closedDates = useMemo(() => new Set(closures.map((c) => c.meal_date)), [closures]);
  const dayMeta = useMemo(() => getDayMeta(selectedDate), [selectedDate]);

  const targetClosureDates = useMemo(() => {
    if (closureScope === 'single') {
      return isOpenCafeteriaDayIso(selectedDate) ? [selectedDate] : [];
    }
    const startIso = parseDateDmyToIso(closureRangeStart);
    const endIso = parseDateDmyToIso(closureRangeEnd);
    if (!startIso || !endIso || endIso < startIso) return [];
    const list: string[] = [];
    let cursor = startIso;
    for (let i = 0; i <= 90 && cursor <= endIso; i++) {
      if (isOpenCafeteriaDayIso(cursor)) list.push(cursor);
      cursor = addDaysIso(cursor, 1);
    }
    return list;
  }, [closureScope, selectedDate, closureRangeStart, closureRangeEnd]);

  const affectedRecipientsForClosure = useMemo(() => {
    const targetSet = new Set(targetClosureDates);
    const map = new Map<string, string>();
    for (const r of reservations) {
      if (
        targetSet.has(r.meal_date) &&
        !r.is_cli &&
        r.status === 'confirmed' &&
        r.user_id
      ) {
        const u = users.find((usr) => usr.id === r.user_id);
        if (u?.email) {
          map.set(u.email.toLowerCase(), `${u.first_name} ${u.last_name} (${u.email})`);
        }
      }
    }
    return Array.from(map.values());
  }, [targetClosureDates, reservations, users]);

  const selectedDayClosure = getClosureForDate(selectedDate);

  if (!currentUser || currentUser.category !== 'adult' || userRoles.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyTitle}>Espace réservé aux membres de la cafétéria</Text>
        <Text style={styles.emptySubtitle}>
          Seuls les adultes disposant d’un rôle de gestion ont accès à cet écran.
        </Text>
      </View>
    );
  }

  const dayReservations = reservations.filter((r) => r.meal_date === selectedDate);
  const confirmedToday = getDailyConfirmedCount(selectedDate);
  const occupancyPct = Math.round((confirmedToday / settings.max_capacity) * 100);
  const scaledShopping = getScaledShoppingListForDate(selectedDate);

  // Filtrage de la liste des inscrits (Style Stitch Réception & Pointage)
  const filteredReservations = dayReservations.filter((r) => {
    if (serviceFilter === '12h00' && r.service !== '12h00') return false;
    if (serviceFilter === '12h50' && r.service !== '12h50') return false;
    if (serviceFilter === 'CLI' && !r.is_cli) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const u = users.find((usr) => usr.id === r.user_id);
    const cli = cliMembers.find((c) => c.id === r.cli_member_id);
    const fullText = `${u?.first_name ?? ''} ${u?.last_name ?? ''} ${
      u?.class_number ?? ''
    } ${cli?.display_name ?? ''} ${r.manual_guest_name ?? ''}`.toLowerCase();
    return fullText.includes(q);
  });

  // Filtrage des utilisateurs par nom/prénom dans l'espace Administrateur (insensible aux accents)
  const normalizeSearch = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const normalizedAdminQuery = normalizeSearch(adminUserSearch.trim());
  const filteredAdminUsers = normalizedAdminQuery
    ? users.filter((u) => {
        const haystack = normalizeSearch(
          `${u.first_name} ${u.last_name} ${u.last_name} ${u.first_name} ${u.email} ${
            u.class_number ?? ''
          }`
        );
        return haystack.includes(normalizedAdminQuery);
      })
    : users;

  // Filtrage des utilisateurs pour l'inscription manuelle Surveillant (compte existant)
  const selectedManualUser =
    manualClientMode === 'existing' && selectedManualUserId
      ? users.find((u) => u.id === selectedManualUserId) ?? null
      : null;
  const selectedManualUserCredits = selectedManualUser
    ? getAvailableCreditsForUser(selectedManualUser.id)
    : [];
  const normalizedManualQuery = normalizeSearch(manualUserSearch.trim());
  const filteredManualUsers = normalizedManualQuery
    ? users.filter((u) => {
        const haystack = normalizeSearch(
          `${u.first_name} ${u.last_name} ${u.last_name} ${u.first_name} ${u.email} ${
            u.class_number ?? ''
          }`
        );
        return haystack.includes(normalizedManualQuery);
      })
    : users;
  const effectiveManualCategory: UserCategory = selectedManualUser
    ? selectedManualUser.category
    : manualCategory;
  const effectiveManualPriceChf = USER_CATEGORY_PRICES_CHF[effectiveManualCategory];
  const pendingManualPayments = payments.filter((p) => p.status === 'pending');
  const pendingManualTotalChf = Number(
    pendingManualPayments.reduce((sum, p) => sum + p.amount_chf, 0).toFixed(2)
  );

  const dayCliReservations = dayReservations.filter((r) => r.is_cli);
  const confirmedDayCli = dayCliReservations.filter((r) => r.status === 'confirmed');
  const cliConfirmedCount = confirmedDayCli.length;
  const cliAdultsConfirmed = confirmedDayCli.filter((r) => {
    const member = cliMembers.find((cm) => cm.id === r.cli_member_id);
    return member?.member_category === 'adult';
  }).length;
  const cliStudentsConfirmed = cliConfirmedCount - cliAdultsConfirmed;
  const cliDayTotalChf = Number(
    (
      cliAdultsConfirmed * settings.cli_adult_price_chf +
      cliStudentsConfirmed * settings.cli_student_price_chf
    ).toFixed(2)
  );
  const cliDayService =
    confirmedDayCli[0]?.service ?? dayCliReservations[0]?.service ?? settings.cli_default_service;
  const isCliGroupAttended =
    confirmedDayCli.length > 0 && confirmedDayCli.every((r) => r.attended);
  const cliSearchLower = searchQuery.trim().toLowerCase();
  const showCliGroupCard =
    dayCliReservations.length > 0 &&
    (serviceFilter === 'ALL' ||
      serviceFilter === 'CLI' ||
      serviceFilter === cliDayService) &&
    (!cliSearchLower ||
      'groupe cli adultes eleves'.includes(cliSearchLower) ||
      'cli'.includes(cliSearchLower));
  const nonCliFilteredReservations = filteredReservations.filter((r) => !r.is_cli);

  const studentsConfirmedCount = dayReservations.filter((r) => {
    if (r.is_cli || r.status !== 'confirmed') return false;
    const u = users.find((usr) => usr.id === r.user_id);
    return u ? u.category !== 'adult' : r.manual_guest_category !== 'adult';
  }).length;
  const adultsConfirmedCount = Math.max(
    0,
    confirmedToday - cliConfirmedCount - studentsConfirmedCount
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Navigation entre les 5 rôles de gestion de la cafétéria */}
      <View style={styles.roleSwitcherCard}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.rolePillsRow}>
            {userRoles.map((role) => {
              const isSelected = activeTab === role;
              return (
                <Pressable
                  key={role}
                  onPress={() => {
                    setActiveTab(role);
                    setStatusMessage(null);
                  }}
                  style={[
                    styles.roleTabPill,
                    isSelected && styles.roleTabPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.roleTabText,
                      isSelected && styles.roleTabTextActive,
                    ]}
                  >
                    {STAFF_ROLE_LABELS_FR[role].title}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        {/* Sélecteur de semaine / date libre pour le personnel (toutes dates passées ou futures) */}
        <WeekDatePicker
          selectedDate={selectedDate}
          onSelectDate={(dateIso) => {
            setSelectedDate(dateIso);
            setStatusMessage(null);
          }}
          menuDates={menuDates}
          closedDates={closedDates}
        />

        {/* Sélecteur rapide des 4 jours d'ouverture de la semaine affichée */}
        <View style={styles.datesMiniRow}>
          {availableDates.map((d) => {
            const active = d.date === selectedDate;
            const hasMenu = menuDates.has(d.date);
            const isClosed = closedDates.has(d.date);
            return (
              <Pressable
                key={d.date}
                onPress={() => {
                  setSelectedDate(d.date);
                  setStatusMessage(null);
                }}
                style={[
                  styles.dateChip,
                  isClosed && !active && { backgroundColor: stitchTheme.colors.dangerLight },
                  active && styles.dateChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.dateChipText,
                    isClosed && !active && { color: stitchTheme.colors.danger },
                    active && { color: '#FFF' },
                  ]}
                >
                  {d.labelFr}
                  {isClosed ? ' ✕' : hasMenu ? ' •' : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {statusMessage && (
        <View style={styles.bannerMessage}>
          <Text style={styles.bannerMessageText}>{statusMessage}</Text>
        </View>
      )}

      {/* =====================================================================
          1. SURVEILLANT — ÉCRAN STITCH "RÉCEPTION & POINTAGE"
         ===================================================================== */}
      {activeTab === 'surveillant' && (
        <>
          <View style={styles.stitchCard}>
            <View style={styles.serviceTopRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={styles.greenPulseDot} />
                <Text style={styles.serviceStatusText}>SERVICE EN COURS</Text>
              </View>
              <View style={styles.serviceSlotBadge}>
                <Text style={styles.serviceSlotBadgeText}>
                  🕒 1er : 12h00 • 2e : 12h50
                </Text>
              </View>
            </View>

            <View style={styles.counterBigRow}>
              <View>
                <Text style={styles.counterSmallLabel}>PERSONNES INSCRITES</Text>
                <Text style={styles.counterBigNumber}>
                  {confirmedToday}{' '}
                  <Text style={styles.counterMaxSlash}>/ {settings.max_capacity}</Text>
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.pctBigText}>{occupancyPct}%</Text>
                <Text style={styles.pctSubLabel}>Fréquentation (max 40)</Text>
              </View>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, occupancyPct)}%` },
                ]}
              />
            </View>

            {/* Bouton vert "Scanner le badge / QR Code" exactement comme sur Stitch */}
            <Pressable
              style={styles.scanQrMainBtn}
              onPress={() => setShowQrInputBox((prev) => !prev)}
            >
              <Text style={styles.scanQrMainBtnText}>
                {showQrInputBox
                  ? '✕ Fermer le scanner QR Code'
                  : '▣ Scanner le badge / QR Code'}
              </Text>
            </Pressable>

            {showQrInputBox && (
              <>
                <WebQrScanner
                  onScan={(token) => {
                    const res = confirmAttendanceByQr(token);
                    setStatusMessage(res.messageFr);
                  }}
                  onClose={() => setShowQrInputBox(false)}
                />
                <View style={styles.qrScannerDrawer}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    placeholder="Ou saisir le code QR manuellement..."
                    value={qrScanInput}
                    onChangeText={setQrScanInput}
                  />
                  <Pressable
                    style={styles.validateQrSmallBtn}
                    onPress={() => {
                      const res = confirmAttendanceByQr(qrScanInput);
                      setStatusMessage(res.messageFr);
                      if (res.ok) setQrScanInput('');
                    }}
                  >
                    <Text style={styles.validateQrSmallBtnText}>Confirmer</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>

          {/* Barre de recherche et filtres (Tous, 12h00, 12h50, CLI) style Stitch */}
          <View style={styles.searchBarBox}>
            <Text style={{ fontSize: 14 }}>🔍</Text>
            <TextInput
              style={styles.searchBarInput}
              placeholder="Rechercher par nom, prénom ou classe..."
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
          </View>

          <View style={styles.filterPillsRow}>
            {(
              [
                { id: 'ALL', label: 'Tous les inscrits' },
                { id: '12h00', label: 'Service 12h00' },
                { id: '12h50', label: 'Service 12h50' },
                { id: 'CLI', label: 'Groupe CLI (6)' },
              ] as const
            ).map((f) => {
              const active = serviceFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setServiceFilter(f.id)}
                  style={[
                    styles.filterChip,
                    active && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && { color: '#FFFFFF' },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Carte unique de pointage en groupe pour la CLI (2 adultes + 4 élèves) */}
          {showCliGroupCard && (
            <View style={[styles.dinerStitchCard, { borderColor: '#C4B5FD', borderWidth: 1.5 }]}>
              <View style={styles.dinerCardTopRow}>
                <View
                  style={[
                    styles.dinerAvatar,
                    { backgroundColor: stitchTheme.colors.cliBadgeBg },
                  ]}
                >
                  <Text
                    style={[
                      styles.dinerAvatarText,
                      { color: stitchTheme.colors.cliBadgeText },
                    ]}
                  >
                    CLI
                  </Text>
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.dinerCardName}>
                    Groupe CLI ({cliConfirmedCount} pers.)
                  </Text>
                  <View
                    style={{
                      flexDirection: 'row',
                      flexWrap: 'wrap',
                      gap: 6,
                      marginTop: 3,
                      alignItems: 'center',
                    }}
                  >
                    <View
                      style={[
                        styles.classBadge,
                        { backgroundColor: stitchTheme.colors.cliBadgeBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.classBadgeText,
                          { color: stitchTheme.colors.cliBadgeText },
                        ]}
                      >
                        Pointage en groupe • Sans QR
                      </Text>
                    </View>
                    {cliConfirmedCount > 0 && (
                      <Text style={styles.dinerPriceLabel}>
                        {cliAdultsConfirmed} adulte{cliAdultsConfirmed > 1 ? 's' : ''} +{' '}
                        {cliStudentsConfirmed} élève{cliStudentsConfirmed > 1 ? 's' : ''} •{' '}
                        {formatChf(cliDayTotalChf)}
                      </Text>
                    )}
                  </View>
                </View>

                <View style={styles.timeGreenBadge}>
                  <Text style={styles.timeGreenBadgeText}>🕒 {cliDayService}</Text>
                </View>
              </View>

              {cliConfirmedCount === 0 ? (
                <View style={styles.cancelledStrip}>
                  <Text style={styles.cancelledStripText}>
                    Groupe CLI annulé ponctuellement pour ce jour
                  </Text>
                </View>
              ) : isCliGroupAttended ? (
                <Pressable
                  onPress={() => {
                    const res = toggleCliGroupAttendance(selectedDate);
                    setStatusMessage(res.messageFr);
                  }}
                  style={styles.validatedStrip}
                >
                  <Text style={styles.validatedStripText}>
                    🍴 Groupe CLI présent ({cliAdultsConfirmed} adulte
                    {cliAdultsConfirmed > 1 ? 's' : ''} + {cliStudentsConfirmed} élève
                    {cliStudentsConfirmed > 1 ? 's' : ''})
                  </Text>
                  <View style={styles.validatedMiniPill}>
                    <Text style={styles.validatedMiniPillText}>Validé</Text>
                  </View>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => {
                    const res = toggleCliGroupAttendance(selectedDate);
                    setStatusMessage(res.messageFr);
                  }}
                  style={styles.pointerGreenBtn}
                >
                  <Text style={styles.pointerGreenBtnText}>
                    ✓ Valider la présence du groupe CLI ({cliAdultsConfirmed} adulte
                    {cliAdultsConfirmed > 1 ? 's' : ''} + {cliStudentsConfirmed} élève
                    {cliStudentsConfirmed > 1 ? 's' : ''})
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Cartes individuelles des convives (hors CLI) */}
          {nonCliFilteredReservations.map((r) => {
            const userObj = users.find((u) => u.id === r.user_id);
            const displayName = userObj
              ? `${userObj.first_name} ${userObj.last_name}`
              : r.manual_guest_name ?? 'Client';

            const subTag = userObj?.class_number
              ? `Classe ${userObj.class_number}`
              : r.manual_guest_category
              ? USER_CATEGORY_LABELS_FR[r.manual_guest_category]
              : 'Adulte';

            const resPayment = payments.find((p) => p.reservation_id === r.id);
            const isPendingPayment = resPayment?.status === 'pending';

            return (
              <View key={r.id} style={styles.dinerStitchCard}>
                <View style={styles.dinerCardTopRow}>
                  <View
                    style={[
                      styles.dinerAvatar,
                      r.is_cli && { backgroundColor: stitchTheme.colors.cliBadgeBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.dinerAvatarText,
                        r.is_cli && { color: stitchTheme.colors.cliBadgeText },
                      ]}
                    >
                      {r.is_cli ? 'CLI' : displayName.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.dinerCardName}>{displayName}</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 3, alignItems: 'center' }}>
                      <View
                        style={[
                          styles.classBadge,
                          r.is_cli && {
                            backgroundColor: stitchTheme.colors.cliBadgeBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.classBadgeText,
                            r.is_cli && { color: stitchTheme.colors.cliBadgeText },
                          ]}
                        >
                          {subTag}
                        </Text>
                      </View>
                      <Text style={styles.dinerPriceLabel}>
                        {formatChf(r.price_chf)}
                      </Text>
                      {isPendingPayment && (
                        <View style={styles.pendingPayPill}>
                          <Text style={styles.pendingPayPillText}>⏳ À payer</Text>
                        </View>
                      )}
                      {!isPendingPayment &&
                        resPayment &&
                        (resPayment.payment_method === 'manual_cash' ||
                          resPayment.payment_method === 'manual_twint' ||
                          resPayment.payment_method === 'wallet_balance' ||
                          resPayment.payment_method === 'meal_credit') && (
                          <Text style={styles.dinerPayMethodTag}>
                            • {PAYMENT_METHOD_LABELS_FR[resPayment.payment_method]}
                          </Text>
                        )}
                    </View>
                  </View>

                  <View style={styles.timeGreenBadge}>
                    <Text style={styles.timeGreenBadgeText}>🕒 {r.service}</Text>
                  </View>
                </View>

                {isPendingPayment && resPayment && (
                  <View style={styles.settlePendingRow}>
                    <Pressable
                      onPress={() => {
                        const res = markManualPaymentPaid(resPayment.id, 'manual_cash');
                        setStatusMessage(res.messageFr);
                      }}
                      style={styles.settleBtn}
                    >
                      <Text style={styles.settleBtnText}>💵 Encaisser Espèces</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const res = markManualPaymentPaid(resPayment.id, 'manual_twint');
                        setStatusMessage(res.messageFr);
                      }}
                      style={styles.settleBtn}
                    >
                      <Text style={styles.settleBtnText}>▣ Encaisser Twint</Text>
                    </Pressable>
                  </View>
                )}

                {r.status === 'cancelled' ? (
                  <View style={styles.cancelledStrip}>
                    <Text style={styles.cancelledStripText}>
                      Inscription annulée ponctuellement
                    </Text>
                  </View>
                ) : r.attended ? (
                  <Pressable
                    onPress={() => toggleCliAttendanceManual(r.id)}
                    style={styles.validatedStrip}
                  >
                    <Text style={styles.validatedStripText}>
                      🍴 Repas servi & présence confirmée
                    </Text>
                    <View style={styles.validatedMiniPill}>
                      <Text style={styles.validatedMiniPillText}>Validé</Text>
                    </View>
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => toggleCliAttendanceManual(r.id)}
                    style={styles.pointerGreenBtn}
                  >
                    <Text style={styles.pointerGreenBtnText}>
                      {r.is_cli
                        ? '✓ Pointer la présence CLI (Manuel sans QR)'
                        : '✓ Pointer la présence du client'}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}

          {/* Carte Orange d'inscription manuelle (Surveillant — tous les modes de paiement) */}
          <View style={styles.manualAddStitchCard}>
            <Text style={styles.manualAddTitle}>
              ⊕ Inscrire un client manuellement (Surveillant)
            </Text>
            <Text style={styles.manualAddSub}>
              Places disponibles sur les 40 du jour :{' '}
              {Math.max(0, settings.max_capacity - confirmedToday)}
            </Text>

            {/* 1. Choix : Compte existant vs Client de passage */}
            <View style={[styles.filterPillsRow, { marginTop: 10 }]}>
              <Pressable
                onPress={() => {
                  setManualClientMode('existing');
                }}
                style={[
                  styles.filterChip,
                  manualClientMode === 'existing' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    manualClientMode === 'existing' && { color: '#FFF' },
                  ]}
                >
                  👤 Compte existant
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setManualClientMode('guest');
                  setSelectedManualUserId(null);
                  if (manualPaymentMode === 'wallet_or_credit') {
                    setManualPaymentMode('manual_cash');
                  }
                }}
                style={[
                  styles.filterChip,
                  manualClientMode === 'guest' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    manualClientMode === 'guest' && { color: '#FFF' },
                  ]}
                >
                  ✏️ Client de passage
                </Text>
              </Pressable>
            </View>

            {/* 1a. Sélection d'un utilisateur enregistré */}
            {manualClientMode === 'existing' ? (
              <View style={{ marginTop: 8, gap: 6 }}>
                {selectedManualUser ? (
                  <View style={styles.selectedManualUserBox}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.dinerCardName}>
                        {selectedManualUser.first_name} {selectedManualUser.last_name}
                        {selectedManualUser.class_number
                          ? ` (${selectedManualUser.class_number})`
                          : ''}
                      </Text>
                      <Text style={styles.dinerPriceLabel}>
                        {USER_CATEGORY_LABELS_FR[selectedManualUser.category]} •{' '}
                        {formatChf(effectiveManualPriceChf)} • Solde :{' '}
                        {formatChf(selectedManualUser.wallet_balance_chf ?? 0)}
                        {selectedManualUserCredits.length > 0
                          ? ` • 🎟️ ${selectedManualUserCredits.length} crédit(s)`
                          : ''}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => setSelectedManualUserId(null)}
                      style={styles.changeUserMiniBtn}
                    >
                      <Text style={styles.changeUserMiniBtnText}>Changer</Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <TextInput
                      style={styles.input}
                      placeholder="Rechercher un élève ou adulte (nom, prénom, classe)..."
                      value={manualUserSearch}
                      onChangeText={setManualUserSearch}
                    />
                    <View style={styles.manualUserPickerList}>
                      {filteredManualUsers.length === 0 ? (
                        <Text style={styles.dinerPriceLabel}>
                          Aucun utilisateur trouvé. Passez en mode « Client de passage ».
                        </Text>
                      ) : (
                        filteredManualUsers.slice(0, 6).map((u) => {
                          const uPrice = USER_CATEGORY_PRICES_CHF[u.category];
                          const uCredits = getAvailableCreditsForUser(u.id).length;
                          const uBal = u.wallet_balance_chf ?? 0;
                          return (
                            <Pressable
                              key={u.id}
                              onPress={() => {
                                setSelectedManualUserId(u.id);
                                setManualUserSearch('');
                                if (uPrice > 0 && (uCredits > 0 || uBal + 0.0001 >= uPrice)) {
                                  setManualPaymentMode('wallet_or_credit');
                                } else {
                                  setManualPaymentMode('manual_cash');
                                }
                              }}
                              style={styles.manualUserOptionRow}
                            >
                              <View style={{ flex: 1 }}>
                                <Text style={styles.manualUserOptionName}>
                                  {u.first_name} {u.last_name}
                                  {u.class_number ? ` — ${u.class_number}` : ''}
                                </Text>
                                <Text style={styles.manualUserOptionMeta}>
                                  {USER_CATEGORY_LABELS_FR[u.category]} ({formatChf(uPrice)}) •
                                  Solde : {formatChf(uBal)}
                                  {uCredits > 0 ? ` • 🎟️ ${uCredits} crédit(s)` : ''}
                                </Text>
                              </View>
                              <Text style={styles.manualUserPickArrow}>Choisir →</Text>
                            </Pressable>
                          );
                        })
                      )}
                    </View>
                  </>
                )}
              </View>
            ) : (
              /* 1b. Client de passage (nom libre + choix des 4 tarifs) */
              <View style={{ marginTop: 8, gap: 8 }}>
                <TextInput
                  style={styles.input}
                  placeholder="Nom et prénom du client..."
                  value={manualGuestName}
                  onChangeText={setManualGuestName}
                />
                <View style={styles.filterPillsRow}>
                  {(
                    [
                      { key: 'student', label: 'Élève (8 CHF)' },
                      { key: 'adult', label: 'Adulte (10 CHF)' },
                      { key: 'student_partial_subsidy', label: 'Subv. part. (4 CHF)' },
                      { key: 'student_full_subsidy', label: 'Subv. tot. (0 CHF)' },
                    ] as Array<{ key: UserCategory; label: string }>
                  ).map((item) => (
                    <Pressable
                      key={item.key}
                      onPress={() => setManualCategory(item.key)}
                      style={[
                        styles.filterChip,
                        manualCategory === item.key && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          manualCategory === item.key && { color: '#FFF' },
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {/* 2. Horaire de service */}
            <Text style={styles.manualSectionLabel}>Horaire de service :</Text>
            <View style={styles.filterPillsRow}>
              {(['12h00', '12h50'] as ServiceSlot[]).map((slot) => (
                <Pressable
                  key={slot}
                  onPress={() => setManualService(slot)}
                  style={[
                    styles.filterChip,
                    manualService === slot && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      manualService === slot && { color: '#FFF' },
                    ]}
                  >
                    Service {slot}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* 3. Mode de règlement */}
            <Text style={styles.manualSectionLabel}>Mode de règlement :</Text>
            {effectiveManualPriceChf === 0 ? (
              <View style={styles.manualFreeNotice}>
                <Text style={styles.manualFreeNoticeText}>
                  ✓ Repas gratuit (0.00 CHF — Subvention totale) : aucun encaissement requis.
                </Text>
              </View>
            ) : (
              <View style={styles.filterPillsRow}>
                <Pressable
                  onPress={() => setManualPaymentMode('manual_cash')}
                  style={[
                    styles.filterChip,
                    manualPaymentMode === 'manual_cash' && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      manualPaymentMode === 'manual_cash' && { color: '#FFF' },
                    ]}
                  >
                    💵 Espèces
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setManualPaymentMode('manual_twint')}
                  style={[
                    styles.filterChip,
                    manualPaymentMode === 'manual_twint' && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      manualPaymentMode === 'manual_twint' && { color: '#FFF' },
                    ]}
                  >
                    ▣ Twint sur place
                  </Text>
                </Pressable>

                {selectedManualUser && (
                  <Pressable
                    onPress={() => setManualPaymentMode('wallet_or_credit')}
                    style={[
                      styles.filterChip,
                      manualPaymentMode === 'wallet_or_credit' && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        manualPaymentMode === 'wallet_or_credit' && { color: '#FFF' },
                      ]}
                    >
                      {selectedManualUserCredits.length > 0
                        ? `🎟️ Crédit repas (${selectedManualUserCredits.length})`
                        : `💳 Solde (${formatChf(selectedManualUser.wallet_balance_chf ?? 0)})`}
                    </Text>
                  </Pressable>
                )}

                <Pressable
                  onPress={() => setManualPaymentMode('manual_pending')}
                  style={[
                    styles.filterChip,
                    manualPaymentMode === 'manual_pending' && styles.filterChipPendingActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      manualPaymentMode === 'manual_pending' && { color: '#FFF' },
                    ]}
                  >
                    ⏳ À payer plus tard
                  </Text>
                </Pressable>
              </View>
            )}

            <Pressable
              style={styles.orangeManualBtn}
              onPress={() => {
                const res = registerClientManually(
                  selectedDate,
                  manualService,
                  manualClientMode === 'guest' ? manualGuestName : '',
                  effectiveManualCategory,
                  manualPaymentMode,
                  selectedManualUser ? selectedManualUser.id : null
                );
                setStatusMessage(res.messageFr);
                if (res.ok) {
                  setManualGuestName('');
                  setSelectedManualUserId(null);
                  setManualUserSearch('');
                }
              }}
            >
              <Text style={styles.orangeManualBtnText}>
                {effectiveManualPriceChf === 0
                  ? '⊕ Inscrire gratuitement (0.00 CHF)'
                  : manualPaymentMode === 'wallet_or_credit' &&
                    selectedManualUserCredits.length > 0
                  ? '⊕ Inscrire avec crédit repas (0.00 CHF)'
                  : manualPaymentMode === 'wallet_or_credit'
                  ? `⊕ Inscrire & débiter le solde (${formatChf(effectiveManualPriceChf)})`
                  : manualPaymentMode === 'manual_twint'
                  ? `⊕ Inscrire — Twint sur place (${formatChf(effectiveManualPriceChf)})`
                  : manualPaymentMode === 'manual_pending'
                  ? `⊕ Inscrire — À payer plus tard (${formatChf(effectiveManualPriceChf)})`
                  : `⊕ Inscrire — Espèces (${formatChf(effectiveManualPriceChf)})`}
              </Text>
            </Pressable>
          </View>
        </>
      )}

      {/* =====================================================================
          2. CUISINIER — ÉCRAN STITCH "CUISINE & AJOUT DE MENU"
         ===================================================================== */}
      {activeTab === 'cuisinier' && (
        <>
          {/* Carte Effectifs & Portions (Style Stitch) */}
          <View style={styles.stitchCard}>
            <View style={styles.serviceTopRow}>
              <Text style={styles.bookingCardTitle}>📈 Effectifs & Portions</Text>
              <View style={styles.cuisineActivePill}>
                <Text style={styles.cuisineActivePillText}>● Cuisine active</Text>
              </View>
            </View>

            <View style={styles.totalOrderedGreenBox}>
              <View>
                <Text style={styles.totalOrderedLabel}>TOTAL COMMANDÉ</Text>
                <Text style={styles.totalOrderedBig}>
                  {confirmedToday}{' '}
                  <Text style={{ fontSize: 13, fontWeight: '600' }}>
                    / {settings.max_capacity} repas prévus
                  </Text>
                </Text>
              </View>
              <View style={styles.logoSquareSmall}>
                <Text style={{ color: '#FFF', fontSize: 16 }}>🍴</Text>
              </View>
            </View>

            <View style={styles.breakdownRow}>
              <View style={styles.breakdownCol}>
                <Text style={styles.breakdownTitle}>Élèves</Text>
                <Text style={[styles.breakdownNum, { color: stitchTheme.colors.primary }]}>
                  {studentsConfirmedCount}
                </Text>
              </View>
              <View style={styles.breakdownCol}>
                <Text style={styles.breakdownTitle}>Adultes</Text>
                <Text style={[styles.breakdownNum, { color: stitchTheme.colors.accent }]}>
                  {adultsConfirmedCount}
                </Text>
              </View>
              <View style={styles.breakdownCol}>
                <Text style={styles.breakdownTitle}>Groupe CLI</Text>
                <Text style={[styles.breakdownNum, { color: '#6D28D9' }]}>
                  {cliConfirmedCount}
                </Text>
              </View>
            </View>
          </View>

          {/* Carte Programmer un menu (Style Stitch) */}
          <View style={styles.stitchCard}>
            <Text style={styles.bookingCardTitle}>
              📋 Programmer le menu du {dayMeta.fullLabelFr}
            </Text>
            <Text style={styles.subtitle}>
              Formule au choix : Entrée + Plat principal OU Plat principal + Dessert
            </Text>

            <View style={[styles.filterPillsRow, { marginVertical: 8 }]}>
              <Pressable
                onPress={() => setCompType('starter_main')}
                style={[
                  styles.filterChip,
                  compType === 'starter_main' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    compType === 'starter_main' && { color: '#FFF' },
                  ]}
                >
                  Entrée + Plat principal
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setCompType('main_dessert')}
                style={[
                  styles.filterChip,
                  compType === 'main_dessert' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    compType === 'main_dessert' && { color: '#FFF' },
                  ]}
                >
                  Plat principal + Dessert
                </Text>
              </Pressable>
            </View>

            {compType === 'starter_main' && (
              <>
                <Text style={styles.fieldLabel}>Entrée *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ex: Velouté de potimarron rôti aux graines de courge"
                  value={starterInput}
                  onChangeText={setStarterInput}
                />
              </>
            )}

            <Text style={styles.fieldLabel}>Plat principal *</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Filet de lieu noir MSC au coulis de poivrons doux"
              value={mainInput}
              onChangeText={setMainInput}
            />

            {compType === 'main_dessert' && (
              <>
                <Text style={styles.fieldLabel}>
                  Dessert (souvent sans spécifier — par défaut « Dessert du jour »)
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="Dessert du jour"
                  value={dessertInput}
                  onChangeText={setDessertInput}
                />
              </>
            )}

            {/* Fiche Ingrédients & Portions (Style Stitch) */}
            <View style={styles.ingredientsTechBox}>
              <View style={styles.serviceTopRow}>
                <Text style={styles.fieldLabel}>⚖️ Fiche Ingrédients & Portions</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ fontSize: 11, color: stitchTheme.colors.textMuted }}>
                    Recette pour :
                  </Text>
                  <TextInput
                    style={[styles.input, { width: 65, paddingVertical: 4 }]}
                    keyboardType="numeric"
                    value={baseServingsInput}
                    onChangeText={setBaseServingsInput}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '700' }}>pers.</Text>
                </View>
              </View>

              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Ingrédient (ex: Viande, Légumes)"
                  value={ingName}
                  onChangeText={setIngName}
                />
                <TextInput
                  style={[styles.input, { width: 70 }]}
                  placeholder="Qté"
                  keyboardType="numeric"
                  value={ingQty}
                  onChangeText={setIngQty}
                />
                <TextInput
                  style={[styles.input, { width: 65 }]}
                  placeholder="kg/L"
                  value={ingUnit}
                  onChangeText={setIngUnit}
                />
              </View>

              <Pressable
                style={styles.transferShoppingBtn}
                onPress={() => {
                  let targetMenuId = currentMenu?.id;
                  if (!targetMenuId) {
                    const saved = saveDailyMenu(
                      selectedDate,
                      compType,
                      starterInput,
                      mainInput,
                      dessertInput,
                      Number(baseServingsInput) || 20
                    );
                    if (!saved.ok || !saved.menuId) {
                      setStatusMessage(
                        `Enregistrez d’abord le menu : ${saved.messageFr}`
                      );
                      return;
                    }
                    targetMenuId = saved.menuId;
                  }
                  const parsedQty = Number(ingQty.replace(',', '.'));
                  const res = addRecipeIngredient(
                    selectedDate,
                    ingName,
                    parsedQty,
                    ingUnit,
                    'Cuisine',
                    targetMenuId
                  );
                  setStatusMessage(res.messageFr);
                  if (res.ok) {
                    setIngName('');
                    setIngQty('');
                  }
                }}
              >
                <Text style={styles.transferShoppingBtnText}>
                  🛒 Ajouter & Transférer vers la liste des courses
                </Text>
              </Pressable>
            </View>

            <Pressable
              style={[styles.scanQrMainBtn, { marginTop: 14 }]}
              onPress={() => {
                const res = saveDailyMenu(
                  selectedDate,
                  compType,
                  starterInput,
                  mainInput,
                  dessertInput,
                  Number(baseServingsInput) || 20
                );
                setStatusMessage(res.messageFr);
              }}
            >
              <Text style={styles.scanQrMainBtnText}>
                📤 {currentMenu ? 'Mettre à jour ce menu' : 'Publier ce menu sur l’application'}
              </Text>
            </Pressable>
          </View>
        </>
      )}

      {/* =====================================================================
          3. CIVILISTE (ET CUISINIER) — LISTE DES COURSES PROPORTIONNÉE
         ===================================================================== */}
      {(activeTab === 'civiliste' || activeTab === 'cuisinier') && (
        <View style={styles.stitchCard}>
          <Text style={styles.bookingCardTitle}>
            🛒 Liste des courses — {dayMeta.fullLabelFr} ({confirmedToday} inscrits)
          </Text>
          <Text style={styles.subtitle}>
            Quantités automatiquement ajustées pour {confirmedToday} convives par rapport à la
            recette de base ({currentMenu?.recipe_base_servings ?? 20} pers.).
          </Text>

          {scaledShopping.length === 0 ? (
            <View style={styles.emptyShoppingBox}>
              <Text style={styles.emptyShoppingText}>
                {currentMenu
                  ? 'Aucun ingrédient dans la liste des courses pour ce jour. Ajoutez-en depuis la fiche ingrédients ci-dessus.'
                  : 'Aucun menu ni liste des courses enregistrés pour cette date. Saisissez le menu du jour pour préparer les courses.'}
              </Text>
            </View>
          ) : (
            scaledShopping.map((item) => {
              const isEditing = editingIngId === item.ingredient_id;
              if (isEditing) {
                return (
                  <View key={item.ingredient_id} style={styles.shoppingEditBox}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <TextInput
                        style={[styles.input, { flex: 1 }]}
                        value={editIngName}
                        onChangeText={setEditIngName}
                        placeholder="Ingrédient"
                      />
                      <TextInput
                        style={[styles.input, { width: 68 }]}
                        keyboardType="numeric"
                        value={editIngQty}
                        onChangeText={setEditIngQty}
                        placeholder="Qté"
                      />
                      <TextInput
                        style={[styles.input, { width: 60 }]}
                        value={editIngUnit}
                        onChangeText={setEditIngUnit}
                        placeholder="Unité"
                      />
                    </View>
                    <View style={styles.shoppingEditActions}>
                      <Pressable
                        onPress={() => {
                          const res = updateRecipeIngredient(
                            item.ingredient_id,
                            editIngName,
                            Number(editIngQty.replace(',', '.')),
                            editIngUnit
                          );
                          setStatusMessage(res.messageFr);
                          if (res.ok) setEditingIngId(null);
                        }}
                        style={styles.validateQrSmallBtn}
                      >
                        <Text style={styles.validateQrSmallBtnText}>Enregistrer</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => setEditingIngId(null)}
                        style={styles.cancelSmallBtn}
                      >
                        <Text style={styles.cancelSmallBtnText}>Annuler</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }

              return (
                <View key={item.ingredient_id} style={styles.shoppingItemRow}>
                  <Pressable
                    onPress={() => toggleShoppingItemChecked(item.ingredient_id)}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text
                        style={[
                          styles.dinerCardName,
                          item.is_checked && {
                            textDecorationLine: 'line-through',
                            color: stitchTheme.colors.textMuted,
                          },
                        ]}
                      >
                        {item.ingredient_name_fr}
                      </Text>
                      <Text style={styles.dinerPriceLabel}>
                        Recette ({item.base_servings} pers.) : {item.quantity_for_base}{' '}
                        {item.unit}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.scaledQtyHighlight}>
                        {item.scaled_quantity} {item.unit}
                      </Text>
                      <Text style={{ fontSize: 11, color: stitchTheme.colors.primary }}>
                        {item.is_checked ? '✓ Acheté' : 'À acheter'}
                      </Text>
                    </View>
                  </Pressable>

                  <View style={styles.shoppingRowActions}>
                    <Pressable
                      onPress={() => {
                        setEditingIngId(item.ingredient_id);
                        setEditIngName(item.ingredient_name_fr);
                        setEditIngQty(String(item.quantity_for_base));
                        setEditIngUnit(item.unit);
                      }}
                      accessibilityLabel="Modifier l'ingrédient"
                      style={styles.iconActionBtn}
                    >
                      <Text style={styles.iconActionBtnText}>✎</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const res = deleteRecipeIngredient(item.ingredient_id);
                        setStatusMessage(res.messageFr);
                      }}
                      accessibilityLabel="Supprimer l'ingrédient"
                      style={[styles.iconActionBtn, styles.iconDeleteBtn]}
                    >
                      <Text style={[styles.iconActionBtnText, { color: stitchTheme.colors.danger }]}>
                        ✕
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </View>
      )}

      {/* =====================================================================
          4. COMPTABLE — PAIEMENTS TWINT (PAYREXX) & FACTURATION CLI
         ===================================================================== */}
      {activeTab === 'comptable' && (
        <>
          <View style={styles.stitchCard}>
            <Text style={styles.bookingCardTitle}>
              🧾 Facturation du groupe CLI (2 adultes + 4 élèves)
            </Text>
            <Text style={styles.subtitle}>
              Composition permanente : 2 adultes ({formatChf(settings.cli_adult_price_chf)}) + 4
              élèves ({formatChf(settings.cli_student_price_chf)}) ={' '}
              {formatChf(2 * settings.cli_adult_price_chf + 4 * settings.cli_student_price_chf)}{' '}
              par jour présent. Les jours annulés par l’administrateur sont automatiquement exclus.
            </Text>

            <View style={[styles.filterPillsRow, { marginTop: 8 }]}>
              {(['12h00', '12h50'] as ServiceSlot[]).map((slot) => (
                <Pressable
                  key={slot}
                  onPress={() =>
                    updateCliSettings(
                      slot,
                      Number(cliAdultPriceInput) || settings.cli_adult_price_chf,
                      Number(cliStudentPriceInput) || settings.cli_student_price_chf
                    )
                  }
                  style={[
                    styles.filterChip,
                    settings.cli_default_service === slot && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      settings.cli_default_service === slot && { color: '#FFF' },
                    ]}
                  >
                    CLI Service {slot}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.dinerPriceLabel}>Adulte CLI (CHF)</Text>
                <TextInput
                  style={[styles.input, { marginTop: 4 }]}
                  keyboardType="numeric"
                  value={cliAdultPriceInput}
                  onChangeText={setCliAdultPriceInput}
                  placeholder="10.00"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.dinerPriceLabel}>Élève CLI (CHF)</Text>
                <TextInput
                  style={[styles.input, { marginTop: 4 }]}
                  keyboardType="numeric"
                  value={cliStudentPriceInput}
                  onChangeText={setCliStudentPriceInput}
                  placeholder="8.00"
                />
              </View>
              <Pressable
                style={styles.validateQrSmallBtn}
                onPress={() => {
                  const adultP = Number(cliAdultPriceInput) || 10.0;
                  const studentP = Number(cliStudentPriceInput) || 8.0;
                  updateCliSettings(settings.cli_default_service, adultP, studentP);
                  setStatusMessage(
                    `Tarifs CLI mis à jour : Adulte ${adultP.toFixed(
                      2
                    )} CHF • Élève ${studentP.toFixed(2)} CHF (${(
                      2 * adultP +
                      4 * studentP
                    ).toFixed(2)} CHF / jour de groupe).`
                  );
                }}
              >
                <Text style={styles.validateQrSmallBtnText}>Tarifs</Text>
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={invoiceStart}
                onChangeText={setInvoiceStart}
                placeholder="Début JJ-MM-AAAA"
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={invoiceEnd}
                onChangeText={setInvoiceEnd}
                placeholder="Fin JJ-MM-AAAA"
              />
            </View>

            <Pressable
              style={[styles.scanQrMainBtn, { marginTop: 10 }]}
              onPress={() => {
                const startIso = parseDateDmyToIso(invoiceStart);
                const endIso = parseDateDmyToIso(invoiceEnd);
                if (!startIso || !endIso || endIso < startIso) {
                  setStatusMessage(
                    'Veuillez saisir une période valide au format JJ-MM-AAAA (ex: 01-12-2026).'
                  );
                  return;
                }
                const res = generateCliInvoiceForPeriod(startIso, endIso);
                setStatusMessage(res.messageFr);
              }}
            >
              <Text style={styles.scanQrMainBtnText}>
                Générer une facture CLI (2 adultes + 4 élèves)
              </Text>
            </Pressable>

            {cliInvoices.map((inv) => (
              <View key={inv.id} style={styles.shoppingItemRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <Text style={styles.dinerCardName}>Facture {inv.invoice_number}</Text>
                  <Text style={styles.dinerPriceLabel}>
                    Du {formatDateDmy(inv.period_start)} au {formatDateDmy(inv.period_end)}
                  </Text>
                  <Text style={styles.dinerPriceLabel}>
                    {inv.adult_meals_attended} adulte{inv.adult_meals_attended > 1 ? 's' : ''} ×{' '}
                    {formatChf(inv.adult_unit_price_chf)} + {inv.student_meals_attended} élève
                    {inv.student_meals_attended > 1 ? 's' : ''} ×{' '}
                    {formatChf(inv.student_unit_price_chf)}
                  </Text>
                </View>
                <Text style={styles.scaledQtyHighlight}>
                  {formatChf(inv.total_amount_chf)}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.stitchCard}>
            <Text style={styles.bookingCardTitle}>
              💳 Paiements Twint, Sur place & Solde ({payments.length})
            </Text>
            {pendingManualPayments.length > 0 && (
              <View style={styles.pendingSummaryBanner}>
                <Text style={styles.pendingSummaryText}>
                  ⏳ {pendingManualPayments.length} paiement(s) sur place en attente • Total à
                  encaisser : {formatChf(pendingManualTotalChf)}
                </Text>
              </View>
            )}
            {payments.map((p) => {
              const payer = users.find((u) => u.id === p.user_id);
              const linkedRes = reservations.find((r) => r.id === p.reservation_id);
              const payerName = payer
                ? `${payer.first_name} ${payer.last_name}`
                : linkedRes?.manual_guest_name || 'Client sur place';
              const isPending = p.status === 'pending';

              return (
                <View key={p.id} style={styles.comptablePaymentRow}>
                  <View style={styles.comptablePaymentTopRow}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={styles.dinerCardName}>{payerName}</Text>
                        {isPending && (
                          <View style={styles.pendingPayPill}>
                            <Text style={styles.pendingPayPillText}>⏳ À payer</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.dinerPriceLabel}>
                        {PAYMENT_METHOD_LABELS_FR[p.payment_method]}
                        {linkedRes ? ` • ${formatDateDmy(linkedRes.meal_date)}` : ''} • Réf :{' '}
                        {p.payrexx_transaction_id ?? 'Exonéré'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.scaledQtyHighlight,
                        isPending && { color: stitchTheme.colors.accentDark },
                      ]}
                    >
                      {formatChf(p.amount_chf)}
                    </Text>
                  </View>

                  {isPending && (
                    <View style={styles.settlePendingRow}>
                      <Pressable
                        onPress={() => {
                          const res = markManualPaymentPaid(p.id, 'manual_cash');
                          setStatusMessage(res.messageFr);
                        }}
                        style={styles.settleBtn}
                      >
                        <Text style={styles.settleBtnText}>💵 Encaisser Espèces</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          const res = markManualPaymentPaid(p.id, 'manual_twint');
                          setStatusMessage(res.messageFr);
                        }}
                        style={styles.settleBtn}
                      >
                        <Text style={styles.settleBtnText}>▣ Encaisser Twint</Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </>
      )}

      {/* =====================================================================
          5. ANNULATION PONCTUELLE DE LA CLI (ADMIN & COMPTABLE)
         ===================================================================== */}
      {(activeTab === 'administrateur' || activeTab === 'comptable') && (
        <View style={styles.stitchCard}>
          <Text style={styles.bookingCardTitle}>
            🗓️ Annulation ponctuelle de la CLI ({dayMeta.fullLabelFr})
          </Text>
          <Text style={styles.subtitle}>
            L’administrateur et le comptable peuvent annuler ponctuellement tout le groupe CLI
            (2 adultes + 4 élèves) ou ajuster place par place pour libérer le quota de 40.
          </Text>
          {dayCliReservations.length > 0 && (
            <Pressable
              onPress={() => {
                const res = toggleCliGroupCancelled(selectedDate);
                setStatusMessage(res.messageFr);
              }}
              style={[
                cliConfirmedCount > 0 ? styles.dangerMainBtn : styles.reopenMainBtn,
                { marginBottom: 10 },
              ]}
            >
              <Text
                style={
                  cliConfirmedCount > 0
                    ? styles.dangerMainBtnText
                    : styles.reopenMainBtnText
                }
              >
                {cliConfirmedCount > 0
                  ? `Annuler tout le groupe CLI (${cliConfirmedCount} places)`
                  : 'Réactiver tout le groupe CLI (2 adultes + 4 élèves)'}
              </Text>
            </Pressable>
          )}
          {dayCliReservations.map((cliRes) => {
            const member = cliMembers.find((c) => c.id === cliRes.cli_member_id);
            const isCancelled = cliRes.status === 'cancelled';
            return (
              <View key={cliRes.id} style={styles.shoppingItemRow}>
                <View>
                  <Text style={styles.dinerCardName}>
                    {member?.display_name ?? 'CLI'} ({cliRes.service})
                  </Text>
                  <Text style={styles.dinerPriceLabel}>
                    {isCancelled ? 'Annulé ponctuellement' : 'Inscrit'} •{' '}
                    {formatChf(cliRes.price_chf)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    const res = toggleCliReservationCancelled(cliRes.id);
                    setStatusMessage(res.messageFr);
                  }}
                  style={[
                    styles.cancelBtn,
                    isCancelled && { backgroundColor: stitchTheme.colors.primary },
                  ]}
                >
                  <Text style={styles.cancelBtnText}>
                    {isCancelled ? 'Réactiver' : 'Annuler'}
                  </Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      )}

      {/* =====================================================================
          6. ADMINISTRATEUR — ANNULATION DE SERVICE (VACANCES / ABSENCE ÉQUIPE)
             ET GESTION DES SUBVENTIONS ÉLÈVES & RÔLES MULTIPLES
         ===================================================================== */}
      {activeTab === 'administrateur' && (
        <>
          <View style={styles.stitchCard}>
            <Text style={styles.bookingCardTitle}>
              🚫 Annulation de service & jours de fermeture
            </Text>
            <Text style={styles.subtitle}>
              Annulez un jour précis ou une période de vacances (ou d’absence d’équipe). Si
              des personnes sont déjà inscrites, un e-mail est envoyé avec le choix entre
              pique-nique autorisé ou fermeture totale.
            </Text>

            {/* Choix : Jour sélectionné ou Période (vacances) */}
            <View style={[styles.filterPillsRow, { marginTop: 10 }]}>
              <Pressable
                onPress={() => setClosureScope('single')}
                style={[
                  styles.filterChip,
                  closureScope === 'single' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    closureScope === 'single' && { color: '#FFF' },
                  ]}
                >
                  Jour sélectionné ({formatDateDmy(selectedDate)})
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setClosureScope('range')}
                style={[
                  styles.filterChip,
                  closureScope === 'range' && styles.filterChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    closureScope === 'range' && { color: '#FFF' },
                  ]}
                >
                  Période (vacances)
                </Text>
              </Pressable>
            </View>

            {closureScope === 'range' && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Du (JJ-MM-AAAA)</Text>
                  <TextInput
                    style={styles.input}
                    value={closureRangeStart}
                    onChangeText={setClosureRangeStart}
                    placeholder="21-12-2026"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Au (JJ-MM-AAAA)</Text>
                  <TextInput
                    style={styles.input}
                    value={closureRangeEnd}
                    onChangeText={setClosureRangeEnd}
                    placeholder="03-01-2027"
                  />
                </View>
              </View>
            )}

            {/* Motif */}
            <Text style={styles.fieldLabel}>Motif de l’annulation *</Text>
            <View style={styles.filterPillsRow}>
              {(
                [
                  { id: 'holidays', label: '🏖️ Vacances scolaires' },
                  { id: 'no_staff', label: '👥 Absence de l’équipe' },
                  { id: 'other', label: '📌 Autre raison' },
                ] as const
              ).map((r) => (
                <Pressable
                  key={r.id}
                  onPress={() => setClosureReason(r.id)}
                  style={[
                    styles.filterChip,
                    closureReason === r.id && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      closureReason === r.id && { color: '#FFF' },
                    ]}
                  >
                    {r.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Choix obligatoire du contenu de l'e-mail : Pique-nique vs Fermeture totale */}
            <Text style={styles.fieldLabel}>
              Message affiché et envoyé par e-mail aux inscrits *
            </Text>
            <View style={{ gap: 8 }}>
              <Pressable
                onPress={() => setClosureType('picnic_allowed')}
                style={[
                  styles.closureOptionCard,
                  closureType === 'picnic_allowed' && styles.closureOptionPicnicActive,
                ]}
              >
                <Text style={styles.closureOptionTitle}>
                  {closureType === 'picnic_allowed' ? '● ' : '○ '}
                  🧺 Pique-nique de la maison autorisé
                </Text>
                <Text style={styles.closureOptionSub}>
                  Pas de repas servi, mais les élèves peuvent venir avec leur pique-nique de la
                  maison.
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setClosureType('full_closure')}
                style={[
                  styles.closureOptionCard,
                  closureType === 'full_closure' && styles.closureOptionFullActive,
                ]}
              >
                <Text style={styles.closureOptionTitle}>
                  {closureType === 'full_closure' ? '● ' : '○ '}
                  🔒 Fermeture totale (aucun service)
                </Text>
                <Text style={styles.closureOptionSub}>
                  La cafétéria est entièrement fermée : aucun repas et aucun accueil sur place.
                </Text>
              </Pressable>
            </View>

            <Text style={styles.fieldLabel}>Message complémentaire (facultatif)</Text>
            <TextInput
              style={styles.input}
              placeholder="Ex: Merci de prévoir un repas froid / Bonnes vacances !"
              value={closureNoteInput}
              onChangeText={setClosureNoteInput}
            />

            {/* Aperçu des destinataires et de l'e-mail */}
            <View style={styles.emailPreviewBox}>
              <Text style={styles.emailPreviewHeader}>
                {affectedRecipientsForClosure.length > 0
                  ? `✉️ ${affectedRecipientsForClosure.length} inscrit(s) seront prévenus par e-mail`
                  : `📅 ${targetClosureDates.length} jour(s) d’ouverture concerné(s) • Aucun inscrit à notifier`}
              </Text>
              {affectedRecipientsForClosure.length > 0 && (
                <Text style={styles.emailPreviewRecipients}>
                  Destinataires : {affectedRecipientsForClosure.join(', ')}
                </Text>
              )}
              <Text style={styles.emailPreviewBody}>
                « {CLOSURE_TYPE_LABELS_FR[closureType].emailBodyFr}
                {closureNoteInput.trim() ? ` ${closureNoteInput.trim()}` : ''} »
              </Text>
              <Text style={styles.emailPreviewRecipients}>
                🎟️ Les inscrits (hors CLI) ayant déjà payé recevront automatiquement 1 repas en
                crédit pour se réinscrire gratuitement un autre jour. Les jours annulés ne sont
                pas facturés à la CLI.
              </Text>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <Pressable
                disabled={isCancellingService || targetClosureDates.length === 0}
                onPress={async () => {
                  setIsCancellingService(true);
                  const res = await cancelServiceForDates({
                    mealDates: targetClosureDates,
                    reason: closureReason,
                    closureType,
                    customMessageFr: closureNoteInput,
                    sendEmailToRegistered: true,
                  });
                  setIsCancellingService(false);
                  setStatusMessage(res.messageFr);
                  if (res.ok) setClosureNoteInput('');
                }}
                style={[
                  styles.dangerMainBtn,
                  { flex: 1 },
                  (isCancellingService || targetClosureDates.length === 0) && {
                    opacity: 0.5,
                  },
                ]}
              >
                <Text style={styles.dangerMainBtnText}>
                  {isCancellingService
                    ? 'Annulation en cours...'
                    : affectedRecipientsForClosure.length > 0
                    ? `✉️ Annuler & prévenir (${affectedRecipientsForClosure.length})`
                    : closureScope === 'single'
                    ? '🚫 Annuler ce jour'
                    : `🚫 Bloquer ${targetClosureDates.length} jour(s)`}
                </Text>
              </Pressable>

              {closureScope === 'single' && selectedDayClosure && (
                <Pressable
                  onPress={() => {
                    const res = reopenServiceForDate(selectedDate);
                    setStatusMessage(res.messageFr);
                  }}
                  style={styles.reopenMainBtn}
                >
                  <Text style={styles.reopenMainBtnText}>✓ Réouvrir</Text>
                </Pressable>
              )}
            </View>

            {/* Liste des jours annulés / fermés */}
            {closures.length > 0 && (
              <View style={{ marginTop: 14 }}>
                <Text style={styles.fieldLabel}>
                  Jours actuellement annulés / fermés ({closures.length})
                </Text>
                {closures.map((c) => (
                  <View key={c.id} style={styles.shoppingItemRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.dinerCardName}>
                        {formatDateDmy(c.meal_date)} —{' '}
                        {c.closure_type === 'picnic_allowed'
                          ? '🧺 Pique-nique autorisé'
                          : '🔒 Fermeture totale'}
                      </Text>
                      <Text style={styles.dinerPriceLabel}>
                        {CLOSURE_REASON_LABELS_FR[c.reason]}
                        {c.notified_count > 0
                          ? ` • ✉️ ${c.notified_count} e-mail(s) envoyé(s)`
                          : ' • Aucun inscrit à prévenir'}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => {
                        const res = reopenServiceForDate(c.meal_date);
                        setStatusMessage(res.messageFr);
                      }}
                      style={[
                        styles.cancelBtn,
                        { backgroundColor: stitchTheme.colors.primary },
                      ]}
                    >
                      <Text style={styles.cancelBtnText}>Réouvrir</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            )}
          </View>

          <View style={styles.stitchCard}>
            <Text style={styles.bookingCardTitle}>
              👥 Gestion des subventions élèves & rôles des membres
            </Text>
          <Text style={styles.subtitle}>
            Autorisez les subventions partielles (4.00 CHF) ou totales (0.00 CHF) pour les
            élèves, et attribuez plusieurs rôles de gestion aux adultes.
          </Text>

          <View style={styles.adminSearchBox}>
            <Text style={{ fontSize: 14 }}>🔍</Text>
            <TextInput
              style={styles.searchBarInput}
              placeholder="Rechercher par nom ou prénom..."
              value={adminUserSearch}
              onChangeText={setAdminUserSearch}
            />
            {adminUserSearch.length > 0 && (
              <Pressable
                onPress={() => setAdminUserSearch('')}
                accessibilityLabel="Effacer la recherche"
                style={styles.clearSearchBtn}
              >
                <Text style={styles.clearSearchBtnText}>✕</Text>
              </Pressable>
            )}
          </View>

          {filteredAdminUsers.length === 0 ? (
            <View style={styles.emptyShoppingBox}>
              <Text style={styles.emptyShoppingText}>
                Aucun utilisateur trouvé pour « {adminUserSearch.trim()} ».
              </Text>
            </View>
          ) : (
            filteredAdminUsers.map((u) => (
              <View key={u.id} style={styles.adminUserItem}>
                <Text style={styles.dinerCardName}>
                  {u.first_name} {u.last_name}{' '}
                  {u.class_number ? `(Classe ${u.class_number})` : '(Adulte)'}
                </Text>
                <Text style={styles.dinerPriceLabel}>
                  {u.email} • {USER_CATEGORY_LABELS_FR[u.category]}
                </Text>

                {u.category !== 'adult' ? (
                  <View style={[styles.filterPillsRow, { marginTop: 8 }]}>
                    {(
                      [
                        { cat: 'student', label: '8.00 CHF (Standard)' },
                        { cat: 'student_partial_subsidy', label: '4.00 CHF (Partiel)' },
                        { cat: 'student_full_subsidy', label: '0.00 CHF (Total)' },
                      ] as const
                    ).map((opt) => (
                      <Pressable
                        key={opt.cat}
                        onPress={() => {
                          const res = updateStudentSubsidy(u.id, opt.cat);
                          setStatusMessage(res.messageFr);
                        }}
                        style={[
                          styles.filterChip,
                          u.category === opt.cat && styles.filterChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            u.category === opt.cat && { color: '#FFF' },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <View style={[styles.filterPillsRow, { marginTop: 8 }]}>
                    {ALL_STAFF_ROLES.map((role) => {
                      const hasRole = u.staff_roles.includes(role);
                      return (
                        <Pressable
                          key={role}
                          onPress={() => {
                            const res = toggleAdultStaffRole(u.id, role);
                            setStatusMessage(res.messageFr);
                          }}
                          style={[
                            styles.filterChip,
                            hasRole && styles.filterChipActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.filterChipText,
                              hasRole && { color: '#FFF' },
                            ]}
                          >
                            {hasRole ? '✓ ' : '+ '}
                            {STAFF_ROLE_LABELS_FR[role].title}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            ))
          )}
          </View>
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchTheme.colors.background },
  content: { padding: stitchTheme.spacing.md, gap: 12 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: stitchTheme.colors.textPrimary },
  emptySubtitle: {
    fontSize: 13,
    color: stitchTheme.colors.textSecondary,
    textAlign: 'center',
    marginTop: 6,
  },
  roleSwitcherCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 10,
  },
  rolePillsRow: { flexDirection: 'row', gap: 8 },
  roleTabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.pill,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  roleTabPillActive: {
    backgroundColor: stitchTheme.colors.primary,
    borderColor: stitchTheme.colors.primary,
  },
  roleTabText: { fontSize: 12, fontWeight: '700', color: stitchTheme.colors.textPrimary },
  roleTabTextActive: { color: '#FFFFFF' },
  datesMiniRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  dateChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.sm,
    backgroundColor: stitchTheme.colors.surfaceMuted,
  },
  dateChipActive: { backgroundColor: stitchTheme.colors.textPrimary },
  dateChipText: { fontSize: 11, fontWeight: '700', color: stitchTheme.colors.textPrimary },
  bannerMessage: {
    backgroundColor: stitchTheme.colors.primaryLight,
    borderColor: stitchTheme.colors.primary,
    borderWidth: 1,
    padding: 10,
    borderRadius: stitchTheme.radius.md,
  },
  bannerMessageText: {
    color: stitchTheme.colors.primaryDark,
    fontWeight: '700',
    fontSize: 12,
  },
  stitchCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  serviceTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  greenPulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: stitchTheme.colors.primary,
  },
  serviceStatusText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.primary,
    letterSpacing: 0.5,
  },
  serviceSlotBadge: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  serviceSlotBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchTheme.colors.textSecondary,
  },
  counterBigRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 8,
  },
  counterSmallLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchTheme.colors.textMuted,
  },
  counterBigNumber: {
    fontSize: 28,
    fontWeight: '900',
    color: stitchTheme.colors.textPrimary,
  },
  counterMaxSlash: {
    fontSize: 18,
    fontWeight: '600',
    color: stitchTheme.colors.textMuted,
  },
  pctBigText: {
    fontSize: 18,
    fontWeight: '900',
    color: stitchTheme.colors.primary,
  },
  pctSubLabel: {
    fontSize: 10,
    color: stitchTheme.colors.textMuted,
  },
  progressTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: stitchTheme.radius.pill,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressFill: {
    height: '100%',
    backgroundColor: stitchTheme.colors.primary,
  },
  scanQrMainBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingVertical: 13,
    borderRadius: stitchTheme.radius.lg,
    alignItems: 'center',
  },
  scanQrMainBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  qrScannerDrawer: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    borderRadius: stitchTheme.radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: '#FFFFFF',
    color: stitchTheme.colors.textPrimary,
  },
  validateQrSmallBtn: {
    backgroundColor: stitchTheme.colors.primaryDark,
    paddingHorizontal: 14,
    justifyContent: 'center',
    borderRadius: stitchTheme.radius.sm,
  },
  validateQrSmallBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  searchBarBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  searchBarInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 8,
    color: stitchTheme.colors.textPrimary,
  },
  filterPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.pill,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  filterChipActive: {
    backgroundColor: stitchTheme.colors.primary,
    borderColor: stitchTheme.colors.primary,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  dinerStitchCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 10,
  },
  dinerCardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dinerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dinerAvatarText: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  dinerCardName: {
    fontSize: 14,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  classBadge: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  classBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  dinerPriceLabel: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
  },
  timeGreenBadge: {
    backgroundColor: stitchTheme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  timeGreenBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  validatedStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: stitchTheme.colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchTheme.radius.md,
  },
  validatedStripText: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    fontWeight: '600',
  },
  validatedMiniPill: {
    backgroundColor: stitchTheme.colors.primaryLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: stitchTheme.radius.pill,
  },
  validatedMiniPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  cancelledStrip: {
    backgroundColor: stitchTheme.colors.dangerLight,
    padding: 8,
    borderRadius: stitchTheme.radius.sm,
  },
  cancelledStripText: {
    fontSize: 11,
    color: stitchTheme.colors.danger,
    fontWeight: '700',
  },
  pointerGreenBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingVertical: 10,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  pointerGreenBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  manualAddStitchCard: {
    backgroundColor: stitchTheme.colors.surface,
    borderRadius: stitchTheme.radius.xl,
    padding: 16,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.accentLight,
  },
  manualAddTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  manualAddSub: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    marginTop: 2,
  },
  orangeManualBtn: {
    marginTop: 12,
    backgroundColor: stitchTheme.colors.accent,
    paddingVertical: 12,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  orangeManualBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  bookingCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: stitchTheme.colors.textSecondary,
    marginTop: 4,
    lineHeight: 17,
  },
  cuisineActivePill: {
    backgroundColor: stitchTheme.colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: stitchTheme.radius.pill,
  },
  cuisineActivePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  totalOrderedGreenBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: stitchTheme.colors.primarySoft,
    padding: 14,
    borderRadius: stitchTheme.radius.lg,
    marginBottom: 12,
  },
  totalOrderedLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  totalOrderedBig: {
    fontSize: 26,
    fontWeight: '900',
    color: stitchTheme.colors.primary,
  },
  logoSquareSmall: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: stitchTheme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownRow: {
    flexDirection: 'row',
    gap: 8,
  },
  breakdownCol: {
    flex: 1,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    padding: 10,
    borderRadius: stitchTheme.radius.md,
  },
  breakdownTitle: {
    fontSize: 11,
    color: stitchTheme.colors.textMuted,
    fontWeight: '600',
  },
  breakdownNum: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  ingredientsTechBox: {
    marginTop: 14,
    padding: 12,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderRadius: stitchTheme.radius.lg,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  transferShoppingBtn: {
    marginTop: 10,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    paddingVertical: 10,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  transferShoppingBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  shoppingItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
    marginTop: 6,
  },
  scaledQtyHighlight: {
    fontSize: 15,
    fontWeight: '900',
    color: stitchTheme.colors.primary,
  },
  cancelBtn: {
    backgroundColor: stitchTheme.colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: stitchTheme.radius.sm,
  },
  cancelBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  adminUserItem: {
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
    marginTop: 6,
  },
  emptyShoppingBox: {
    marginTop: 10,
    padding: 12,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  emptyShoppingText: {
    fontSize: 12,
    color: stitchTheme.colors.textMuted,
    lineHeight: 17,
  },
  shoppingEditBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 8,
  },
  shoppingEditActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  cancelSmallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: stitchTheme.radius.sm,
    backgroundColor: stitchTheme.colors.surface,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  cancelSmallBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  shoppingRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginLeft: 8,
  },
  iconActionBtn: {
    width: 30,
    height: 30,
    borderRadius: stitchTheme.radius.sm,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDeleteBtn: {
    backgroundColor: stitchTheme.colors.dangerLight,
    borderColor: '#FECACA',
  },
  iconActionBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  adminSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderRadius: stitchTheme.radius.md,
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
  },
  clearSearchBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: stitchTheme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearSearchBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.textSecondary,
  },
  closureOptionCard: {
    padding: 11,
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.border,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    gap: 3,
  },
  closureOptionPicnicActive: {
    borderColor: stitchTheme.colors.accent,
    backgroundColor: stitchTheme.colors.accentSoft,
  },
  closureOptionFullActive: {
    borderColor: stitchTheme.colors.danger,
    backgroundColor: stitchTheme.colors.dangerLight,
  },
  closureOptionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  closureOptionSub: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    lineHeight: 16,
  },
  emailPreviewBox: {
    marginTop: 10,
    padding: 11,
    borderRadius: stitchTheme.radius.md,
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    gap: 4,
  },
  emailPreviewHeader: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.textPrimary,
  },
  emailPreviewRecipients: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchTheme.colors.primaryDark,
  },
  emailPreviewBody: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    fontStyle: 'italic',
    lineHeight: 16,
  },
  dangerMainBtn: {
    backgroundColor: stitchTheme.colors.danger,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerMainBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  reopenMainBtn: {
    backgroundColor: stitchTheme.colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reopenMainBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  pendingPayPill: {
    backgroundColor: stitchTheme.colors.accentLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: stitchTheme.radius.pill,
  },
  pendingPayPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: stitchTheme.colors.accentDark,
  },
  dinerPayMethodTag: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchTheme.colors.primaryDark,
  },
  settlePendingRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  settleBtn: {
    flex: 1,
    backgroundColor: stitchTheme.colors.primarySoft,
    borderWidth: 1,
    borderColor: stitchTheme.colors.primary,
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: stitchTheme.radius.md,
    alignItems: 'center',
  },
  settleBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.primaryDark,
  },
  manualSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.accentDark,
    marginTop: 10,
    marginBottom: 4,
  },
  selectedManualUserBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: stitchTheme.colors.primary,
    borderRadius: stitchTheme.radius.md,
    padding: 10,
  },
  changeUserMiniBtn: {
    backgroundColor: stitchTheme.colors.surfaceMuted,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: stitchTheme.radius.sm,
  },
  changeUserMiniBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchTheme.colors.textSecondary,
  },
  manualUserPickerList: {
    backgroundColor: '#FFFFFF',
    borderRadius: stitchTheme.radius.md,
    borderWidth: 1,
    borderColor: stitchTheme.colors.border,
    padding: 6,
    gap: 4,
  },
  manualUserOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: stitchTheme.colors.surfaceMuted,
  },
  manualUserOptionName: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchTheme.colors.textPrimary,
  },
  manualUserOptionMeta: {
    fontSize: 11,
    color: stitchTheme.colors.textSecondary,
    marginTop: 1,
  },
  manualUserPickArrow: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchTheme.colors.primary,
    marginLeft: 8,
  },
  manualFreeNotice: {
    backgroundColor: stitchTheme.colors.successLight,
    borderRadius: stitchTheme.radius.md,
    padding: 10,
  },
  manualFreeNoticeText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchTheme.colors.primaryDark,
  },
  filterChipPendingActive: {
    backgroundColor: stitchTheme.colors.accentDark,
    borderColor: stitchTheme.colors.accentDark,
  },
  pendingSummaryBanner: {
    backgroundColor: stitchTheme.colors.accentSoft,
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: stitchTheme.radius.md,
    padding: 10,
    marginTop: 8,
    marginBottom: 4,
  },
  pendingSummaryText: {
    fontSize: 12,
    fontWeight: '800',
    color: stitchTheme.colors.accentDark,
  },
  comptablePaymentRow: {
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: stitchTheme.colors.surfaceMuted,
  },
  comptablePaymentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
});
