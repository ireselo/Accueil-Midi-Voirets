import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import {
  AppSettings,
  CliInvoice,
  CliMember,
  ClosureReason,
  ClosureType,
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
  // Réservation & Paiement Twint (Payrexx)
  getDailyConfirmedCount: (mealDate: string) => number;
  getRemainingDailyPlaces: (mealDate: string) => number;
  getClosureForDate: (mealDate: string) => ServiceClosure | undefined;
  getAvailableCreditsForUser: (userId: string) => MealCredit[];
  bookAndPayWithTwint: (
    mealDate: string,
    service: ServiceSlot
  ) => { ok: boolean; messageFr: string; reservation?: Reservation };
  // Surveillant (Vigilante)
  confirmAttendanceByQr: (qrToken: string) => { ok: boolean; messageFr: string };
  toggleCliAttendanceManual: (reservationId: string) => void;
  registerClientManually: (
    mealDate: string,
    service: ServiceSlot,
    guestName: string,
    category: UserCategory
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
  updateCliSettings: (defaultService: ServiceSlot, mealPriceChf: number) => void;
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
    created_at: '2026-11-04T09:00:00Z',
  },
];

const INITIAL_CLI_MEMBERS: CliMember[] = [1, 2, 3, 4, 5, 6].map((num) => ({
  id: `cli-member-${num}`,
  seat_number: num,
  display_name: `CLI — Personne ${num}`,
  default_service: '12h00',
  meal_price_chf: 8.0,
  is_active: true,
}));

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
        qr_code_token: null, // La CLI n'a pas de code QR (validation manuelle par les surveillants)
        attended: d.date === INITIAL_MON && cli.seat_number <= 5,
        attended_at:
          d.date === INITIAL_MON && cli.seat_number <= 5 ? `${INITIAL_MON}T12:08:00Z` : null,
        checked_in_by: d.date === INITIAL_MON && cli.seat_number <= 5 ? 'user-admin-multi' : null,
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
      total_meals_attended: 5,
      unit_price_chf: 8.0,
      total_amount_chf: 40.0,
      currency: 'CHF',
      status: 'issued',
      notes_fr: 'Facturation des repas CLI selon les présences confirmées par les surveillants.',
      created_at: '2026-11-23T15:00:00Z',
    },
  ]);
  const [closures, setClosures] = useState<ServiceClosure[]>([]);
  const [mealCredits, setMealCredits] = useState<MealCredit[]>([]);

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
            created_at: profileData.created_at,
          };
          setCurrentUser(loggedProfile);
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
        created_at: new Date().toISOString(),
      };

      setUsers((prev) => [...prev, newUser]);
      setCurrentUser(newUser);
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
    if (found) setCurrentUser(found);
  };

  const logout = () => {
    supabase.auth.signOut().catch(() => {});
    setCurrentUser(null);
  };

  const bookAndPayWithTwint = (mealDate: string, service: ServiceSlot) => {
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
        messageFr:
          'Les inscriptions pour ce jour sont clôturées (vendredi 18h00 pour lundi/mardi ; mercredi 18h00 pour jeudi/vendredi).',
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
        messageFr: `Vous êtes déjà inscrit(e) pour ce jour au service de ${existing.service}.`,
      };
    }

    const remaining = getRemainingDailyPlaces(mealDate);
    if (remaining <= 0) {
      return {
        ok: false,
        messageFr:
          'Complet : la limite maximale de 40 personnes inscrites pour cette journée est atteinte.',
      };
    }

    const basePriceChf = USER_CATEGORY_PRICES_CHF[currentUser.category];
    const availableCredits = getAvailableCreditsForUser(currentUser.id);
    const creditToUse = basePriceChf > 0 ? availableCredits[0] : undefined;
    const priceChf = creditToUse ? 0.0 : basePriceChf;

    const qrToken = `AMV-QR-${mealDate.replace(/-/g, '')}-${currentUser.last_name.toUpperCase()}-${service}-${Math.floor(
      1000 + Math.random() * 9000
    )}`;
    const nowIso = new Date().toISOString();

    const newReservation: Reservation = {
      id: `res-${Date.now()}`,
      meal_date: mealDate,
      service,
      user_id: currentUser.id,
      cli_member_id: null,
      manual_guest_name: null,
      manual_guest_category: null,
      is_cli: false,
      price_chf: priceChf,
      status: 'confirmed',
      qr_code_token: qrToken,
      attended: false,
      attended_at: null,
      checked_in_by: null,
      created_at: nowIso,
    };

    const newPayment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      reservation_id: newReservation.id,
      user_id: currentUser.id,
      amount_chf: priceChf,
      currency: 'CHF',
      payment_method: creditToUse
        ? 'meal_credit'
        : priceChf === 0
        ? 'free_subsidy'
        : 'twint_payrexx',
      status: priceChf === 0 ? 'exempt' : 'paid',
      payrexx_gateway_id:
        priceChf === 0 ? null : `PRX-GW-${Math.floor(10000 + Math.random() * 90000)}`,
      payrexx_reference_id: `AMV-${newReservation.id}`,
      payrexx_transaction_id: creditToUse
        ? `CREDIT-${creditToUse.source_meal_date.replace(/-/g, '')}`
        : priceChf === 0
        ? null
        : `TWINT-CH-${Math.floor(100000 + Math.random() * 900000)}`,
      payrexx_payment_link:
        priceChf === 0 ? null : 'https://voirets.payrexx.com/fr/?pm=twint',
      confirmation_email_sent_at: nowIso,
      paid_at: nowIso,
      created_at: nowIso,
    };

    setReservations((prev) => [newReservation, ...prev]);
    setPayments((prev) => [newPayment, ...prev]);

    if (creditToUse) {
      setMealCredits((prev) =>
        prev.map((mc) =>
          mc.id === creditToUse.id
            ? {
                ...mc,
                status: 'used',
                used_reservation_id: newReservation.id,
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
            .update({
              status: 'used',
              used_meal_date: mealDate,
              used_at: nowIso,
            })
            .eq('id', creditToUse.id);
        } catch {
          // Fallback local
        }
      })();
    }

    return {
      ok: true,
      reservation: newReservation,
      messageFr: creditToUse
        ? `Crédit repas utilisé (0.00 CHF — report du repas annulé du ${formatDateDmy(
            creditToUse.source_meal_date
          )}) pour le service de ${service}. Votre nouveau code QR personnel a été généré !`
        : priceChf === 0
        ? `Inscription confirmée (0.00 CHF — Subvention totale) pour le service de ${service}. Votre code QR personnel a été généré et envoyé par e-mail à ${currentUser.email}.`
        : `Paiement Twint (Payrexx) de ${priceChf.toFixed(
            2
          )} CHF confirmé pour le service de ${service}. Votre code QR personnel est disponible dans votre profil et a été envoyé à ${
            currentUser.email
          }.`,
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

  const registerClientManually = (
    mealDate: string,
    service: ServiceSlot,
    guestName: string,
    category: UserCategory
  ) => {
    const trimmedName = guestName.trim();
    if (!trimmedName) {
      return { ok: false, messageFr: 'Veuillez indiquer le nom et prénom du client.' };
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

    if (getRemainingDailyPlaces(mealDate) <= 0) {
      return {
        ok: false,
        messageFr: 'Complet : le maximum de 40 personnes inscrites pour cette journée est atteint.',
      };
    }

    const priceChf = USER_CATEGORY_PRICES_CHF[category];
    const qrToken = `AMV-QR-MANUEL-${Date.now().toString().slice(-5)}`;
    const nowIso = new Date().toISOString();

    const manualRes: Reservation = {
      id: `res-man-${Date.now()}`,
      meal_date: mealDate,
      service,
      user_id: null,
      cli_member_id: null,
      manual_guest_name: trimmedName,
      manual_guest_category: category,
      is_cli: false,
      price_chf: priceChf,
      status: 'confirmed',
      qr_code_token: qrToken,
      attended: true,
      attended_at: nowIso,
      checked_in_by: currentUser?.id ?? null,
      created_at: nowIso,
    };

    setReservations((prev) => [manualRes, ...prev]);
    return {
      ok: true,
      messageFr: `${trimmedName} a été inscrit(e) manuellement au service de ${service} (${priceChf.toFixed(
        2
      )} CHF).`,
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

  const updateCliSettings = (defaultService: ServiceSlot, mealPriceChf: number) => {
    setSettings((prev) => ({
      ...prev,
      cli_default_service: defaultService,
      cli_meal_price_chf: mealPriceChf,
    }));
    setCliMembers((prev) =>
      prev.map((cm) => ({
        ...cm,
        default_service: defaultService,
        meal_price_chf: mealPriceChf,
      }))
    );
    setReservations((prev) =>
      prev.map((r) =>
        r.is_cli
          ? {
              ...r,
              service: defaultService,
              price_chf: mealPriceChf,
            }
          : r
      )
    );
  };

  const generateCliInvoiceForPeriod = (
    periodStart: string,
    periodEnd: string,
    notesFr?: string
  ) => {
    const closedDatesSet = new Set(closures.map((c) => c.meal_date));
    const attendedCliMeals = reservations.filter(
      (r) =>
        r.is_cli &&
        r.status === 'confirmed' &&
        r.attended &&
        !closedDatesSet.has(r.meal_date) &&
        r.meal_date >= periodStart &&
        r.meal_date <= periodEnd
    );

    const totalMeals = attendedCliMeals.length;
    const totalChf = Number((totalMeals * settings.cli_meal_price_chf).toFixed(2));
    const invoice: CliInvoice = {
      id: `inv-cli-${Date.now()}`,
      invoice_number: `CLI-${periodStart.replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`,
      period_start: periodStart,
      period_end: periodEnd,
      total_meals_attended: totalMeals,
      unit_price_chf: settings.cli_meal_price_chf,
      total_amount_chf: totalChf,
      currency: 'CHF',
      status: 'issued',
      notes_fr:
        notesFr ||
        `Facture générée sur la base de ${totalMeals} repas CLI avec présence confirmée (jours annulés exclus).`,
      created_at: new Date().toISOString(),
    };

    setCliInvoices((prev) => [invoice, ...prev]);
    return {
      ok: true,
      invoice,
      messageFr: `Facture ${invoice.invoice_number} générée : ${totalMeals} repas CLI présents × ${settings.cli_meal_price_chf.toFixed(
        2
      )} CHF = ${totalChf.toFixed(2)} CHF.`,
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
      loginWithPassword,
      registerNewUser,
      resetPasswordForEmail,
      switchDemoUser,
      logout,
      getDailyConfirmedCount,
      getRemainingDailyPlaces,
      getClosureForDate,
      getAvailableCreditsForUser,
      bookAndPayWithTwint,
      confirmAttendanceByQr,
      toggleCliAttendanceManual,
      registerClientManually,
      saveDailyMenu,
      addRecipeIngredient,
      updateRecipeIngredient,
      deleteRecipeIngredient,
      toggleShoppingItemChecked,
      getScaledShoppingListForDate,
      toggleCliReservationCancelled,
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
