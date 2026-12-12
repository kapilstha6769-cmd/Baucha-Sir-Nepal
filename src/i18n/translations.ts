import type { LanguageCode } from '../types/domain';

export interface LanguageMeta {
  code: LanguageCode;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
}

export const LANGUAGE_CATALOG: LanguageMeta[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
  { code: 'ne', nativeName: 'नेपाली', englishName: 'Nepali', dir: 'ltr' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', dir: 'ltr' },
  { code: 'ms', nativeName: 'Bahasa Melayu', englishName: 'Malay', dir: 'ltr' },
  { code: 'th', nativeName: 'ไทย', englishName: 'Thai', dir: 'ltr' },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', dir: 'ltr' },
  { code: 'tl', nativeName: 'Tagalog', englishName: 'Filipino', dir: 'ltr' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr' },
  { code: 'zh', nativeName: '中文', englishName: 'Chinese', dir: 'ltr' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr' },
];

export interface TranslationBundle {
  languageName: string;
  nav: {
    storefront: string;
    tracker: string;
    admin: string;
    developer: string;
    signIn: string;
    signOut: string;
  };
  storefront: {
    browseCatalog: string;
    searchPlaceholder: string;
    allGenres: string;
    featuredTitles: string;
    selectTitleHint: string;
    topUpNow: string;
    packagesCount: string;
    bonusIncluded: string;
    trustTitle: string;
    trustSubtitle: string;
  };
  checkout: {
    titlePrefix: string;
    stepAccount: string;
    stepPackage: string;
    stepPayment: string;
    serverLabel: string;
    emailLabel: string;
    emailPlaceholder: string;
    uidInvalid: string;
    noMethodsEnabled: string;
    subtotal: string;
    gatewayFee: string;
    totalDue: string;
    completePurchase: string;
    processingPayment: string;
  };
  receipt: {
    title: string;
    subtitle: string;
    orderId: string;
    verificationHash: string;
    statusLabel: string;
    stepConfirmed: string;
    stepProcessing: string;
    stepDelivered: string;
    downloadReceipt: string;
    printReceipt: string;
    advanceStatus: string;
    newTopUp: string;
  };
  tracker: {
    title: string;
    subtitle: string;
    searchOrderPlaceholder: string;
    emptyState: string;
    viewReceipt: string;
  };
  admin: {
    title: string;
    subtitle: string;
    grossVolume: string;
    completedOrders: string;
    successRate: string;
    activeGateways: string;
    revenueByTitle: string;
    liveTransactions: string;
    customReports: string;
    exportCsv: string;
    printReport: string;
    statusFilter: string;
    allStatuses: string;
    markDelivered: string;
    issueRefund: string;
  };
  developer: {
    title: string;
    subtitle: string;
    brandingSection: string;
    brandName: string;
    heroHeadline: string;
    heroSubheadline: string;
    themeMode: string;
    light: string;
    dark: string;
    accentColor: string;
    cardRadius: string;
    defaultCurrency: string;
    supportEmail: string;
    showBonusRates: string;
    saveBranding: string;
    resetDefaults: string;
    paymentsSection: string;
    addMethodTitle: string;
    methodName: string;
    methodCode: string;
    methodRegion: string;
    methodCurrency: string;
    methodFee: string;
    methodCategory: string;
    methodSettlement: string;
    addMethodBtn: string;
    localizationSection: string;
    cloudSection: string;
  };
  devPin: {
    gateTitle: string;
    gateSubtitle: string;
    inputLabel: string;
    unlockBtn: string;
    wrongPin: string;
    defaultHint: string;
    pinSectionTitle: string;
    requirePinToggle: string;
    newPinLabel: string;
    confirmPinLabel: string;
    savePinBtn: string;
    lockNowBtn: string;
    pinSaved: string;
    pinMismatch: string;
    pinInvalid: string;
    enabledLanguagesTitle: string;
    enabledLanguagesHint: string;
  };
  support: {
    buttonLabel: string;
    dialogTitle: string;
    dialogSubtitle: string;
    hoursLabel: string;
    phoneLabel: string;
    emailLabel: string;
    callNow: string;
  };
  stock: {
    inStock: string;
    outOfStock: string;
  };
}

const EN_BASE: TranslationBundle = {
  languageName: 'English',
  nav: {
    storefront: 'Storefront',
    tracker: 'Track Order',
    admin: 'Admin Sales',
    developer: 'Developer Mode',
    signIn: 'Sign In',
    signOut: 'Sign Out',
  },
  storefront: {
    browseCatalog: 'Browse Catalog',
    searchPlaceholder: 'Search games or coins...',
    allGenres: 'All Titles',
    featuredTitles: 'Supported Top-Up Titles',
    selectTitleHint: 'Select a game or creator currency below — instant 24/7 delivery across Nepal and global servers.',
    topUpNow: 'Top Up',
    packagesCount: 'packages',
    bonusIncluded: 'Bonus up to',
    trustTitle: 'Pay safely with verified eSewa QR',
    trustSubtitle: 'Scan our verified eSewa QR and submit your payment receipt for instant top-up delivery.',
  },
  checkout: {
    titlePrefix: 'Top Up',
    stepAccount: 'Account Details',
    stepPackage: 'Choose a Pack',
    stepPayment: 'Payment',
    serverLabel: 'Server Region',
    emailLabel: 'Email (Required)',
    emailPlaceholder: 'bauchasir1@gmail.com',
    uidInvalid: 'Enter a valid Player ID / username matching the format below.',
    noMethodsEnabled: 'eSewa is currently paused. Enable it in Developer Mode.',
    subtotal: 'Subtotal',
    gatewayFee: 'Fee',
    totalDue: 'Total',
    completePurchase: 'Pay with eSewa',
    processingPayment: 'Placing order...',
  },
  receipt: {
    title: 'Order Confirmed',
    subtitle: 'Your order details are saved below.',
    orderId: 'Order No.',
    verificationHash: 'Reference',
    statusLabel: 'Status',
    stepConfirmed: 'Paid',
    stepProcessing: 'Sending',
    stepDelivered: 'Delivered',
    downloadReceipt: 'Save',
    printReceipt: 'Print',
    advanceStatus: 'Update Status',
    newTopUp: 'Done',
  },
  tracker: {
    title: 'Order Tracker',
    subtitle: 'Check your order status and saved top-up details.',
    searchOrderPlaceholder: 'Search Order ID, Player ID, or Game...',
    emptyState: 'No matching orders found yet.',
    viewReceipt: 'Order Details',
  },
  admin: {
    title: 'Merchant Sales & Live Ledger',
    subtitle: 'Track real-time revenue, manage order fulfillment, and generate custom financial reports.',
    grossVolume: 'Gross Volume',
    completedOrders: 'Delivered Orders',
    successRate: 'Fulfillment Rate',
    activeGateways: 'Active Gateways',
    revenueByTitle: 'Revenue by Title',
    liveTransactions: 'Live Transaction Feed',
    customReports: 'Custom Report Builder',
    exportCsv: 'Export CSV Report',
    printReport: 'Print Report',
    statusFilter: 'Order Status',
    allStatuses: 'All Statuses',
    markDelivered: 'Deliver',
    issueRefund: 'Refund',
  },
  developer: {
    title: 'Developer Mode & White-Label Studio',
    subtitle: 'Customize storefront branding, theme tokens, global payment gateways, security PIN, and all languages.',
    brandingSection: 'Branding & UI Tokens',
    brandName: 'Brand Wordmark',
    heroHeadline: 'Hero Headline',
    heroSubheadline: 'Hero Subheadline',
    themeMode: 'Interface Theme',
    light: 'Light',
    dark: 'Dark',
    accentColor: 'Accent Color',
    cardRadius: 'Corner Radius',
    defaultCurrency: 'Display Currency',
    supportEmail: 'Support Email',
    showBonusRates: 'Display bonus currency amounts on packages',
    saveBranding: 'Save Changes',
    resetDefaults: 'Reset Defaults',
    paymentsSection: 'Global Payment Gateways',
    addMethodTitle: 'Add Global Payment Method',
    methodName: 'Gateway Name',
    methodCode: 'Gateway Code',
    methodRegion: 'Supported Region',
    methodCurrency: 'Settlement Currency',
    methodFee: 'Fee %',
    methodCategory: 'Category',
    methodSettlement: 'Rail Type',
    addMethodBtn: 'Add Payment Method',
    localizationSection: 'All App Languages (19 Supported)',
    cloudSection: 'Cloud Storage & Security',
  },
  devPin: {
    gateTitle: 'Developer Mode Protected',
    gateSubtitle: 'Enter your 4–8 digit Developer PIN to unlock UI branding, payment gateways, and language controls.',
    inputLabel: 'Developer PIN',
    unlockBtn: 'Unlock Developer Mode',
    wrongPin: 'Incorrect PIN. Please check your PIN and try again.',
    defaultHint: 'Sign in as the store owner or enter your server Admin Passcode.',
    pinSectionTitle: 'Developer Access PIN',
    requirePinToggle: 'Require PIN to enter Developer Mode',
    newPinLabel: 'New PIN (4–8 digits)',
    confirmPinLabel: 'Confirm PIN',
    savePinBtn: 'Update PIN',
    lockNowBtn: 'Lock Developer Mode',
    pinSaved: 'Developer PIN updated.',
    pinMismatch: 'PINs do not match.',
    pinInvalid: 'PIN must be 4 to 8 numeric digits.',
    enabledLanguagesTitle: 'Storefront Language Visibility',
    enabledLanguagesHint: 'Choose which languages appear in the customer storefront selector.',
  },
  support: {
    buttonLabel: 'Customer Support',
    dialogTitle: '24/7 Customer Support',
    dialogSubtitle: 'Need help with an eSewa payment, order delivery, or a refund? Reach out anytime.',
    hoursLabel: 'Open 24/7 · Nepal',
    phoneLabel: 'Support Phone',
    emailLabel: 'Support Email',
    callNow: 'Call Now',
  },
  stock: {
    inStock: 'In Stock',
    outOfStock: 'Out of Stock',
  },
};

function makeTranslation(
  languageName: string,
  overrides: {
    nav?: Partial<TranslationBundle['nav']>;
    storefront?: Partial<TranslationBundle['storefront']>;
    checkout?: Partial<TranslationBundle['checkout']>;
    receipt?: Partial<TranslationBundle['receipt']>;
    tracker?: Partial<TranslationBundle['tracker']>;
    admin?: Partial<TranslationBundle['admin']>;
    developer?: Partial<TranslationBundle['developer']>;
    devPin?: Partial<TranslationBundle['devPin']>;
    support?: Partial<TranslationBundle['support']>;
    stock?: Partial<TranslationBundle['stock']>;
  }
): TranslationBundle {
  return {
    languageName,
    nav: { ...EN_BASE.nav, ...overrides.nav },
    storefront: { ...EN_BASE.storefront, ...overrides.storefront },
    checkout: { ...EN_BASE.checkout, ...overrides.checkout },
    receipt: { ...EN_BASE.receipt, ...overrides.receipt },
    tracker: { ...EN_BASE.tracker, ...overrides.tracker },
    admin: { ...EN_BASE.admin, ...overrides.admin },
    developer: { ...EN_BASE.developer, ...overrides.developer },
    devPin: { ...EN_BASE.devPin, ...overrides.devPin },
    support: { ...EN_BASE.support, ...overrides.support },
    stock: { ...EN_BASE.stock, ...overrides.stock },
  };
}

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  en: EN_BASE,
  es: makeTranslation('Español', {
    nav: {
      storefront: 'Tienda',
      tracker: 'Rastrear Pedido',
      admin: 'Panel Ventas',
      developer: 'Modo Desarrollador',
      signIn: 'Iniciar Sesión',
      signOut: 'Cerrar Sesión',
    },
    storefront: {
      browseCatalog: 'Explorar Catálogo',
      searchPlaceholder: 'Buscar juegos o monedas...',
      allGenres: 'Todos',
      featuredTitles: 'Títulos Disponibles',
      selectTitleHint: 'Elige Free Fire, PUBG Mobile, Mobile Legends: Bang Bang o TikTok Coins para recarga instantánea.',
      topUpNow: 'Recargar',
      bonusIncluded: 'Bono hasta',
      trustTitle: 'Pasarelas globales con recibos automáticos',
      trustSubtitle: 'Cada compra genera un recibo verificable y seguimiento en vivo.',
    },
    checkout: {
      titlePrefix: 'Recargar',
      stepAccount: '1. Datos de Cuenta',
      stepPackage: '2. Elegir Paquete',
      stepPayment: '3. Método de Pago Global',
      completePurchase: 'Completar Compra',
      processingPayment: 'Autorizando...',
    },
    receipt: {
      title: 'Pedido Confirmado',
      newTopUp: 'Listo',
    },
    tracker: {
      title: 'Seguimiento de Pedidos',
      viewReceipt: 'Ver Detalles',
    },
    admin: {
      title: 'Panel de Ventas y Libro Mayor',
      grossVolume: 'Volumen Bruto',
      completedOrders: 'Entregados',
      successRate: 'Tasa de Éxito',
      activeGateways: 'Pasarelas Activas',
      exportCsv: 'Exportar CSV',
      printReport: 'Imprimir',
    },
    developer: {
      title: 'Modo Desarrollador y Marca Blanca',
      localizationSection: 'Todos los Idiomas (19)',
      saveBranding: 'Guardar Cambios',
    },
    devPin: {
      gateTitle: 'Modo Desarrollador Protegido',
      unlockBtn: 'Desbloquear',
      wrongPin: 'PIN incorrecto.',
      pinSectionTitle: 'PIN de Acceso',
      savePinBtn: 'Actualizar PIN',
      lockNowBtn: 'Bloquear Ahora',
    },
  }),
  pt: makeTranslation('Português', {
    nav: {
      storefront: 'Loja',
      tracker: 'Rastrear Pedido',
      admin: 'Painel Vendas',
      developer: 'Modo Desenvolvedor',
      signIn: 'Entrar',
      signOut: 'Sair',
    },
    storefront: {
      browseCatalog: 'Ver Catálogo',
      searchPlaceholder: 'Buscar jogos ou moedas...',
      allGenres: 'Todos',
      featuredTitles: 'Títulos Suportados',
      selectTitleHint: 'Escolha Free Fire, PUBG Mobile, Mobile Legends: Bang Bang ou TikTok Coins para entrega imediata.',
      topUpNow: 'Recarregar',
      bonusIncluded: 'Bônus até',
    },
    checkout: {
      titlePrefix: 'Recarregar',
      completePurchase: 'Concluir Compra',
    },
    admin: {
      title: 'Vendas e Registro ao Vivo',
      exportCsv: 'Exportar CSV',
    },
    developer: {
      title: 'Modo Desenvolvedor',
      localizationSection: 'Todos os Idiomas (19)',
    },
    devPin: {
      gateTitle: 'Modo Desenvolvedor Protegido',
      unlockBtn: 'Desbloquear',
    },
  }),
  fr: makeTranslation('Français', {
    nav: {
      storefront: 'Boutique',
      tracker: 'Suivi Commande',
      admin: 'Ventes Admin',
      developer: 'Mode Développeur',
      signIn: 'Connexion',
      signOut: 'Déconnexion',
    },
    storefront: {
      browseCatalog: 'Parcourir le Catalogue',
      searchPlaceholder: 'Rechercher un jeu ou des pièces...',
      allGenres: 'Tous',
      featuredTitles: 'Titres Disponibles',
      selectTitleHint: 'Choisissez Free Fire, PUBG Mobile, Mobile Legends: Bang Bang ou TikTok Coins.',
      topUpNow: 'Recharger',
      bonusIncluded: 'Bonus jusqu’à',
    },
    checkout: {
      titlePrefix: 'Recharger',
      completePurchase: 'Confirmer l’Achat',
    },
    admin: {
      title: 'Tableau des Ventes',
      exportCsv: 'Exporter CSV',
    },
    developer: {
      title: 'Mode Développeur & Marque Blanche',
      localizationSection: 'Toutes les Langues (19)',
    },
    devPin: {
      gateTitle: 'Mode Développeur Protégé',
      unlockBtn: 'Déverrouiller',
    },
  }),
  de: makeTranslation('Deutsch', {
    nav: {
      storefront: 'Shop',
      tracker: 'Bestellstatus',
      admin: 'Admin-Umsatz',
      developer: 'Entwicklermodus',
      signIn: 'Anmelden',
      signOut: 'Abmelden',
    },
    storefront: {
      browseCatalog: 'Katalog ansehen',
      searchPlaceholder: 'Spiele oder Coins suchen...',
      allGenres: 'Alle',
      featuredTitles: 'Unterstützte Titel',
      topUpNow: 'Aufladen',
      bonusIncluded: 'Bonus bis zu',
    },
    checkout: {
      titlePrefix: 'Aufladen',
      completePurchase: 'Kauf abschließen',
    },
    admin: {
      title: 'Umsatz-Dashboard & Live-Journal',
      exportCsv: 'CSV exportieren',
    },
    developer: {
      title: 'Entwicklermodus',
      localizationSection: 'Alle App-Sprachen (19)',
    },
    devPin: {
      gateTitle: 'Entwicklermodus geschützt',
      unlockBtn: 'Entsperren',
    },
  }),
  ru: makeTranslation('Русский', {
    nav: {
      storefront: 'Витрина',
      tracker: 'Отследить заказ',
      admin: 'Продажи',
      developer: 'Режим разработчика',
      signIn: 'Войти',
      signOut: 'Выйти',
    },
    storefront: {
      browseCatalog: 'Каталог',
      searchPlaceholder: 'Поиск игр или монет...',
      allGenres: 'Все',
      featuredTitles: 'Доступные игры и сервисы',
      topUpNow: 'Пополнить',
      bonusIncluded: 'Бонус до',
    },
    checkout: {
      titlePrefix: 'Пополнение',
      completePurchase: 'Оплатить',
    },
    admin: {
      title: 'Панель продаж',
      exportCsv: 'Экспорт CSV',
    },
    developer: {
      title: 'Режим разработчика',
      localizationSection: 'Все языки (19)',
    },
    devPin: {
      gateTitle: 'Вход по PIN-коду',
      unlockBtn: 'Разблокировать',
    },
  }),
  ar: makeTranslation('العربية', {
    nav: {
      storefront: 'المتجر',
      tracker: 'تتبع الطلب',
      admin: 'لوحة المبيعات',
      developer: 'وضع المطور',
      signIn: 'تسجيل الدخول',
      signOut: 'تسجيل الخروج',
    },
    storefront: {
      browseCatalog: 'تصفح الكتالوج',
      searchPlaceholder: 'ابحث عن الألعاب أو العملات...',
      allGenres: 'الكل',
      featuredTitles: 'الألعاب والعملات المدعومة',
      selectTitleHint: 'اختر Free Fire أو PUBG Mobile أو Mobile Legends أو TikTok Coins للشحن الفوري.',
      topUpNow: 'شحن الآن',
      bonusIncluded: 'مكافأة تصل إلى',
    },
    checkout: {
      titlePrefix: 'شحن',
      completePurchase: 'إتمام الشراء',
    },
    receipt: {
      title: 'تم تأكيد الطلب',
      newTopUp: 'تم',
    },
    admin: {
      title: 'لوحة تحكم المبيعات المباشرة',
      exportCsv: 'تصدير CSV',
    },
    developer: {
      title: 'وضع المطور وتخصيص الواجهة',
      localizationSection: 'جميع لغات التطبيق (19)',
    },
    devPin: {
      gateTitle: 'وضع المطور محمي برمز PIN',
      unlockBtn: 'فتح وضع المطور',
      wrongPin: 'رمز PIN غير صحيح.',
    },
  }),
  hi: makeTranslation('हिन्दी', {
    nav: {
      storefront: 'स्टोर',
      tracker: 'ऑर्डर ट्रैक',
      admin: 'एडमिन बिक्री',
      developer: 'डेवलपर मोड',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
    },
    storefront: {
      browseCatalog: 'कैटलॉग देखें',
      searchPlaceholder: 'गेम या कॉइन्स खोजें...',
      allGenres: 'सभी',
      featuredTitles: 'उपलब्ध टॉप-अप टाइटल्स',
      selectTitleHint: 'तुरंत डिलीवरी के लिए Free Fire, PUBG Mobile, Mobile Legends या TikTok Coins चुनें।',
      topUpNow: 'टॉप-अप करें',
      bonusIncluded: 'बोनस तक',
    },
    checkout: {
      titlePrefix: 'टॉप-अप',
      completePurchase: 'खरीदारी पूरी करें',
    },
    admin: {
      title: 'मर्चेंट बिक्री और लाइव लेजर',
      exportCsv: 'CSV निर्यात करें',
    },
    developer: {
      title: 'डेवलपर मोड और ब्रांडिंग स्टूडियो',
      localizationSection: 'सभी भाषाएं (19)',
    },
    devPin: {
      gateTitle: 'डेवलपर मोड पिन सुरक्षा',
      unlockBtn: 'अनलॉक करें',
      wrongPin: 'गलत पिन। कृपया पुनः प्रयास करें।',
    },
  }),
  ne: makeTranslation('नेपाली', {
    nav: {
      storefront: 'स्टोर',
      tracker: 'अर्डर ट्र्याक',
      admin: 'बिक्री ड्यासबोर्ड',
      developer: 'डेभलपर मोड',
      signIn: 'साइन इन',
      signOut: 'साइन आउट',
    },
    storefront: {
      browseCatalog: 'सूची हेर्नुहोस्',
      searchPlaceholder: 'गेम वा कोइन्स खोज्नुहोस्...',
      allGenres: 'सबै',
      featuredTitles: 'समर्थित टप-अप शीर्षकहरू',
      selectTitleHint: 'तुरुन्तै डेलिभरीको लागि Free Fire, PUBG Mobile, Mobile Legends वा TikTok Coins छान्नुहोस्।',
      topUpNow: 'टप-अप गर्नुहोस्',
      bonusIncluded: 'बोनस सम्म',
    },
    checkout: {
      titlePrefix: 'टप-अप',
      completePurchase: 'खरिद पूरा गर्नुहोस्',
    },
    receipt: {
      title: 'अर्डर पक्का भयो',
      newTopUp: 'सकियो',
    },
    admin: {
      title: 'बिक्री तथा प्रत्यक्ष कारोबार विवरण',
      exportCsv: 'CSV निर्यात गर्नुहोस्',
    },
    developer: {
      title: 'डेभलपर मोड र ब्रान्डिङ स्टुडियो',
      localizationSection: 'सबै एप भाषाहरू (19)',
    },
    devPin: {
      gateTitle: 'डेभलपर मोड पिनद्वारा सुरक्षित',
      unlockBtn: 'अनलक गर्नुहोस्',
      wrongPin: 'पिन मिलेन। कृपया फेरि प्रयास गर्नुहोस्।',
      pinSectionTitle: 'डेभलपर पहुँच पिन',
      savePinBtn: 'पिन अपडेट गर्नुहोस्',
    },
    support: {
      buttonLabel: 'ग्राहक सहायता',
      dialogTitle: '२४/७ ग्राहक सहायता',
      dialogSubtitle: 'eSewa भुक्तानी, अर्डर डेलिभरी वा फिर्ताको लागि कुनै पनि समय सम्पर्क गर्नुहोस्।',
      hoursLabel: '२४/७ खुला · नेपाल',
      phoneLabel: 'सहायता फोन नम्बर',
      emailLabel: 'सहायता इमेल',
      callNow: 'फोन गर्नुहोस्',
    },
    stock: {
      inStock: 'स्टकमा छ',
      outOfStock: 'स्टक सकियो',
    },
  }),
  bn: makeTranslation('বাংলা', {
    nav: {
      storefront: 'স্টোর',
      tracker: 'অর্ডার ট্র্যাক',
      admin: 'বিক্রয় ড্যাশবোর্ড',
      developer: 'ডেভেলপার মোড',
      signIn: 'সাইন ইন',
      signOut: 'সাইন আউট',
    },
    storefront: {
      browseCatalog: 'ক্যাটালগ দেখুন',
      searchPlaceholder: 'গেম বা কয়েন খুঁজুন...',
      allGenres: 'সব',
      featuredTitles: 'সমর্থিত টপ-আপ শিরোনাম',
      topUpNow: 'টপ-আপ করুন',
      bonusIncluded: 'বোনাস সর্বোচ্চ',
    },
    checkout: {
      titlePrefix: 'টপ-আপ',
      completePurchase: 'ক্রয় সম্পন্ন করুন',
    },
    developer: {
      title: 'ডেভেলপার মোড',
      localizationSection: 'সকল ভাষা (19)',
    },
    devPin: {
      gateTitle: 'ডেভেলপার মোড পিন সুরক্ষিত',
      unlockBtn: 'আনলক করুন',
    },
  }),
  id: makeTranslation('Bahasa Indonesia', {
    nav: {
      storefront: 'Toko',
      tracker: 'Lacak Pesanan',
      admin: 'Admin Penjualan',
      developer: 'Mode Pengembang',
      signIn: 'Masuk',
      signOut: 'Keluar',
    },
    storefront: {
      browseCatalog: 'Lihat Katalog',
      searchPlaceholder: 'Cari game atau koin...',
      allGenres: 'Semua',
      featuredTitles: 'Daftar Top-Up Resmi',
      selectTitleHint: 'Pilih Free Fire, PUBG Mobile, Mobile Legends: Bang Bang, atau TikTok Coins.',
      topUpNow: 'Top Up',
      bonusIncluded: 'Bonus hingga',
    },
    checkout: {
      titlePrefix: 'Top Up',
      completePurchase: 'Selesaikan Pembelian',
    },
    receipt: {
      title: 'Pesanan Dikonfirmasi',
      newTopUp: 'Selesai',
    },
    admin: {
      title: 'Dasbor Penjualan & Transaksi',
      exportCsv: 'Ekspor CSV',
    },
    developer: {
      title: 'Mode Pengembang & Kustomisasi',
      localizationSection: 'Semua Bahasa Aplikasi (19)',
    },
    devPin: {
      gateTitle: 'Mode Pengembang Terkunci PIN',
      unlockBtn: 'Buka Kunci',
      wrongPin: 'PIN salah. Silakan coba lagi.',
    },
  }),
  ms: makeTranslation('Bahasa Melayu', {
    nav: {
      storefront: 'Kedai',
      tracker: 'Jejak Pesanan',
      admin: 'Jualan Admin',
      developer: 'Mod Pembangun',
      signIn: 'Log Masuk',
      signOut: 'Log Keluar',
    },
    storefront: {
      browseCatalog: 'Lihat Katalog',
      searchPlaceholder: 'Cari permainan atau syiling...',
      allGenres: 'Semua',
      featuredTitles: 'Tajuk Tambah Nilai',
      topUpNow: 'Tambah Nilai',
    },
    checkout: {
      titlePrefix: 'Tambah Nilai',
      completePurchase: 'Lengkapkan Pembelian',
    },
    developer: {
      title: 'Mod Pembangun',
      localizationSection: 'Semua Bahasa (19)',
    },
    devPin: {
      gateTitle: 'Mod Pembangun Dilindungi PIN',
      unlockBtn: 'Buka Kunci',
    },
  }),
  th: makeTranslation('ไทย', {
    nav: {
      storefront: 'หน้าร้าน',
      tracker: 'ติดตามคำสั่งซื้อ',
      admin: 'ยอดขายแอดมิน',
      developer: 'โหมดนักพัฒนา',
      signIn: 'เข้าสู่ระบบ',
      signOut: 'ออกจากระบบ',
    },
    storefront: {
      browseCatalog: 'ดูแคตตาล็อก',
      searchPlaceholder: 'ค้นหาเกมหรือเหรียญ...',
      allGenres: 'ทั้งหมด',
      featuredTitles: 'รายการเติมเกมและเหรียญ',
      topUpNow: 'เติมเงิน',
    },
    checkout: {
      titlePrefix: 'เติมเงิน',
      completePurchase: 'ยืนยันการสั่งซื้อ',
    },
    developer: {
      title: 'โหมดนักพัฒนา',
      localizationSection: 'ภาษาทั้งหมด (19)',
    },
    devPin: {
      gateTitle: 'ป้อนรหัส PIN โหมดนักพัฒนา',
      unlockBtn: 'ปลดล็อก',
    },
  }),
  vi: makeTranslation('Tiếng Việt', {
    nav: {
      storefront: 'Cửa hàng',
      tracker: 'Theo dõi đơn',
      admin: 'Quản lý bán hàng',
      developer: 'Chế độ nhà phát triển',
      signIn: 'Đăng nhập',
      signOut: 'Đăng xuất',
    },
    storefront: {
      browseCatalog: 'Xem danh mục',
      searchPlaceholder: 'Tìm game hoặc xu...',
      allGenres: 'Tất cả',
      featuredTitles: 'Tựa game & Xu hỗ trợ',
      topUpNow: 'Nạp ngay',
    },
    checkout: {
      titlePrefix: 'Nạp',
      completePurchase: 'Hoàn tất thanh toán',
    },
    developer: {
      title: 'Chế độ nhà phát triển',
      localizationSection: 'Tất cả ngôn ngữ (19)',
    },
    devPin: {
      gateTitle: 'Bảo vệ bằng mã PIN',
      unlockBtn: 'Mở khóa',
    },
  }),
  tl: makeTranslation('Tagalog', {
    nav: {
      storefront: 'Tindahan',
      tracker: 'Sundan ang Order',
      admin: 'Admin Sales',
      developer: 'Developer Mode',
      signIn: 'Mag-sign In',
      signOut: 'Mag-sign Out',
    },
    storefront: {
      browseCatalog: 'Tingnan ang Katalogo',
      searchPlaceholder: 'Maghanap ng laro o coins...',
      allGenres: 'Lahat',
      featuredTitles: 'Mga Suportadong Top-Up',
      topUpNow: 'Mag-Top Up',
    },
    checkout: {
      titlePrefix: 'Top Up',
      completePurchase: 'Kumpletuhin ang Pagbili',
    },
    developer: {
      title: 'Developer Mode Studio',
      localizationSection: 'Lahat ng Wika (19)',
    },
    devPin: {
      gateTitle: 'Developer Mode PIN',
      unlockBtn: 'Buksan',
    },
  }),
  ja: makeTranslation('日本語', {
    nav: {
      storefront: 'ストア',
      tracker: '注文追跡',
      admin: '管理ダッシュボード',
      developer: '開発者モード',
      signIn: 'ログイン',
      signOut: 'ログアウト',
    },
    storefront: {
      browseCatalog: 'カタログを見る',
      searchPlaceholder: 'ゲームやコインを検索...',
      allGenres: 'すべて',
      featuredTitles: '対応トップアップタイトル',
      selectTitleHint: 'Free Fire・PUBG Mobile・Mobile Legends・TikTok Coins を即時チャージ。',
      topUpNow: 'チャージする',
      bonusIncluded: '最大ボーナス',
    },
    checkout: {
      titlePrefix: 'チャージ',
      completePurchase: '購入を確定する',
    },
    receipt: {
      title: '注文確定',
      newTopUp: '完了',
    },
    admin: {
      title: '売上管理・ライブ台帳',
      exportCsv: 'CSV出力',
    },
    developer: {
      title: '開発者モード・UIカスタマイズ',
      localizationSection: '全アプリ言語設定 (19言語)',
    },
    devPin: {
      gateTitle: '開発者モード PIN認証',
      unlockBtn: 'ロック解除',
      wrongPin: 'PINが正しくありません。',
    },
  }),
  ko: makeTranslation('한국어', {
    nav: {
      storefront: '스토어',
      tracker: '주문 추적',
      admin: '판매 관리',
      developer: '개발자 모드',
      signIn: '로그인',
      signOut: '로그아웃',
    },
    storefront: {
      browseCatalog: '카탈로그 보기',
      searchPlaceholder: '게임 또는 코인 검색...',
      allGenres: '전체',
      featuredTitles: '지원 타이틀',
      topUpNow: '충전하기',
    },
    checkout: {
      titlePrefix: '충전',
      completePurchase: '결제 완료',
    },
    admin: {
      title: '매출 및 실시간 거래 원장',
      exportCsv: 'CSV 내보내기',
    },
    developer: {
      title: '개발자 모드',
      localizationSection: '모든 앱 언어 (19)',
    },
    devPin: {
      gateTitle: '개발자 모드 PIN 입력',
      unlockBtn: '잠금 해제',
    },
  }),
  zh: makeTranslation('中文', {
    nav: {
      storefront: '商店',
      tracker: '订单追踪',
      admin: '销售后台',
      developer: '开发者模式',
      signIn: '登录',
      signOut: '退出',
    },
    storefront: {
      browseCatalog: '浏览目录',
      searchPlaceholder: '搜索游戏或金币...',
      allGenres: '全部',
      featuredTitles: '支持充值项目',
      topUpNow: '立即充值',
      bonusIncluded: '最高赠送',
    },
    checkout: {
      titlePrefix: '充值',
      completePurchase: '确认支付',
    },
    receipt: {
      title: '订单已确认',
      newTopUp: '完成',
    },
    admin: {
      title: '商户销售与实时账本',
      exportCsv: '导出 CSV',
    },
    developer: {
      title: '开发者模式与品牌定制',
      localizationSection: '全部应用语言 (19种)',
    },
    devPin: {
      gateTitle: '开发者模式 PIN 验证',
      unlockBtn: '解锁开发者模式',
      wrongPin: 'PIN 码错误，请重试。',
    },
  }),
  tr: makeTranslation('Türkçe', {
    nav: {
      storefront: 'Mağaza',
      tracker: 'Sipariş Takibi',
      admin: 'Yönetici Satışları',
      developer: 'Geliştirici Modu',
      signIn: 'Giriş Yap',
      signOut: 'Çıkış Yap',
    },
    storefront: {
      browseCatalog: 'Kataloğa Göz At',
      searchPlaceholder: 'Oyun veya jeton ara...',
      allGenres: 'Tümü',
      featuredTitles: 'Desteklenen Başlıklar',
      topUpNow: 'Yükle',
      bonusIncluded: 'Bonus:',
    },
    checkout: {
      titlePrefix: 'Yükle',
      completePurchase: 'Satın Almayı Tamamla',
    },
    admin: {
      title: 'Satış Paneli ve Canlı Kayıtlar',
      exportCsv: 'CSV Dışa Aktar',
    },
    developer: {
      title: 'Geliştirici Modu',
      localizationSection: 'Tüm Uygulama Dilleri (19)',
    },
    devPin: {
      gateTitle: 'Geliştirici Modu PIN Koruması',
      unlockBtn: 'Kilidi Aç',
    },
  }),
};
