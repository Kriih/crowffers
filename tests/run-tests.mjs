#!/usr/bin/env node
/**
 * Crowffers — Suite de pruebas automatizadas (Node.js sin dependencias externas)
 * Ejecución: node tests/run-tests.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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

console.log('\nCrowffers — Pruebas Automatizadas\n');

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
  assert.equal(soonToday.canRedeem, true);

  const expired = StoreLib.getCouponStatus({ ...base, expiresAt: '2026-12-03' }, REF_DATE, 7);
  assert.equal(expired.status, 'vencido');
  assert.equal(expired.daysLeft, -1);
  assert.equal(expired.canRedeem, false);

  const soldOut = StoreLib.getCouponStatus(
    { ...base, expiresAt: '2027-01-15', maxRedemptions: 40, redemptionCount: 40 },
    REF_DATE,
    7
  );
  assert.equal(soldOut.status, 'agotado');
  assert.equal(soldOut.remaining, 0);
  assert.equal(soldOut.canRedeem, false);

  const inactive = StoreLib.getCouponStatus(
    { ...base, active: false, expiresAt: '2027-01-15' },
    REF_DATE,
    7
  );
  assert.equal(inactive.status, 'inactivo');
  assert.equal(inactive.canRedeem, false);
});

// 2. Semilla y métricas iniciales
test('Semilla carga 12 cupones con distribución esperada de estados', () => {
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
  assert.equal(metrics.available, 10);
});

// 3. CRUD y bloqueo de códigos duplicados
test('CRUD completo: crear, bloquear duplicado, editar, pausar y eliminar', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  // Crear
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
    requiresStudentId: true
  });
  assert.equal(created.ok, true);
  assert.equal(created.coupon.code, 'EMPANADA15');
  assert.equal(created.coupon.discountLabel, '15% OFF');
  assert.equal(store.getCoupons().length, 13);

  // Bloqueo de código duplicado (case-insensitive)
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
  assert.match(dup.error, /Ya existe un cupón/);

  // Bloqueo de duplicado al actualizar con código de otro cupón
  const dupUpdate = store.updateCoupon(created.coupon.id, { code: 'COMPLETO2X1' });
  assert.equal(dupUpdate.ok, false);

  // Actualizar título y valor
  const updated = store.updateCoupon(created.coupon.id, {
    title: '20% OFF en empanadas de pino y mariscos',
    discountValue: 20,
    discountLabel: '20% OFF'
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.coupon.discountValue, 20);

  // Toggle activo/inactivo
  const toggled = store.toggleActive(created.coupon.id);
  assert.equal(toggled.ok, true);
  assert.equal(toggled.coupon.active, false);

  // Eliminar
  const deleted = store.deleteCoupon(created.coupon.id);
  assert.equal(deleted.ok, true);
  assert.equal(store.getCoupons().length, 12);
});

// 4. Validador y registro de canjes
test('Validador de canjes incrementa usos, detecta agotamiento y rechaza inválidos', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  // Cupón válido (COMPLETO2X1: 22/80)
  const checkOk = store.validateRedemption('completo2x1', REF_DATE);
  assert.equal(checkOk.valid, true);
  assert.equal(checkOk.statusInfo.status, 'por_vencer');

  const redeemOk = store.redeemCoupon('COMPLETO2X1', REF_DATE);
  assert.equal(redeemOk.ok, true);
  assert.equal(redeemOk.coupon.redemptionCount, 23);
  assert.equal(redeemOk.remaining, 57);

  // Cupón agotado (BARBERU6990: 40/40)
  const redeemSoldOut = store.redeemCoupon('BARBERU6990', REF_DATE);
  assert.equal(redeemSoldOut.ok, false);
  assert.equal(redeemSoldOut.statusInfo.status, 'agotado');

  // Cupón vencido (SUSHIVINA40)
  const redeemExpired = store.redeemCoupon('SUSHIVINA40', REF_DATE);
  assert.equal(redeemExpired.ok, false);
  assert.equal(redeemExpired.statusInfo.status, 'vencido');

  // Cupón inexistente
  const redeemMissing = store.redeemCoupon('NOEXISTE999', REF_DATE);
  assert.equal(redeemMissing.ok, false);
  assert.equal(redeemMissing.coupon, null);

  // Transición automática a agotado en el último cupo
  const oneLeft = store.createCoupon({
    code: 'ULTIMOCUPO',
    store: 'Kiosko Test',
    title: 'Último cupo',
    category: 'Cafés y Helados',
    sector: 'Cerro Alegre',
    offerType: 'freebie',
    expiresAt: '2027-01-10',
    maxRedemptions: 1,
    redemptionCount: 0
  });
  assert.equal(oneLeft.ok, true);
  const firstRedeem = store.redeemCoupon('ULTIMOCUPO', REF_DATE);
  assert.equal(firstRedeem.ok, true);
  assert.equal(firstRedeem.statusInfo.status, 'agotado');
  const secondRedeem = store.redeemCoupon('ULTIMOCUPO', REF_DATE);
  assert.equal(secondRedeem.ok, false);
});

// 5. Filtros combinados y favoritos
test('Filtros combinados: búsqueda, categoría, sector, tipo, solo TNE, guardados y estado', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  // Solo TNE
  const tneOnly = store.filterCoupons({ onlyTne: true }, REF_DATE);
  assert.equal(tneOnly.length, 6);
  assert.ok(tneOnly.every((x) => x.coupon.requiresStudentId));

  // Categoría + Sector
  const cerroCafe = store.filterCoupons(
    { category: 'Cafés y Helados', sector: 'Cerro Alegre' },
    REF_DATE
  );
  assert.equal(cerroCafe.length, 1);
  assert.equal(cerroCafe[0].coupon.code, 'MIRADOR3990');

  // Tipo de oferta grupal
  const groupDeals = store.filterCoupons({ offerType: 'group' }, REF_DATE);
  assert.equal(groupDeals.length, 1);
  assert.equal(groupDeals[0].coupon.code, 'CHORRI3AMIGOS');

  // Favoritos
  assert.equal(store.toggleFavorite('crw-001'), true);
  assert.equal(store.toggleFavorite('crw-005'), true);
  const favs = store.filterCoupons({ onlyFavorites: true, query: 'insomnia' }, REF_DATE);
  assert.equal(favs.length, 1);
  assert.equal(favs[0].coupon.code, 'INSOMNIA2X1');

  // Estado vencido
  const expiredOnly = store.filterCoupons({ status: 'vencido' }, REF_DATE);
  assert.equal(expiredOnly.length, 1);
  assert.equal(expiredOnly[0].coupon.code, 'SUSHIVINA40');

  // Filtro por tipo de fuente y búsqueda por texto de fuente
  const igOnly = store.filterCoupons({ sourceType: 'Instagram' }, REF_DATE);
  assert.equal(igOnly.length, 3);
  assert.ok(igOnly.every((x) => x.coupon.sourceType === 'Instagram'));

  const bySourceQuery = store.filterCoupons({ query: 'Teatro Condell' }, REF_DATE);
  assert.equal(bySourceQuery.length, 1);
  assert.equal(bySourceQuery[0].coupon.code, 'INSOMNIA2X1');
});

// 6. Importación / Exportación JSON y validación de data/cupones.json
test('Exportación/Importación JSON valida formato, fuente/origen y migración v1.1 -> v1.2', () => {
  const store = StoreLib.createStore({
    storage: StoreLib.createMemoryStorage(),
    referenceDate: REF_DATE
  });

  const exported = store.exportJSON();
  const parsed = JSON.parse(exported);
  assert.equal(parsed.schemaVersion, '1.2');
  assert.equal(parsed.coupons.length, 12);
  assert.ok(parsed.coupons.every((c) => Boolean(c.sourceType && c.source)));

  // Archivo estático data/cupones.json
  const diskJson = fs.readFileSync(path.join(rootDir, 'data/cupones.json'), 'utf8');
  const importDisk = store.importJSON(diskJson);
  assert.equal(importDisk.ok, true);
  assert.equal(importDisk.count, 12);

  // Migración no destructiva desde v1.1 guardado en localStorage sin campos de fuente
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
          expiresAt: '2026-12-07',
          redemptionCount: 25
        }
      ]
    })
  );
  const migratedStore = StoreLib.createStore({ storage: legacyStorage, referenceDate: REF_DATE });
  const migratedCoupon = migratedStore.getCouponById('crw-001');
  assert.equal(migratedStore.getCatalog().schemaVersion, '1.2');
  assert.equal(migratedCoupon.redemptionCount, 25); // preserva edición del usuario
  assert.equal(migratedCoupon.sourceType, 'Instagram'); // completa fuente
  assert.ok(migratedCoupon.source.includes('@fuenteportena.valpo'));

  // CRUD con campos de fuente personalizados
  const custom = migratedStore.createCoupon({
    code: 'ORIGEN99',
    store: 'Café del Puerto',
    title: '10% OFF en café filtrado',
    category: 'Cafés y Helados',
    sector: 'Cerro Alegre',
    offerType: 'percentage',
    discountValue: 10,
    expiresAt: '2027-02-01',
    sourceType: 'Comunidad',
    source: 'Dato grupo WhatsApp UTFSM',
    sourceUrl: 'ejemplo.cl/post-cafe'
  });
  assert.equal(custom.ok, true);
  assert.equal(custom.coupon.sourceType, 'Comunidad');
  assert.equal(custom.coupon.source, 'Dato grupo WhatsApp UTFSM');
  assert.equal(custom.coupon.sourceUrl, 'https://ejemplo.cl/post-cafe');

  // Rechaza JSON malformado
  const badSyntax = store.importJSON('{ invalid json');
  assert.equal(badSyntax.ok, false);

  // Rechaza códigos duplicados dentro del JSON
  const badDup = store.importJSON({
    schemaVersion: '1.1',
    coupons: [
      { code: 'DUP1', title: 'A', store: 'S1', category: Seed.CATEGORIES[0], sector: Seed.SECTORS[0], offerType: '2x1', expiresAt: '2027-01-01' },
      { code: 'dup1', title: 'B', store: 'S2', category: Seed.CATEGORIES[0], sector: Seed.SECTORS[0], offerType: '2x1', expiresAt: '2027-01-01' }
    ]
  });
  assert.equal(badDup.ok, false);
  assert.ok(badDup.errors.some((e) => /duplicado/i.test(e)));
});

// 7. Generador Code 128B offline
test('Generador Code 128B produce checksum correcto y SVG válido', () => {
  const enc = Codes.encodeCode128B('COMPLETO2X1');
  assert.equal(enc.codes[0], 104); // Start B
  assert.equal(enc.codes[enc.codes.length - 1], 106); // Stop
  // Exact module length: Start(11) + 11 chars * 11 + checksum(11) + Stop(13) = 156 modules
  assert.equal(enc.totalModules, 11 + 11 * 11 + 11 + 13);

  const svg = Codes.generateCode128SVG('COMPLETO2X1');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(svg.includes('COMPLETO2X1'));
  assert.ok(svg.includes('<path d="M'));

  // Sanitiza acentos sin fallar
  const accentSvg = Codes.generateCode128SVG('CAFÉ-ÑOÑO');
  assert.ok(accentSvg.includes('CAFE-NONO'));
});

// 8. Generador QR Code ISO/IEC 18004 offline
test('Generador QR Code produce matriz estándar (finder, timing, quiet zone) y SVG válido', () => {
  const qr = Codes.encodeQRMatrix('COMPLETO2X1');
  assert.equal(qr.version, 1);
  assert.equal(qr.size, 21);

  // Verifica los 3 finder patterns (centro 3x3 oscuro y borde 7x7 oscuro)
  const checkFinder = (top, left) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const expected =
          r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)
            ? 1
            : 0;
        assert.equal(qr.matrix[top + r][left + c], expected);
      }
    }
  };
  checkFinder(0, 0);
  checkFinder(0, qr.size - 7);
  checkFinder(qr.size - 7, 0);

  // Verifica timing patterns (fila 6 y columna 6 alternan)
  for (let i = 8; i < qr.size - 8; i++) {
    assert.equal(qr.matrix[6][i], i % 2 === 0 ? 1 : 0);
    assert.equal(qr.matrix[i][6], i % 2 === 0 ? 1 : 0);
  }

  // Verifica módulo oscuro fijo (size - 8, 8)
  assert.equal(qr.matrix[qr.size - 8][8], 1);

  // Auto-escala a versión mayor para payloads largos con UTF-8
  const longQr = Codes.encodeQRMatrix('CROWFFERS|Valparaíso|CHORRI3AMIGOS|30% OFF en Chorrillana Gigante');
  assert.ok(longQr.version >= 4);
  assert.equal(longQr.size, 17 + longQr.version * 4);

  const svg = Codes.generateQRCodeSVG('COMPLETO2X1');
  assert.ok(svg.startsWith('<svg '));
  assert.ok(svg.endsWith('</svg>'));
  assert.ok(svg.includes('viewBox="0 0 29 29"')); // 21 + 4*2 quiet zone
});

// 9. Verificación de archivo autocontenido crowffers-standalone.html
test('crowffers-standalone.html existe y está 100% autocontenido sin scripts/CSS externos', () => {
  const standalonePath = path.join(rootDir, 'crowffers-standalone.html');
  assert.ok(fs.existsSync(standalonePath), 'Falta crowffers-standalone.html (ejecuta node scripts/build-standalone.mjs)');
  const html = fs.readFileSync(standalonePath, 'utf8');
  assert.ok(!html.includes('<link rel="stylesheet" href="styles.css"'));
  assert.ok(!html.includes('<script src="js/'));
  assert.ok(html.includes('CrowffersCodes'));
  assert.ok(html.includes('CrowffersStore'));
});

console.log(`\nResultado: ${passed} pasaron, ${failed} fallaron.\n`);
if (failed > 0) process.exit(1);
