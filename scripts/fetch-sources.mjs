#!/usr/bin/env node
/**
 * Crowffers — Recolector de fuentes públicas (sin dependencias externas)
 * Lee data/fuentes.json, consulta las fuentes con mode === "auto",
 * extrae ofertas candidatas normalizadas al esquema v1.3, deduplica
 * contra data/cupones.json y data/candidatos.json, y genera un reporte
 * Markdown para el Pull Request de GitHub Actions.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function slugCode(prefix, text) {
  const clean = String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 12);
  return `${prefix}-${clean || 'OFERTA'}`.slice(0, 24);
}

function defaultEndOfMonthISO(now) {
  const d = now instanceof Date ? now : new Date();
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${String(end.getDate()).padStart(2, '0')}`;
}

function inferCategory(text) {
  const t = String(text || '').toLowerCase();
  if (/starbucks|caf[eé]|coffee|dunkin|helad|gelato|chocolat|brownie|fête/.test(t)) {
    return 'Cafés y Helados';
  }
  if (/cine|cinemark|cin[eé]polis|teatro|insomnia|museo|tour|paseo|concierto|panorama|entrada/.test(t)) {
    return 'Panoramas y Cultura';
  }
  if (/ropa|moda|vestuario|zapat|polera|chaqueta|tienda|casaideas|falabella|paris|ripley|hites/.test(t)) {
    return 'Ropa y Vintage';
  }
  if (/surf|playa|bici|gym|deporte|kayak|nataci[oó]n|outdoor/.test(t)) {
    return 'Playa y Deporte';
  }
  if (/barber|peluquer|farmacia|bencina|transporte|impresi|librer|plan m[oó]vil|streaming|despegar/.test(t)) {
    return 'Servicios y Extras';
  }
  return 'Comida Rápida y Picadas';
}

function extractDiscountInfo(text) {
  const str = String(text || '');
  const pct = /(\d{1,2})\s*%\s*(?:off|dcto|dto|descuento|de descuento)?/i.exec(str);
  if (pct) {
    const val = Number(pct[1]);
    if (val >= 5 && val <= 90) {
      return { offerType: 'percentage', discountValue: val, discountLabel: `${val}% OFF` };
    }
  }
  if (/\b2\s*[x×]\s*1\b/i.test(str)) {
    return { offerType: '2x1', discountValue: null, discountLabel: '2x1' };
  }
  const clp = /\$\s*(\d{1,3}(?:\.\d{3})+|\d{4,6})/.exec(str);
  if (clp) {
    const val = Number(clp[1].replace(/\./g, ''));
    if (Number.isFinite(val) && val >= 500) {
      return {
        offerType: /off|dto|dcto|descuento/i.test(str) ? 'fixed' : 'combo',
        discountValue: val,
        discountLabel: /off|dto|dcto|descuento/i.test(str)
          ? `$${val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')} OFF`
          : `Desde $${val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
      };
    }
  }
  return { offerType: 'freebie', discountValue: null, discountLabel: 'Beneficio' };
}

export function parseChocaleRss(xml, source, now) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null) {
    const block = m[1];
    const title = stripHtml((/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/i.exec(block) || [])[1] || '');
    const link = stripHtml((/<link>([\s\S]*?)<\/link>/i.exec(block) || [])[1] || source.url);
    const desc = stripHtml((/<description>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/description>/i.exec(block) || [])[1] || '');
    const combined = `${title} ${desc}`;
    if (!/(descuento|cup[oó]n|cupones|delivery|pedidosya|rappi|beneficio|promo|restaurante|cine)/i.test(combined)) {
      continue;
    }
    const disc = extractDiscountInfo(combined);
    items.push({
      id: `cand-chocale-${items.length + 1}`,
      code: slugCode('CHOC', title),
      title: title.slice(0, 120),
      store: 'Guía Chócale Chile',
      category: inferCategory(combined),
      sector: /delivery|rappi|pedidosya/i.test(combined) ? 'Online / Delivery' : source.defaultSector || 'Viña Centro',
      offerType: disc.offerType,
      discountValue: disc.discountValue,
      discountLabel: disc.discountLabel,
      groupMinPeople: null,
      minPurchase: 0,
      requiresStudentId: /tne|estudiante|universitari/i.test(combined),
      paymentMethods: source.defaultPaymentMethods || ['Abierto'],
      redemptionChannel: /delivery|online|rappi|pedidosya/i.test(combined) ? 'online' : 'ambos',
      validSchedule: 'Revisar vigencia en guía',
      address: 'Cobertura nacional / V Región',
      mapsUrl: '',
      contactUrl: link,
      contactLabel: 'Ver artículo Chócale',
      sourceType: source.sourceType || 'Web oficial',
      source: source.name,
      sourceUrl: link,
      sourceId: source.id,
      expiresAt: defaultEndOfMonthISO(now),
      maxRedemptions: 0,
      redemptionCount: 0,
      active: true,
      featured: false,
      notes: desc.slice(0, 260) || 'Revisar condiciones y tarjetas participantes en el artículo original.'
    });
    if (items.length >= 6) break;
  }
  return items;
}

export function parseBancoChileSabores(html, source, now) {
  const text = stripHtml(html);
  const knownBrands = [
    'Starbucks',
    "Dunkin'",
    'KFC',
    'MARLEY COFFEE',
    "Domino's Pizza",
    'Doggis',
    'Juan Maestro',
    'Mamut',
    'China Wok',
    'Tommy Beans',
    'La Fête Chocolat',
    "Wendy's",
    'Yokono Sushi'
  ];
  const items = [];
  for (const brand of knownBrands) {
    const escBrand = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`${escBrand}[\\s\\S]{0,120}?(\\d{1,2})%\\s*(?:dto|dcto|off)([^.]{0,90})`, 'i');
    const match = re.exec(text);
    if (!match) continue;
    const pct = Number(match[1]);
    const scheduleRaw = (match[2] || '').replace(/Conoce M[aá]s.*/i, '').trim();
    items.push({
      id: `cand-bch-${items.length + 1}`,
      code: slugCode('BCH', `${brand}${pct}`),
      title: `${pct}% OFF en ${brand}${scheduleRaw ? ` (${scheduleRaw})` : ''}`.slice(0, 120),
      store: brand,
      category: inferCategory(brand),
      sector: /online|delivery/i.test(scheduleRaw) ? 'Online / Delivery' : 'Viña Centro',
      offerType: 'percentage',
      discountValue: pct,
      discountLabel: `${pct}% OFF`,
      groupMinPeople: null,
      minPurchase: 0,
      requiresStudentId: false,
      paymentMethods: ['Banco de Chile / FAN'],
      redemptionChannel: /online|app|delivery/i.test(scheduleRaw) && /presencial|local|totem/i.test(scheduleRaw)
        ? 'ambos'
        : /online|delivery/i.test(scheduleRaw)
          ? 'online'
          : 'presencial',
      validSchedule: scheduleRaw || 'Consultar días vigentes',
      address: 'Locales adheridos en Valparaíso y Viña del Mar',
      mapsUrl: `https://maps.google.com/?q=${encodeURIComponent(`${brand} Vina del Mar Valparaiso`)}`,
      contactUrl: source.url,
      contactLabel: 'Banco de Chile Sabores',
      sourceType: 'Web oficial',
      source: source.name,
      sourceUrl: source.url,
      sourceId: source.id,
      expiresAt: defaultEndOfMonthISO(now),
      maxRedemptions: 0,
      redemptionCount: 0,
      active: true,
      featured: false,
      notes: 'Pagando con Tarjetas Banco de Chile. Verificar topes y locales adheridos en la fuente oficial.'
    });
  }
  return items;
}

