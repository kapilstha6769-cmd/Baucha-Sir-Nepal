import type {
  AutoDeliveryAvailabilityMap,
  GameTitle,
  StoreCategory,
  TopUpOrder,
} from '../types/domain.ts';
import {
  buildWhatsAppSupportUrl,
  formatCurrency,
  formatMaskedBuyerName,
  getDeliverySummaryLabel,
  getOrderStatusMeta,
  normalizeCustomDomainHost,
  normalizeGoogleVerificationToken,
} from './commerce.ts';

export const CATEGORY_DISPLAY: Array<{ key: StoreCategory; heading: string; summary: string }> = [
  {
    key: 'Special Items',
    heading: 'Special & Auto Vouchers',
    summary: 'Instant UniPin & PUBG UC redeem codes.',
  },
  {
    key: 'Games Topup & Credits',
    heading: 'Games Top-Up & Passes',
    summary: 'Direct UID recharge for Free Fire, PUBG/BGMI, MLBB, CODM, Clash of Clans & Roblox.',
  },
  {
    key: 'Gift Card & Codes',
    heading: 'Gift Cards & Codes',
    summary: 'Apple US, Garena Shell, Smile.One Coins & Roblox Gift Cards.',
  },
  {
    key: 'Subscription',
    heading: 'Subscriptions & Accounts',
    summary: 'Telegram Premium, Spotify, Netflix 4K & CapCut Pro memberships.',
  },
  {
    key: 'Live & Creator',
    heading: 'Live & Creator Coins',
    summary: 'TikTok Coins & live creator recharges in NPR.',
  },
];

export const NEPAL_TOPUP_GUIDES = [
  {
    id: 'esewa-uid-topup',
    title: 'How to Buy Game Top-Ups in Nepal with eSewa QR',
    summary:
      'Pick any pack in NPR, enter only your Player ID or Zone ID (no password required), scan the verified eSewa QR code, and paste your Transaction Code for instant verification.',
  },
  {
    id: 'auto-vs-manual',
    title: 'Auto Delivery vs. Manual Delivery Timing',
    summary:
      'UniPin Vouchers, PUBG UC Pins, Gift Cards, and linked API packs send automatically in seconds. Manual UID or account memberships complete within 5–15 minutes.',
  },
  {
    id: 'install-app',
    title: 'Install the BauuchaSirNepal App on Phone & Desktop',
    summary:
      'Tap Get App on Android Chrome, iPhone Safari (Share -> Add to Home Screen), or Desktop Chrome/Edge to install BauuchaSirNepal as a fast standalone app.',
  },
];

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeXml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function safeJsonForScript(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');
}

export interface PublicRecentOrderItem {
  id: string;
  buyerDisplayName: string;
  gameId: string;
  gameTitle: string;
  packageLabel: string;
  totalUsd: number;
  statusLabel: 'Completed' | 'Processing' | 'Action Needed' | 'Refunded';
  createdAt: string;
}

export function buildPublicRecentOrdersFeed(
  orders: TopUpOrder[],
  fallbackSeedOrders: TopUpOrder[],
  limit: number = 10
): PublicRecentOrderItem[] {
  const combined = [...orders];
  if (combined.length < limit) {
    const existingIds = new Set(combined.map((o) => o.id));
    for (const seed of fallbackSeedOrders) {
      if (!existingIds.has(seed.id)) {
        combined.push(seed);
      }
      if (combined.length >= limit) break;
    }
  }

  return combined.slice(0, limit).map((order) => ({
    id: String(order.id || ''),
    buyerDisplayName: formatMaskedBuyerName(order.buyerEmail, order.playerNickname, order.id),
    gameId: String(order.gameId || ''),
    gameTitle: String(order.gameTitle || 'Digital Top-Up'),
    packageLabel: String(order.packageLabel || ''),
    totalUsd: Number(order.totalUsd || 0),
    statusLabel: getOrderStatusMeta(order.status).label,
    createdAt: String(order.createdAt || new Date().toISOString()),
  }));
}

export interface ServerSeoPayload {
  brandName: string;
  title: string;
  description: string;
  keywords: string;
  canonicalPath: string;
  canonicalUrl: string;
  googleSiteVerification: string;
  jsonLdScript: string;
  fallbackRootHtml: string;
}

export function resolveCanonicalOrigin(input: {
  customDomain?: string;
  appOrigin?: string;
}): string {
  const customHost = normalizeCustomDomainHost(input.customDomain);
  if (customHost) {
    return `https://${customHost}`;
  }
  const rawOrigin = (input.appOrigin || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-z0-9.:-]+$/i.test(rawOrigin)) {
    return rawOrigin;
  }
  return '';
}

