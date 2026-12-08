import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  AppSettings,
  CartItem,
  CliInvoice,
  CliMember,
  ClosureReason,
  ClosureType,
  ManualPaymentMode,
  MealCredit,
  MenuCompositionType,
  MenuDay,
  PaymentRecord,
  RecipeIngredient,
  Reservation,
  ScaledShoppingItem,
  ServiceClosure,
  ServiceSlot,
  StaffRole,
  UserCategory,
  UserProfile,
  WalletTransaction,
} from '../types/database';
import {
  CLOSURE_REASON_LABELS_FR,
  CLOSURE_TYPE_LABELS_FR,
  USER_CATEGORY_PRICES_CHF,
  isCafeteriaOpenDay,
  isRegistrationOpenNow,
} from '../utils/cafeteriaRules';
import {
  WeekDayMeta,
  formatDateDmy,
  generateUuid,
  getInitialOpenDate,
  getWeekOpenDates,
  isOpenCafeteriaDayIso,
} from '../utils/dateUtils';

interface RegisterUserInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  confirmPassword: string;
  initialCategory: 'adult' | 'student';
  classNumber?: string;
}

interface CancelServiceInput {
  mealDates: string[];
  reason: ClosureReason;
  closureType: ClosureType;
  customMessageFr?: string;
  sendEmailToRegistered: boolean;
}

interface CafeteriaContextValue {
  settings: AppSettings;
  currentUser: UserProfile | null;
  users: UserProfile[];
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  availableDates: WeekDayMeta[];
  menus: MenuDay[];
  ingredients: RecipeIngredient[];
  cliMembers: CliMember[];
  reservations: Reservation[];
  payments: PaymentRecord[];
  cliInvoices: CliInvoice[];
  closures: ServiceClosure[];
  mealCredits: MealCredit[];
  cartItems: CartItem[];
  walletTransactions: WalletTransaction[];
  // Authentification & Profil (avec mot de passe Supabase Auth)
  loginWithPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; messageFr: string }>;
  registerNewUser: (
    input: RegisterUserInput
  ) => Promise<{ ok: boolean; messageFr: string }>;
  resetPasswordForEmail: (
    email: string
  ) => Promise<{ ok: boolean; messageFr: string }>;
  switchDemoUser: (userId: string) => void;
  logout: () => void;
  // Réservation, Panier & Solde (recharges par multiples du tarif repas)
  getDailyConfirmedCount: (mealDate: string) => number;
  getRemainingDailyPlaces: (mealDate: string) => number;
  getClosureForDate: (mealDate: string) => ServiceClosure | undefined;
  getAvailableCreditsForUser: (userId: string) => MealCredit[];
  addToCart: (mealDate: string, service: ServiceSlot) => { ok: boolean; messageFr: string };
  removeFromCart: (mealDate: string) => void;
  clearCart: () => void;
  topUpWallet: (mealsCount: number) => { ok: boolean; messageFr: string };
  checkoutCart: (
    paymentMode: 'twint' | 'wallet'
  ) => { ok: boolean; messageFr: string; reservations?: Reservation[] };
  bookWithWallet: (
    mealDate: string,
    service: ServiceSlot
  ) => { ok: boolean; messageFr: string; reservation?: Reservation };
  bookAndPayWithTwint: (
    mealDate: string,
    service: ServiceSlot
  ) => { ok: boolean; messageFr: string; reservation?: Reservation };
  // Surveillant (Vigilante)
  confirmAttendanceByQr: (qrToken: string) => { ok: boolean; messageFr: string };
  toggleCliAttendanceManual: (reservationId: string) => void;
  toggleCliGroupAttendance: (mealDate: string) => { ok: boolean; messageFr: string };
  registerClientManually: (
    mealDate: string,
    service: ServiceSlot,
    guestName: string,
    category: UserCategory,
    paymentMode?: ManualPaymentMode,
    existingUserId?: string | null
  ) => { ok: boolean; messageFr: string };
  markManualPaymentPaid: (
    paymentId: string,
    settlementMethod: 'manual_cash' | 'manual_twint'
  ) => { ok: boolean; messageFr: string };
  // Cuisinier & Civiliste
  saveDailyMenu: (
    mealDate: string,
    compositionType: MenuCompositionType,
    starterFr: string,
    mainCourseFr: string,
    dessertFr: string,
    baseServings: number
  ) => { ok: boolean; messageFr: string; menuId?: string };
  addRecipeIngredient: (
    mealDate: string,
    ingredientNameFr: string,
    quantityForBase: number,
    unit: string,
    categoryFr: string,
    overrideMenuId?: string
  ) => { ok: boolean; messageFr: string };
  updateRecipeIngredient: (
    ingredientId: string,
    ingredientNameFr: string,
    quantityForBase: number,
    unit: string,
    categoryFr?: string
  ) => { ok: boolean; messageFr: string };
  deleteRecipeIngredient: (ingredientId: string) => { ok: boolean; messageFr: string };
  toggleShoppingItemChecked: (ingredientId: string) => void;
  getScaledShoppingListForDate: (mealDate: string) => ScaledShoppingItem[];
  // Comptable & Administrateur
  toggleCliReservationCancelled: (reservationId: string) => { ok: boolean; messageFr: string };
  toggleCliGroupCancelled: (mealDate: string) => { ok: boolean; messageFr: string };
  updateCliSettings: (
    defaultService: ServiceSlot,
    adultPriceChf: number,
    studentPriceChf: number
  ) => void;
  generateCliInvoiceForPeriod: (
    periodStart: string,
    periodEnd: string,
    notesFr?: string
  ) => { ok: boolean; messageFr: string; invoice?: CliInvoice };
  updateStudentSubsidy: (
    studentUserId: string,
    newCategory: 'student' | 'student_partial_subsidy' | 'student_full_subsidy'
  ) => { ok: boolean; messageFr: string };
  toggleAdultStaffRole: (adultUserId: string, role: StaffRole) => { ok: boolean; messageFr: string };
  cancelServiceForDates: (
    input: CancelServiceInput
  ) => Promise<{
    ok: boolean;
    messageFr: string;
    cancelledDatesCount: number;
    notifiedEmails: string[];
  }>;
  reopenServiceForDate: (mealDate: string) => { ok: boolean; messageFr: string };
  updateBrandingNames: (appName: string, cafeteriaName: string) => void;
}

const INITIAL_OPEN_DATE = getInitialOpenDate();
const INITIAL_WEEK_DATES = getWeekOpenDates(INITIAL_OPEN_DATE);

const INITIAL_USERS: UserProfile[] = [
  {
    id: 'user-admin-multi',
    first_name: 'Sophie',
    last_name: 'Rochat',
    email: 'sophie.rochat@voirets.ch',
    category: 'adult',
    class_number: null,
    staff_roles: ['administrateur', 'surveillant', 'cuisinier', 'civiliste', 'comptable'],
    wallet_balance_chf: 0,
    created_at: '2026-11-01T08:00:00Z',
  },
  {
    id: 'user-student-regular',
    first_name: 'Lucas',
    last_name: 'Favre',
    email: 'lucas.favre@edu.ge.ch',
    category: 'student',
    class_number: '9VG-2',
    staff_roles: [],
    wallet_balance_chf: 0,
    created_at: '2026-11-02T09:00:00Z',
  },
  {
    id: 'user-student-partial',
    first_name: 'Emma',
    last_name: 'Berset',
    email: 'emma.berset@edu.ge.ch',
    category: 'student_partial_subsidy',
    class_number: '10LS-1',
    staff_roles: [],
    wallet_balance_chf: 0,
    created_at: '2026-11-03T09:00:00Z',
  },
  {
    id: 'user-student-full',
    first_name: 'Noah',
    last_name: 'Keller',
    email: 'noah.keller@edu.ge.ch',
    category: 'student_full_subsidy',
    class_number: '11CT-3',
    staff_roles: [],
    wallet_balance_chf: 0,
    created_at: '2026-11-04T09:00:00Z',
  },
];

// Composition permanente du groupe CLI : 2 adultes (10.00 CHF) + 4 élèves (8.00 CHF)
const INITIAL_CLI_MEMBERS: CliMember[] = [
  {
    id: 'cli-member-1',
    seat_number: 1,
    display_name: 'CLI — Adulte 1',
    member_category: 'adult',
    default_service: '12h00',
    meal_price_chf: 10.0,
    is_active: true,
  },
  {
    id: 'cli-member-2',
    seat_number: 2,
    display_name: 'CLI — Adulte 2',
    member_category: 'adult',
    default_service: '12h00',
    meal_price_chf: 10.0,
    is_active: true,
  },
  ...[1, 2, 3, 4].map((studentIdx) => ({
    id: `cli-member-${studentIdx + 2}`,
    seat_number: studentIdx + 2,
    display_name: `CLI — Élève ${studentIdx}`,
    member_category: 'student' as const,
    default_service: '12h00' as ServiceSlot,
    meal_price_chf: 8.0,
    is_active: true,
  })),
];

const INITIAL_MON = INITIAL_WEEK_DATES[0].date;
const INITIAL_TUE = INITIAL_WEEK_DATES[1].date;
const INITIAL_THU = INITIAL_WEEK_DATES[2].date;
const INITIAL_FRI = INITIAL_WEEK_DATES[3].date;
const INITIAL_MON_MENU_ID = '11111111-1111-4111-8111-111111111101';

const INITIAL_MENUS: MenuDay[] = [
  {
    id: INITIAL_MON_MENU_ID,
    meal_date: INITIAL_MON,
    composition_type: 'starter_main',
    starter_fr: 'Salade mêlée de saison aux graines de courge',
    main_course_fr: 'Émincé de volaille à la zurichoise et röstis dorés',
    dessert_fr: null,
    notes_fr: 'Option sans porc disponible.',
    recipe_base_servings: 20,
  },
  {
    id: '11111111-1111-4111-8111-111111111102',
    meal_date: INITIAL_TUE,
    composition_type: 'main_dessert',
    starter_fr: null,
    main_course_fr: 'Lasagnes maison au bœuf et légumes du marché',
    dessert_fr: 'Dessert du jour',
    notes_fr: 'Option végétarienne disponible sur demande.',
    recipe_base_servings: 20,
  },
  {
    id: '11111111-1111-4111-8111-111111111103',
    meal_date: INITIAL_THU,
    composition_type: 'starter_main',
    starter_fr: 'Velouté de courge butternut aux croûtons',
    main_course_fr: 'Filet de colin au citron, riz parfumé et brocolis',
    dessert_fr: null,
    notes_fr: null,
    recipe_base_servings: 20,
  },
  {
    id: '11111111-1111-4111-8111-111111111104',
    meal_date: INITIAL_FRI,
    composition_type: 'main_dessert',
    starter_fr: null,
    main_course_fr: 'Penne all’arrabbiata et copeaux de gruyère AOP',
    dessert_fr: 'Dessert du jour',
    notes_fr: 'Menu végétarien.',
    recipe_base_servings: 20,
  },
];