export function parseCuponaticValpo(html, source, now) {
  const items = [];
  const linkRe = /<a[^>]+href="([^"]*\/descuento\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  const seenUrls = new Set();
  while ((m = linkRe.exec(html)) !== null) {
    const rawHref = m[1];
    const title = stripHtml(m[2]);
    if (!title || title.length < 10) continue;
    if (!/(valpara[ií]so|vi[ñn]a del mar|re[ñn]aca|conc[oó]n|quintero|quilpu[eé])/i.test(title)) {
      continue;
    }
    const fullUrl = rawHref.startsWith('http') ? rawHref : `https://www.cuponatic.com${rawHref}`;
    if (seenUrls.has(fullUrl)) continue;
    seenUrls.add(fullUrl);
    const disc = extractDiscountInfo(title);
    items.push({
      id: `cand-cup-${items.length + 1}`,
      code: slugCode('CUP', title),
      title: title.slice(0, 120),
      store: 'Cuponatic V Región',
      category: inferCategory(title),
      sector: /re[ñn]aca/i.test(title) ? 'Reñaca' : /vi[ñn]a/i.test(title) ? 'Viña Centro' : 'Plan / Bellavista',
      offerType: disc.offerType,
      discountValue: disc.discountValue,
      discountLabel: disc.discountLabel,
      groupMinPeople: null,
      minPurchase: 0,
      requiresStudentId: false,
      paymentMethods: ['Abierto'],
      redemptionChannel: 'online',
      validSchedule: 'Cupón digital Cuponatic',
      address: 'Valparaíso / Viña del Mar',
      mapsUrl: '',
      contactUrl: fullUrl,
      contactLabel: 'Ver oferta en Cuponatic',
      sourceType: 'Web oficial',
      source: source.name,
      sourceUrl: fullUrl,
      sourceId: source.id,
      expiresAt: defaultEndOfMonthISO(now),
      maxRedemptions: 0,
      redemptionCount: 0,
      active: true,
      featured: false,
      notes: 'Oferta publicada en Cuponatic para la Región de Valparaíso. Verificar stock y condiciones en la web.'
    });
    if (items.length >= 6) break;
  }
  return items;
}

