#!/usr/bin/env node
/**
 * Crowffers — Suite de pruebas automatizadas v1.3 (Node.js sin dependencias externas)
 * Ejecución: node tests/run-tests.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  parseChocaleRss,
  parseBancoChileSabores,
  parseCuponaticValpo
} from '../scripts/fetch-sources.mjs';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const Seed = require(path.join(rootDir, 'js/seed-data.js'));
const Codes = require(path.join(rootDir, 'js/codes.js'));
const StoreLib = require(path.join(rootDir, 'js/store.js'));

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${err.stack || err.message}`);
  }
}

const REF_DATE = new Date(2026, 11, 4); // 2026-12-04 (local)

console.log('\nCrowffers — Pruebas Automatizadas v1.3\n');

// 1. Estados derivados y días restantes
test('Calcula correctamente estados: activo, por_vencer, vencido, agotado e inactivo', () => {
  const base = { active: true, maxRedemptions: 50, redemptionCount: 10 };

  const active = StoreLib.getCouponStatus({ ...base, expiresAt: '2026-12-20' }, REF_DATE, 7);
  assert.equal(active.status, 'activo');
  assert.equal(active.daysLeft, 16);
  assert.equal(active.canRedeem, true);

  const soon3 = StoreLib.getCouponStatus({ ...base, expiresAt: '2026-12-07' }, REF_DATE, 7);
  assert.equal(soon3.status, 'por_vencer');
  assert.equal(soon3.daysLeft, 3);
  assert.equal(soon3.label, 'Vence en 3 días');
  assert.equal(soon3.canRedeem, true);

  const soonToday = StoreLib.getCouponStatus({ ...base, expiresAt: '2026-12-04' }, REF_DATE, 7);
  assert.equal(soonToday.status, 'por_vencer');
  assert.equal(soonToday.daysLeft, 0);
  assert.equal(soonToday.label, 'Vence hoy');

  const expired = StoreLib.getCouponStatus({ ...base, expiresAt: '2026-12-03' }, REF_DATE, 7);
  assert.equal(expired.status, 'vencido');
  assert.equal(expired.canRedeem, false);

  const soldOut = StoreLib.getCouponStatus(
    { ...base, expiresAt: '2027-01-15', maxRedemptions: 40, redemptionCount: 40 },
    REF_DATE,
    7
  );
  assert.equal(soldOut.status, 'agotado');
  assert.equal(soldOut.canRedeem, false);

  const inactive = StoreLib.getCouponStatus(
    { ...base, active: false, expiresAt: '2027-01-15' },
    REF_DATE,
    7
  );
  assert.equal(inactive.status, 'inactivo');
  assert.equal(inactive.canRedeem, false);
});

// 2. Semilla, categorías con slug de color y métricas
test('Semilla carga 12 cupones y las 6 categorías tienen slug de color asignado', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });
  const metrics = store.getMetrics(REF_DATE);
  assert.equal(metrics.total, 12);
  assert.equal(metrics.por_vencer, 3);
  assert.equal(metrics.activo, 7);
  assert.equal(metrics.agotado, 1);
  assert.equal(metrics.vencido, 1);

  const slugs = new Set(Seed.CATEGORIES.map((c) => Seed.getCategorySlug(c)));
  assert.equal(slugs.size, 6);
});

// 3. CRUD y bloqueo de códigos duplicados
test('CRUD completo: crear, bloquear duplicado, editar, pausar y eliminar', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  const created = store.createCoupon({
    code: ' empanada15 ',
    store: 'Empanadas La Caleta',
    title: '15% OFF en empanadas de mariscos',
    category: 'Comida Rápida y Picadas',
    sector: 'Playa Ancha',
    offerType: 'percentage',
    discountValue: 15,
    expiresAt: '2027-01-30',
    maxRedemptions: 30,
    paymentMethods: ['BancoEstado', 'TNE']
  });
  assert.equal(created.ok, true);
  assert.equal(created.coupon.code, 'EMPANADA15');
  assert.equal(created.coupon.requiresStudentId, true);
  assert.deepEqual(created.coupon.paymentMethods, ['BancoEstado', 'TNE']);

  const dup = store.createCoupon({
    code: 'EMPANADA15',
    store: 'Otra Tienda',
    title: 'Duplicado',
    category: 'Comida Rápida y Picadas',
    sector: 'Cerro Alegre',
    offerType: '2x1',
    expiresAt: '2027-01-30'
  });
  assert.equal(dup.ok, false);

  const updated = store.updateCoupon(created.coupon.id, { discountValue: 20, discountLabel: '20% OFF' });
  assert.equal(updated.ok, true);
  assert.equal(updated.coupon.discountValue, 20);

  const toggled = store.toggleActive(created.coupon.id);
  assert.equal(toggled.coupon.active, false);

  const deleted = store.deleteCoupon(created.coupon.id);
  assert.equal(deleted.ok, true);
  assert.equal(store.getCoupons().length, 12);
});

// 4. Validador de canjes
test('Validador de canjes incrementa usos, detecta agotamiento y rechaza inválidos', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  const redeemOk = store.redeemCoupon('COMPLETO2X1', REF_DATE);
  assert.equal(redeemOk.ok, true);
  assert.equal(redeemOk.coupon.redemptionCount, 23);

  assert.equal(store.redeemCoupon('BARBERU6990', REF_DATE).ok, false);
  assert.equal(store.redeemCoupon('SUSHIVINA40', REF_DATE).ok, false);
  assert.equal(store.redeemCoupon('NOEXISTE999', REF_DATE).ok, false);
});

// 5. Filtros combinados + Mi Billetera
test('Filtros combinados y Mi Billetera (abiertos + tarjetas seleccionadas)', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  // Agregar un cupón exclusivo BancoEstado
  store.createCoupon({
    code: 'BESTADO40',
    store: 'Casaideas',
    title: '40% OFF con BancoEstado',
    category: 'Servicios y Extras',
    sector: 'Viña Centro',
    offerType: 'percentage',
    discountValue: 40,
    expiresAt: '2026-12-31',
    paymentMethods: ['BancoEstado']
  });

  // Sin tarjetas en Mi Billetera, solo deben aparecer los 'Abierto' (6 de los 12 semilla)
  store.setWallet([]);
  const openOnly = store.filterCoupons({ onlyWallet: true }, REF_DATE);
  assert.equal(openOnly.length, 6);

  // Con BancoEstado en Mi Billetera: 6 abiertos + 1 BancoEstado = 7
  store.toggleWalletMethod('BancoEstado');
  const withBe = store.filterCoupons({ onlyWallet: true }, REF_DATE);
  assert.equal(withBe.length, 7);
  assert.ok(withBe.some((x) => x.coupon.code === 'BESTADO40'));

  // Agregando TNE: 6 abiertos + 1 BancoEstado + 6 TNE = 13
  store.toggleWalletMethod('TNE');
  const withBeTne = store.filterCoupons({ onlyWallet: true }, REF_DATE);
  assert.equal(withBeTne.length, 13);

  // Filtro por fuente Instagram
  const igOnly = store.filterCoupons({ sourceType: 'Instagram' }, REF_DATE);
  assert.equal(igOnly.length, 3);
});

// 6. Bandeja de Pendientes (data/candidatos.json) y sincronización remota
test('Bandeja de Pendientes aprueba/descarta y valida los 24 candidatos reales en data/candidatos.json', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  const candDoc = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/candidatos.json'), 'utf8'));
  assert.ok(Array.isArray(candDoc.candidates));
  assert.equal(candDoc.candidates.length, 24);

  // Validar que cada candidato pasa validación de esquema de cupón
  for (const c of candDoc.candidates) {
    const errs = StoreLib.validateCouponFields(c);
    assert.deepEqual(errs, [], `Errores en ${c.id}: ${errs.join(', ')}`);
    assert.ok(c.sourceUrl && c.source, `Falta fuente en ${c.id}`);
  }

  store.setCandidates(candDoc.candidates);
  assert.equal(store.getPendingCandidates().length, 24);

  // Aprobar el primero -> pasa al catálogo y sale de pendientes
  const approved = store.approveCandidate('cand-001');
  assert.equal(approved.ok, true);
  assert.equal(store.getCoupons().length, 13);
  assert.equal(store.getPendingCandidates().length, 23);

  // Descartar el segundo -> sale de pendientes
  store.discardCandidate('cand-002');
  assert.equal(store.getPendingCandidates().length, 22);

  // Sincronización remota respeta ediciones locales si no es force
  const diskCatalog = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/cupones.json'), 'utf8'));
  const softSync = store.applyRemoteCatalog(diskCatalog, { force: false });
  assert.equal(softSync.applied, false);
  const hardSync = store.applyRemoteCatalog(diskCatalog, { force: true });
  assert.equal(hardSync.applied, true);
  assert.equal(store.getCoupons().length, 12);
});

// 7. Captura rápida de captions (Instagram / WhatsApp) y parsers de fuentes
test('Parser de captura rápida y parsers de fuentes (Chócale RSS, Banco de Chile, Cuponatic)', () => {
  const draft = StoreLib.parseCaptionToDraft(
    '¡25% OFF en cafés helados en Cerro Alegre de lunes a viernes! Muestra tu TNE o paga con BancoEstado. Código: VERANOCAFE',
    'https://instagram.com/cafemirador',
    REF_DATE
  );
  assert.equal(draft.code, 'VERANOCAFE');
  assert.equal(draft.discountValue, 25);
  assert.equal(draft.sector, 'Cerro Alegre');
  assert.equal(draft.category, 'Cafés y Helados');
  assert.equal(draft.sourceType, 'Instagram');
  assert.ok(draft.paymentMethods.includes('TNE'));
  assert.ok(draft.paymentMethods.includes('BancoEstado'));

  const rssSample = `<rss><channel><item><title>Descuentos delivery diciembre: hasta 40% en PedidosYa</title><link>https://chocale.cl/test</link><description>Promociones bancarias en PedidosYa y Rappi.</description></item></channel></rss>`;
  const rssItems = parseChocaleRss(rssSample, { id: 'chocale-rss', name: 'Chócale', sourceType: 'Web oficial' }, REF_DATE);
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].discountValue, 40);

  const bchHtml = `<div>Starbucks 30% dto. viernes presencial. Conoce Más.</div>`;
  const bchItems = parseBancoChileSabores(bchHtml, { id: 'bch', name: 'Banco de Chile', url: 'https://sitiospublicos.bancochile.cl/personas/beneficios/sabores' }, REF_DATE);
  assert.equal(bchItems.length, 1);
  assert.equal(bchItems[0].store, 'Starbucks');

  const cupHtml = `<a href="/descuento/123/tour-valparaiso-y-vina">Tour Valparaíso y Viña del Mar $25.000</a>`;
  const cupItems = parseCuponaticValpo(cupHtml, { id: 'cup', name: 'Cuponatic' }, REF_DATE);
  assert.equal(cupItems.length, 1);
});

// 8. Migración v1.1 -> v1.3 y validación JSON
test('Migración v1.1 -> v1.3 preserva ediciones y completa fuentes y medios de pago', () => {
  const legacyStorage = StoreLib.createMemoryStorage();
  legacyStorage.setItem(
    StoreLib.STORAGE_KEYS.catalog,
    JSON.stringify({
      schemaVersion: '1.1',
      coupons: [
        {
          id: 'crw-001',
          code: 'COMPLETO2X1',
          title: '2x1 en Completos Italianos XL',
          store: 'Fuente Porteña',
          category: 'Comida Rápida y Picadas',
          sector: 'Plan / Bellavista',
          offerType: '2x1',
          requiresStudentId: true,
          expiresAt: '2026-12-07',
          redemptionCount: 25
        }
      ]
    })
  );
  const migratedStore = StoreLib.createStore({ storage: legacyStorage, referenceDate: REF_DATE });
  const c = migratedStore.getCouponById('crw-001');
  assert.equal(migratedStore.getCatalog().schemaVersion, '1.3');
  assert.equal(c.redemptionCount, 25);
  assert.equal(c.sourceType, 'Instagram');
  assert.deepEqual(c.paymentMethods, ['TNE']);
});

// 9. Generadores Code 128B y QR Code ISO/IEC 18004 offline
test('Generadores Code 128B y QR Code producen SVG estándar offline válido', () => {
  const enc = Codes.encodeCode128B('MACHBANK30');
  assert.equal(enc.codes[0], 104);
  assert.equal(enc.codes[enc.codes.length - 1], 106);
  const barSvg = Codes.generateCode128SVG('MACHBANK30');
  assert.ok(barSvg.startsWith('<svg ') && barSvg.endsWith('</svg>'));

  const qr = Codes.encodeQRMatrix('MACHBANK30');
  assert.equal(qr.version, 1);
  assert.equal(qr.size, 21);
  const qrSvg = Codes.generateQRCodeSVG('MACHBANK30');
  assert.ok(qrSvg.startsWith('<svg ') && qrSvg.endsWith('</svg>'));
});

// 10. Verificación de data/fuentes.json y crowffers-standalone.html
test('data/fuentes.json y crowffers-standalone.html están íntegros y autocontenidos', () => {
  const sourcesDoc = JSON.parse(fs.readFileSync(path.join(rootDir, 'data/fuentes.json'), 'utf8'));
  assert.ok(Array.isArray(sourcesDoc.sources) && sourcesDoc.sources.length >= 10);

  const standalonePath = path.join(rootDir, 'crowffers-standalone.html');
  assert.ok(fs.existsSync(standalonePath));
  const html = fs.readFileSync(standalonePath, 'utf8');
  assert.ok(!html.includes('<link rel="stylesheet" href="styles.css"'));
  assert.ok(!html.includes('<script src="js/'));
  assert.ok(html.includes('CROWFFERS_EMBEDDED_CANDIDATES'));
  assert.ok(html.includes('MACHBANK30'));
});

console.log(`\nResultado: ${passed} pasaron, ${failed} fallaron.\n`);
if (failed > 0) process.exit(1);