const INITIAL_INGREDIENTS: RecipeIngredient[] = [
  {
    id: '22222222-2222-4222-8222-222222222201',
    menu_id: INITIAL_MON_MENU_ID,
    ingredient_name_fr: 'Émincé de poulet',
    quantity_for_base: 3.5,
    unit: 'kg',
    category_fr: 'Viande & Poisson',
    is_checked: false,
  },
  {
    id: '22222222-2222-4222-8222-222222222202',
    menu_id: INITIAL_MON_MENU_ID,
    ingredient_name_fr: 'Pommes de terre pour röstis',
    quantity_for_base: 5.0,
    unit: 'kg',
    category_fr: 'Fruits & Légumes',
    is_checked: true,
  },
  {
    id: '22222222-2222-4222-8222-222222222203',
    menu_id: INITIAL_MON_MENU_ID,
    ingredient_name_fr: 'Crème entière (sauce)',
    quantity_for_base: 1.5,
    unit: 'L',
    category_fr: 'Produits laitiers',
    is_checked: false,
  },
  {
    id: '22222222-2222-4222-8222-222222222204',
    menu_id: INITIAL_MON_MENU_ID,
    ingredient_name_fr: 'Salade verte et crudités',
    quantity_for_base: 1.2,
    unit: 'kg',
    category_fr: 'Fruits & Légumes',
    is_checked: true,
  },
];

function createCliReservationsForDates(
  dates: string[],
  members: CliMember[],
  existing: Reservation[]
): Reservation[] {
  const existingKeys = new Set(
    existing
      .filter((r) => r.is_cli && r.cli_member_id)
      .map((r) => `${r.meal_date}::${r.cli_member_id}`)
  );
  const additions: Reservation[] = [];
  const nowIso = new Date().toISOString();

  for (const mealDate of dates) {
    if (!isOpenCafeteriaDayIso(mealDate)) continue;
    for (const cli of members) {
      if (!cli.is_active) continue;
      const key = `${mealDate}::${cli.id}`;
      if (existingKeys.has(key)) continue;
      additions.push({
        id: `res-cli-${mealDate}-${cli.seat_number}`,
        meal_date: mealDate,
        service: cli.default_service,
        user_id: null,
        cli_member_id: cli.id,
        manual_guest_name: null,
        manual_guest_category: null,
        is_cli: true,
        price_chf: cli.meal_price_chf,
        status: 'confirmed',
        qr_code_token: null, // La CLI n'a pas de code QR (validation manuelle par les surveillants)
        attended: false,
        attended_at: null,
        checked_in_by: null,
        created_at: nowIso,
      });
      existingKeys.add(key);
    }
  }
  return additions;
}

function buildInitialReservations(): Reservation[] {
  const list: Reservation[] = [];
  // Générer automatiquement les 6 personnes de la CLI sur chaque jour d'ouverture de la semaine courante
  for (const d of INITIAL_WEEK_DATES) {
    for (const cli of INITIAL_CLI_MEMBERS) {
      list.push({
        id: `res-cli-${d.date}-${cli.seat_number}`,
        meal_date: d.date,
        service: cli.default_service,
        user_id: null,
        cli_member_id: cli.id,
        manual_guest_name: null,
        manual_guest_category: null,
        is_cli: true,
        price_chf: cli.meal_price_chf,
        status: 'confirmed',
        qr_code_token: null, // La CLI n'a pas de code QR (validation en groupe par les surveillants)
        attended: d.date === INITIAL_MON,
        attended_at: d.date === INITIAL_MON ? `${INITIAL_MON}T12:08:00Z` : null,
        checked_in_by: d.date === INITIAL_MON ? 'user-admin-multi' : null,
        created_at: '2026-11-15T10:00:00Z',
      });
    }
  }

  // Exemples d'inscriptions avec code QR personnel
  const monCompact = INITIAL_MON.replace(/-/g, '');
  list.push({
    id: 'res-demo-lucas',
    meal_date: INITIAL_MON,
    service: '12h00',
    user_id: 'user-student-regular',
    cli_member_id: null,
    manual_guest_name: null,
    manual_guest_category: null,
    is_cli: false,
    price_chf: 8.0,
    status: 'confirmed',
    qr_code_token: `AMV-QR-${monCompact}-LUCAS-12H00`,
    attended: false,
    attended_at: null,
    checked_in_by: null,
    created_at: '2026-11-16T14:20:00Z',
  });

  list.push({
    id: 'res-demo-emma',
    meal_date: INITIAL_MON,
    service: '12h50',
    user_id: 'user-student-partial',
    cli_member_id: null,
    manual_guest_name: null,
    manual_guest_category: null,
    is_cli: false,
    price_chf: 4.0,
    status: 'confirmed',
    qr_code_token: `AMV-QR-${monCompact}-EMMA-12H50`,
    attended: true,
    attended_at: `${INITIAL_MON}T12:52:00Z`,
    checked_in_by: 'user-admin-multi',
    created_at: '2026-11-16T15:10:00Z',
  });

  return list;
}

const INITIAL_PAYMENTS: PaymentRecord[] = [
  {
    id: 'pay-demo-lucas',
    reservation_id: 'res-demo-lucas',
    user_id: 'user-student-regular',
    amount_chf: 8.0,
    currency: 'CHF',
    payment_method: 'twint_payrexx',
    status: 'paid',
    payrexx_gateway_id: 'PRX-GW-89412',
    payrexx_reference_id: 'AMV-res-demo-lucas',
    payrexx_transaction_id: 'TWINT-CH-994120',
    payrexx_payment_link: 'https://voirets.payrexx.com/fr/?payment=PRX-GW-89412',
    confirmation_email_sent_at: '2026-11-16T14:20:05Z',
    paid_at: '2026-11-16T14:20:03Z',
    created_at: '2026-11-16T14:20:00Z',
  },
  {
    id: 'pay-demo-emma',
    reservation_id: 'res-demo-emma',
    user_id: 'user-student-partial',
    amount_chf: 4.0,
    currency: 'CHF',
    payment_method: 'twint_payrexx',
    status: 'paid',
    payrexx_gateway_id: 'PRX-GW-89419',
    payrexx_reference_id: 'AMV-res-demo-emma',
    payrexx_transaction_id: 'TWINT-CH-994188',
    payrexx_payment_link: 'https://voirets.payrexx.com/fr/?payment=PRX-GW-89419',
    confirmation_email_sent_at: '2026-11-16T15:10:06Z',
    paid_at: '2026-11-16T15:10:04Z',
    created_at: '2026-11-16T15:10:00Z',
  },
];

const CafeteriaContext = createContext<CafeteriaContextValue | undefined>(undefined);

