/**
 * Crowffers — Capa de Estado, Reglas de Negocio, Mi Billetera, Bandeja de Pendientes,
 * Captura Rápida de Captions, Sincronización con Repo y CRUD/JSON v1.3.
 * Compatible con navegador (file:// y HTTP/GitHub Pages) y Node.js (pruebas).
 */
(function (root, factory) {
  const seedMod =
    typeof module === 'object' && module.exports
      ? require('./seed-data.js')
      : root.CrowffersSeed;
  const exportsObj = factory(seedMod);
  if (typeof module === 'object' && module.exports) {
    module.exports = exportsObj;
  }
  root.CrowffersStore = exportsObj;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (Seed) {
  const STORAGE_KEYS = {
    catalog: 'crowffers_catalog_v1',
    favorites: 'crowffers_favorites_v1',
    theme: 'crowffers_theme_v1',
    wallet: 'crowffers_wallet_v1',
    walletOnly: 'crowffers_wallet_only_v1',
    discardedCandidates: 'crowffers_discarded_candidates_v1',
    localDirty: 'crowffers_local_dirty_v1'
  };

  function normalizeCode(code) {
    return String(code == null ? '' : code)
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
  }

  function formatCLP(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return '$0';
    return '$' + Math.round(num).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function parseISODateLocal(isoStr) {
    if (typeof isoStr !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoStr.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const d = new Date(year, month, day);
    if (d.getFullYear() !== year || d.getMonth() !== month || d.getDate() !== day) {
      return null;
    }
    return d;
  }

  function startOfLocalDay(date) {
    const d = date instanceof Date ? date : new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function diffDaysLocal(targetDate, refDate) {
    const msPerDay = 86400000;
    const t = Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const r = Date.UTC(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
    return Math.round((t - r) / msPerDay);
  }

  function getCouponStatus(coupon, referenceDate, expiringSoonDays) {
    const soonThreshold = Number.isFinite(Number(expiringSoonDays)) ? Number(expiringSoonDays) : 7;
    const ref = startOfLocalDay(referenceDate instanceof Date ? referenceDate : new Date());
    const expDate = parseISODateLocal(coupon && coupon.expiresAt);
    const daysLeft = expDate ? diffDaysLocal(expDate, ref) : null;
    const maxR = Number(coupon && coupon.maxRedemptions) || 0;
    const usedR = Number(coupon && coupon.redemptionCount) || 0;
    const remaining = maxR > 0 ? Math.max(0, maxR - usedR) : null;

    if (!coupon || coupon.active === false) {
      return {
        status: 'inactivo',
        label: 'Inactivo',
        shortLabel: 'Inactivo',
        daysLeft,
        remaining,
        canRedeem: false
      };
    }

    if (daysLeft !== null && daysLeft < 0) {
      return {
        status: 'vencido',
        label: 'Vencido',
        shortLabel: 'Vencido',
        daysLeft,
        remaining,
        canRedeem: false
      };
    }

    if (maxR > 0 && usedR >= maxR) {
      return {
        status: 'agotado',
        label: 'Agotado',
        shortLabel: 'Agotado',
        daysLeft,
        remaining: 0,
        canRedeem: false
      };
    }

    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= soonThreshold) {
      let label = `Vence en ${daysLeft} días`;
      if (daysLeft === 0) label = 'Vence hoy';
      else if (daysLeft === 1) label = 'Vence mañana';
      return {
        status: 'por_vencer',
        label,
        shortLabel: 'Por vencer',
        daysLeft,
        remaining,
        canRedeem: true
      };
    }

    return {
      status: 'activo',
      label: 'Activo',
      shortLabel: 'Activo',
      daysLeft,
      remaining,
      canRedeem: true
    };
  }

  function suggestDiscountLabel(offerType, discountValue, groupMinPeople) {
    const val = Number(discountValue);
    switch (offerType) {
      case 'percentage':
        return Number.isFinite(val) && val > 0 ? `${val}% OFF` : '% OFF';
      case 'fixed':
        return Number.isFinite(val) && val > 0 ? `${formatCLP(val)} OFF` : 'Descuento CLP';
      case '2x1':
        return '2x1';
      case 'freebie':
        return 'Extra Gratis';
      case 'combo':
        return Number.isFinite(val) && val > 0 ? `Combo ${formatCLP(val)}` : 'Combo U';
      case 'group': {
        const people = Number(groupMinPeople) >= 2 ? Number(groupMinPeople) : 3;
        if (Number.isFinite(val) && val > 0) return `${val}% OFF · ${people}+ amigos`;
        return `Grupal ${people}+`;
      }
      default:
        return 'Oferta';
    }
  }

  function sanitizeUrl(url) {
    const trimmed = String(url == null ? '' : url).trim();
    if (!trimmed) return '';
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return 'https://' + trimmed;
  }

  function normalizePaymentMethods(rawMethods, requiresStudentId) {
    let list = [];
    if (Array.isArray(rawMethods)) {
      list = rawMethods
        .map((m) => String(m == null ? '' : m).trim())
        .filter(Boolean);
    } else if (typeof rawMethods === 'string' && rawMethods.trim()) {
      list = rawMethods
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
    }
    if (requiresStudentId && !list.includes('TNE')) {
      list.unshift('TNE');
    }
    list = Array.from(new Set(list));
    if (list.length > 1 && list.includes('Abierto')) {
      list = list.filter((m) => m !== 'Abierto');
    }
    if (list.length === 0) {
      list = [requiresStudentId ? 'TNE' : 'Abierto'];
    }
    return list;
  }

  function couponMatchesWallet(coupon, walletMethods) {
    const methods = normalizePaymentMethods(coupon.paymentMethods, coupon.requiresStudentId);
    if (methods.includes('Abierto')) return true;
    const wallet = Array.isArray(walletMethods) ? walletMethods : [];
    return methods.some((m) => wallet.includes(m));
  }

  function normalizeCoupon(raw, fallbackId) {
    const nowISO = new Date().toISOString();
    const offerType = String(raw.offerType || 'percentage').trim();
    const discountValue =
      raw.discountValue === '' || raw.discountValue === null || raw.discountValue === undefined
        ? null
        : Number(raw.discountValue);
    const groupMinPeople =
      offerType === 'group' && raw.groupMinPeople !== '' && raw.groupMinPeople != null
        ? Math.max(2, Math.round(Number(raw.groupMinPeople)))
        : null;
    const minPurchase = Math.max(0, Math.round(Number(raw.minPurchase) || 0));
    const maxRedemptions = Math.max(0, Math.round(Number(raw.maxRedemptions) || 0));
    const redemptionCount = Math.max(0, Math.round(Number(raw.redemptionCount) || 0));
    const discountLabel =
      String(raw.discountLabel || '').trim() ||
      suggestDiscountLabel(offerType, discountValue, groupMinPeople);

    const paymentMethods = normalizePaymentMethods(raw.paymentMethods, Boolean(raw.requiresStudentId));
    const requiresStudentId = Boolean(raw.requiresStudentId) || paymentMethods.includes('TNE');

    return {
      id: String(raw.id || fallbackId || `crw-${Date.now()}-${Math.floor(Math.random() * 1000)}`),
      code: normalizeCode(raw.code),
      title: String(raw.title || '').trim(),
      store: String(raw.store || '').trim(),
      category: String(raw.category || Seed.CATEGORIES[0]).trim(),
      sector: String(raw.sector || Seed.SECTORS[0]).trim(),
      offerType,
      discountValue: Number.isFinite(discountValue) ? discountValue : null,
      discountLabel,
      groupMinPeople: Number.isFinite(groupMinPeople) ? groupMinPeople : null,
      minPurchase,
      requiresStudentId,
      paymentMethods,
      redemptionChannel: ['presencial', 'online', 'ambos'].includes(raw.redemptionChannel)
        ? raw.redemptionChannel
        : 'presencial',
      validSchedule: String(raw.validSchedule || 'Consultar horario en local').trim(),
      address: String(raw.address || '').trim(),
      mapsUrl: sanitizeUrl(raw.mapsUrl),
      contactUrl: sanitizeUrl(raw.contactUrl),
      contactLabel: String(raw.contactLabel || '').trim(),
      sourceType: String(raw.sourceType || '').trim(),
      source: String(raw.source || '').trim(),
      sourceUrl: sanitizeUrl(raw.sourceUrl),
      expiresAt: String(raw.expiresAt || '').trim(),
      maxRedemptions,
      redemptionCount,
      active: raw.active !== false,
      featured: Boolean(raw.featured),
      notes: String(raw.notes || '').trim(),
      createdAt: raw.createdAt || nowISO,
      updatedAt: nowISO
    };
  }

  function validateCouponFields(coupon) {
    const errors = [];
    if (!coupon.code || coupon.code.length < 3) {
      errors.push('El código del cupón debe tener al menos 3 caracteres.');
    }
    if (!/^[A-Z0-9_-]+$/.test(coupon.code)) {
      errors.push('El código solo puede contener letras, números, guiones (-) o guion bajo (_).');
    }
    if (!coupon.title) errors.push('El título de la oferta es obligatorio.');
    if (!coupon.store) errors.push('El nombre de la tienda es obligatorio.');
    if (!coupon.category) errors.push('La categoría es obligatoria.');
    if (!coupon.sector) errors.push('El sector/barrio es obligatorio.');
    if (!parseISODateLocal(coupon.expiresAt)) {
      errors.push('La fecha de vencimiento debe tener formato válido (AAAA-MM-DD).');
    }
    const validOfferTypes = Seed.OFFER_TYPES.map((o) => o.value);
    if (!validOfferTypes.includes(coupon.offerType)) {
      errors.push(`Tipo de oferta no reconocido: ${coupon.offerType}`);
    }
    if (coupon.offerType === 'percentage' && coupon.discountValue != null) {
      if (coupon.discountValue <= 0 || coupon.discountValue > 100) {
        errors.push('El porcentaje de descuento debe estar entre 1 y 100.');
      }
    }
    if (coupon.maxRedemptions > 0 && coupon.redemptionCount > coupon.maxRedemptions) {
      errors.push('Los canjes usados no pueden superar el cupo máximo.');
    }
    return errors;
  }

  function validateImportPayload(raw) {
    let parsed;
    if (typeof raw === 'string') {
      try {
        parsed = JSON.parse(raw);
      } catch (err) {
        return { ok: false, errors: [`JSON inválido: ${err.message}`] };
      }
    } else if (raw && typeof raw === 'object') {
      parsed = raw;
    } else {
      return { ok: false, errors: ['El archivo debe contener un objeto JSON válido.'] };
    }

    if (!Array.isArray(parsed.coupons)) {
      return { ok: false, errors: ['El JSON debe incluir un arreglo "coupons".'] };
    }

    const errors = [];
    const seenCodes = new Set();
    const seenIds = new Set();
    const normalizedCoupons = [];

    parsed.coupons.forEach((item, index) => {
      if (!item || typeof item !== 'object') {
        errors.push(`Cupón #${index + 1}: formato inválido.`);
        return;
      }
      const fallbackId = `crw-imp-${String(index + 1).padStart(3, '0')}`;
      const normalized = normalizeCoupon(item, fallbackId);
      const itemErrors = validateCouponFields(normalized);
      if (itemErrors.length > 0) {
        errors.push(`Cupón #${index + 1} (${normalized.code || 'sin código'}): ${itemErrors.join(' ')}`);
      }
      if (normalized.code) {
        if (seenCodes.has(normalized.code)) {
          errors.push(`Código duplicado en el archivo: ${normalized.code}`);
        }
        seenCodes.add(normalized.code);
      }
      if (seenIds.has(normalized.id)) {
        normalized.id = `${normalized.id}-${index + 1}`;
      }
      seenIds.add(normalized.id);
      normalizedCoupons.push(normalized);
    });

    if (errors.length > 0) {
      return { ok: false, errors };
    }

    const settings = Object.assign(
      {
        appName: 'Crowffers',
        city: 'Valparaíso, Chile',
        currency: 'CLP',
        expiringSoonDays: 7
      },
      parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}
    );

    return {
      ok: true,
      catalog: {
        schemaVersion: String(parsed.schemaVersion || '1.3'),
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        settings,
        coupons: normalizedCoupons
      }
    };
  }

  /**
   * Parser inteligente para Captura Rápida de texto/caption (Instagram, WhatsApp, webs).
   */
  function parseCaptionToDraft(rawText, rawUrl, referenceDate) {
    const text = String(rawText || '').trim();
    const url = sanitizeUrl(rawUrl);
    const now = referenceDate instanceof Date ? referenceDate : new Date();
    const lower = text.toLowerCase();

    // Tipo de fuente según URL o texto
    let sourceType = 'Comunidad';
    let source = 'Captura rápida';
    if (/instagram\.com/i.test(url) || /@[a-z0-9._]{3,}/i.test(text)) {
      sourceType = 'Instagram';
      const handleMatch = /@([a-z0-9._]{3,})/i.exec(text) || /instagram\.com\/([a-z0-9._]+)/i.exec(url);
      source = handleMatch ? `Instagram @${handleMatch[1]}` : 'Post Instagram';
    } else if (/wa\.me|whatsapp/i.test(url) || /whatsapp/i.test(lower)) {
      sourceType = 'WhatsApp';
      source = 'Difusión WhatsApp';
    } else if (url) {
      sourceType = 'Web oficial';
      try {
        source = `Web ${new URL(url).hostname.replace(/^www\./, '')}`;
      } catch (_e) {
        source = 'Sitio web';
      }
    }

    // Descuento y tipo de oferta
    let offerType = 'percentage';
    let discountValue = null;
    let discountLabel = '';
    let groupMinPeople = null;

    const groupMatch = /(\d)\s*\+\s*(?:amigos|personas)/i.exec(text);
    const pctMatch = /(\d{1,2})\s*%\s*(?:off|dcto|dto|descuento|de descuento)?/i.exec(text);
    const clpMatch = /\$\s*(\d{1,3}(?:\.\d{3})+|\d{4,6})/.exec(text);

    if (groupMatch) {
      offerType = 'group';
      groupMinPeople = Number(groupMatch[1]);
      if (pctMatch) discountValue = Number(pctMatch[1]);
      discountLabel = suggestDiscountLabel(offerType, discountValue, groupMinPeople);
    } else if (/\b2\s*[x×]\s*1\b/i.test(text)) {
      offerType = '2x1';
      discountLabel = '2x1';
    } else if (pctMatch) {
      offerType = 'percentage';
      discountValue = Number(pctMatch[1]);
      discountLabel = `${discountValue}% OFF`;
    } else if (clpMatch) {
      const val = Number(clpMatch[1].replace(/\./g, ''));
      offerType = /off|dto|dcto|descuento/i.test(lower) ? 'fixed' : 'combo';
      discountValue = val;
      discountLabel = suggestDiscountLabel(offerType, val);
    } else if (/gratis|free|regalo/i.test(lower)) {
      offerType = 'freebie';
      discountLabel = 'Extra Gratis';
    }

    // Código promocional explícito
    let code = '';
    const codeMatch = /(?:c[oó]digo|cup[oó]n|code)\s*[:#-]?\s*([A-Z0-9_-]{4,24})/i.exec(text);
    if (codeMatch) {
      code = normalizeCode(codeMatch[1]);
    } else {
      const cleanSeed = text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '')
        .slice(0, 10);
      code = `CRW-${cleanSeed || 'PROMO'}`;
    }

    // Medios de pago detectados
    const detectedPayments = [];
    const paymentMatchers = [
      ['TNE', /\btne\b|credencial\s+universit|estudiante/i],
      ['BancoEstado', /banco\s*estado|cuentarut|cuenta\s*rut/i],
      ['Banco de Chile / FAN', /banco\s*de\s*chile|cuenta\s*fan|tarjetas?\s+del\s+chile/i],
      ['MACH', /\bmach\b|machbank/i],
      ['Tenpo', /\btenpo\b/i],
      ['Mercado Pago', /mercado\s*pago/i],
      ['Santander', /\bsantander\b/i],
      ['BCI', /\bbci\b(?!.*lider)/i],
      ['CMR Falabella', /\bcmr\b|falabella/i],
      ['Lider BCI', /lider\s*bci/i],
      ['Entel', /\bentel\b/i],
      ['Movistar', /\bmovistar\b/i],
      ['WOM', /\bwom\b/i]
    ];
    for (const [label, re] of paymentMatchers) {
      if (re.test(text)) detectedPayments.push(label);
    }
    if (detectedPayments.length === 0) detectedPayments.push('Abierto');

    // Categoría
    let category = 'Comida Rápida y Picadas';
    if (/caf[eé]|coffee|starbucks|helad|gelato|brownie|dunkin/i.test(lower)) category = 'Cafés y Helados';
    else if (/cine|teatro|insomnia|museo|lancha|concierto|entrada|panorama/i.test(lower)) category = 'Panoramas y Cultura';
    else if (/ropa|vintage|polera|chaqueta|tienda|zapatilla|casaideas/i.test(lower)) category = 'Ropa y Vintage';
    else if (/surf|playa|bici|gym|deporte|kayak/i.test(lower)) category = 'Playa y Deporte';
    else if (/barber|corte|farmacia|impresi|librer|peluquer/i.test(lower)) category = 'Servicios y Extras';

    // Sector
    let sector = 'Plan / Bellavista';
    if (/cerro\s*alegre/i.test(lower)) sector = 'Cerro Alegre';
    else if (/cerro\s*concepci[oó]n/i.test(lower)) sector = 'Cerro Concepción';
    else if (/pedro\s*montt|plaza\s*victoria/i.test(lower)) sector = 'Plaza Victoria / Pedro Montt';
    else if (/playa\s*ancha/i.test(lower)) sector = 'Playa Ancha';
    else if (/re[ñn]aca/i.test(lower)) sector = 'Reñaca';
    else if (/vi[ñn]a/i.test(lower)) sector = 'Viña Centro';
    else if (/delivery|pedidosya|rappi|online|web/i.test(lower)) sector = 'Online / Delivery';

    // Tienda y título (primera línea o resumen)
    const firstLine = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || 'Nueva oferta';
    const handleInText = /@([a-z0-9._]{3,})/i.exec(text);
    const store = handleInText ? `@${handleInText[1]}` : firstLine.slice(0, 42);
    const title = firstLine.slice(0, 110);

    // Horario detectado
    const schedMatch = /((?:lun|mar|mi[eé]|jue|vie|s[aá]b|dom|todos los d[ií]as)[^.\n]{0,45})/i.exec(text);
    const validSchedule = schedMatch ? schedMatch[1].trim() : 'Consultar horario en la publicación';

    return {
      code,
      store,
      title,
      category,
      sector,
      offerType,
      discountValue,
      discountLabel,
      groupMinPeople,
      minPurchase: 0,
      requiresStudentId: detectedPayments.includes('TNE'),
      paymentMethods: detectedPayments,
      redemptionChannel: sector === 'Online / Delivery' ? 'online' : 'presencial',
      validSchedule,
      address: '',
      mapsUrl: '',
      contactLabel: handleInText ? `@${handleInText[1]}` : '',
      contactUrl: url,
      sourceType,
      source,
      sourceUrl: url,
      expiresAt: Seed.addDaysISO(now, 30),
      maxRedemptions: 0,
      redemptionCount: 0,
      active: true,
      featured: false,
      notes: text.slice(0, 280)
    };
  }

  function createMemoryStorage() {
    const map = new Map();
    return {
      getItem(k) {
        return map.has(k) ? map.get(k) : null;
      },
      setItem(k, v) {
        map.set(k, String(v));
      },
      removeItem(k) {
        map.delete(k);
      }
    };
  }

  function getDefaultStorage() {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        const testKey = '__crowffers_test__';
        localStorage.setItem(testKey, '1');
        localStorage.removeItem(testKey);
        return localStorage;
      }
    } catch (_e) {
      // Fallback
    }
    return createMemoryStorage();
  }

  function createStore(options) {
    const opts = options || {};
    const storage = opts.storage || getDefaultStorage();
    const initialRefDate = opts.referenceDate || null;

    let catalog = loadCatalog();
    let favorites = loadStringArray(STORAGE_KEYS.favorites);
    let wallet = loadStringArray(STORAGE_KEYS.wallet);
    let walletOnly = storage.getItem(STORAGE_KEYS.walletOnly) === '1';
    let discardedCandidates = loadStringArray(STORAGE_KEYS.discardedCandidates);
    let localDirty = storage.getItem(STORAGE_KEYS.localDirty) === '1';
    let remoteCandidates = [];
    let remoteSources = Seed.DEFAULT_SOURCES.slice();
    let lastSyncInfo = { mode: 'local', updatedAt: catalog.updatedAt, hasUnappliedRemote: false };

    function loadStringArray(key) {
      try {
        const raw = storage.getItem(key);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
      } catch (_e) {
        return [];
      }
    }

    function loadCatalog() {
      const saved = storage.getItem(STORAGE_KEYS.catalog);
      if (saved) {
        const check = validateImportPayload(saved);
        if (check.ok) {
          const loaded = check.catalog;
          // Migración no destructiva v1.1 / v1.2 -> v1.3
          if (loaded.schemaVersion !== '1.3') {
            const seedById = new Map(
              Seed.createSeedCatalog(initialRefDate || new Date()).coupons.map((c) => [c.id, c])
            );
            loaded.coupons.forEach((c) => {
              const seedMatch = seedById.get(c.id);
              if (seedMatch && !c.source && !c.sourceType && !c.sourceUrl) {
                c.sourceType = seedMatch.sourceType;
                c.source = seedMatch.source;
                c.sourceUrl = seedMatch.sourceUrl;
              }
              c.paymentMethods = normalizePaymentMethods(c.paymentMethods, c.requiresStudentId);
            });
            loaded.schemaVersion = '1.3';
            persistCatalog(loaded, false);
          }
          return loaded;
        }
      }
      const seeded = Seed.createSeedCatalog(initialRefDate || new Date());
      persistCatalog(seeded, false);
      return seeded;
    }

    function persistCatalog(cat, markDirty) {
      cat.updatedAt = new Date().toISOString();
      storage.setItem(STORAGE_KEYS.catalog, JSON.stringify(cat));
      if (markDirty) {
        localDirty = true;
        storage.setItem(STORAGE_KEYS.localDirty, '1');
      }
    }

    function persistArray(key, arr) {
      storage.setItem(key, JSON.stringify(arr));
    }

    function isLocalDirty() {
      return localDirty;
    }

    function clearLocalDirty() {
      localDirty = false;
      storage.setItem(STORAGE_KEYS.localDirty, '0');
    }

    function getSyncInfo() {
      return Object.assign({}, lastSyncInfo, { localDirty });
    }

    function applyRemoteCatalog(remotePayload, options) {
      const applyOpts = options || {};
      const check = validateImportPayload(remotePayload);
      if (!check.ok) return check;

      if (localDirty && !applyOpts.force) {
        lastSyncInfo = {
          mode: 'local_modified',
          updatedAt: check.catalog.updatedAt,
          hasUnappliedRemote: true,
          remoteCount: check.catalog.coupons.length
        };
        return { ok: true, applied: false, reason: 'local_dirty', count: check.catalog.coupons.length };
      }

      catalog = check.catalog;
      const validIds = new Set(catalog.coupons.map((c) => c.id));
      favorites = favorites.filter((id) => validIds.has(id));
      clearLocalDirty();
      persistCatalog(catalog, false);
      persistArray(STORAGE_KEYS.favorites, favorites);
      lastSyncInfo = {
        mode: 'remote',
        updatedAt: catalog.updatedAt,
        hasUnappliedRemote: false,
        remoteCount: catalog.coupons.length
      };
      return { ok: true, applied: true, count: catalog.coupons.length };
    }

    /* --- Mi Billetera --- */
    function getWallet() {
      return wallet.slice();
    }

    function toggleWalletMethod(method) {
      if (wallet.includes(method)) {
        wallet = wallet.filter((m) => m !== method);
      } else {
        wallet.push(method);
      }
      persistArray(STORAGE_KEYS.wallet, wallet);
      return wallet.slice();
    }

    function setWallet(methods) {
      wallet = Array.isArray(methods) ? Array.from(new Set(methods.filter(Boolean))) : [];
      persistArray(STORAGE_KEYS.wallet, wallet);
      return wallet.slice();
    }

    function isWalletOnly() {
      return walletOnly;
    }

    function setWalletOnly(enabled) {
      walletOnly = Boolean(enabled);
      storage.setItem(STORAGE_KEYS.walletOnly, walletOnly ? '1' : '0');
      return walletOnly;
    }

    /* --- Fuentes y Bandeja de Pendientes --- */
    function setSources(list) {
      if (Array.isArray(list) && list.length > 0) {
        remoteSources = list.slice();
      }
    }

    function getSources() {
      return remoteSources.slice();
    }

    function setCandidates(list) {
      remoteCandidates = Array.isArray(list) ? list.map((c, idx) => normalizeCoupon(c, `cand-${idx + 1}`)) : [];
    }

    function getPendingCandidates() {
      const existingCodes = new Set(catalog.coupons.map((c) => normalizeCode(c.code)));
      return remoteCandidates.filter(
        (c) => !discardedCandidates.includes(c.id) && !existingCodes.has(normalizeCode(c.code))
      );
    }

    function getCandidateById(id) {
      return remoteCandidates.find((c) => c.id === id) || null;
    }

    function approveCandidate(id, overridePatch) {
      const cand = getCandidateById(id);
      if (!cand) return { ok: false, error: 'Candidato no encontrado.' };
      const payload = Object.assign({}, cand, overridePatch || {}, {
        id: `crw-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`
      });
      const res = createCoupon(payload);
      if (!res.ok) return res;
      if (!discardedCandidates.includes(id)) {
        discardedCandidates.push(id);
        persistArray(STORAGE_KEYS.discardedCandidates, discardedCandidates);
      }
      return { ok: true, coupon: res.coupon };
    }

    function discardCandidate(id) {
      if (!discardedCandidates.includes(id)) {
        discardedCandidates.push(id);
        persistArray(STORAGE_KEYS.discardedCandidates, discardedCandidates);
      }
      return { ok: true };
    }

    function restoreDiscardedCandidates() {
      discardedCandidates = [];
      persistArray(STORAGE_KEYS.discardedCandidates, discardedCandidates);
      return { ok: true };
    }

    /* --- CRUD y Consultas --- */
    function getCatalog() {
      return catalog;
    }

    function getCoupons() {
      return catalog.coupons.slice();
    }

    function getCouponById(id) {
      return catalog.coupons.find((c) => c.id === id) || null;
    }

    function getCouponByCode(code) {
      const norm = normalizeCode(code);
      if (!norm) return null;
      return catalog.coupons.find((c) => normalizeCode(c.code) === norm) || null;
    }

    function getStores() {
      return Array.from(new Set(catalog.coupons.map((c) => c.store))).sort((a, b) =>
        a.localeCompare(b, 'es')
      );
    }

    function createCoupon(input) {
      const nextNum = catalog.coupons.length + 1;
      const fallbackId = `crw-${String(nextNum).padStart(3, '0')}-${Date.now().toString(36).slice(-4)}`;
      const candidate = normalizeCoupon(input, fallbackId);
      const errors = validateCouponFields(candidate);
      if (errors.length > 0) {
        return { ok: false, error: errors[0], errors };
      }
      if (getCouponByCode(candidate.code)) {
        const msg = `Ya existe un cupón con el código "${candidate.code}". Usa un código único.`;
        return { ok: false, error: msg, errors: [msg] };
      }
      catalog.coupons.unshift(candidate);
      persistCatalog(catalog, true);
      return { ok: true, coupon: candidate };
    }

    function updateCoupon(id, patch) {
      const idx = catalog.coupons.findIndex((c) => c.id === id);
      if (idx === -1) {
        return { ok: false, error: 'Cupón no encontrado.', errors: ['Cupón no encontrado.'] };
      }
      const existing = catalog.coupons[idx];
      const merged = normalizeCoupon(
        Object.assign({}, existing, patch, { id: existing.id, createdAt: existing.createdAt }),
        existing.id
      );
      const errors = validateCouponFields(merged);
      if (errors.length > 0) {
        return { ok: false, error: errors[0], errors };
      }
      const dup = catalog.coupons.find(
        (c) => c.id !== id && normalizeCode(c.code) === merged.code
      );
      if (dup) {
        const msg = `El código "${merged.code}" ya está usado por "${dup.store}".`;
        return { ok: false, error: msg, errors: [msg] };
      }
      catalog.coupons[idx] = merged;
      persistCatalog(catalog, true);
      return { ok: true, coupon: merged };
    }

    function toggleActive(id) {
      const target = getCouponById(id);
      if (!target) return { ok: false, error: 'Cupón no encontrado.' };
      target.active = !target.active;
      target.updatedAt = new Date().toISOString();
      persistCatalog(catalog, true);
      return { ok: true, coupon: target };
    }

    function deleteCoupon(id) {
      const before = catalog.coupons.length;
      catalog.coupons = catalog.coupons.filter((c) => c.id !== id);
      if (catalog.coupons.length === before) {
        return { ok: false, error: 'Cupón no encontrado.' };
      }
      favorites = favorites.filter((fid) => fid !== id);
      persistCatalog(catalog, true);
      persistArray(STORAGE_KEYS.favorites, favorites);
      return { ok: true };
    }

    function validateRedemption(rawCode, referenceDate) {
      const code = normalizeCode(rawCode);
      if (!code) {
        return { valid: false, reason: 'Ingresa un código de cupón para validar.', coupon: null, statusInfo: null };
      }
      const coupon = getCouponByCode(code);
      if (!coupon) {
        return { valid: false, reason: `No existe ningún cupón con el código "${code}".`, coupon: null, statusInfo: null };
      }
      const statusInfo = getCouponStatus(coupon, referenceDate, catalog.settings.expiringSoonDays);
      if (!statusInfo.canRedeem) {
        const reasons = {
          inactivo: 'Este cupón está desactivado actualmente en administración.',
          vencido: `Este cupón venció el ${coupon.expiresAt}.`,
          agotado: `Cupos agotados (${coupon.redemptionCount}/${coupon.maxRedemptions} canjes usados).`
        };
        return {
          valid: false,
          reason: reasons[statusInfo.status] || 'Cupón no disponible para canje.',
          coupon,
          statusInfo
        };
      }
      return {
        valid: true,
        reason: statusInfo.status === 'por_vencer'
          ? `Válido para canje · Atención: ${statusInfo.label.toLowerCase()}.`
          : 'Cupón válido y listo para canjear.',
        coupon,
        statusInfo
      };
    }

    function redeemCoupon(rawCode, referenceDate) {
      const check = validateRedemption(rawCode, referenceDate);
      if (!check.valid) {
        return { ok: false, reason: check.reason, coupon: check.coupon, statusInfo: check.statusInfo };
      }
      check.coupon.redemptionCount = (Number(check.coupon.redemptionCount) || 0) + 1;
      check.coupon.updatedAt = new Date().toISOString();
      persistCatalog(catalog, true);
      const updatedStatus = getCouponStatus(
        check.coupon,
        referenceDate,
        catalog.settings.expiringSoonDays
      );
      return {
        ok: true,
        coupon: check.coupon,
        statusInfo: updatedStatus,
        remaining: updatedStatus.remaining
      };
    }

    function getFavorites() {
      return favorites.slice();
    }

    function isFavorite(id) {
      return favorites.includes(id);
    }

    function toggleFavorite(id) {
      if (favorites.includes(id)) {
        favorites = favorites.filter((fid) => fid !== id);
        persistArray(STORAGE_KEYS.favorites, favorites);
        return false;
      }
      if (getCouponById(id)) {
        favorites.push(id);
        persistArray(STORAGE_KEYS.favorites, favorites);
        return true;
      }
      return false;
    }

    function filterCoupons(filters, referenceDate) {
      const f = filters || {};
      const q = String(f.query || '').trim().toLowerCase();
      const soonDays = catalog.settings.expiringSoonDays;
      const activeWallet = Array.isArray(f.walletMethods) ? f.walletMethods : wallet;

      const enriched = catalog.coupons.map((coupon) => ({
        coupon,
        statusInfo: getCouponStatus(coupon, referenceDate, soonDays),
        favorite: favorites.includes(coupon.id)
      }));

      const filtered = enriched.filter(({ coupon, statusInfo, favorite }) => {
        if (f.category && coupon.category !== f.category) return false;
        if (f.sector && coupon.sector !== f.sector) return false;
        if (f.store && coupon.store !== f.store) return false;
        if (f.offerType && coupon.offerType !== f.offerType) return false;
        if (f.sourceType && coupon.sourceType !== f.sourceType) return false;
        if (f.paymentMethod) {
          const pms = normalizePaymentMethods(coupon.paymentMethods, coupon.requiresStudentId);
          if (!pms.includes(f.paymentMethod)) return false;
        }
        if (f.onlyWallet && !couponMatchesWallet(coupon, activeWallet)) return false;
        if (f.onlyTne && !coupon.requiresStudentId) return false;
        if (f.onlyFavorites && !favorite) return false;
        if (f.status) {
          if (f.status === 'disponible') {
            if (!statusInfo.canRedeem) return false;
          } else if (statusInfo.status !== f.status) {
            return false;
          }
        }
        if (q) {
          const haystack = [
            coupon.store,
            coupon.title,
            coupon.code,
            coupon.category,
            coupon.sector,
            coupon.discountLabel,
            coupon.sourceType,
            coupon.source,
            (coupon.paymentMethods || []).join(' '),
            coupon.notes,
            coupon.address
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      });

      const statusRank = {
        por_vencer: 0,
        activo: 1,
        agotado: 2,
        vencido: 3,
        inactivo: 4
      };

      const sortBy = f.sortBy || 'recommended';
      filtered.sort((a, b) => {
        if (sortBy === 'expiring') {
          const availDiff = (a.statusInfo.canRedeem ? 0 : 1) - (b.statusInfo.canRedeem ? 0 : 1);
          if (availDiff !== 0) return availDiff;
          return (a.statusInfo.daysLeft ?? 9999) - (b.statusInfo.daysLeft ?? 9999);
        }
        if (sortBy === 'newest') {
          return String(b.coupon.updatedAt).localeCompare(String(a.coupon.updatedAt));
        }
        if (sortBy === 'az') {
          return a.coupon.store.localeCompare(b.coupon.store, 'es');
        }
        const availDiff = (a.statusInfo.canRedeem ? 0 : 1) - (b.statusInfo.canRedeem ? 0 : 1);
        if (availDiff !== 0) return availDiff;
        if (a.statusInfo.canRedeem && b.statusInfo.canRedeem) {
          if (a.statusInfo.status !== b.statusInfo.status) {
            return statusRank[a.statusInfo.status] - statusRank[b.statusInfo.status];
          }
          if (a.coupon.featured !== b.coupon.featured) {
            return a.coupon.featured ? -1 : 1;
          }
          return (a.statusInfo.daysLeft ?? 9999) - (b.statusInfo.daysLeft ?? 9999);
        }
        return statusRank[a.statusInfo.status] - statusRank[b.statusInfo.status];
      });

      return filtered;
    }

    function getMetrics(referenceDate) {
      const soonDays = catalog.settings.expiringSoonDays;
      const m = {
        total: catalog.coupons.length,
        available: 0,
        activo: 0,
        por_vencer: 0,
        vencido: 0,
        agotado: 0,
        inactivo: 0,
        totalRedemptions: 0,
        favoritesCount: favorites.length,
        pendingCandidatesCount: getPendingCandidates().length
      };
      for (const c of catalog.coupons) {
        const st = getCouponStatus(c, referenceDate, soonDays);
        m[st.status] = (m[st.status] || 0) + 1;
        if (st.canRedeem) m.available++;
        m.totalRedemptions += Number(c.redemptionCount) || 0;
      }
      return m;
    }

    function exportJSON() {
      const payload = Object.assign({}, catalog, {
        schemaVersion: '1.3',
        updatedAt: new Date().toISOString()
      });
      return JSON.stringify(payload, null, 2);
    }

    function importJSON(raw) {
      const res = validateImportPayload(raw);
      if (!res.ok) return res;
      catalog = res.catalog;
      const validIds = new Set(catalog.coupons.map((c) => c.id));
      favorites = favorites.filter((id) => validIds.has(id));
      persistCatalog(catalog, true);
      persistArray(STORAGE_KEYS.favorites, favorites);
      return { ok: true, count: catalog.coupons.length };
    }

    function resetToSeed(referenceDate) {
      catalog = Seed.createSeedCatalog(referenceDate || new Date());
      const validIds = new Set(catalog.coupons.map((c) => c.id));
      favorites = favorites.filter((id) => validIds.has(id));
      clearLocalDirty();
      persistCatalog(catalog, false);
      persistArray(STORAGE_KEYS.favorites, favorites);
      return { ok: true, count: catalog.coupons.length };
    }

    return {
      STORAGE_KEYS,
      getCatalog,
      getCoupons,
      getCouponById,
      getCouponByCode,
      getStores,
      createCoupon,
      updateCoupon,
      toggleActive,
      deleteCoupon,
      validateRedemption,
      redeemCoupon,
      getFavorites,
      isFavorite,
      toggleFavorite,
      getWallet,
      toggleWalletMethod,
      setWallet,
      isWalletOnly,
      setWalletOnly,
      setSources,
      getSources,
      setCandidates,
      getPendingCandidates,
      getCandidateById,
      approveCandidate,
      discardCandidate,
      restoreDiscardedCandidates,
      isLocalDirty,
      clearLocalDirty,
      getSyncInfo,
      applyRemoteCatalog,
      filterCoupons,
      getMetrics,
      exportJSON,
      importJSON,
      resetToSeed
    };
  }

  return {
    STORAGE_KEYS,
    normalizeCode,
    formatCLP,
    parseISODateLocal,
    getCouponStatus,
    suggestDiscountLabel,
    normalizePaymentMethods,
    couponMatchesWallet,
    validateCouponFields,
    validateImportPayload,
    parseCaptionToDraft,
    createMemoryStorage,
    createStore
  };
});