export function buildServerSeoAndCatalogHtml(input: {
  pathname: string;
  categoryParam?: string;
  games: GameTitle[];
  brandName: string;
  supportPhone: string;
  supportEmail: string;
  autoDeliveryMap: AutoDeliveryAvailabilityMap;
  appOrigin?: string;
  customDomain?: string;
  seoTitle?: string;
  seoDescription?: string;
  seoKeywords?: string;
  googleSiteVerification?: string;
}): ServerSeoPayload {
  const cleanBrand = (input.brandName || 'BauuchaSirNepal').trim();
  const cleanPath = input.pathname || '/';
  const productMatch = /^\/product\/([a-zA-Z0-9_-]+)\/?$/i.exec(cleanPath);
  const selectedProduct = productMatch
    ? input.games.find((g) => g.id === productMatch[1]) ?? null
    : null;

  const isTracker = cleanPath.startsWith('/track');
  const isRules = cleanPath.startsWith('/rules');
  const isCatalog = cleanPath === '/all-products';

  const defaultHomeTitle =
    typeof input.seoTitle === 'string' && input.seoTitle.trim()
      ? input.seoTitle.trim()
      : `${cleanBrand} — Instant Nepal Game Top-Ups & Gift Cards (NPR)`;
  const defaultHomeDescription =
    typeof input.seoDescription === 'string' && input.seoDescription.trim()
      ? input.seoDescription.trim()
      : `Buy Free Fire Diamonds, PUBG/BGMI UC, MLBB, Apple & Roblox Gift Cards, UniPin Vouchers & Subscriptions in NPR with verified eSewa QR at ${cleanBrand}.`;
  const keywords =
    typeof input.seoKeywords === 'string' && input.seoKeywords.trim()
      ? input.seoKeywords.trim()
      : `${cleanBrand}, BauchaSirNepal, Nepal game top-up, Free Fire diamond top up Nepal eSewa, PUBG UC Nepal NPR, MLBB diamond recharge Nepal, UniPin voucher Nepal, Apple gift card Nepal, Roblox Robux Nepal`;

  let title = defaultHomeTitle;
  let description = defaultHomeDescription;
  let canonicalPath = isCatalog ? '/all-products' : '/';

  if (selectedProduct) {
    const minUsd =
      selectedProduct.packages.length > 0
        ? Math.min(...selectedProduct.packages.map((p) => p.priceUsd))
        : 0.99;
    title = `${selectedProduct.title} Top-Up in NPR — ${cleanBrand}`;
    description = `Buy ${selectedProduct.title} (${selectedProduct.currencyName}) from ${formatCurrency(minUsd, 'NPR')} with ${selectedProduct.deliveryMode === 'manual' ? 'Manual 5–15 mins delivery' : 'Auto Delivery'} and verified eSewa QR at ${cleanBrand}.`;
    canonicalPath = `/product/${selectedProduct.id}`;
  } else if (isTracker) {
    title = `Track Top-Up Order Status — ${cleanBrand}`;
    description = `Check live status (Processing, Completed, or Action Needed) for your ${cleanBrand} game top-up, gift card PIN, or voucher order.`;
    canonicalPath = '/track';
  } else if (isRules) {
    title = `Rules, Refund & Safe UID Policy — ${cleanBrand}`;
    description = `Read ${cleanBrand} safety rules, Wrong-UID policy, instant auto delivery timing, and WhatsApp customer support in Nepal.`;
    canonicalPath = '/rules';
  }

  const origin = resolveCanonicalOrigin({
    customDomain: input.customDomain,
    appOrigin: input.appOrigin,
  });
  const canonicalUrl = origin ? `${origin}${canonicalPath}` : canonicalPath;
  const googleVerifyRaw = normalizeGoogleVerificationToken(input.googleSiteVerification);
  const googleMetaContent = googleVerifyRaw.endsWith('.html')
    ? ''
    : googleVerifyRaw;

  const jsonLdGraph = selectedProduct
    ? [
        {
          '@context': 'https://schema.org',
          '@type': 'Product',
          name: selectedProduct.title,
          brand: {
            '@type': 'Brand',
            name: selectedProduct.publisher,
          },
          description,
          category: selectedProduct.storeCategory || selectedProduct.genre,
          url: canonicalUrl,
          offers: {
            '@type': 'AggregateOffer',
            priceCurrency: 'NPR',
            lowPrice: String(
              Math.round(Math.min(...selectedProduct.packages.map((p) => p.priceUsd)) * 135)
            ),
            highPrice: String(
              Math.round(Math.max(...selectedProduct.packages.map((p) => p.priceUsd)) * 135)
            ),
            offerCount: selectedProduct.packages.length,
            availability: 'https://schema.org/InStock',
          },
        },
      ]
    : [
        {
          '@context': 'https://schema.org',
          '@type': 'Store',
          name: cleanBrand,
          description,
          url: canonicalUrl,
          currenciesAccepted: 'NPR, USD',
          paymentAccepted: 'eSewa QR',
          hasOfferCatalog: {
            '@type': 'OfferCatalog',
            name: `${cleanBrand} Digital Top-Up Catalog`,
            itemListElement: input.games.slice(0, 24).map((g, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: g.title,
              url: `${origin}/product/${g.id}`,
            })),
          },
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: NEPAL_TOPUP_GUIDES.map((guide) => ({
            '@type': 'Question',
            name: guide.title,
            acceptedAnswer: {
              '@type': 'Answer',
              text: guide.summary,
            },
          })),
        },
      ];

  const jsonLdScript = jsonLdGraph
    .map((obj) => `<script type="application/ld+json">${safeJsonForScript(obj)}</script>`)
    .join('\n    ');

  const waHref = buildWhatsAppSupportUrl(
    input.supportPhone,
    selectedProduct
      ? `Hi ${cleanBrand}! I need help with ${selectedProduct.title}.`
      : `Hi ${cleanBrand}! I need help ordering a top-up.`
  );

  const guidesHtml = `
      <section aria-label="Nepal Top-Up Guides & Help" style="margin-top:32px;padding-top:20px;border-top:1px solid rgba(148,163,184,0.25);">
        <h2>Nepal Top-Up Guides &amp; Safety Rules</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;">
          ${NEPAL_TOPUP_GUIDES.map(
            (g) => `
            <article style="border:1px solid rgba(148,163,184,0.25);border-radius:10px;padding:14px;">
              <h3 style="margin:0 0 6px;font-size:15px;">${escapeHtml(g.title)}</h3>
              <p style="margin:0;font-size:13px;line-height:1.5;opacity:0.85;">${escapeHtml(g.summary)}</p>
            </article>`
          ).join('')}
        </div>
      </section>`;

  const renderedSectionsHtml = selectedProduct
    ? `
      <main style="max-width:1100px;margin:0 auto;padding:24px 16px;font-family:system-ui,-apple-system,sans-serif;">
        <p><a href="/all-products">All Products</a> · <a href="/track">Track Order</a> · <a href="/rules">Rules &amp; Safety</a></p>
        <h1>${escapeHtml(selectedProduct.title)} (${escapeHtml(selectedProduct.currencyName)})</h1>
        <p>${escapeHtml(selectedProduct.description || description)}</p>
        <p><strong>Delivery:</strong> ${
          selectedProduct.deliveryMode === 'manual'
            ? 'Manual Delivery · 5–15 mins'
            : 'Auto Delivery · Instant'
        } · <strong>Account Safety:</strong> No game password is ever required for UID top-ups.</p>
        <h2>Available Packages in NPR</h2>
        <ul>
          ${selectedProduct.packages
            .map(
              (pkg) =>
                `<li>${escapeHtml(pkg.label)} — <strong>${escapeHtml(formatCurrency(pkg.priceUsd, 'NPR'))}</strong></li>`
            )
            .join('')}
        </ul>
        <p><a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp Support (${escapeHtml(input.supportPhone)})</a></p>
        ${guidesHtml}
      </main>`
    : `
      <main style="max-width:1200px;margin:0 auto;padding:24px 16px;font-family:system-ui,-apple-system,sans-serif;">
        <header style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid rgba(148,163,184,0.25);padding-bottom:14px;margin-bottom:24px;">
          <strong>${escapeHtml(cleanBrand)}</strong>
          <nav style="display:flex;flex-wrap:wrap;gap:14px;font-size:14px;">
            <a href="/all-products">All Products</a>
            <a href="/track">Track Order</a>
            <a href="/rules">Rules</a>
            <a href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp Support</a>
          </nav>
        </header>
        <h1>${escapeHtml(cleanBrand)} — Fast Game Top-Ups, Gift Cards &amp; Vouchers in NPR</h1>
        <p>${escapeHtml(description)}</p>
        <nav aria-label="Categories" style="display:flex;flex-wrap:wrap;gap:10px;margin:16px 0;font-size:13px;">
          <a href="/all-products">All Products</a>
          ${CATEGORY_DISPLAY.map(
            (cat) =>
              `<a href="/all-products?category=${encodeURIComponent(cat.key)}">${escapeHtml(cat.heading)}</a>`
          ).join('')}
        </nav>
        ${CATEGORY_DISPLAY.map((cat) => {
          const items = input.games.filter(
            (g) => (g.storeCategory ?? 'Games Topup & Credits') === cat.key
          );
          if (items.length === 0) return '';
          if (
            input.categoryParam &&
            input.categoryParam.toLowerCase() !== cat.key.toLowerCase()
          ) {
            return '';
          }
          return `
            <section style="margin-top:28px;">
              <h2>${escapeHtml(cat.heading)}</h2>
              <p>${escapeHtml(cat.summary)}</p>
              <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px;">
                ${items
                  .map((g) => {
                    const lowest =
                      g.packages.length > 0
                        ? Math.min(...g.packages.map((p) => p.priceUsd))
                        : 0.99;
                    const delivery = getDeliverySummaryLabel(g.deliveryMode, g.deliverySpeed);
                    return `
                      <article style="border:1px solid rgba(148,163,184,0.25);border-radius:10px;padding:14px;">
                        <div style="font-size:12px;opacity:0.75;">${escapeHtml(g.publisher)} · ${escapeHtml(delivery.modeLabel)} (${escapeHtml(delivery.etaLabel)})</div>
                        <h3 style="margin:6px 0;font-size:16px;"><a href="/product/${escapeHtml(g.id)}">${escapeHtml(g.title)}</a></h3>
                        <div>From <strong>${escapeHtml(formatCurrency(lowest, 'NPR'))}</strong> · ${g.packages.length} packs</div>
                      </article>
                    `;
                  })
                  .join('')}
              </div>
            </section>
          `;
        }).join('')}
        ${guidesHtml}
        <footer style="margin-top:36px;padding-top:16px;border-top:1px solid rgba(148,163,184,0.25);font-size:13px;">
          <p>Support: ${escapeHtml(input.supportPhone)} · ${escapeHtml(input.supportEmail)} · <a href="/sitemap.xml">Sitemap</a> · <a href="/rules">Terms &amp; Safety Rules</a></p>
        </footer>
      </main>`;

  return {
    brandName: cleanBrand,
    title,
    description,
    keywords,
    canonicalPath,
    canonicalUrl,
    googleSiteVerification: googleMetaContent,
    jsonLdScript,
    fallbackRootHtml: renderedSectionsHtml,
  };
}

