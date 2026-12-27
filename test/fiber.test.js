import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFiber, fiberStatus, fiberSummary, findComposition, fiberClass } from '../src/fiber.js';

test('fibre classes, including recycled and blended names', () => {
  assert.equal(fiberClass('Organic Cotton'), 'natural'); assert.equal(fiberClass('recycled polyester'), 'synthetic');
  assert.equal(fiberClass('TENCEL™ Lyocell'), 'regenerated'); assert.equal(fiberClass('bamboo viscose'), 'regenerated');
  assert.equal(fiberClass('merino wool'), 'natural'); assert.equal(fiberClass('Elastane'), 'synthetic'); assert.equal(fiberClass('sorona'), 'unknown');
});

test('the brief’s shell example: 85% polyester + 5% elastane + 10% cotton reaches 90%', () => {
  const s = fiberStatus('85% polyester, 5% elastane, 10% cotton');
  assert.equal(s.status, 'over'); assert.equal(s.share, 90); assert.equal(s.natural, 10);
});

test('the review’s example: 80% polyester / 10% nylon / 10% cotton shows 90% synthetic', () => {
  const s = fiberStatus('80% polyester / 10% nylon / 10% cotton');
  assert.equal(s.share, 90); assert.equal(s.status, 'over');
  assert.equal(fiberSummary('80% polyester / 10% nylon / 10% cotton'), 'Main fabric 90% synthetic');
});

test('shell and lining stay separate; the lining never changes the main fabric’s share', () => {
  const t = 'Shell: 100% cotton. Lining: 100% polyester';
  const p = parseFiber(t);
  assert.equal(p.length, 2); assert.equal(p[0].part, 'Shell'); assert.ok(p[0].main); assert.equal(p[1].part, 'Lining'); assert.ok(!p[1].main);
  const s = fiberStatus(t); assert.equal(s.status, 'under'); assert.equal(s.share, 0);
  assert.equal(fiberSummary(t), 'Shell 0% synthetic · Lining 100% polyester');
});

test('rayon, modal and lyocell count only when she says so', () => {
  const t = '70% viscose, 30% polyester';
  assert.equal(fiberStatus(t).share, 30); assert.equal(fiberStatus(t).status, 'under');
  const s = fiberStatus(t, { countRegenerated: true }); assert.equal(s.share, 100); assert.equal(s.status, 'over');
  assert.equal(fiberStatus('95% modal, 5% elastane', { threshold: 5 }).status, 'over');
});

test('unclear blends are left unclassified, never guessed', () => {
  assert.equal(fiberStatus('60% polyester, 30% cotton').status, 'unclear'); // adds up to 90
  assert.equal(fiberStatus('90% sorona, 10% cotton').status, 'unclear');     // unknown fibre
  assert.equal(fiberStatus('soft knit').status, 'none'); assert.equal(fiberStatus('').status, 'none'); assert.equal(fiberStatus(undefined).status, 'none');
});

test('label layouts: fibre before the number, decimals, other parts', () => {
  assert.equal(fiberStatus('Cotton 98%, Elastane 2%').share, 2);
  assert.equal(fiberStatus('70% alpaca and 30% pima cotton').natural, 100); assert.equal(fiberStatus('92% Organic Cotton, 8% Spandex').share, 8);
  assert.equal(fiberStatus('62.5% polyester, 37.5% wool').share, 62.5);
  const p = parseFiber('Body: 55% linen, 45% cotton; Trim: 100% polyester; Pocket lining: 100% cotton');
  assert.deepEqual(p.map((x) => x.part), ['Body', 'Trim', 'Pocket lining']); assert.equal(fiberStatus('Body: 55% linen, 45% cotton; Trim: 100% polyester').share, 0);
});

test('finding a composition in a shop description or text read off a label photo', () => {
  assert.equal(findComposition('<p>Our softest knit yet.</p><ul><li>100% Organic Cotton</li><li>Machine wash cold</li></ul>'), '100% Organic Cotton');
  assert.equal(findComposition('Made in Portugal. 52% linen, 48% cotton. Wash cold.'), '52% linen, 48% cotton');
  assert.equal(fiberStatus(findComposition('MACHINE WASH COLD\nSHELL: 90% POLYESTER 10% WOOL\nLINING: 100% POLYESTER\nRN 12345')).share, 90);
  assert.equal(findComposition('Free shipping over $100. 30% off today.'), '');
});

import { readPage, blocked } from '../src/page.js';
test('a generic shop page: structured product data, sharing tags, and bot walls', () => {
  const html = `<html><head><title>Linen Shirt | Shop</title><meta property="og:site_name" content="Quince"><meta property="og:image" content="//cdn.x.com/a.jpg">
  <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"BreadcrumbList"},{"@type":"Product","name":"European Linen Shirt","brand":{"@type":"Brand","name":"Quince"},"color":"Blue Pinstripe","image":["https://cdn.x.com/1.jpg",{"@type":"ImageObject","url":"/img/2.jpg"}],"description":"Airy. 100% European linen. Machine wash.","offers":{"@type":"AggregateOffer","lowPrice":"39.90","priceCurrency":"USD"}}]}</script></head><body>` + 'x'.repeat(2000) + '</body></html>';
  const r = readPage(html, 'https://www.quince.com/women/linen-shirt');
  assert.equal(r.name, 'European Linen Shirt'); assert.equal(r.brand, 'Quince'); assert.equal(r.colorName, 'Blue Pinstripe'); assert.equal(r.listPrice, 39.9); assert.equal(r.fiber, '100% European linen');
  assert.deepEqual(r.images.slice(0, 3), ['https://cdn.x.com/1.jpg', 'https://www.quince.com/img/2.jpg', 'https://cdn.x.com/a.jpg']);
  const og = readPage('<title>Tee</title><meta content="Cool Tee" property="og:title"><meta property="og:image" content="https://a.b/c.png"><meta property="product:price:amount" content="24.00">' + 'x'.repeat(2000), 'https://a.b/p');
  assert.equal(og.name, 'Cool Tee'); assert.equal(og.listPrice, 24); assert.deepEqual(og.images, ['https://a.b/c.png']);
  assert.ok(blocked('<html><title>Access Denied</title></html>')); assert.ok(blocked('<html><head><title>Just a moment...</title></head>' + 'x'.repeat(3000))); assert.ok(!blocked(html));
});