export const CafeteriaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>({
    id: 1,
    app_name: 'Accueil Midi-Voirets',
    cafeteria_name: 'Cafétéria Scolaire des Voirets',
    currency: 'CHF',
    price_adult_chf: 10.0,
    price_student_chf: 8.0,
    price_student_partial_chf: 4.0,
    price_student_full_chf: 0.0,
    cli_group_size: 6,
    cli_default_service: '12h00',
    cli_meal_price_chf: 8.0,
    cli_adult_price_chf: 10.0,
    cli_student_price_chf: 8.0,
    max_capacity: 40, // Límite de 40 personas en total por día
    capacity_scope: 'per_day',
  });

  const [users, setUsers] = useState<UserProfile[]>(INITIAL_USERS);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(INITIAL_USERS[0]);
  const [selectedDate, setSelectedDateState] = useState<string>(INITIAL_OPEN_DATE);
  const [menus, setMenus] = useState<MenuDay[]>(INITIAL_MENUS);
  const [ingredients, setIngredients] = useState<RecipeIngredient[]>(INITIAL_INGREDIENTS);
  const [cliMembers, setCliMembers] = useState<CliMember[]>(INITIAL_CLI_MEMBERS);
  const [reservations, setReservations] = useState<Reservation[]>(buildInitialReservations);
  const [payments, setPayments] = useState<PaymentRecord[]>(INITIAL_PAYMENTS);
  const [cliInvoices, setCliInvoices] = useState<CliInvoice[]>([
    {
      id: 'inv-cli-1',
      invoice_number: 'CLI-202611-001',
      period_start: '2026-11-01',
      period_end: '2026-11-24',
      total_meals_attended: 6,
      adult_meals_attended: 2,
      adult_unit_price_chf: 10.0,
      student_meals_attended: 4,
      student_unit_price_chf: 8.0,
      unit_price_chf: 8.0,
      total_amount_chf: 52.0,
      currency: 'CHF',
      status: 'issued',
      notes_fr:
        'Facturation du groupe CLI : 2 repas adulte (10.00 CHF) + 4 repas élève (8.00 CHF) = 52.00 CHF.',
      created_at: '2026-11-23T15:00:00Z',
    },
  ]);
  const [closures, setClosures] = useState<ServiceClosure[]>([]);
  const [mealCredits, setMealCredits] = useState<MealCredit[]>([]);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);

  const availableDates = useMemo(() => getWeekOpenDates(selectedDate), [selectedDate]);

  const getClosureForDate = (mealDate: string): ServiceClosure | undefined =>
    closures.find((c) => c.meal_date === mealDate);

  const getAvailableCreditsForUser = (userId: string): MealCredit[] =>
    mealCredits
      .filter((mc) => mc.user_id === userId && mc.status === 'available')
      .sort((a, b) => a.source_meal_date.localeCompare(b.source_meal_date));

  // S'assurer que les 6 inscriptions permanentes CLI existent pour les jours ouverts NON annulés de la semaine affichée
  useEffect(() => {
    const closedSet = new Set(closures.map((c) => c.meal_date));
    const weekDateStrings = availableDates
      .map((d) => d.date)
      .filter((dt) => !closedSet.has(dt));
    setReservations((prev) => {
      const additions = createCliReservationsForDates(weekDateStrings, cliMembers, prev);
      return additions.length > 0 ? [...prev, ...additions] : prev;
    });
  }, [availableDates, cliMembers, closures]);

  const setSelectedDate = (dateIso: string) => {
    setSelectedDateState(dateIso);
  };

  // Synchronisation initiale avec la base de données Supabase (ypbqpjcskybkzzhhehme)
  useEffect(() => {
    async function fetchSupabaseData() {
      try {
        const { data: dbSettings } = await supabase
          .from('app_settings')
          .select('*')
          .eq('id', 1)
          .single();
        if (dbSettings) {
          setSettings((prev) => ({
            ...prev,
            ...dbSettings,
            price_adult_chf: Number(dbSettings.price_adult_chf),
            price_student_chf: Number(dbSettings.price_student_chf),
            price_student_partial_chf: Number(dbSettings.price_student_partial_chf),
            price_student_full_chf: Number(dbSettings.price_student_full_chf),
            cli_meal_price_chf: Number(dbSettings.cli_meal_price_chf),
            cli_adult_price_chf: Number(
              dbSettings.cli_adult_price_chf ?? prev.cli_adult_price_chf
            ),
            cli_student_price_chf: Number(
              dbSettings.cli_student_price_chf ?? prev.cli_student_price_chf
            ),
          }));
        }

        const { data: dbMenus } = await supabase
          .from('menus')
          .select('*')
          .order('meal_date', { ascending: true });
        if (dbMenus && dbMenus.length > 0) {
          setMenus((prev) => {
            const byDate = new Map<string, MenuDay>();
            for (const m of prev) byDate.set(m.meal_date, m);
            for (const m of dbMenus as MenuDay[]) byDate.set(m.meal_date, m);
            return Array.from(byDate.values()).sort((a, b) =>
              a.meal_date.localeCompare(b.meal_date)
            );
          });
        }

        const { data: dbIngredients } = await supabase
          .from('recipe_ingredients')
          .select('*');
        if (dbIngredients && dbIngredients.length > 0) {
          const normalized = dbIngredients.map((ing) => ({
            ...ing,
            quantity_for_base: Number(ing.quantity_for_base),
          })) as RecipeIngredient[];
          setIngredients((prev) => {
            const byId = new Map<string, RecipeIngredient>();
            for (const item of prev) byId.set(item.id, item);
            for (const item of normalized) byId.set(item.id, item);
            return Array.from(byId.values());
          });
        }

        const { data: dbClosures } = await supabase
          .from('service_closures')
          .select('*')
          .order('meal_date', { ascending: true });
        if (dbClosures && dbClosures.length > 0) {
          setClosures(dbClosures as ServiceClosure[]);
        }

        const { data: dbCredits } = await supabase
          .from('meal_credits')
          .select('*')
          .order('created_at', { ascending: true });
        if (dbCredits && dbCredits.length > 0) {
          setMealCredits(
            dbCredits.map((mc) => ({
              ...mc,
              amount_chf: Number(mc.amount_chf),
            })) as MealCredit[]
          );
        }

        const { data: dbWalletTxs } = await supabase
          .from('wallet_transactions')
          .select('*')
          .order('created_at', { ascending: false });
        if (dbWalletTxs && dbWalletTxs.length > 0) {
          setWalletTransactions(
            dbWalletTxs.map((tx) => ({
              ...tx,
              amount_chf: Number(tx.amount_chf),
              meals_count: Number(tx.meals_count),
            })) as WalletTransaction[]
          );
        }
      } catch {
        // Fallback sur les données locales si hors-ligne
      }
    }
    fetchSupabaseData();
  }, []);

  // Nombre total d'inscrits confirmés pour la journée (inclut les 6 places CLI actives)
  const getDailyConfirmedCount = (mealDate: string): number => {
    return reservations.filter(
      (r) => r.meal_date === mealDate && r.status === 'confirmed'
    ).length;
  };

  // Places restantes sur la limite totale de 40 personnes par jour
  const getRemainingDailyPlaces = (mealDate: string): number => {
    const confirmed = getDailyConfirmedCount(mealDate);
    return Math.max(0, settings.max_capacity - confirmed);
  };

  const loginWithPassword = async (
    emailInput: string,
    passwordInput: string
  ): Promise<{ ok: boolean; messageFr: string }> => {
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput;

    if (!email || !password) {
      return {
        ok: false,
        messageFr: 'Veuillez saisir votre adresse e-mail et votre mot de passe.',
      };
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (!error && data?.user) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', data.user.id)
          .single();

        if (profileData) {
          const loggedProfile: UserProfile = {
            id: profileData.id,
            first_name: profileData.first_name,
            last_name: profileData.last_name,
            email: profileData.email,
            category: profileData.category,
            class_number: profileData.class_number,
            staff_roles: profileData.staff_roles ?? [],
            wallet_balance_chf: Number(profileData.wallet_balance_chf ?? 0),
            created_at: profileData.created_at,
          };
          setCurrentUser(loggedProfile);
          setCartItems([]);
          setUsers((prev) =>
            prev.some((u) => u.id === loggedProfile.id)
              ? prev.map((u) => (u.id === loggedProfile.id ? loggedProfile : u))
              : [loggedProfile, ...prev]
          );
          return {
            ok: true,
            messageFr: `Connexion réussie. Bonjour ${loggedProfile.first_name} ${loggedProfile.last_name} !`,
          };
        }
      }

      if (error) {
        return {
          ok: false,
          messageFr: 'Adresse e-mail ou mot de passe incorrect.',
        };
      }
    } catch {
      // Fallback hors-ligne si nécessaire
    }

    return {
      ok: false,
      messageFr: 'Impossible de se connecter avec ces identifiants.',
    };
  };

  const registerNewUser = async (
    input: RegisterUserInput
  ): Promise<{ ok: boolean; messageFr: string }> => {
    const firstName = input.firstName.trim();
    const lastName = input.lastName.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password;
    const confirmPassword = input.confirmPassword;
    const classNumber = input.classNumber?.trim() || null;

    if (!firstName || !lastName || !email || !password) {
      return {
        ok: false,
        messageFr:
          'Veuillez renseigner votre prénom, votre nom, votre adresse e-mail et un mot de passe.',
      };
    }

    if (password.length < 6) {
      return {
        ok: false,
        messageFr: 'Le mot de passe doit contenir au moins 6 caractères.',
      };
    }

    if (password !== confirmPassword) {
      return {
        ok: false,
        messageFr: 'Les deux mots de passe ne correspondent pas.',
      };
    }

    if (input.initialCategory === 'student' && !classNumber) {
      return {
        ok: false,
        messageFr: 'Le numéro de classe est obligatoire pour créer un compte élève.',
      };
    }

    // Création du compte dans Supabase Auth (auth.users + trigger vers public.profiles)
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: firstName,
            last_name: lastName,
            category: input.initialCategory,
            class_number: input.initialCategory === 'student' ? classNumber : null,
          },
        },
      });

      if (error) {
        return {
          ok: false,
          messageFr: `Erreur lors de la création du compte : ${error.message}`,
        };
      }

      const newUser: UserProfile = {
        id: data?.user?.id ?? `user-${Date.now()}`,
        first_name: firstName,
        last_name: lastName,
        email,
        category: input.initialCategory,
        class_number: input.initialCategory === 'student' ? classNumber : null,
        staff_roles: [],
        wallet_balance_chf: 0,
        created_at: new Date().toISOString(),
      };

      setUsers((prev) => [...prev, newUser]);
      setCurrentUser(newUser);
      setCartItems([]);
      return {
        ok: true,
        messageFr: `Bienvenue ${firstName} ${lastName} ! Votre compte (${
          input.initialCategory === 'adult' ? 'Adulte' : `Élève — Classe ${classNumber}`
        }) et votre mot de passe ont bien été enregistrés.`,
      };
    } catch {
      return {
        ok: false,
        messageFr: 'Erreur réseau lors de la création du compte.',
      };
    }
  };

  const resetPasswordForEmail = async (
    emailInput: string
  ): Promise<{ ok: boolean; messageFr: string }> => {
    const email = emailInput.trim().toLowerCase();
    if (!email) {
      return {
        ok: false,
        messageFr:
          'Veuillez saisir votre adresse e-mail pour recevoir le lien de réinitialisation.',
      };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      if (error) {
        return { ok: false, messageFr: error.message };
      }
      return {
        ok: true,
        messageFr: `Un e-mail de réinitialisation du mot de passe a été envoyé à ${email}.`,
      };
    } catch {
      return {
        ok: false,
        messageFr: 'Impossible d’envoyer l’e-mail de réinitialisation.',
      };
    }
  };

  const switchDemoUser = (userId: string) => {
    const found = users.find((u) => u.id === userId);
    if (found) {
      setCurrentUser(found);
      setCartItems([]);
    }
  };

  const logout = () => {
    supabase.auth.signOut().catch(() => {});
    setCurrentUser(null);
    setCartItems([]);
  };

  const validateSingleMealItem = (
    mealDate: string
  ): { ok: true } | { ok: false; messageFr: string } => {
    if (!currentUser) {
      return { ok: false, messageFr: 'Veuillez vous connecter pour réserver un repas.' };
    }

    if (!isCafeteriaOpenDay(mealDate)) {
      return {
        ok: false,
        messageFr:
          'La cafétéria est ouverte uniquement le lundi, mardi, jeudi et vendredi.',
      };
    }

    const closure = getClosureForDate(mealDate);
    if (closure) {
      return {
        ok: false,
        messageFr: `Service annulé le ${formatDateDmy(mealDate)} : ${
          CLOSURE_TYPE_LABELS_FR[closure.closure_type].bannerTitle
        }.`,
      };
    }

    if (!isRegistrationOpenNow(mealDate)) {
      return {
        ok: false,
        messageFr: `Les inscriptions pour le ${formatDateDmy(
          mealDate
        )} sont clôturées (vendredi 18h00 pour lundi/mardi ; mercredi 18h00 pour jeudi/vendredi).`,
      };
    }

    const existing = reservations.find(
      (r) =>
        r.meal_date === mealDate &&
        r.user_id === currentUser.id &&
        r.status === 'confirmed'
    );
    if (existing) {
      return {
        ok: false,
        messageFr: `Vous êtes déjà inscrit(e) le ${formatDateDmy(
          mealDate
        )} au service de ${existing.service}.`,
      };
    }

    const remaining = getRemainingDailyPlaces(mealDate);
    if (remaining <= 0) {
      return {
        ok: false,
        messageFr: `Complet le ${formatDateDmy(
          mealDate
        )} : la limite maximale de 40 personnes inscrites est atteinte.`,
      };
    }

    return { ok: true };
  };

  const addToCart = (mealDate: string, service: ServiceSlot) => {
    const check = validateSingleMealItem(mealDate);
    if (!check.ok) return check;

    const alreadyInCart = cartItems.find((item) => item.meal_date === mealDate);
    setCartItems((prev) => {
      const filtered = prev.filter((item) => item.meal_date !== mealDate);
      return [...filtered, { meal_date: mealDate, service }].sort((a, b) =>
        a.meal_date.localeCompare(b.meal_date)
      );
    });

    return {
      ok: true,
      messageFr: alreadyInCart
        ? `Panier mis à jour : repas du ${formatDateDmy(mealDate)} au service de ${service}.`
        : `Repas du ${formatDateDmy(mealDate)} (${service}) ajouté au panier.`,
    };
  };

  const removeFromCart = (mealDate: string) => {
    setCartItems((prev) => prev.filter((item) => item.meal_date !== mealDate));
  };

  const clearCart = () => {
    setCartItems([]);
  };

  // Recharge de solde strictement par multiple entier du tarif repas de l'utilisateur
  const topUpWallet = (mealsCount: number) => {
    if (!currentUser) {
      return { ok: false, messageFr: 'Veuillez vous connecter pour recharger votre solde.' };
    }

    const unitPrice = USER_CATEGORY_PRICES_CHF[currentUser.category];
    if (unitPrice <= 0) {
      return {
        ok: false,
        messageFr:
          'Votre tarif repas est de 0.00 CHF (subvention totale) : aucune recharge de solde n’est nécessaire.',
      };
    }

    if (!Number.isInteger(mealsCount) || mealsCount < 1 || mealsCount > 50) {
      return {
        ok: false,
        messageFr: `Veuillez choisir un nombre entier de repas (entre 1 et 50) — la recharge doit être un multiple de ${unitPrice.toFixed(
          2
        )} CHF.`,
      };
    }

    const amountChf = Number((mealsCount * unitPrice).toFixed(2));
    const nextBalance = Number(((currentUser.wallet_balance_chf ?? 0) + amountChf).toFixed(2));
    const nowIso = new Date().toISOString();
    const twintTxId = `TWINT-TOPUP-${Math.floor(100000 + Math.random() * 900000)}`;
    const walletTxId = generateUuid();

    const newTx: WalletTransaction = {
      id: walletTxId,
      user_id: currentUser.id,
      tx_type: 'topup_twint',
      amount_chf: amountChf,
      meals_count: mealsCount,
      description_fr: `Recharge de ${mealsCount} repas × ${unitPrice.toFixed(2)} CHF via Twint`,
      payrexx_transaction_id: twintTxId,
      created_at: nowIso,
    };

    const newPayment: PaymentRecord = {
      id: `pay-topup-${Date.now()}`,
      reservation_id: walletTxId,
      user_id: currentUser.id,
      amount_chf: amountChf,
      currency: 'CHF',
      payment_method: 'wallet_topup_twint',
      status: 'paid',
      payrexx_gateway_id: `PRX-GW-${Math.floor(10000 + Math.random() * 90000)}`,
      payrexx_reference_id: `AMV-TOPUP-${walletTxId.slice(0, 8)}`,
      payrexx_transaction_id: twintTxId,
      payrexx_payment_link: 'https://voirets.payrexx.com/fr/?pm=twint',
      confirmation_email_sent_at: nowIso,
      paid_at: nowIso,
      created_at: nowIso,
    };

    setCurrentUser((prev) => (prev ? { ...prev, wallet_balance_chf: nextBalance } : null));
    setUsers((prev) =>
      prev.map((u) =>
        u.id === currentUser.id ? { ...u, wallet_balance_chf: nextBalance } : u
      )
    );
    setWalletTransactions((prev) => [newTx, ...prev]);
    setPayments((prev) => [newPayment, ...prev]);

    void (async () => {
      try {
        await supabase
          .from('profiles')
          .update({ wallet_balance_chf: nextBalance })
          .eq('id', currentUser.id);

        await supabase.from('wallet_transactions').insert({
          id: newTx.id,
          user_id: newTx.user_id,
          tx_type: newTx.tx_type,
          amount_chf: newTx.amount_chf,
          meals_count: newTx.meals_count,
          description_fr: newTx.description_fr,
          payrexx_transaction_id: newTx.payrexx_transaction_id,
        });
      } catch {
        // Fallback local si hors-ligne ou session démo
      }
    })();

    return {
      ok: true,
      messageFr: `Solde rechargé de +${amountChf.toFixed(2)} CHF (${mealsCount} repas × ${unitPrice.toFixed(
        2
      )} CHF via Twint). Nouveau solde : ${nextBalance.toFixed(2)} CHF.`,
    };
  };

  // Validation groupée (1 repas ou panier complet) par crédits, solde du compte ou 1 seul paiement Twint
  const confirmMealsBatch = (
    rawItems: CartItem[],
    paymentMode: 'twint' | 'wallet'
  ): { ok: boolean; messageFr: string; reservations?: Reservation[] } => {
    if (!currentUser) {
      return { ok: false, messageFr: 'Veuillez vous connecter pour réserver un repas.' };
    }

    const dedupMap = new Map<string, CartItem>();
    for (const item of rawItems) {
      dedupMap.set(item.meal_date, item);
    }
    const items = Array.from(dedupMap.values()).sort((a, b) =>
      a.meal_date.localeCompare(b.meal_date)
    );

    if (items.length === 0) {
      return { ok: false, messageFr: 'Votre panier est vide.' };
    }

    for (const item of items) {
      const check = validateSingleMealItem(item.meal_date);
      if (!check.ok) return check;
    }

    const unitPrice = USER_CATEGORY_PRICES_CHF[currentUser.category];
    const availableCredits = unitPrice > 0 ? getAvailableCreditsForUser(currentUser.id) : [];
    const creditsUsedCount = Math.min(availableCredits.length, items.length);
    const paidMealsCount = unitPrice > 0 ? items.length - creditsUsedCount : 0;
    const totalToPayChf = Number((paidMealsCount * unitPrice).toFixed(2));

    const currentBalance = Number((currentUser.wallet_balance_chf ?? 0).toFixed(2));
    if (totalToPayChf > 0 && paymentMode === 'wallet' && currentBalance + 0.0001 < totalToPayChf) {
      const missingChf = Number((totalToPayChf - currentBalance).toFixed(2));
      const mealsToTopUp = Math.ceil(missingChf / unitPrice);
      return {
        ok: false,
        messageFr: `Solde insuffisant (${currentBalance.toFixed(
          2
        )} CHF disponibles pour ${totalToPayChf.toFixed(
          2
        )} CHF requis). Rechargez d’au moins ${mealsToTopUp} repas (${(
          mealsToTopUp * unitPrice
        ).toFixed(2)} CHF) ou payez directement via Twint.`,
      };
    }

    const nowIso = new Date().toISOString();
    const baseTs = Date.now();
    const batchGatewayId =
      totalToPayChf > 0 && paymentMode === 'twint'
        ? `PRX-GW-${Math.floor(10000 + Math.random() * 90000)}`
        : null;
    const batchTwintTxId =
      totalToPayChf > 0 && paymentMode === 'twint'
        ? `TWINT-CH-${Math.floor(100000 + Math.random() * 900000)}`
        : null;
    const walletTxId = totalToPayChf > 0 && paymentMode === 'wallet' ? generateUuid() : null;

    const newReservations: Reservation[] = [];
    const newPayments: PaymentRecord[] = [];
    const usedCreditUpdates: Array<{
      creditId: string;
      reservationId: string;
      mealDate: string;
    }> = [];

    items.forEach((item, index) => {
      const creditForItem = index < creditsUsedCount ? availableCredits[index] : undefined;
      const itemPriceChf = creditForItem ? 0.0 : unitPrice;
      const resId = `res-${baseTs}-${index}`;
      const qrToken = `AMV-QR-${item.meal_date.replace(/-/g, '')}-${currentUser.last_name.toUpperCase()}-${
        item.service
      }-${Math.floor(1000 + Math.random() * 9000)}`;

      newReservations.push({
        id: resId,
        meal_date: item.meal_date,
        service: item.service,
        user_id: currentUser.id,
        cli_member_id: null,
        manual_guest_name: null,
        manual_guest_category: null,
        is_cli: false,
        price_chf: itemPriceChf,
        status: 'confirmed',
        qr_code_token: qrToken,
        attended: false,
        attended_at: null,
        checked_in_by: null,
        created_at: nowIso,
      });

      const method: PaymentRecord['payment_method'] = creditForItem
        ? 'meal_credit'
        : itemPriceChf === 0
        ? 'free_subsidy'
        : paymentMode === 'wallet'
        ? 'wallet_balance'
        : 'twint_payrexx';

      newPayments.push({
        id: `pay-${baseTs}-${index}`,
        reservation_id: resId,
        user_id: currentUser.id,
        amount_chf: itemPriceChf,
        currency: 'CHF',
        payment_method: method,
        status: itemPriceChf === 0 ? 'exempt' : 'paid',
        payrexx_gateway_id: method === 'twint_payrexx' ? batchGatewayId : null,
        payrexx_reference_id: `AMV-${resId}`,
        payrexx_transaction_id: creditForItem
          ? `CREDIT-${creditForItem.source_meal_date.replace(/-/g, '')}`
          : method === 'wallet_balance' && walletTxId
          ? `SOLDE-${walletTxId.slice(0, 8).toUpperCase()}`
          : method === 'twint_payrexx'
          ? batchTwintTxId
          : null,
        payrexx_payment_link:
          method === 'twint_payrexx' ? 'https://voirets.payrexx.com/fr/?pm=twint' : null,
        confirmation_email_sent_at: nowIso,
        paid_at: nowIso,
        created_at: nowIso,
      });

      if (creditForItem) {
        usedCreditUpdates.push({
          creditId: creditForItem.id,
          reservationId: resId,
          mealDate: item.meal_date,
        });
      }
    });

    setReservations((prev) => [...newReservations, ...prev]);
    setPayments((prev) => [...newPayments, ...prev]);

    const bookedDatesSet = new Set(items.map((it) => it.meal_date));
    setCartItems((prev) => prev.filter((it) => !bookedDatesSet.has(it.meal_date)));

    if (usedCreditUpdates.length > 0) {
      const creditMap = new Map(usedCreditUpdates.map((u) => [u.creditId, u]));
      setMealCredits((prev) =>
        prev.map((mc) => {
          const upd = creditMap.get(mc.id);
          return upd
            ? {
                ...mc,
                status: 'used',
                used_reservation_id: upd.reservationId,
                used_meal_date: upd.mealDate,
                used_at: nowIso,
              }
            : mc;
        })
      );

      void (async () => {
        try {
          for (const upd of usedCreditUpdates) {
            await supabase
              .from('meal_credits')
              .update({
                status: 'used',
                used_meal_date: upd.mealDate,
                used_at: nowIso,
              })
              .eq('id', upd.creditId);
          }
        } catch {
          // Fallback local
        }
      })();
    }

    let remainingWalletBalance = currentBalance;
    if (totalToPayChf > 0 && paymentMode === 'wallet' && walletTxId) {
      remainingWalletBalance = Number((currentBalance - totalToPayChf).toFixed(2));
      const datesLabel = items.map((i) => formatDateDmy(i.meal_date)).join(', ');
      const debitTx: WalletTransaction = {
        id: walletTxId,
        user_id: currentUser.id,
        tx_type: 'meal_debit',
        amount_chf: -totalToPayChf,
        meals_count: paidMealsCount,
        description_fr:
          paidMealsCount === 1
            ? `Inscription repas (${datesLabel})`
            : `Panier de ${paidMealsCount} repas (${datesLabel})`,
        payrexx_transaction_id: null,
        created_at: nowIso,
      };

      setCurrentUser((prev) =>
        prev ? { ...prev, wallet_balance_chf: remainingWalletBalance } : null
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.id === currentUser.id
            ? { ...u, wallet_balance_chf: remainingWalletBalance }
            : u
        )
      );
      setWalletTransactions((prev) => [debitTx, ...prev]);

      void (async () => {
        try {
          await supabase
            .from('profiles')
            .update({ wallet_balance_chf: remainingWalletBalance })
            .eq('id', currentUser.id);

          await supabase.from('wallet_transactions').insert({
            id: debitTx.id,
            user_id: debitTx.user_id,
            tx_type: debitTx.tx_type,
            amount_chf: debitTx.amount_chf,
            meals_count: debitTx.meals_count,
            description_fr: debitTx.description_fr,
            payrexx_transaction_id: null,
          });
        } catch {
          // Fallback local
        }
      })();
    }

    const datesSummary = items
      .map((i) => `${formatDateDmy(i.meal_date)} (${i.service})`)
      .join(', ');
    const countLabel =
      items.length === 1
        ? `Inscription confirmée pour le ${datesSummary}`
        : `${items.length} inscriptions confirmées (${datesSummary})`;

    if (totalToPayChf === 0) {
      return {
        ok: true,
        reservations: newReservations,
        messageFr:
          creditsUsedCount > 0
            ? `${countLabel} — ${creditsUsedCount} crédit(s) repas utilisé(s) (0.00 CHF). Vos codes QR personnels sont prêts dans votre profil !`
            : `${countLabel} — 0.00 CHF (Subvention totale). Vos codes QR ont été envoyés à ${currentUser.email}.`,
      };
    }

    if (paymentMode === 'wallet') {
      const creditPart =
        creditsUsedCount > 0 ? ` + ${creditsUsedCount} crédit(s) repas` : '';
      return {
        ok: true,
        reservations: newReservations,
        messageFr: `${countLabel} — débité ${totalToPayChf.toFixed(
          2
        )} CHF sur votre solde${creditPart} (solde restant : ${remainingWalletBalance.toFixed(
          2
        )} CHF). Vos codes QR sont disponibles dans votre profil !`,
      };
    }

    const creditPart =
      creditsUsedCount > 0 ? ` (${creditsUsedCount} crédit(s) repas déduit(s))` : '';
    return {
      ok: true,
      reservations: newReservations,
      messageFr: `${countLabel} — 1 seul paiement Twint de ${totalToPayChf.toFixed(
        2
      )} CHF confirmé${creditPart} (Réf. ${batchTwintTxId}). Vos codes QR ont été envoyés à ${
        currentUser.email
      }.`,
    };
  };

  const checkoutCart = (paymentMode: 'twint' | 'wallet') => {
    return confirmMealsBatch(cartItems, paymentMode);
  };

  const bookWithWallet = (mealDate: string, service: ServiceSlot) => {
    const res = confirmMealsBatch([{ meal_date: mealDate, service }], 'wallet');
    return {
      ok: res.ok,
      messageFr: res.messageFr,
      reservation: res.reservations?.[0],
    };
  };

  const bookAndPayWithTwint = (mealDate: string, service: ServiceSlot) => {
    const res = confirmMealsBatch([{ meal_date: mealDate, service }], 'twint');
    return {
      ok: res.ok,
      messageFr: res.messageFr,
      reservation: res.reservations?.[0],
    };
  };

  const confirmAttendanceByQr = (qrToken: string) => {
    const cleanToken = qrToken.trim();
    const target = reservations.find(
      (r) => r.qr_code_token?.toLowerCase() === cleanToken.toLowerCase() && r.status === 'confirmed'
    );

    if (!target) {
      return {
        ok: false,
        messageFr: `Aucun inscrit trouvé pour le code QR « ${cleanToken} ».`,
      };
    }

    const dinerUser = users.find((u) => u.id === target.user_id);
    const dinerLabel = dinerUser
      ? `${dinerUser.first_name} ${dinerUser.last_name}`
      : target.manual_guest_name || 'Client';

    setReservations((prev) =>
      prev.map((r) =>
        r.id === target.id
          ? {
              ...r,
              attended: true,
              attended_at: new Date().toISOString(),
              checked_in_by: currentUser?.id ?? null,
            }
          : r
      )
    );

    return {
      ok: true,
      messageFr: `Présence confirmée pour ${dinerLabel} (${target.meal_date} — Service ${target.service}).`,
    };
  };

  const toggleCliAttendanceManual = (reservationId: string) => {
    setReservations((prev) =>
      prev.map((r) =>
        r.id === reservationId
          ? {
              ...r,
              attended: !r.attended,
              attended_at: !r.attended ? new Date().toISOString() : null,
              checked_in_by: currentUser?.id ?? null,
            }
          : r
      )
    );
  };

  // Validation de la présence du groupe CLI en un seul clic (2 adultes + 4 élèves)
  const toggleCliGroupAttendance = (mealDate: string) => {
    const confirmedCli = reservations.filter(
      (r) => r.meal_date === mealDate && r.is_cli && r.status === 'confirmed'
    );
    if (confirmedCli.length === 0) {
      return {
        ok: false,
        messageFr: `Aucune place CLI active pour le ${formatDateDmy(mealDate)}.`,
      };
    }

    const allAttended = confirmedCli.every((r) => r.attended);
    const nextAttended = !allAttended;
    const nowIso = new Date().toISOString();

    setReservations((prev) =>
      prev.map((r) =>
        r.meal_date === mealDate && r.is_cli && r.status === 'confirmed'
          ? {
              ...r,
              attended: nextAttended,
              attended_at: nextAttended ? nowIso : null,
              checked_in_by: nextAttended ? currentUser?.id ?? null : null,
            }
          : r
      )
    );

    const adultCount = confirmedCli.filter((r) => {
      const m = cliMembers.find((cm) => cm.id === r.cli_member_id);
      return m?.member_category === 'adult';
    }).length;
    const studentCount = confirmedCli.length - adultCount;
    const totalDayChf = Number(
      (
        adultCount * settings.cli_adult_price_chf +
        studentCount * settings.cli_student_price_chf
      ).toFixed(2)
    );

    return {
      ok: true,
      messageFr: nextAttended
        ? `Présence du groupe CLI validée pour le ${formatDateDmy(
            mealDate
          )} (${adultCount} adulte${adultCount > 1 ? 's' : ''} + ${studentCount} élève${
            studentCount > 1 ? 's' : ''
          } • ${totalDayChf.toFixed(2)} CHF).`
        : `Pointage du groupe CLI annulé pour le ${formatDateDmy(mealDate)}.`,
    };
  };

  const registerClientManually = (
    mealDate: string,
    service: ServiceSlot,
    guestName: string,
    category: UserCategory,
    paymentMode: ManualPaymentMode = 'manual_cash',
    existingUserId: string | null = null
  ) => {
    const targetUser = existingUserId
      ? users.find((u) => u.id === existingUserId) ?? null
      : null;

    if (existingUserId && !targetUser) {
      return { ok: false, messageFr: 'Utilisateur sélectionné introuvable.' };
    }

    const displayName = targetUser
      ? `${targetUser.first_name} ${targetUser.last_name}`
      : guestName.trim();
    if (!displayName) {
      return {
        ok: false,
        messageFr: 'Veuillez sélectionner un utilisateur ou indiquer le nom et prénom du client.',
      };
    }

    const closure = getClosureForDate(mealDate);
    if (closure) {
      return {
        ok: false,
        messageFr: `Impossible d’inscrire : le service du ${formatDateDmy(
          mealDate
        )} a été annulé par l’administrateur.`,
      };
    }

    if (targetUser) {
      const alreadyBooked = reservations.find(
        (r) =>
          r.meal_date === mealDate &&
          r.user_id === targetUser.id &&
          r.status === 'confirmed'
      );
      if (alreadyBooked) {
        return {
          ok: false,
          messageFr: `${displayName} est déjà inscrit(e) le ${formatDateDmy(
            mealDate
          )} (service de ${alreadyBooked.service}).`,
        };
      }
    }

    if (getRemainingDailyPlaces(mealDate) <= 0) {
      return {
        ok: false,
        messageFr: 'Complet : le maximum de 40 personnes inscrites pour cette journée est atteint.',
      };
    }

    const effectiveCategory: UserCategory = targetUser ? targetUser.category : category;
    const basePriceChf = USER_CATEGORY_PRICES_CHF[effectiveCategory];
    const nowIso = new Date().toISOString();
    const ts = Date.now();
    const resId = `res-man-${ts}`;
    const qrToken = `AMV-QR-MANUEL-${ts.toString().slice(-5)}`;

    // Déterminer le règlement (gratuit subvention totale / crédit repas / solde / espèces / Twint sur place / à payer)
    let finalPriceChf = basePriceChf;
    let paymentMethod: PaymentRecord['payment_method'] = 'manual_cash';
    let paymentStatus: PaymentRecord['status'] = 'paid';
    let txRef: string | null = `ESPECES-${ts.toString().slice(-6)}`;
    let usedCredit: MealCredit | undefined;
    let walletDebitTx: WalletTransaction | null = null;
    let nextUserBalance: number | null = null;

    if (basePriceChf === 0) {
      finalPriceChf = 0;
      paymentMethod = 'free_subsidy';
      paymentStatus = 'exempt';
      txRef = null;
    } else if (paymentMode === 'wallet_or_credit') {
      if (!targetUser) {
        return {
          ok: false,
          messageFr:
            'Pour débiter un solde ou un crédit repas, sélectionnez d’abord un utilisateur enregistré.',
        };
      }
      const userCredits = getAvailableCreditsForUser(targetUser.id);
      if (userCredits.length > 0) {
        usedCredit = userCredits[0];
        finalPriceChf = 0;
        paymentMethod = 'meal_credit';
        paymentStatus = 'exempt';
        txRef = `CREDIT-${usedCredit.source_meal_date.replace(/-/g, '')}`;
      } else {
        const balance = Number((targetUser.wallet_balance_chf ?? 0).toFixed(2));
        if (balance + 0.0001 < basePriceChf) {
          return {
            ok: false,
            messageFr: `Solde insuffisant pour ${displayName} (${balance.toFixed(
              2
            )} CHF disponibles, ${basePriceChf.toFixed(
              2
            )} CHF requis) et aucun crédit repas. Choisissez Espèces, Twint sur place ou À payer plus tard.`,
          };
        }
        nextUserBalance = Number((balance - basePriceChf).toFixed(2));
        const walletTxId = generateUuid();
        walletDebitTx = {
          id: walletTxId,
          user_id: targetUser.id,
          tx_type: 'meal_debit',
          amount_chf: -basePriceChf,
          meals_count: 1,
          description_fr: `Inscription sur place le ${formatDateDmy(mealDate)} (${service})`,
          payrexx_transaction_id: null,
          created_at: nowIso,
        };
        paymentMethod = 'wallet_balance';
        paymentStatus = 'paid';
        txRef = `SOLDE-${walletTxId.slice(0, 8).toUpperCase()}`;
      }
    } else if (paymentMode === 'manual_twint') {
      paymentMethod = 'manual_twint';
      paymentStatus = 'paid';
      txRef = `TWINT-SURPLACE-${ts.toString().slice(-6)}`;
    } else if (paymentMode === 'manual_pending') {
      paymentMethod = 'manual_pending';
      paymentStatus = 'pending';
      txRef = `A-PAYER-${ts.toString().slice(-6)}`;
    } else {
      paymentMethod = 'manual_cash';
      paymentStatus = 'paid';
      txRef = `ESPECES-${ts.toString().slice(-6)}`;
    }

    const manualRes: Reservation = {
      id: resId,
      meal_date: mealDate,
      service,
      user_id: targetUser ? targetUser.id : null,
      cli_member_id: null,
      manual_guest_name: targetUser ? null : displayName,
      manual_guest_category: targetUser ? null : effectiveCategory,
      is_cli: false,
      price_chf: finalPriceChf,
      status: 'confirmed',
      qr_code_token: qrToken,
      attended: true,
      attended_at: nowIso,
      checked_in_by: currentUser?.id ?? null,
      created_at: nowIso,
    };

    const manualPayment: PaymentRecord = {
      id: `pay-man-${ts}`,
      reservation_id: resId,
      user_id: targetUser ? targetUser.id : null,
      amount_chf: finalPriceChf,
      currency: 'CHF',
      payment_method: paymentMethod,
      status: paymentStatus,
      payrexx_gateway_id: null,
      payrexx_reference_id: `AMV-${resId}`,
      payrexx_transaction_id: txRef,
      payrexx_payment_link: null,
      confirmation_email_sent_at: null,
      paid_at: paymentStatus === 'pending' ? null : nowIso,
      created_at: nowIso,
    };

    setReservations((prev) => [manualRes, ...prev]);
    setPayments((prev) => [manualPayment, ...prev]);

    if (usedCredit) {
      const creditId = usedCredit.id;
      setMealCredits((prev) =>
        prev.map((mc) =>
          mc.id === creditId
            ? {
                ...mc,
                status: 'used',
                used_reservation_id: resId,
                used_meal_date: mealDate,
                used_at: nowIso,
              }
            : mc
        )
      );
      void (async () => {
        try {
          await supabase
            .from('meal_credits')
            .update({ status: 'used', used_meal_date: mealDate, used_at: nowIso })
            .eq('id', creditId);
        } catch {
          // Fallback local
        }
      })();
    }

    if (targetUser && walletDebitTx && nextUserBalance !== null) {
      const updatedBal = nextUserBalance;
      const debitRecord = walletDebitTx;
      setUsers((prev) =>
        prev.map((u) =>
          u.id === targetUser.id ? { ...u, wallet_balance_chf: updatedBal } : u
        )
      );
      if (currentUser?.id === targetUser.id) {
        setCurrentUser((prev) =>
          prev ? { ...prev, wallet_balance_chf: updatedBal } : null
        );
      }
      setWalletTransactions((prev) => [debitRecord, ...prev]);

      void (async () => {
        try {
          await supabase
            .from('profiles')
            .update({ wallet_balance_chf: updatedBal })
            .eq('id', targetUser.id);
          await supabase.from('wallet_transactions').insert({
            id: debitRecord.id,
            user_id: debitRecord.user_id,
            tx_type: debitRecord.tx_type,
            amount_chf: debitRecord.amount_chf,
            meals_count: debitRecord.meals_count,
            description_fr: debitRecord.description_fr,
            payrexx_transaction_id: null,
          });
        } catch {
          // Fallback local
        }
      })();
    }

    const modeSummary =
      paymentMethod === 'free_subsidy'
        ? '0.00 CHF — Subvention totale'
        : paymentMethod === 'meal_credit'
        ? '0.00 CHF — Crédit repas utilisé'
        : paymentMethod === 'wallet_balance' && nextUserBalance !== null
        ? `${finalPriceChf.toFixed(2)} CHF débité du solde (reste ${nextUserBalance.toFixed(
            2
          )} CHF)`
        : paymentMethod === 'manual_twint'
        ? `${finalPriceChf.toFixed(2)} CHF encaissé via Twint sur place`
        : paymentMethod === 'manual_pending'
        ? `${finalPriceChf.toFixed(2)} CHF — À payer plus tard (suivi comptable activé)`
        : `${finalPriceChf.toFixed(2)} CHF encaissé en espèces`;

    return {
      ok: true,
      messageFr: `${displayName} inscrit(e) au service de ${service} (${modeSummary}).`,
    };
  };

  const markManualPaymentPaid = (
    paymentId: string,
    settlementMethod: 'manual_cash' | 'manual_twint'
  ) => {
    const target = payments.find((p) => p.id === paymentId);
    if (!target) {
      return { ok: false, messageFr: 'Paiement introuvable.' };
    }
    const nowIso = new Date().toISOString();
    const refPrefix = settlementMethod === 'manual_twint' ? 'TWINT-SURPLACE' : 'ESPECES';
    const newRef = `${refPrefix}-${Date.now().toString().slice(-6)}`;

    setPayments((prev) =>
      prev.map((p) =>
        p.id === paymentId
          ? {
              ...p,
              status: 'paid',
              payment_method: settlementMethod,
              payrexx_transaction_id: newRef,
              paid_at: nowIso,
            }
          : p
      )
    );

    const methodText =
      settlementMethod === 'manual_twint' ? 'Twint sur place' : 'espèces';
    return {
      ok: true,
      messageFr: `Paiement de ${target.amount_chf.toFixed(
        2
      )} CHF encaissé (${methodText} — Réf. ${newRef}).`,
    };
  };

  const saveDailyMenu = (
    mealDate: string,
    compositionType: MenuCompositionType,
    starterFr: string,
    mainCourseFr: string,
    dessertFr: string,
    baseServings: number
  ) => {
    if (!isCafeteriaOpenDay(mealDate)) {
      return {
        ok: false,
        messageFr: 'La cafétéria est ouverte uniquement le lundi, mardi, jeudi et vendredi.',
      };
    }
    if (!mainCourseFr.trim()) {
      return { ok: false, messageFr: 'Le plat principal est obligatoire.' };
    }
    if (compositionType === 'starter_main' && !starterFr.trim()) {
      return {
        ok: false,
        messageFr: 'Veuillez indiquer l’entrée pour la formule Entrée + Plat principal.',
      };
    }

    const existingMenu = menus.find((m) => m.meal_date === mealDate);
    const menuId = existingMenu ? existingMenu.id : generateUuid();
    const updatedMenu: MenuDay = {
      id: menuId,
      meal_date: mealDate,
      composition_type: compositionType,
      starter_fr: compositionType === 'starter_main' ? starterFr.trim() : null,
      main_course_fr: mainCourseFr.trim(),
      dessert_fr:
        compositionType === 'main_dessert'
          ? dessertFr.trim() || 'Dessert du jour'
          : null,
      notes_fr: existingMenu?.notes_fr ?? null,
      recipe_base_servings: Math.max(1, baseServings),
    };

    setMenus((prev) => {
      const exists = prev.some((m) => m.meal_date === mealDate);
      const next = exists
        ? prev.map((m) => (m.meal_date === mealDate ? updatedMenu : m))
        : [...prev, updatedMenu];
      return next.sort((a, b) => a.meal_date.localeCompare(b.meal_date));
    });

    // Synchronisation best-effort avec Supabase
    void (async () => {
      try {
        const { data } = await supabase
          .from('menus')
          .upsert(
            {
              id: updatedMenu.id,
              meal_date: updatedMenu.meal_date,
              composition_type: updatedMenu.composition_type,
              starter_fr: updatedMenu.starter_fr,
              main_course_fr: updatedMenu.main_course_fr,
              dessert_fr: updatedMenu.dessert_fr,
              notes_fr: updatedMenu.notes_fr,
              recipe_base_servings: updatedMenu.recipe_base_servings,
            },
            { onConflict: 'meal_date' }
          )
          .select('id')
          .single();
        if (data?.id && data.id !== updatedMenu.id) {
          const persistedId = data.id as string;
          setMenus((prev) =>
            prev.map((m) => (m.meal_date === mealDate ? { ...m, id: persistedId } : m))
          );
          setIngredients((prev) =>
            prev.map((ing) =>
              ing.menu_id === updatedMenu.id ? { ...ing, menu_id: persistedId } : ing
            )
          );
        }
      } catch {
        // Fallback local si hors-ligne ou session démo
      }
    })();

    return {
      ok: true,
      menuId,
      messageFr: `Le menu du ${mealDate} a bien été enregistré.`,
    };
  };

  const addRecipeIngredient = (
    mealDate: string,
    ingredientNameFr: string,
    quantityForBase: number,
    unit: string,
    categoryFr: string,
    overrideMenuId?: string
  ) => {
    const menu = menus.find((m) => m.meal_date === mealDate);
    const targetMenuId = overrideMenuId ?? menu?.id;
    if (!targetMenuId) {
      return { ok: false, messageFr: 'Veuillez d’abord enregistrer un menu pour ce jour.' };
    }
    if (!ingredientNameFr.trim() || Number.isNaN(quantityForBase) || quantityForBase <= 0) {
      return { ok: false, messageFr: 'Nom d’ingrédient et quantité valides requis.' };
    }

    const newIng: RecipeIngredient = {
      id: generateUuid(),
      menu_id: targetMenuId,
      ingredient_name_fr: ingredientNameFr.trim(),
      quantity_for_base: quantityForBase,
      unit: unit.trim() || 'kg',
      category_fr: categoryFr.trim() || 'Épicerie',
      is_checked: false,
    };

    setIngredients((prev) => [...prev, newIng]);

    void (async () => {
      try {
        await supabase.from('recipe_ingredients').insert({
          id: newIng.id,
          menu_id: newIng.menu_id,
          ingredient_name_fr: newIng.ingredient_name_fr,
          quantity_for_base: newIng.quantity_for_base,
          unit: newIng.unit,
          category_fr: newIng.category_fr,
          is_checked: newIng.is_checked,
        });
      } catch {
        // Fallback local
      }
    })();

    return {
      ok: true,
      messageFr: `Ingrédient « ${newIng.ingredient_name_fr} » ajouté à la liste des courses.`,
    };
  };

  const updateRecipeIngredient = (
    ingredientId: string,
    ingredientNameFr: string,
    quantityForBase: number,
    unit: string,
    categoryFr?: string
  ) => {
    const trimmedName = ingredientNameFr.trim();
    const trimmedUnit = unit.trim() || 'kg';
    if (!trimmedName || Number.isNaN(quantityForBase) || quantityForBase <= 0) {
      return { ok: false, messageFr: 'Nom d’ingrédient et quantité valides requis.' };
    }

    setIngredients((prev) =>
      prev.map((ing) =>
        ing.id === ingredientId
          ? {
              ...ing,
              ingredient_name_fr: trimmedName,
              quantity_for_base: quantityForBase,
              unit: trimmedUnit,
              category_fr: categoryFr?.trim() || ing.category_fr,
            }
          : ing
      )
    );

    void (async () => {
      try {
        await supabase
          .from('recipe_ingredients')
          .update({
            ingredient_name_fr: trimmedName,
            quantity_for_base: quantityForBase,
            unit: trimmedUnit,
            ...(categoryFr ? { category_fr: categoryFr.trim() } : {}),
          })
          .eq('id', ingredientId);
      } catch {
        // Fallback local
      }
    })();

    return { ok: true, messageFr: `Ingrédient « ${trimmedName} » mis à jour.` };
  };

  const deleteRecipeIngredient = (ingredientId: string) => {
    const target = ingredients.find((ing) => ing.id === ingredientId);
    setIngredients((prev) => prev.filter((ing) => ing.id !== ingredientId));

    void (async () => {
      try {
        await supabase.from('recipe_ingredients').delete().eq('id', ingredientId);
      } catch {
        // Fallback local
      }
    })();

    return {
      ok: true,
      messageFr: target
        ? `Ingrédient « ${target.ingredient_name_fr} » retiré de la liste des courses.`
        : 'Ingrédient retiré de la liste des courses.',
    };
  };

  const toggleShoppingItemChecked = (ingredientId: string) => {
    const current = ingredients.find((ing) => ing.id === ingredientId);
    const nextChecked = current ? !current.is_checked : true;

    setIngredients((prev) =>
      prev.map((ing) =>
        ing.id === ingredientId ? { ...ing, is_checked: nextChecked } : ing
      )
    );

    void (async () => {
      try {
        await supabase
          .from('recipe_ingredients')
          .update({ is_checked: nextChecked })
          .eq('id', ingredientId);
      } catch {
        // Fallback local
      }
    })();
  };

  const getScaledShoppingListForDate = (mealDate: string): ScaledShoppingItem[] => {
    const menu = menus.find((m) => m.meal_date === mealDate);
    if (!menu) return [];
    const registeredDiners = getDailyConfirmedCount(mealDate);
    const effectiveDiners = Math.max(registeredDiners, 1);

    return ingredients
      .filter((ing) => ing.menu_id === menu.id)
      .map((ing) => ({
        ingredient_id: ing.id,
        ingredient_name_fr: ing.ingredient_name_fr,
        category_fr: ing.category_fr,
        unit: ing.unit,
        base_servings: menu.recipe_base_servings,
        registered_diners: registeredDiners,
        quantity_for_base: ing.quantity_for_base,
        scaled_quantity: Number(
          ((ing.quantity_for_base * effectiveDiners) / menu.recipe_base_servings).toFixed(2)
        ),
        is_checked: ing.is_checked,
      }));
  };

  // Annulation ou réactivation ponctuelle d'un client de la CLI par l'administrateur ou le comptable
  const toggleCliReservationCancelled = (reservationId: string) => {
    let messageFr = '';
    setReservations((prev) =>
      prev.map((r) => {
        if (r.id !== reservationId) return r;
        const nextStatus = r.status === 'cancelled' ? 'confirmed' : 'cancelled';
        messageFr =
          nextStatus === 'cancelled'
            ? 'Inscription CLI annulée ponctuellement pour ce jour (libère 1 place sur les 40).'
            : 'Inscription CLI réactivée pour ce jour.';
        return {
          ...r,
          status: nextStatus,
          attended: nextStatus === 'cancelled' ? false : r.attended,
        };
      })
    );
    return { ok: true, messageFr };
  };

  // Annulation ou réactivation ponctuelle de tout le groupe CLI (2 adultes + 4 élèves)
  const toggleCliGroupCancelled = (mealDate: string) => {
    const dayCli = reservations.filter((r) => r.meal_date === mealDate && r.is_cli);
    if (dayCli.length === 0) {
      return { ok: false, messageFr: 'Aucune place CLI trouvée pour cette date.' };
    }
    const anyConfirmed = dayCli.some((r) => r.status === 'confirmed');
    const nextStatus = anyConfirmed ? 'cancelled' : 'confirmed';

    setReservations((prev) =>
      prev.map((r) =>
        r.meal_date === mealDate && r.is_cli
          ? {
              ...r,
              status: nextStatus,
              attended: nextStatus === 'cancelled' ? false : r.attended,
            }
          : r
      )
    );

    return {
      ok: true,
      messageFr:
        nextStatus === 'cancelled'
          ? `Groupe CLI annulé ponctuellement le ${formatDateDmy(
              mealDate
            )} (libère ${dayCli.length} places sur les 40).`
          : `Groupe CLI réactivé le ${formatDateDmy(mealDate)} (2 adultes + 4 élèves).`,
    };
  };

  const updateCliSettings = (
    defaultService: ServiceSlot,
    adultPriceChf: number,
    studentPriceChf: number
  ) => {
    const safeAdult = Number.isFinite(adultPriceChf) && adultPriceChf >= 0 ? adultPriceChf : 10.0;
    const safeStudent =
      Number.isFinite(studentPriceChf) && studentPriceChf >= 0 ? studentPriceChf : 8.0;

    setSettings((prev) => ({
      ...prev,
      cli_default_service: defaultService,
      cli_meal_price_chf: safeStudent,
      cli_adult_price_chf: safeAdult,
      cli_student_price_chf: safeStudent,
    }));

    const memberCatById = new Map(cliMembers.map((cm) => [cm.id, cm.member_category]));
    setCliMembers((prev) =>
      prev.map((cm) => ({
        ...cm,
        default_service: defaultService,
        meal_price_chf: cm.member_category === 'adult' ? safeAdult : safeStudent,
      }))
    );
    setReservations((prev) =>
      prev.map((r) => {
        if (!r.is_cli) return r;
        const cat = r.cli_member_id ? memberCatById.get(r.cli_member_id) : 'student';
        return {
          ...r,
          service: defaultService,
          price_chf: cat === 'adult' ? safeAdult : safeStudent,
        };
      })
    );
  };

  const generateCliInvoiceForPeriod = (
    periodStart: string,
    periodEnd: string,
    notesFr?: string
  ) => {
    const closedDatesSet = new Set(closures.map((c) => c.meal_date));
    const memberCatById = new Map(cliMembers.map((cm) => [cm.id, cm.member_category]));

    const attendedCliMeals = reservations.filter(
      (r) =>
        r.is_cli &&
        r.status === 'confirmed' &&
        r.attended &&
        !closedDatesSet.has(r.meal_date) &&
        r.meal_date >= periodStart &&
        r.meal_date <= periodEnd
    );

    const adultMeals = attendedCliMeals.filter(
      (r) => r.cli_member_id && memberCatById.get(r.cli_member_id) === 'adult'
    ).length;
    const studentMeals = attendedCliMeals.length - adultMeals;
    const totalMeals = attendedCliMeals.length;

    const adultPrice = settings.cli_adult_price_chf;
    const studentPrice = settings.cli_student_price_chf;
    const totalChf = Number(
      (adultMeals * adultPrice + studentMeals * studentPrice).toFixed(2)
    );

    const invoice: CliInvoice = {
      id: `inv-cli-${Date.now()}`,
      invoice_number: `CLI-${periodStart.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      period_start: periodStart,
      period_end: periodEnd,
      total_meals_attended: totalMeals,
      adult_meals_attended: adultMeals,
      adult_unit_price_chf: adultPrice,
      student_meals_attended: studentMeals,
      student_unit_price_chf: studentPrice,
      unit_price_chf: studentPrice,
      total_amount_chf: totalChf,
      currency: 'CHF',
      status: 'issued',
      notes_fr:
        notesFr ||
        `Facture CLI : ${adultMeals} repas adulte × ${adultPrice.toFixed(
          2
        )} CHF + ${studentMeals} repas élève × ${studentPrice.toFixed(
          2
        )} CHF (jours annulés exclus).`,
      created_at: new Date().toISOString(),
    };

    setCliInvoices((prev) => [invoice, ...prev]);
    return {
      ok: true,
      invoice,
      messageFr: `Facture ${invoice.invoice_number} générée : ${adultMeals} adulte${
        adultMeals > 1 ? 's' : ''
      } × ${adultPrice.toFixed(2)} CHF + ${studentMeals} élève${
        studentMeals > 1 ? 's' : ''
      } × ${studentPrice.toFixed(2)} CHF = ${totalChf.toFixed(2)} CHF.`,
    };
  };

  const updateStudentSubsidy = (
    studentUserId: string,
    newCategory: 'student' | 'student_partial_subsidy' | 'student_full_subsidy'
  ) => {
    setUsers((prev) =>
      prev.map((u) => (u.id === studentUserId ? { ...u, category: newCategory } : u))
    );
    if (currentUser?.id === studentUserId) {
      setCurrentUser((prev) => (prev ? { ...prev, category: newCategory } : null));
    }
    return {
      ok: true,
      messageFr: `Subvention mise à jour (${USER_CATEGORY_PRICES_CHF[newCategory].toFixed(2)} CHF / repas).`,
    };
  };

  const toggleAdultStaffRole = (adultUserId: string, role: StaffRole) => {
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id !== adultUserId || u.category !== 'adult') return u;
        const hasRole = u.staff_roles.includes(role);
        const nextRoles = hasRole
          ? u.staff_roles.filter((r) => r !== role)
          : [...u.staff_roles, role];
        if (currentUser?.id === adultUserId) {
          setCurrentUser({ ...u, staff_roles: nextRoles });
        }
        return { ...u, staff_roles: nextRoles };
      })
    );
    return { ok: true, messageFr: 'Rôles de gestion mis à jour.' };
  };

  const cancelServiceForDates = async (input: CancelServiceInput) => {
    const uniqueOpenDates = Array.from(
      new Set(input.mealDates.filter((d) => isOpenCafeteriaDayIso(d)))
    ).sort();

    if (uniqueOpenDates.length === 0) {
      return {
        ok: false,
        messageFr:
          'Aucun jour d’ouverture (Lun, Mar, Jeu, Ven) trouvé dans la sélection.',
        cancelledDatesCount: 0,
        notifiedEmails: [],
      };
    }

    const nowIso = new Date().toISOString();
    const customMsg = input.customMessageFr?.trim() || null;
    const allNotifiedEmails = new Set<string>();
    const newClosures: ServiceClosure[] = [];
    const newCredits: MealCredit[] = [];
    const existingCreditSourceIds = new Set(mealCredits.map((mc) => mc.source_reservation_id));
    const datesSet = new Set(uniqueOpenDates);

    for (const mealDate of uniqueOpenDates) {
      // Identifier les personnes inscrites (hors CLI, avec e-mail) avant l'annulation
      const recipientsMap = new Map<
        string,
        { firstName: string; lastName: string; email: string }
      >();
      const dayConfirmedUserRes = reservations.filter(
        (r) =>
          r.meal_date === mealDate &&
          !r.is_cli &&
          r.status === 'confirmed' &&
          r.user_id !== null
      );

      for (const r of dayConfirmedUserRes) {
        const u = users.find((usr) => usr.id === r.user_id);
        if (u?.email) {
          const email = u.email.trim().toLowerCase();
          recipientsMap.set(email, {
            firstName: u.first_name,
            lastName: u.last_name,
            email,
          });
          allNotifiedEmails.add(email);
        }

        // Accorder un crédit repas gratuit pour réinscription ultérieure à tout inscrit (hors CLI) ayant payé
        if (r.user_id && r.price_chf > 0 && !existingCreditSourceIds.has(r.id)) {
          const credit: MealCredit = {
            id: generateUuid(),
            user_id: r.user_id,
            source_reservation_id: r.id,
            source_meal_date: mealDate,
            amount_chf: r.price_chf,
            status: 'available',
            used_reservation_id: null,
            used_meal_date: null,
            used_at: null,
            created_at: nowIso,
          };
          newCredits.push(credit);
          existingCreditSourceIds.add(r.id);
        }
      }

      const recipients = Array.from(recipientsMap.values());
      const emailsForDay = input.sendEmailToRegistered
        ? recipients.map((rec) => rec.email)
        : [];
      const existingClosure = closures.find((c) => c.meal_date === mealDate);
      const closureRecord: ServiceClosure = {
        id: existingClosure?.id ?? generateUuid(),
        meal_date: mealDate,
        reason: input.reason,
        closure_type: input.closureType,
        custom_message_fr: customMsg,
        notified_emails: emailsForDay,
        notified_count: emailsForDay.length,
        email_sent_at: emailsForDay.length > 0 ? nowIso : null,
        created_by: currentUser?.id ?? null,
        created_at: existingClosure?.created_at ?? nowIso,
      };
      newClosures.push(closureRecord);

      // Synchronisation best-effort Supabase + crédits repas + appel Edge Function d'envoi d'e-mail
      const creditsForDay = newCredits.filter((c) => c.source_meal_date === mealDate);
      void (async () => {
        try {
          await supabase.from('service_closures').upsert(
            {
              id: closureRecord.id,
              meal_date: closureRecord.meal_date,
              reason: closureRecord.reason,
              closure_type: closureRecord.closure_type,
              custom_message_fr: closureRecord.custom_message_fr,
              notified_emails: closureRecord.notified_emails,
              notified_count: closureRecord.notified_count,
              email_sent_at: closureRecord.email_sent_at,
            },
            { onConflict: 'meal_date' }
          );

          await supabase
            .from('reservations')
            .update({ status: 'cancelled', attended: false, cancelled_at: nowIso })
            .eq('meal_date', mealDate)
            .in('status', ['confirmed', 'pending_payment']);

          if (creditsForDay.length > 0) {
            await supabase.from('meal_credits').upsert(
              creditsForDay.map((mc) => ({
                id: mc.id,
                user_id: mc.user_id,
                source_reservation_id: mc.source_reservation_id,
                source_meal_date: mc.source_meal_date,
                amount_chf: mc.amount_chf,
                status: mc.status,
              })),
              { onConflict: 'source_reservation_id' }
            );
          }

          if (input.sendEmailToRegistered && recipients.length > 0) {
            await supabase.functions.invoke('notify-service-cancellation', {
              body: {
                mealDate,
                closureType: input.closureType,
                reason: input.reason,
                customMessageFr: customMsg,
                recipients,
              },
            });
          }
        } catch {
          // Fallback local si hors-ligne ou session démo
        }
      })();
    }

    // Mettre à jour les fermetures, crédits repas et annuler localement les réservations concernées
    setClosures((prev) => {
      const byDate = new Map<string, ServiceClosure>();
      for (const c of prev) byDate.set(c.meal_date, c);
      for (const c of newClosures) byDate.set(c.meal_date, c);
      return Array.from(byDate.values()).sort((a, b) =>
        a.meal_date.localeCompare(b.meal_date)
      );
    });

    if (newCredits.length > 0) {
      setMealCredits((prev) => [...newCredits, ...prev]);
    }

    setReservations((prev) =>
      prev.map((r) =>
        datesSet.has(r.meal_date) && r.status === 'confirmed'
          ? { ...r, status: 'cancelled', attended: false }
          : r
      )
    );

    setCartItems((prev) => prev.filter((item) => !datesSet.has(item.meal_date)));

    const notifiedList = Array.from(allNotifiedEmails);
    const typeLabel = CLOSURE_TYPE_LABELS_FR[input.closureType].shortTitle;
    const reasonLabel = CLOSURE_REASON_LABELS_FR[input.reason];
    const dateSummary =
      uniqueOpenDates.length === 1
        ? `le ${formatDateDmy(uniqueOpenDates[0])}`
        : `${uniqueOpenDates.length} jours d’ouverture (du ${formatDateDmy(
            uniqueOpenDates[0]
          )} au ${formatDateDmy(uniqueOpenDates[uniqueOpenDates.length - 1])})`;

    const creditSummary =
      newCredits.length > 0
        ? ` ${newCredits.length} crédit(s) repas accordé(s) pour réinscription gratuite.`
        : '';

    const emailSummary =
      input.sendEmailToRegistered && notifiedList.length > 0
        ? ` E-mail envoyé à ${notifiedList.length} inscrit(s) (${notifiedList.join(
            ', '
          )}).`
        : ' Aucune personne n’était inscrite sur cette période.';

    return {
      ok: true,
      cancelledDatesCount: uniqueOpenDates.length,
      notifiedEmails: input.sendEmailToRegistered ? notifiedList : [],
      messageFr: `Service annulé ${dateSummary} (${reasonLabel} — ${typeLabel}).${creditSummary}${emailSummary}`,
    };
  };

  const reopenServiceForDate = (mealDate: string) => {
    setClosures((prev) => prev.filter((c) => c.meal_date !== mealDate));

    // Réactiver les 6 places permanentes CLI pour ce jour
    setReservations((prev) =>
      prev.map((r) =>
        r.meal_date === mealDate && r.is_cli && r.status === 'cancelled'
          ? { ...r, status: 'confirmed' }
          : r
      )
    );

    void (async () => {
      try {
        await supabase.from('service_closures').delete().eq('meal_date', mealDate);
        await supabase
          .from('reservations')
          .update({ status: 'confirmed', cancelled_at: null })
          .eq('meal_date', mealDate)
          .eq('is_cli', true);
      } catch {
        // Fallback local
      }
    })();

    return {
      ok: true,
      messageFr: `Le service du ${formatDateDmy(mealDate)} a été réouvert.`,
    };
  };

  const updateBrandingNames = (appName: string, cafeteriaName: string) => {
    setSettings((prev) => ({
      ...prev,
      app_name: appName.trim() || prev.app_name,
      cafeteria_name: cafeteriaName.trim() || prev.cafeteria_name,
    }));
  };

  const value = useMemo(
    () => ({
      settings,
      currentUser,
      users,
      selectedDate,
      setSelectedDate,
      availableDates,
      menus,
      ingredients,
      cliMembers,
      reservations,
      payments,
      cliInvoices,
      closures,
      mealCredits,
      cartItems,
      walletTransactions,
      loginWithPassword,
      registerNewUser,
      resetPasswordForEmail,
      switchDemoUser,
      logout,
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
      updateBrandingNames,
    }),
    [
      settings,
      currentUser,
      users,
      selectedDate,
      availableDates,
      menus,
      ingredients,
      cliMembers,
      reservations,
      payments,
      cliInvoices,
      closures,
      mealCredits,
      cartItems,
      walletTransactions,
    ]
  );

  return <CafeteriaContext.Provider value={value}>{children}</CafeteriaContext.Provider>;
};

export function useCafeteria(): CafeteriaContextValue {
  const ctx = useContext(CafeteriaContext);
  if (!ctx) {
    throw new Error('useCafeteria doit être utilisé à l’intérieur de CafeteriaProvider');
  }
  return ctx;
}