export function buildSitemapXml(input: {
  origin: string;
  games: GameTitle[];
  updatedAt?: string;
}): string {
  const base = input.origin.replace(/\/+$/, '');
  const lastmod =
    input.updatedAt && !Number.isNaN(Date.parse(input.updatedAt))
      ? new Date(input.updatedAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  const staticRoutes: Array<{ path: string; priority: string; freq: string }> = [
    { path: '/', priority: '1.0', freq: 'daily' },
    { path: '/all-products', priority: '0.9', freq: 'daily' },
    { path: '/track', priority: '0.6', freq: 'weekly' },
    { path: '/rules', priority: '0.5', freq: 'monthly' },
  ];

  const categoryRoutes = CATEGORY_DISPLAY.map((cat) => ({
    path: `/all-products?category=${encodeURIComponent(cat.key)}`,
    priority: '0.8',
    freq: 'daily',
  }));

  const productRoutes = input.games.map((g) => ({
    path: `/product/${encodeURIComponent(g.id)}`,
    priority: '0.9',
    freq: 'daily',
  }));

  const urls = [...staticRoutes, ...categoryRoutes, ...productRoutes]
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(`${base}${entry.path}`)}</loc>
    <lastmod>${escapeXml(lastmod)}</lastmod>
    <changefreq>${entry.freq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

export function buildRobotsTxt(origin: string): string {
  const base = origin.replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /developer',
    ...(base ? [`Sitemap: ${base}/sitemap.xml`] : ['Sitemap: /sitemap.xml']),
    '',
  ].join('\n');
}

export function injectSsrIntoHtml(html: string, seo: ServerSeoPayload): string {
  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`);
  out = out.replace(
    /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="apple-mobile-web-app-title" content="${escapeHtml(seo.brandName)}" />`
  );
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(seo.description)}" />`
  );
  const hasKeywordsTag = /<meta\s+name="keywords"/i.test(out);
  if (hasKeywordsTag) {
    out = out.replace(
      /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="keywords" content="${escapeHtml(seo.keywords)}" />`
    );
  }
  out = out.replace(
    /<meta\s+property="og:site_name"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:site_name" content="${escapeHtml(seo.brandName)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(seo.title)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(seo.description)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(seo.title)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(seo.description)}" />`
  );

  const extraHeadTags = [
    ...(!hasKeywordsTag && seo.keywords
      ? [`<meta name="keywords" content="${escapeHtml(seo.keywords)}" />`]
      : []),
    `<link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />`,
    `<meta property="og:url" content="${escapeHtml(seo.canonicalUrl)}" />`,
    ...(seo.googleSiteVerification
      ? [
          `<meta name="google-site-verification" content="${escapeHtml(seo.googleSiteVerification)}" />`,
        ]
      : []),
    seo.jsonLdScript,
  ].join('\n    ');

  out = out.replace(/<\/head>/i, `    ${extraHeadTags}\n  </head>`);
  out = out.replace(
    '<div id="root"></div>',
    `<div id="root">${seo.fallbackRootHtml}</div>`
  );
  return out;
}
