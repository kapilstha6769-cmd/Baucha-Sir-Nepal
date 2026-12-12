import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_GAMES, INITIAL_ORDERS } from '../data/seedData';
import type { TopUpOrder } from '../types/domain';
import {
  buildPublicRecentOrdersFeed,
  buildRobotsTxt,
  buildServerSeoAndCatalogHtml,
  buildSitemapXml,
  injectSsrIntoHtml,
} from './seoRenderer';

test('buildPublicRecentOrdersFeed masks buyer names cleanly and omits PII or PINs', () => {
  const customOrders: TopUpOrder[] = [
    {
      ...INITIAL_ORDERS[0],
      id: 'ord-live-901',
      buyerEmail: 'rohan.shrestha99@gmail.com',
      playerUid: '2194837104',
      voucherPin: 'SECRET-PIN-999',
      status: 'delivered',
    },
    {
      ...INITIAL_ORDERS[2],
      id: 'ord-live-902',
      buyerEmail: 'nisha_tamang@yahoo.com',
      status: 'flagged',
    },
  ];
  const feed = buildPublicRecentOrdersFeed(customOrders, INITIAL_ORDERS, 6);
  assert.equal(feed.length, 6);
  assert.equal(feed[0].buyerDisplayName, 'Rohan S.');
  assert.equal(feed[0].statusLabel, 'Completed');
  assert.equal(feed[1].buyerDisplayName, 'Nisha T.');
  assert.equal(feed[1].statusLabel, 'Action Needed');
  const serialized = JSON.stringify(feed);
  assert.equal(serialized.includes('gmail.com'), false);
  assert.equal(serialized.includes('SECRET-PIN-999'), false);
  assert.equal(serialized.includes('2194837104'), false);
});

test('buildServerSeoAndCatalogHtml renders product listings, guides, delivery badges, and JSON-LD without requiring JS', () => {
  const seo = buildServerSeoAndCatalogHtml({
    pathname: '/all-products',
    appOrigin: 'https://bauuchasirnepal.com',
    games: INITIAL_GAMES,
    brandName: 'BauuchaSirNepal',
    seoKeywords: 'BauuchaSirNepal, Nepal game top-up, eSewa Free Fire diamond',
    googleSiteVerification: 'AbcVerifyToken123',
    supportPhone: '+977 980-112-4700',
    supportEmail: 'bauchasir1@gmail.com',
    autoDeliveryMap: {},
  });
  assert.ok(seo.fallbackRootHtml.includes('Apple Gift Card (US)'));
  assert.ok(seo.fallbackRootHtml.includes('Auto Delivery'));
  assert.ok(seo.fallbackRootHtml.includes('Manual Delivery'));
  assert.ok(seo.fallbackRootHtml.includes('Rs.'));
  assert.ok(seo.fallbackRootHtml.includes('/all-products?category='));
  assert.ok(seo.fallbackRootHtml.includes('/rules'));
  assert.ok(seo.fallbackRootHtml.includes('How to Buy Game Top-Ups in Nepal with eSewa QR'));
  assert.ok(seo.jsonLdScript.includes('"@type":"Store"'));
  assert.ok(seo.jsonLdScript.includes('"@type":"FAQPage"'));

  const baseHtml =
    '<!doctype html><html><head><title>x</title><meta name="description" content="y" /><meta property="og:title" content="z" /><meta property="og:description" content="w" /></head><body><div id="root"></div></body></html>';
  const hydrated = injectSsrIntoHtml(baseHtml, seo);
  assert.ok(hydrated.includes('Free Fire'));
  assert.ok(hydrated.includes('application/ld+json'));
  assert.ok(hydrated.includes('<link rel="canonical" href="https://bauuchasirnepal.com/all-products" />'));
  assert.ok(
    hydrated.includes('<meta name="google-site-verification" content="AbcVerifyToken123" />')
  );
  assert.ok(hydrated.includes('<meta name="keywords"'));
});

test('buildServerSeoAndCatalogHtml escapes XSS characters in custom brand names and serves Product schema on /product/:id', () => {
  const seo = buildServerSeoAndCatalogHtml({
    pathname: '/product/free-fire',
    appOrigin: 'https://bauuchasirnepal.com',
    games: INITIAL_GAMES,
    brandName: 'Bauucha<script>alert(1)</script>',
    supportPhone: '+977 980-112-4700',
    supportEmail: 'bauchasir1@gmail.com',
    autoDeliveryMap: {},
  });
  assert.equal(seo.fallbackRootHtml.includes('<script>alert(1)'), false);
  assert.ok(seo.fallbackRootHtml.includes('https://wa.me/9779801124700'));
  assert.ok(seo.title.includes('Free Fire'));
  assert.ok(seo.jsonLdScript.includes('"@type":"Product"'));
});

test('buildSitemapXml and buildRobotsTxt generate valid XML sitemap and Search Console crawl directives', () => {
  const sitemap = buildSitemapXml({
    origin: 'https://bauuchasirnepal.com',
    games: INITIAL_GAMES,
  });
  assert.ok(sitemap.includes('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(sitemap.includes('<loc>https://bauuchasirnepal.com/</loc>'));
  assert.ok(sitemap.includes('<loc>https://bauuchasirnepal.com/all-products</loc>'));
  assert.ok(sitemap.includes('<loc>https://bauuchasirnepal.com/track</loc>'));
  assert.ok(sitemap.includes('<loc>https://bauuchasirnepal.com/rules</loc>'));
  assert.ok(sitemap.includes('<loc>https://bauuchasirnepal.com/product/free-fire</loc>'));

  const robots = buildRobotsTxt('https://bauuchasirnepal.com');
  assert.ok(robots.includes('User-agent: *'));
  assert.ok(robots.includes('Disallow: /developer'));
  assert.ok(robots.includes('Sitemap: https://bauuchasirnepal.com/sitemap.xml'));
});