async function fetchWithTimeout(url, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CrowffersBot/1.0 (+https://github.com/Kriih/crowffers)',
        Accept: 'text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8'
      }
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function fingerprint(c) {
  return `${String(c.code || '').trim().toUpperCase()}|${String(c.store || '').trim().toLowerCase()}|${String(c.title || '').trim().toLowerCase().slice(0, 40)}`;
}

async function main() {
  const now = new Date();
  const sourcesPath = path.join(rootDir, 'data/fuentes.json');
  const couponsPath = path.join(rootDir, 'data/cupones.json');
  const candidatesPath = path.join(rootDir, 'data/candidatos.json');

  const sourcesDoc = JSON.parse(fs.readFileSync(sourcesPath, 'utf8'));
  const couponsDoc = JSON.parse(fs.readFileSync(couponsPath, 'utf8'));
  const existingCandDoc = fs.existsSync(candidatesPath)
    ? JSON.parse(fs.readFileSync(candidatesPath, 'utf8'))
    : { schemaVersion: '1.0', updatedAt: now.toISOString(), candidates: [], lastRunReport: [] };

  const existingFingerprints = new Set();
  const existingCodes = new Set();
  for (const c of [...(couponsDoc.coupons || []), ...(existingCandDoc.candidates || [])]) {
    existingFingerprints.add(fingerprint(c));
    if (c.code) existingCodes.add(String(c.code).toUpperCase());
  }

  const newlyDiscovered = [];
  const report = [];

  for (const src of sourcesDoc.sources || []) {
    if (!src.enabled || src.mode !== 'auto') {
      report.push({ id: src.id, name: src.name, status: src.enabled ? 'watchlist' : 'disabled', found: 0 });
      continue;
    }

    try {
      const body = await fetchWithTimeout(src.url);
      let parsed = [];
      if (src.parser === 'chocale_rss') {
        parsed = parseChocaleRss(body, src, now);
      } else if (src.parser === 'bancochile_sabores') {
        parsed = parseBancoChileSabores(body, src, now);
      } else if (src.parser === 'cuponatic_valpo') {
        parsed = parseCuponaticValpo(body, src, now);
      } else {
        // Generic HTML parser: only confirms reachability; custom parsers handle structured extraction
        parsed = [];
      }

      let addedCount = 0;
      for (const item of parsed) {
        const fp = fingerprint(item);
        const codeUp = String(item.code || '').toUpperCase();
        if (existingFingerprints.has(fp) || existingCodes.has(codeUp)) continue;
        existingFingerprints.add(fp);
        existingCodes.add(codeUp);
        item.id = `cand-${Date.now().toString(36)}-${newlyDiscovered.length + 1}`;
        item.discoveredAt = now.toISOString();
        newlyDiscovered.push(item);
        addedCount++;
      }

      src.lastCheckedAt = now.toISOString();
      src.lastStatus = 'ok';
      report.push({ id: src.id, name: src.name, status: 'ok', found: addedCount });
    } catch (err) {
      src.lastCheckedAt = now.toISOString();
      src.lastStatus = `manual_review (${err.message})`;
      report.push({ id: src.id, name: src.name, status: `error: ${err.message}`, found: 0 });
    }
  }

  const updatedCandidates = [...newlyDiscovered, ...(existingCandDoc.candidates || [])];
  const outCandidatesDoc = {
    schemaVersion: '1.0',
    updatedAt: now.toISOString(),
    candidates: updatedCandidates,
    lastRunReport: report
  };

  sourcesDoc.updatedAt = now.toISOString();
  fs.writeFileSync(sourcesPath, JSON.stringify(sourcesDoc, null, 2) + '\n', 'utf8');
  fs.writeFileSync(candidatesPath, JSON.stringify(outCandidatesDoc, null, 2) + '\n', 'utf8');

  const summaryLines = [
    `## Resumen de recolección Crowffers (${now.toISOString().slice(0, 10)})`,
    '',
    `- **Nuevos candidatos encontrados:** ${newlyDiscovered.length}`,
    `- **Total en bandeja \`data/candidatos.json\`:** ${updatedCandidates.length}`,
    '',
    '| Fuente | Estado | Nuevos |',
    '|---|---|---|',
    ...report.map((r) => `| ${r.name} | \`${r.status}\` | ${r.found} |`),
    ''
  ];

  if (newlyDiscovered.length > 0) {
    summaryLines.push('### Nuevos candidatos para revisar', '', '| Tienda | Oferta | Descuento | Fuente |', '|---|---|---|---|');
    for (const c of newlyDiscovered) {
      summaryLines.push(`| ${c.store} | ${c.title} | ${c.discountLabel} | ${c.source} |`);
    }
  }

  fs.writeFileSync('/tmp/crowffers-pr-summary.md', summaryLines.join('\n') + '\n', 'utf8');
  console.log(`Done: ${newlyDiscovered.length} new candidates (${updatedCandidates.length} total).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
