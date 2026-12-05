/**
 * Crowffers — Controlador de Interfaz v1.3
 * Vista Cliente (colores por categoría + Mi Billetera) + Modal QR/Code 128 +
 * Vista Admin (Bandeja de Pendientes, Fuentes, Captura Rápida, Validador, CRUD, Sync JSON).
 */
(function () {
  'use strict';

  const Seed = window.CrowffersSeed;
  const Codes = window.CrowffersCodes;
  const StoreLib = window.CrowffersStore;

  const store = StoreLib.createStore();

  const state = {
    mode: 'client',
    filters: {
      query: '',
      category: '',
      sector: '',
      store: '',
      offerType: '',
      sourceType: '',
      status: '',
      onlyTne: false,
      onlyFavorites: false,
      onlyWallet: store.isWalletOnly(),
      sortBy: 'recommended'
    },
    adminTableQuery: '',
    candidatesQuery: '',
    editingId: null,
    editingCandidateId: null,
    pendingDeleteId: null,
    pendingResetConfirm: false,
    modalCouponId: null,
    validatorLastCode: '',
    lastRemoteCatalog: null
  };

  /* =========================================================================
   * Utilidades seguras
   * ========================================================================= */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeHref(url) {
    const u = String(url == null ? '' : url).trim();
    if (/^https?:\/\//i.test(u)) return u;
    return '';
  }

  function offerTypeLabel(type) {
    const found = Seed.OFFER_TYPES.find((o) => o.value === type);
    return found ? found.label : type;
  }

  function channelLabel(ch) {
    if (ch === 'online') return 'Online / Delivery';
    if (ch === 'ambos') return 'Presencial y Online';
    return 'Presencial en local';
  }

  function sourceIcon(sourceType) {
    switch (sourceType) {
      case 'Convenio directo': return '🤝';
      case 'Instagram': return '📸';
      case 'Web oficial': return '🌐';
      case 'WhatsApp': return '💬';
      case 'Comunidad': return '🎓';
      case 'Afiche / Local': return '📌';
      default: return '🔗';
    }
  }

  function formatDisplayDate(iso) {
    const d = StoreLib.parseISODateLocal(iso);
    if (!d) return iso || '—';
    return d.toLocaleDateString('es-CL', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function showToast(message, type) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => el.remove(), 220);
    }, 3200);
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_e) {
      return false;
    }
  }

  /* =========================================================================
   * Tema claro / oscuro
   * ========================================================================= */
  function initTheme() {
    let saved = 'light';
    try {
      saved = localStorage.getItem(StoreLib.STORAGE_KEYS.theme) || 'light';
    } catch (_e) {}
    applyTheme(saved === 'dark' ? 'dark' : 'light');
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('themeToggleBtn');
    if (btn) {
      btn.textContent = theme === 'dark' ? '☀️' : '🌙';
      btn.title = theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro';
    }
    try {
      localStorage.setItem(StoreLib.STORAGE_KEYS.theme, theme);
    } catch (_e) {}
  }

  /* =========================================================================
   * Carga en vivo desde el repositorio (GitHub Pages) con fallback offline
   * ========================================================================= */
  async function fetchJsonQuiet(relativeUrl) {
    try {
      const res = await fetch(relativeUrl, { cache: 'no-store' });
      if (!res.ok) return null;
      return await res.json();
    } catch (_e) {
      return null;
    }
  }

  async function syncFromRepository(force) {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      if (force) {
        showToast('Modo archivo local (file://): usa Importar/Exportar JSON para sincronizar.', 'error');
      }
      return;
    }

    const [remoteCatalog, remoteCandidates, remoteSources] = await Promise.all([
      fetchJsonQuiet('data/cupones.json'),
      fetchJsonQuiet('data/candidatos.json'),
      fetchJsonQuiet('data/fuentes.json')
    ]);

    if (remoteSources && Array.isArray(remoteSources.sources)) {
      store.setSources(remoteSources.sources);
    }
    if (remoteCandidates && Array.isArray(remoteCandidates.candidates)) {
      store.setCandidates(remoteCandidates.candidates);
    }
    if (remoteCatalog) {
      state.lastRemoteCatalog = remoteCatalog;
      const applied = store.applyRemoteCatalog(remoteCatalog, { force: Boolean(force) });
      if (force && applied.ok && applied.applied) {
        showToast(`Catálogo sincronizado desde el repositorio (${applied.count} cupones).`, 'success');
      }
    }

    updateSyncBanner();
    updatePendingBadges();
    renderClient();
    if (state.mode === 'admin') renderAdmin();
  }

  function updateSyncBanner() {
    const banner = document.getElementById('syncBanner');
    const msg = document.getElementById('syncBannerMsg');
    if (!banner) return;
    const info = store.getSyncInfo();
    if (info.localDirty && state.lastRemoteCatalog) {
      banner.hidden = false;
      msg.textContent =
        'Tienes ediciones locales en Admin sin exportar a data/cupones.json. Puedes cargar la versión publicada o exportar tus cambios.';
    } else {
      banner.hidden = true;
    }
  }

  function updatePendingBadges() {
    const count = store.getPendingCandidates().length;
    const badge = document.getElementById('adminPendingBadge');
    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
  }

  /* =========================================================================
   * Navegación directa Cliente <-> Administrador (Sin PIN)
   * ========================================================================= */
  function setMode(mode) {
    state.mode = mode === 'admin' ? 'admin' : 'client';
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.getElementById('clientView').classList.toggle('active', state.mode === 'client');
    document.getElementById('adminView').classList.toggle('active', state.mode === 'admin');

    if (state.mode === 'admin') {
      renderAdmin();
    } else {
      renderClient();
    }
  }

  /* =========================================================================
   * Renderizado de tarjeta de cupón ("Ticket tintado arriba" por categoría)
   * ========================================================================= */
  function renderPaymentBadgesHTML(coupon) {
    const methods = StoreLib.normalizePaymentMethods(coupon.paymentMethods, coupon.requiresStudentId);
    return methods
      .filter((m) => m !== 'Abierto')
      .map((m) => {
        if (m === 'TNE') return '<span class="badge badge-tne">🎓 TNE</span>';
        return `<span class="badge badge-payment">💳 ${esc(m)}</span>`;
      })
      .join('');
  }

  function buildCouponCardHTML(coupon, statusInfo, options) {
    const opts = options || {};
    const isPreview = Boolean(opts.preview);
    const isFav = !isPreview && store.isFavorite(coupon.id);
    const unavailable = !statusInfo.canRedeem;
    const catSlug = Seed.getCategorySlug(coupon.category);

    const cardClasses = ['coupon-card', unavailable ? 'is-unavailable' : '']
      .filter(Boolean)
      .join(' ');

    const maxR = Number(coupon.maxRedemptions) || 0;
    const usedR = Number(coupon.redemptionCount) || 0;
    let cuposHTML = '';
    if (maxR > 0) {
      const pct = Math.min(100, Math.round((usedR / maxR) * 100));
      const remaining = Math.max(0, maxR - usedR);
      const fillClass = remaining === 0 ? 'full' : pct >= 75 ? 'low' : '';
      cuposHTML = `
        <div class="cupos-wrap">
          <div class="cupos-label">
            <span>${remaining === 0 ? 'Sin cupos disponibles' : `${remaining} cupos disponibles`}</span>
            <span>${usedR}/${maxR}</span>
          </div>
          <div class="cupos-bar">
            <div class="cupos-fill ${fillClass}" style="width:${pct}%"></div>
          </div>
        </div>
      `;
    }

    const minPurchaseLine =
      coupon.minPurchase > 0
        ? `<div class="coupon-detail-line"><span>🧾</span><span>Compra mín. ${esc(StoreLib.formatCLP(coupon.minPurchase))}</span></div>`
        : '';

    const sourceUrl = safeHref(coupon.sourceUrl);
    const sourceText = coupon.source || coupon.sourceType;
    let sourceLine = '';
    if (sourceText) {
      const prefix =
        coupon.sourceType &&
        coupon.source &&
        !coupon.source.toLowerCase().includes(coupon.sourceType.toLowerCase())
          ? `<span class="source-type-tag">${esc(coupon.sourceType)}:</span> `
          : '';
      const labelHTML =
        !isPreview && sourceUrl
          ? `<a class="source-link" href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(sourceText)} ↗</a>`
          : `<span>${esc(sourceText)}</span>`;
      sourceLine = `<div class="coupon-source-line"><span>${sourceIcon(coupon.sourceType)}</span><span>${prefix}${labelHTML}</span></div>`;
    }

    const favButtonHTML = isPreview
      ? `<span class="fav-btn" aria-hidden="true">♡</span>`
      : `<button class="fav-btn ${isFav ? 'saved' : ''}" type="button" data-action="fav" data-id="${esc(coupon.id)}" aria-label="${isFav ? 'Quitar de guardados' : 'Guardar en favoritos'}" title="${isFav ? 'Guardado' : 'Guardar cupón'}">${isFav ? '♥' : '♡'}</button>`;

    const ctaHTML = isPreview
      ? `<span class="btn btn-primary btn-sm" style="pointer-events:none;">Ver cupón y QR</span>`
      : `<button class="btn ${unavailable ? '' : 'btn-primary'} btn-sm" type="button" data-action="open" data-id="${esc(coupon.id)}">${unavailable ? 'Ver detalles' : 'Canjear · QR'}</button>`;

    return `
      <article class="${cardClasses}" data-cat-slug="${esc(catSlug)}">
        <div class="coupon-top">
          <div class="coupon-meta-row">
            <span class="coupon-cat">${esc(coupon.category)}</span>
            <div class="coupon-top-right">
              <span class="badge badge-${esc(statusInfo.status)}">${esc(statusInfo.label)}</span>
              ${favButtonHTML}
            </div>
          </div>

          <div class="discount-row">
            <div class="discount-hero">${esc(coupon.discountLabel || 'Oferta')}</div>
            <div class="coupon-store">${esc(coupon.store || 'Nombre de tienda')}</div>
          </div>

          <h3 class="coupon-title">${esc(coupon.title || 'Título de la oferta')}</h3>

          <div class="tags-row">
            <span class="badge badge-sector">📍 ${esc(coupon.sector)}</span>
            ${renderPaymentBadgesHTML(coupon)}
            ${coupon.offerType === 'group' ? `<span class="badge badge-group">👥 ${esc(coupon.groupMinPeople || 3)}+ amigos</span>` : ''}
            ${coupon.featured ? '<span class="badge badge-sector">★ Destacado</span>' : ''}
          </div>
        </div>

        <div class="ticket-divider" aria-hidden="true"></div>

        <div class="coupon-bottom">
          <div class="coupon-details">
            <div class="coupon-detail-line"><span>🕒</span><span>${esc(coupon.validSchedule || 'Consultar horario')}</span></div>
            <div class="coupon-detail-line"><span>📅</span><span>Válido hasta ${esc(formatDisplayDate(coupon.expiresAt))}</span></div>
            ${minPurchaseLine}
            ${sourceLine}
          </div>

          ${cuposHTML}

          <div class="coupon-actions">
            <span class="code-chip" title="Código del cupón">${esc(coupon.code || 'CODIGO')}</span>
            ${ctaHTML}
          </div>
        </div>
      </article>
    `;
  }

  /* =========================================================================
   * VISTA CLIENTE: Categorías por color, Mi Billetera y Filtros
   * ========================================================================= */
  function populateStaticSelects() {
    // Categorías (chips con punto de color + select admin)
    const catStrip = document.getElementById('categoryStrip');
    const allCats = [''].concat(Seed.CATEGORIES);
    catStrip.innerHTML = allCats
      .map((cat) => {
        const label = cat || 'Todas las categorías';
        const dot = cat
          ? `<span class="cat-dot" data-cat-slug="${esc(Seed.getCategorySlug(cat))}" aria-hidden="true"></span>`
          : '';
        return `<button class="cat-chip ${state.filters.category === cat ? 'active' : ''}" type="button" data-cat="${esc(cat)}">${dot}${esc(label)}</button>`;
      })
      .join('');

    document.getElementById('fieldCategory').innerHTML = Seed.CATEGORIES.map(
      (c) => `<option value="${esc(c)}">${esc(c)}</option>`
    ).join('');

    // Sectores
    document.getElementById('filterSectorSelect').innerHTML =
      '<option value="">Todos los sectores</option>' +
      Seed.SECTORS.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    document.getElementById('fieldSector').innerHTML = Seed.SECTORS.map(
      (s) => `<option value="${esc(s)}">${esc(s)}</option>`
    ).join('');

    // Tipos de oferta
    document.getElementById('filterOfferTypeSelect').innerHTML =
      '<option value="">Todos los tipos de oferta</option>' +
      Seed.OFFER_TYPES.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    document.getElementById('fieldOfferType').innerHTML = Seed.OFFER_TYPES.map(
      (o) => `<option value="${esc(o.value)}">${esc(o.label)} (${esc(o.hint)})</option>`
    ).join('');

    // Tipos de fuente
    document.getElementById('filterSourceTypeSelect').innerHTML =
      '<option value="">Todas las fuentes</option>' +
      Seed.SOURCE_TYPES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    document.getElementById('fieldSourceType').innerHTML =
      '<option value="">Sin especificar</option>' +
      Seed.SOURCE_TYPES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');

    // Checkboxes de medios de pago en Admin CRUD
    document.getElementById('fieldPaymentMethodsGroup').innerHTML = Seed.PAYMENT_METHODS.map(
      (pm) => `
        <label class="payment-check-label">
          <input type="checkbox" name="paymentMethod" value="${esc(pm)}" />
          <span>${esc(pm)}</span>
        </label>
      `
    ).join('');
  }

  function renderWalletBar() {
    const selected = store.getWallet();
    const chipsWrap = document.getElementById('walletChips');
    chipsWrap.innerHTML = Seed.WALLET_SELECTABLE_METHODS.map((method) => {
      const isSel = selected.includes(method);
      return `<button class="wallet-chip ${isSel ? 'selected' : ''}" type="button" data-wallet-method="${esc(method)}" aria-pressed="${isSel}">${isSel ? '✓ ' : ''}${esc(method)}</button>`;
    }).join('');

    const summary = document.getElementById('walletSummaryLabel');
    const clearBtn = document.getElementById('walletClearBtn');
    clearBtn.hidden = selected.length === 0;

    if (selected.length === 0) {
      summary.textContent = 'Marca tus tarjetas, apps o TNE para filtrar lo que puedes usar';
    } else if (state.filters.onlyWallet) {
      summary.textContent = `Filtro activo: cupones abiertos + tus ${selected.length} ${selected.length === 1 ? 'medio' : 'medios'}`;
    } else {
      summary.textContent = `${selected.length} seleccionados · Toca "💳 Mi Billetera" arriba para filtrar`;
    }

    const toggleBtn = document.getElementById('filterWalletOnlyBtn');
    toggleBtn.textContent = selected.length > 0 ? `💳 Mi Billetera (${selected.length})` : '💳 Mi Billetera';
    toggleBtn.classList.toggle('active', state.filters.onlyWallet);
    toggleBtn.setAttribute('aria-pressed', String(state.filters.onlyWallet));
  }

  function populateDynamicStoreSelect() {
    const select = document.getElementById('filterStoreSelect');
    const current = state.filters.store;
    const stores = store.getStores();
    select.innerHTML =
      '<option value="">Todas las tiendas</option>' +
      stores.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    if (stores.includes(current)) {
      select.value = current;
    } else {
      state.filters.store = '';
      select.value = '';
    }
  }

  function hasActiveFilters() {
    const f = state.filters;
    return Boolean(
      f.query ||
        f.category ||
        f.sector ||
        f.store ||
        f.offerType ||
        f.sourceType ||
        f.status ||
        f.onlyTne ||
        f.onlyFavorites ||
        f.onlyWallet
    );
  }

  function syncClientFilterControls() {
    document.getElementById('clientSearchInput').value = state.filters.query;
    document.getElementById('filterSectorSelect').value = state.filters.sector;
    document.getElementById('filterStoreSelect').value = state.filters.store;
    document.getElementById('filterOfferTypeSelect').value = state.filters.offerType;
    document.getElementById('filterSourceTypeSelect').value = state.filters.sourceType;
    document.getElementById('filterStatusSelect').value = state.filters.status;
    document.getElementById('sortSelect').value = state.filters.sortBy;

    const tneBtn = document.getElementById('filterTneBtn');
    tneBtn.classList.toggle('active', state.filters.onlyTne);
    tneBtn.setAttribute('aria-pressed', String(state.filters.onlyTne));

    const favBtn = document.getElementById('filterFavBtn');
    favBtn.classList.toggle('active', state.filters.onlyFavorites);
    favBtn.setAttribute('aria-pressed', String(state.filters.onlyFavorites));

    document.querySelectorAll('#categoryStrip .cat-chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.cat === state.filters.category);
    });

    document.getElementById('clearFiltersBtn').hidden = !hasActiveFilters();
  }

  function renderClient() {
    populateDynamicStoreSelect();
    renderWalletBar();
    syncClientFilterControls();
    updateSyncBanner();
    updatePendingBadges();

    const metrics = store.getMetrics();
    document.getElementById('statAvailable').textContent = String(metrics.available);
    document.getElementById('statExpiring').textContent = String(metrics.por_vencer);
    document.getElementById('statSaved').textContent = String(metrics.favoritesCount);
    document.getElementById('topFavoritesCount').textContent = String(metrics.favoritesCount);

    const banner = document.getElementById('expiringBanner');
    const bannerMsg = document.getElementById('expiringBannerMsg');
    if (metrics.por_vencer > 0 && state.filters.status !== 'por_vencer') {
      banner.hidden = false;
      bannerMsg.innerHTML = `<strong>${metrics.por_vencer} ${metrics.por_vencer === 1 ? 'cupón vence' : 'cupones vencen'} en los próximos 7 días.</strong> ¡Aprovéchalos antes de que expiren!`;
    } else {
      banner.hidden = true;
    }

    const items = store.filterCoupons(state.filters);
    const total = store.getCoupons().length;
    document.getElementById('resultsCountLabel').innerHTML =
      `Mostrando <strong>${items.length}</strong> de ${total} cupones`;

    const summaryParts = [];
    if (state.filters.category) summaryParts.push(state.filters.category);
    if (state.filters.sector) summaryParts.push(state.filters.sector);
    if (state.filters.store) summaryParts.push(state.filters.store);
    if (state.filters.offerType) summaryParts.push(offerTypeLabel(state.filters.offerType));
    if (state.filters.sourceType) summaryParts.push(`Fuente: ${state.filters.sourceType}`);
    if (state.filters.onlyWallet) summaryParts.push('Mi Billetera');
    if (state.filters.onlyTne) summaryParts.push('Solo TNE');
    if (state.filters.onlyFavorites) summaryParts.push('Guardados');
    if (state.filters.status) summaryParts.push(`Estado: ${state.filters.status.replace('_', ' ')}`);
    document.getElementById('activeFiltersSummary').textContent = summaryParts.join(' · ');

    const grid = document.getElementById('couponGrid');
    if (items.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <h3>No encontramos cupones con esos filtros</h3>
          <p>${state.filters.onlyFavorites ? 'Aún no tienes cupones guardados que coincidan con tu búsqueda. Toca el corazón ♡ en cualquier oferta para armar tu ruta.' : 'Prueba agregando más medios en Mi Billetera, ampliando el sector o limpiando tus filtros.'}</p>
          <button class="btn btn-primary" type="button" id="emptyClearBtn">Ver todos los cupones</button>
        </div>
      `;
      const emptyBtn = document.getElementById('emptyClearBtn');
      if (emptyBtn) emptyBtn.addEventListener('click', clearAllFilters);
      return;
    }

    grid.innerHTML = items
      .map(({ coupon, statusInfo }) => buildCouponCardHTML(coupon, statusInfo))
      .join('');
  }

  function clearAllFilters() {
    state.filters = {
      query: '',
      category: '',
      sector: '',
      store: '',
      offerType: '',
      sourceType: '',
      status: '',
      onlyTne: false,
      onlyFavorites: false,
      onlyWallet: false,
      sortBy: 'recommended'
    };
    store.setWalletOnly(false);
    renderClient();
  }

  /* =========================================================================
   * MODAL DE CANJE (QR + Code 128 + Maps + IG/WhatsApp + Fuente + Billetera)
   * ========================================================================= */
  function openRedeemModal(couponId) {
    const coupon = store.getCouponById(couponId);
    if (!coupon) return;
    state.modalCouponId = couponId;

    const statusInfo = StoreLib.getCouponStatus(
      coupon,
      new Date(),
      store.getCatalog().settings.expiringSoonDays
    );
    const isFav = store.isFavorite(coupon.id);

    document.getElementById('modalStore').textContent = `${coupon.store} · ${coupon.sector}`;
    document.getElementById('modalTitle').textContent = coupon.title;

    const qrSvg = Codes.generateQRCodeSVG(coupon.code, { size: 170 });
    const barcodeSvg = Codes.generateCode128SVG(coupon.code, { barHeight: 62, moduleWidth: 2 });

    const mapsUrl = safeHref(coupon.mapsUrl);
    const contactUrl = safeHref(coupon.contactUrl);
    const sourceUrl = safeHref(coupon.sourceUrl);
    const sourceDisplay =
      [coupon.sourceType, coupon.source].filter(Boolean).join(' · ') || 'No especificada';
    const paymentDisplay = StoreLib.normalizePaymentMethods(
      coupon.paymentMethods,
      coupon.requiresStudentId
    ).join(', ');
    const cuposText =
      coupon.maxRedemptions > 0
        ? `${coupon.redemptionCount} usados de ${coupon.maxRedemptions} (${Math.max(0, coupon.maxRedemptions - coupon.redemptionCount)} disp.)`
        : `${coupon.redemptionCount} canjes registrados (sin tope)`;

    const body = document.getElementById('modalBody');
    body.innerHTML = `
      <div class="modal-discount-banner">
        <div>
          <div class="modal-discount-val">${esc(coupon.discountLabel)}</div>
          <div class="tags-row" style="margin-top:6px;">
            <span class="badge badge-${esc(statusInfo.status)}">${esc(statusInfo.label)}</span>
            ${renderPaymentBadgesHTML(coupon)}
            ${coupon.offerType === 'group' ? `<span class="badge badge-group">👥 Oferta grupal (${esc(coupon.groupMinPeople || 3)}+ personas)</span>` : ''}
          </div>
        </div>
        <button class="btn ${isFav ? 'btn-accent' : ''}" type="button" id="modalFavBtn">
          ${isFav ? '♥ Guardado' : '♡ Guardar cupón'}
        </button>
      </div>

      <div class="code-copy-box">
        <div>
          <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:var(--muted); letter-spacing:0.05em;">Código de canje</div>
          <div class="code-copy-value">${esc(coupon.code)}</div>
        </div>
        <button class="btn btn-primary" type="button" id="modalCopyBtn">📋 Copiar código</button>
      </div>

      <div class="codes-grid">
        <div class="scan-panel">
          <span class="scan-panel-title">QR Code (Offline)</span>
          <div class="scan-svg-wrap">${qrSvg}</div>
        </div>
        <div class="scan-panel">
          <span class="scan-panel-title">Código de barras Code 128</span>
          <div class="scan-svg-wrap">${barcodeSvg}</div>
        </div>
      </div>

      <div class="modal-info-grid">
        <div class="info-cell">
          <div class="info-cell-label">Horario válido</div>
          <div class="info-cell-val">${esc(coupon.validSchedule || 'Consultar en local')}</div>
        </div>
        <div class="info-cell">
          <div class="info-cell-label">Dirección / Canal</div>
          <div class="info-cell-val">${esc(coupon.address || channelLabel(coupon.redemptionChannel))}</div>
        </div>
        <div class="info-cell">
          <div class="info-cell-label">Medio de pago / acceso</div>
          <div class="info-cell-val">${esc(paymentDisplay)}</div>
        </div>
        <div class="info-cell">
          <div class="info-cell-label">Compra mínima</div>
          <div class="info-cell-val">${coupon.minPurchase > 0 ? esc(StoreLib.formatCLP(coupon.minPurchase)) + ' CLP' : 'Sin mínimo de compra'}</div>
        </div>
        <div class="info-cell">
          <div class="info-cell-label">Vigencia y cupos</div>
          <div class="info-cell-val">Hasta ${esc(formatDisplayDate(coupon.expiresAt))} · ${esc(cuposText)}</div>
        </div>
        <div class="info-cell">
          <div class="info-cell-label">Fuente / Origen</div>
          <div class="info-cell-val">
            ${sourceIcon(coupon.sourceType)} ${esc(sourceDisplay)}
            ${sourceUrl ? ` · <a class="source-link" href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">Abrir ↗</a>` : ''}
          </div>
        </div>
      </div>

      ${coupon.notes ? `<div class="modal-notes"><strong>Condiciones:</strong> ${esc(coupon.notes)}</div>` : ''}

      <div class="modal-links">
        ${mapsUrl ? `<a class="btn" href="${esc(mapsUrl)}" target="_blank" rel="noopener noreferrer">🗺️ Abrir en Google Maps</a>` : ''}
        ${contactUrl ? `<a class="btn" href="${esc(contactUrl)}" target="_blank" rel="noopener noreferrer">💬 ${esc(coupon.contactLabel || 'Contacto / Redes')}</a>` : ''}
        ${sourceUrl && sourceUrl !== contactUrl ? `<a class="btn" href="${esc(sourceUrl)}" target="_blank" rel="noopener noreferrer">🔗 Ver fuente original</a>` : ''}
        <button class="btn btn-ghost" type="button" id="modalGoValidateBtn">Ir a validar en Admin →</button>
      </div>
    `;

    document.getElementById('modalCopyBtn').addEventListener('click', async (e) => {
      const ok = await copyToClipboard(coupon.code);
      if (ok) {
        e.currentTarget.textContent = '✓ ¡Copiado!';
        showToast(`Código ${coupon.code} copiado al portapapeles`, 'success');
        setTimeout(() => {
          if (e.currentTarget) e.currentTarget.textContent = '📋 Copiar código';
        }, 1800);
      } else {
        showToast('No se pudo copiar automáticamente; selecciona el código manualmente.', 'error');
      }
    });

    document.getElementById('modalFavBtn').addEventListener('click', () => {
      const saved = store.toggleFavorite(coupon.id);
      showToast(saved ? 'Cupón guardado en tus favoritos' : 'Cupón quitado de favoritos');
      renderClient();
      openRedeemModal(coupon.id);
    });

    document.getElementById('modalGoValidateBtn').addEventListener('click', () => {
      closeRedeemModal();
      setMode('admin');
      const input = document.getElementById('validatorCodeInput');
      input.value = coupon.code;
      runValidatorCheck(coupon.code);
      input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    const backdrop = document.getElementById('redeemModal');
    backdrop.hidden = false;
    document.body.style.overflow = 'hidden';
    document.getElementById('closeModalBtn').focus();
  }

  function closeRedeemModal() {
    state.modalCouponId = null;
    document.getElementById('redeemModal').hidden = true;
    document.body.style.overflow = '';
  }

  /* =========================================================================
   * VISTA ADMINISTRADOR: Métricas, Pendientes, Fuentes, Validador y CRUD
   * ========================================================================= */
  function renderAdmin() {
    const metrics = store.getMetrics();
    document.getElementById('kpiTotal').textContent = String(metrics.total);
    document.getElementById('kpiTotalSub').textContent = `${store.getStores().length} tiendas registradas`;
    document.getElementById('kpiAvailable').textContent = String(metrics.available);
    document.getElementById('kpiInactiveSub').textContent = `${metrics.inactivo} inactivos`;
    document.getElementById('kpiExpiring').textContent = String(metrics.por_vencer);
    document.getElementById('kpiPending').textContent = String(metrics.pendingCandidatesCount);
    document.getElementById('kpiRedemptions').textContent = String(metrics.totalRedemptions);
    document.getElementById('kpiExpiredSub').textContent = `${metrics.agotado} agotados · ${metrics.vencido} vencidos`;
    document.getElementById('topFavoritesCount').textContent = String(metrics.favoritesCount);
    updatePendingBadges();
    updateSyncBanner();

    const dl = document.getElementById('couponCodesDatalist');
    dl.innerHTML = store
      .getCoupons()
      .map((c) => `<option value="${esc(c.code)}">${esc(c.store)} — ${esc(c.title)}</option>`)
      .join('');

    renderCandidatesInbox();
    renderSourcesList();
    renderAdminTable();
    renderLivePreview();
  }

  function renderCandidatesInbox() {
    const allPending = store.getPendingCandidates();
    document.getElementById('candidatesCountTitle').textContent = String(allPending.length);

    const q = state.candidatesQuery.trim().toLowerCase();
    const list = allPending.filter((c) => {
      if (!q) return true;
      return `${c.store} ${c.title} ${c.code} ${c.category} ${c.sector} ${c.source} ${(c.paymentMethods || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });

    const grid = document.getElementById('candidatesGrid');
    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state" style="padding:26px 18px;">
          <h3 style="font-size:15px;">${allPending.length === 0 ? 'Bandeja al día: sin cupones pendientes' : 'Sin coincidencias en pendientes'}</h3>
          <p style="margin-bottom:0;">${allPending.length === 0 ? 'Los nuevos hallazgos de GitHub Actions (data/candidatos.json) aparecerán aquí para tu aprobación.' : 'Prueba con otro término de búsqueda.'}</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = list
      .map((c) => {
        const catSlug = Seed.getCategorySlug(c.category);
        const srcUrl = safeHref(c.sourceUrl);
        return `
          <article class="candidate-card" data-cat-slug="${esc(catSlug)}">
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span class="coupon-cat">${esc(c.category)}</span>
                <span style="font-size:12px; font-weight:800; color:var(--primary);">${esc(c.discountLabel)}</span>
              </div>
              <div style="font-size:14.5px; font-weight:700; line-height:1.3;">${esc(c.store)} — ${esc(c.title)}</div>
              <div class="tags-row">
                <span class="badge badge-sector">📍 ${esc(c.sector)}</span>
                ${renderPaymentBadgesHTML(c)}
              </div>
              <div style="font-size:12px; color:var(--muted);">
                🕒 ${esc(c.validSchedule || 'Consultar horario')} · 📅 Hasta ${esc(formatDisplayDate(c.expiresAt))}
              </div>
              <div style="font-size:12px; color:var(--text-secondary);">
                ${sourceIcon(c.sourceType)} ${esc(c.source || c.sourceType || 'Fuente')}
                ${srcUrl ? ` · <a class="source-link" href="${esc(srcUrl)}" target="_blank" rel="noopener noreferrer">Ver fuente ↗</a>` : ''}
              </div>
              ${c.notes ? `<div style="font-size:12px; color:var(--muted);">${esc(c.notes.slice(0, 150))}${c.notes.length > 150 ? '…' : ''}</div>` : ''}
            </div>
            <div class="candidate-actions">
              <button class="btn btn-primary btn-sm" type="button" data-cand-action="approve" data-id="${esc(c.id)}">✓ Aprobar</button>
              <button class="btn btn-sm" type="button" data-cand-action="edit" data-id="${esc(c.id)}">✎ Editar</button>
              <button class="btn btn-sm btn-danger" type="button" data-cand-action="discard" data-id="${esc(c.id)}">✕ Descartar</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderSourcesList() {
    const wrap = document.getElementById('sourcesList');
    const sources = store.getSources();
    wrap.innerHTML = sources
      .map((s) => {
        const href = safeHref(s.url);
        const modeBadge =
          s.mode === 'auto'
            ? '<span class="badge badge-activo">Auto · Actions</span>'
            : '<span class="badge badge-sector">Watchlist</span>';
        return `
          <div class="source-item">
            <div class="source-item-head">
              <strong>${esc(s.name)}</strong>
              ${modeBadge}
            </div>
            <div style="color:var(--muted); font-size:11.5px;">${esc(s.group || '')}${s.regionScope ? ' · ' + esc(s.regionScope) : ''}</div>
            ${s.notes ? `<div style="color:var(--text-secondary); font-size:12px;">${esc(s.notes)}</div>` : ''}
            <div style="margin-top:auto; padding-top:4px; display:flex; justify-content:space-between; align-items:center;">
              <span style="font-size:11px; color:var(--muted);">${s.lastStatus ? esc(s.lastStatus) : 'Configurada'}</span>
              ${href ? `<a class="source-link" style="font-size:12px;" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir fuente ↗</a>` : ''}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function runValidatorCheck(rawCode) {
    const code = StoreLib.normalizeCode(rawCode);
    state.validatorLastCode = code;
    const box = document.getElementById('validatorResult');
    if (!code) {
      box.hidden = true;
      return;
    }

    const res = store.validateRedemption(code);
    box.hidden = false;
    box.className = 'validator-result ' + (res.valid ? 'is-valid' : 'is-invalid');

    if (!res.coupon) {
      box.innerHTML = `
        <div>
          <strong>✗ Código no encontrado</strong>
          <div style="font-size:13px; margin-top:3px;">${esc(res.reason)}</div>
        </div>
      `;
      return;
    }

    const c = res.coupon;
    const cupoInfo =
      c.maxRedemptions > 0
        ? `Cupos: ${c.redemptionCount}/${c.maxRedemptions} (${res.statusInfo.remaining} restantes)`
        : `Canjes registrados: ${c.redemptionCount} (ilimitado)`;

    box.innerHTML = `
      <div>
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <strong>${res.valid ? '✓ Cupón válido' : '✗ No canjeable'}</strong>
          <span class="badge badge-${esc(res.statusInfo.status)}">${esc(res.statusInfo.label)}</span>
          ${renderPaymentBadgesHTML(c)}
        </div>
        <div style="font-size:14px; font-weight:700; margin-top:6px;">
          ${esc(c.store)} — ${esc(c.title)} (${esc(c.discountLabel)})
        </div>
        <div style="font-size:13px; color:var(--text-secondary); margin-top:3px;">
          ${esc(res.reason)} · ${esc(cupoInfo)}
        </div>
      </div>
      ${
        res.valid
          ? `<button class="btn btn-primary" type="button" id="confirmRedeemBtn">✓ Confirmar canje (-1 cupo)</button>`
          : ''
      }
    `;

    const confirmBtn = document.getElementById('confirmRedeemBtn');
    if (confirmBtn) {
      confirmBtn.addEventListener('click', () => {
        const redeemed = store.redeemCoupon(c.code);
        if (redeemed.ok) {
          showToast(
            `Canje registrado para ${c.code}. Usos: ${redeemed.coupon.redemptionCount}${redeemed.coupon.maxRedemptions > 0 ? '/' + redeemed.coupon.maxRedemptions : ''}.`,
            'success'
          );
          renderAdmin();
          runValidatorCheck(c.code);
        } else {
          showToast(redeemed.reason, 'error');
          runValidatorCheck(c.code);
        }
      });
    }
  }

  /* --- Formulario CRUD + Vista previa en vivo --- */
  function readSelectedPaymentMethodsFromForm() {
    const checked = Array.from(
      document.querySelectorAll('#fieldPaymentMethodsGroup input[type="checkbox"]:checked')
    ).map((cb) => cb.value);
    const reqTne = document.getElementById('fieldRequiresStudentId').checked;
    return StoreLib.normalizePaymentMethods(checked, reqTne);
  }

  function setPaymentMethodsInForm(methods, requiresStudentId) {
    const norm = StoreLib.normalizePaymentMethods(methods, requiresStudentId);
    document.querySelectorAll('#fieldPaymentMethodsGroup input[type="checkbox"]').forEach((cb) => {
      cb.checked = norm.includes(cb.value);
    });
    document.getElementById('fieldRequiresStudentId').checked = norm.includes('TNE');
  }

  function readFormDraft() {
    const offerType = document.getElementById('fieldOfferType').value;
    const discountValueRaw = document.getElementById('fieldDiscountValue').value;
    const groupMinRaw = document.getElementById('fieldGroupMinPeople').value;
    const manualLabel = document.getElementById('fieldDiscountLabel').value.trim();
    const paymentMethods = readSelectedPaymentMethodsFromForm();

    return {
      id: document.getElementById('fieldId').value || 'preview',
      code: StoreLib.normalizeCode(document.getElementById('fieldCode').value || 'NUEVO2026'),
      store: document.getElementById('fieldStore').value.trim(),
      title: document.getElementById('fieldTitle').value.trim(),
      category: document.getElementById('fieldCategory').value,
      sector: document.getElementById('fieldSector').value,
      offerType,
      discountValue: discountValueRaw === '' ? null : Number(discountValueRaw),
      discountLabel:
        manualLabel ||
        StoreLib.suggestDiscountLabel(
          offerType,
          discountValueRaw === '' ? null : Number(discountValueRaw),
          groupMinRaw === '' ? null : Number(groupMinRaw)
        ),
      groupMinPeople: offerType === 'group' && groupMinRaw ? Number(groupMinRaw) : null,
      minPurchase: Number(document.getElementById('fieldMinPurchase').value) || 0,
      paymentMethods,
      requiresStudentId: paymentMethods.includes('TNE'),
      redemptionChannel: document.getElementById('fieldChannel').value,
      expiresAt: document.getElementById('fieldExpiresAt').value || Seed.addDaysISO(new Date(), 30),
      validSchedule: document.getElementById('fieldValidSchedule').value.trim(),
      maxRedemptions: Number(document.getElementById('fieldMaxRedemptions').value) || 0,
      redemptionCount: Number(document.getElementById('fieldRedemptionCount').value) || 0,
      address: document.getElementById('fieldAddress').value.trim(),
      mapsUrl: document.getElementById('fieldMapsUrl').value.trim(),
      contactLabel: document.getElementById('fieldContactLabel').value.trim(),
      contactUrl: document.getElementById('fieldContactUrl').value.trim(),
      sourceType: document.getElementById('fieldSourceType').value,
      source: document.getElementById('fieldSource').value.trim(),
      sourceUrl: document.getElementById('fieldSourceUrl').value.trim(),
      notes: document.getElementById('fieldNotes').value.trim(),
      active: document.getElementById('fieldActive').checked,
      featured: document.getElementById('fieldFeatured').checked
    };
  }

  function renderLivePreview() {
    const draft = readFormDraft();
    const groupWrap = document.getElementById('groupMinFieldWrap');
    groupWrap.style.opacity = draft.offerType === 'group' ? '1' : '0.55';

    const statusInfo = StoreLib.getCouponStatus(
      draft,
      new Date(),
      store.getCatalog().settings.expiringSoonDays
    );
    document.getElementById('livePreviewCard').innerHTML = buildCouponCardHTML(draft, statusInfo, {
      preview: true
    });
    const codeForSvg = draft.code || 'CROWFFERS';
    document.getElementById('livePreviewQr').innerHTML = Codes.generateQRCodeSVG(codeForSvg, {
      size: 92,
      quietZone: 2
    });
    document.getElementById('livePreviewBarcode').innerHTML = Codes.generateCode128SVG(codeForSvg, {
      barHeight: 44,
      moduleWidth: 2,
      quietModules: 6
    });
  }

  function resetCouponForm() {
    state.editingId = null;
    state.editingCandidateId = null;
    document.getElementById('couponForm').reset();
    document.getElementById('fieldId').value = '';
    document.getElementById('fieldCandidateId').value = '';
    document.getElementById('fieldExpiresAt').value = Seed.addDaysISO(new Date(), 30);
    document.getElementById('fieldMaxRedemptions').value = '50';
    document.getElementById('fieldRedemptionCount').value = '0';
    document.getElementById('fieldMinPurchase').value = '0';
    document.getElementById('fieldActive').checked = true;
    setPaymentMethodsInForm(['Abierto'], false);
    document.getElementById('editorHeading').textContent = 'Crear nuevo cupón';
    document.getElementById('saveCouponBtn').textContent = 'Guardar cupón';
    document.getElementById('newCouponResetBtn').hidden = true;
    hideFormError();
    renderLivePreview();
  }

  function fillFormFromData(c, modeOpts) {
    const opts = modeOpts || {};
    state.editingId = opts.editingId || null;
    state.editingCandidateId = opts.candidateId || null;
    document.getElementById('fieldId').value = opts.editingId || '';
    document.getElementById('fieldCandidateId').value = opts.candidateId || '';
    document.getElementById('fieldCode').value = c.code || '';
    document.getElementById('fieldStore').value = c.store || '';
    document.getElementById('fieldTitle').value = c.title || '';
    document.getElementById('fieldCategory').value = c.category || Seed.CATEGORIES[0];
    document.getElementById('fieldSector').value = c.sector || Seed.SECTORS[0];
    document.getElementById('fieldOfferType').value = c.offerType || 'percentage';
    document.getElementById('fieldDiscountValue').value = c.discountValue != null ? c.discountValue : '';
    document.getElementById('fieldDiscountLabel').value = c.discountLabel || '';
    document.getElementById('fieldGroupMinPeople').value = c.groupMinPeople != null ? c.groupMinPeople : '';
    document.getElementById('fieldMinPurchase').value = c.minPurchase || 0;
    document.getElementById('fieldChannel').value = c.redemptionChannel || 'presencial';
    document.getElementById('fieldExpiresAt').value = c.expiresAt || Seed.addDaysISO(new Date(), 30);
    document.getElementById('fieldValidSchedule').value = c.validSchedule || '';
    document.getElementById('fieldMaxRedemptions').value = c.maxRedemptions || 0;
    document.getElementById('fieldRedemptionCount').value = c.redemptionCount || 0;
    document.getElementById('fieldAddress').value = c.address || '';
    document.getElementById('fieldMapsUrl').value = c.mapsUrl || '';
    document.getElementById('fieldContactLabel').value = c.contactLabel || '';
    document.getElementById('fieldContactUrl').value = c.contactUrl || '';
    document.getElementById('fieldSourceType').value = c.sourceType || '';
    document.getElementById('fieldSource').value = c.source || '';
    document.getElementById('fieldSourceUrl').value = c.sourceUrl || '';
    document.getElementById('fieldNotes').value = c.notes || '';
    setPaymentMethodsInForm(c.paymentMethods, Boolean(c.requiresStudentId));
    document.getElementById('fieldActive').checked = c.active !== false;
    document.getElementById('fieldFeatured').checked = Boolean(c.featured);

    document.getElementById('editorHeading').textContent =
      opts.heading || (opts.editingId ? `Editando cupón: ${c.code}` : 'Revisando candidato');
    document.getElementById('saveCouponBtn').textContent =
      opts.submitLabel || (opts.editingId ? 'Actualizar cupón' : 'Aprobar y guardar cupón');
    document.getElementById('newCouponResetBtn').hidden = false;
    hideFormError();
    renderLivePreview();
    document.getElementById('editorHeading').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function loadCouponIntoForm(id) {
    const c = store.getCouponById(id);
    if (!c) return;
    fillFormFromData(c, {
      editingId: c.id,
      heading: `Editando cupón: ${c.code}`,
      submitLabel: 'Actualizar cupón'
    });
  }

  function showFormError(msg) {
    const box = document.getElementById('formErrorBox');
    box.textContent = msg;
    box.hidden = false;
  }

  function hideFormError() {
    const box = document.getElementById('formErrorBox');
    box.textContent = '';
    box.hidden = true;
  }

  function handleCouponFormSubmit(e) {
    e.preventDefault();
    hideFormError();
    const rawCode = document.getElementById('fieldCode').value;
    const draft = readFormDraft();
    draft.code = StoreLib.normalizeCode(rawCode);

    let res;
    if (state.editingId) {
      res = store.updateCoupon(state.editingId, draft);
    } else if (state.editingCandidateId) {
      res = store.approveCandidate(state.editingCandidateId, draft);
    } else {
      res = store.createCoupon(draft);
    }

    if (!res.ok) {
      showFormError(res.error);
      showToast(res.error, 'error');
      return;
    }

    showToast(
      state.editingId
        ? `Cupón ${res.coupon.code} actualizado correctamente.`
        : state.editingCandidateId
          ? `Candidato ${res.coupon.code} aprobado y publicado en tu catálogo.`
          : `Cupón ${res.coupon.code} creado correctamente.`,
      'success'
    );
    resetCouponForm();
    renderAdmin();
  }

  function renderAdminTable() {
    const tbody = document.getElementById('adminTableBody');
    const q = state.adminTableQuery.trim().toLowerCase();
    const soonDays = store.getCatalog().settings.expiringSoonDays;
    const rows = store.getCoupons().filter((c) => {
      if (!q) return true;
      return `${c.code} ${c.store} ${c.title} ${c.sector} ${c.category} ${c.sourceType} ${c.source} ${(c.paymentMethods || []).join(' ')}`
        .toLowerCase()
        .includes(q);
    });

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--muted); padding:24px;">No hay cupones que coincidan con el filtro.</td></tr>`;
      return;
    }

    tbody.innerHTML = rows
      .map((c) => {
        const st = StoreLib.getCouponStatus(c, new Date(), soonDays);
        const cupos = c.maxRedemptions > 0 ? `${c.redemptionCount}/${c.maxRedemptions}` : `${c.redemptionCount}/∞`;
        const isPendingDel = state.pendingDeleteId === c.id;
        const sourceSummary = [c.sourceType, c.source].filter(Boolean).join(' · ');
        const paySummary = StoreLib.normalizePaymentMethods(c.paymentMethods, c.requiresStudentId).join(', ');
        return `
          <tr>
            <td><span class="code-chip">${esc(c.code)}</span></td>
            <td>
              <strong>${esc(c.store)}</strong>
              <div style="color:var(--muted); font-size:12.5px;">${esc(c.title)}</div>
              <div style="color:var(--text-secondary); font-size:11.5px; margin-top:2px;">
                💳 ${esc(paySummary)}${sourceSummary ? ` · ${sourceIcon(c.sourceType)} ${esc(sourceSummary)}` : ''}
              </div>
            </td>
            <td>${esc(c.sector)}</td>
            <td>
              <span class="badge badge-${esc(st.status)}">${esc(st.label)}</span>
              <div style="font-size:11.5px; color:var(--muted); margin-top:3px;">${esc(formatDisplayDate(c.expiresAt))}</div>
            </td>
            <td style="font-variant-numeric: tabular-nums; font-weight:600;">${esc(cupos)}</td>
            <td>
              <div class="row-actions">
                <button class="btn btn-sm" type="button" data-admin-action="edit" data-id="${esc(c.id)}">Editar</button>
                <button class="btn btn-sm" type="button" data-admin-action="toggle" data-id="${esc(c.id)}">${c.active ? 'Pausar' : 'Activar'}</button>
                <button class="btn btn-sm" type="button" data-admin-action="preview" data-id="${esc(c.id)}">QR</button>
                <button class="btn btn-sm btn-danger" type="button" data-admin-action="delete" data-id="${esc(c.id)}">${isPendingDel ? '¿Confirmar?' : 'Eliminar'}</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join('');
  }

  /* --- Exportar / Importar / Restaurar --- */
  function handleExportJSON() {
    const content = store.exportJSON();
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cupones.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Archivo cupones.json exportado correctamente.', 'success');
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = store.importJSON(String(reader.result || ''));
      if (!res.ok) {
        showToast(`Error al importar JSON: ${res.errors[0]}`, 'error');
        return;
      }
      resetCouponForm();
      renderAdmin();
      renderClient();
      showToast(`Catálogo importado: ${res.count} cupones cargados.`, 'success');
    };
    reader.onerror = () => showToast('No se pudo leer el archivo seleccionado.', 'error');
    reader.readAsText(file, 'utf-8');
  }

  /* =========================================================================
   * Enlace de eventos
   * ========================================================================= */
  function bindEvents() {
    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => setMode(btn.dataset.mode));
    });

    document.getElementById('brandHomeBtn').addEventListener('click', () => {
      clearAllFilters();
      setMode('client');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    document.getElementById('topFavoritesBtn').addEventListener('click', () => {
      state.filters.onlyFavorites = !state.filters.onlyFavorites;
      setMode('client');
    });

    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      applyTheme(dark ? 'light' : 'dark');
    });

    // Banner sync
    document.getElementById('syncApplyRemoteBtn').addEventListener('click', () => syncFromRepository(true));
    document.getElementById('syncExportLocalBtn').addEventListener('click', handleExportJSON);
    document.getElementById('syncFromRepoBtn').addEventListener('click', () => syncFromRepository(true));

    // Filtros Cliente + Mi Billetera
    document.getElementById('clientSearchInput').addEventListener('input', (e) => {
      state.filters.query = e.target.value;
      renderClient();
    });

    document.getElementById('categoryStrip').addEventListener('click', (e) => {
      const chip = e.target.closest('.cat-chip');
      if (!chip) return;
      state.filters.category = chip.dataset.cat;
      renderClient();
    });

    document.getElementById('walletChips').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-wallet-method]');
      if (!chip) return;
      const beforeLen = store.getWallet().length;
      const updated = store.toggleWalletMethod(chip.dataset.walletMethod);
      // Si el usuario marca su primera tarjeta, activamos automáticamente el filtro Mi Billetera
      if (beforeLen === 0 && updated.length > 0 && !state.filters.onlyWallet) {
        state.filters.onlyWallet = true;
        store.setWalletOnly(true);
      } else if (updated.length === 0 && state.filters.onlyWallet) {
        state.filters.onlyWallet = false;
        store.setWalletOnly(false);
      }
      renderClient();
    });

    document.getElementById('walletClearBtn').addEventListener('click', () => {
      store.setWallet([]);
      state.filters.onlyWallet = false;
      store.setWalletOnly(false);
      renderClient();
    });

    document.getElementById('filterWalletOnlyBtn').addEventListener('click', () => {
      state.filters.onlyWallet = !state.filters.onlyWallet;
      store.setWalletOnly(state.filters.onlyWallet);
      renderClient();
    });

    document.getElementById('filterSectorSelect').addEventListener('change', (e) => {
      state.filters.sector = e.target.value;
      renderClient();
    });

    document.getElementById('filterStoreSelect').addEventListener('change', (e) => {
      state.filters.store = e.target.value;
      renderClient();
    });

    document.getElementById('filterOfferTypeSelect').addEventListener('change', (e) => {
      state.filters.offerType = e.target.value;
      renderClient();
    });

    document.getElementById('filterSourceTypeSelect').addEventListener('change', (e) => {
      state.filters.sourceType = e.target.value;
      renderClient();
    });

    document.getElementById('filterStatusSelect').addEventListener('change', (e) => {
      state.filters.status = e.target.value;
      renderClient();
    });

    document.getElementById('sortSelect').addEventListener('change', (e) => {
      state.filters.sortBy = e.target.value;
      renderClient();
    });

    document.getElementById('filterTneBtn').addEventListener('click', () => {
      state.filters.onlyTne = !state.filters.onlyTne;
      renderClient();
    });

    document.getElementById('filterFavBtn').addEventListener('click', () => {
      state.filters.onlyFavorites = !state.filters.onlyFavorites;
      renderClient();
    });

    document.getElementById('clearFiltersBtn').addEventListener('click', clearAllFilters);

    document.getElementById('filterExpiringQuickBtn').addEventListener('click', () => {
      state.filters.status = 'por_vencer';
      renderClient();
    });

    // Tarjetas Cliente
    document.getElementById('couponGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      if (btn.dataset.action === 'fav') {
        const saved = store.toggleFavorite(id);
        showToast(saved ? 'Guardado en tus favoritos ♥' : 'Quitado de favoritos');
        renderClient();
      } else if (btn.dataset.action === 'open') {
        openRedeemModal(id);
      }
    });

    // Modal
    document.getElementById('closeModalBtn').addEventListener('click', closeRedeemModal);
    document.getElementById('redeemModal').addEventListener('click', (e) => {
      if (e.target.id === 'redeemModal') closeRedeemModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.modalCouponId) closeRedeemModal();
    });

    // Bandeja de Pendientes
    document.getElementById('candidatesSearchInput').addEventListener('input', (e) => {
      state.candidatesQuery = e.target.value;
      renderCandidatesInbox();
    });

    document.getElementById('restoreDiscardedBtn').addEventListener('click', () => {
      store.restoreDiscardedCandidates();
      renderAdmin();
      showToast('Candidatos descartados restaurados en la bandeja.');
    });

    document.getElementById('candidatesGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cand-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.candAction;

      if (action === 'approve') {
        const res = store.approveCandidate(id);
        if (!res.ok) {
          showToast(res.error, 'error');
          return;
        }
        showToast(`¡${res.coupon.store} (${res.coupon.code}) aprobado y agregado al catálogo!`, 'success');
        renderAdmin();
      } else if (action === 'edit') {
        const cand = store.getCandidateById(id);
        if (!cand) return;
        fillFormFromData(cand, {
          candidateId: cand.id,
          heading: `Revisando candidato: ${cand.store}`,
          submitLabel: 'Aprobar y guardar cupón'
        });
      } else if (action === 'discard') {
        store.discardCandidate(id);
        showToast('Candidato descartado.');
        renderAdmin();
      }
    });

    // Captura rápida de Instagram / WhatsApp
    document.getElementById('quickCaptureParseBtn').addEventListener('click', () => {
      const text = document.getElementById('quickCaptureText').value.trim();
      const url = document.getElementById('quickCaptureUrl').value.trim();
      if (!text) {
        showToast('Pega primero el texto de la publicación o promoción.', 'error');
        return;
      }
      const draft = StoreLib.parseCaptionToDraft(text, url);
      fillFormFromData(draft, {
        heading: 'Borrador extraído (Captura rápida)',
        submitLabel: 'Guardar cupón extraído'
      });
      showToast('Datos extraídos al formulario. Revisa y guarda el cupón.', 'success');
    });

    document.getElementById('quickCaptureClearBtn').addEventListener('click', () => {
      document.getElementById('quickCaptureText').value = '';
      document.getElementById('quickCaptureUrl').value = '';
    });

    // Validador Admin
    document.getElementById('validatorForm').addEventListener('submit', (e) => {
      e.preventDefault();
      runValidatorCheck(document.getElementById('validatorCodeInput').value);
    });

    document.getElementById('validatorClearBtn').addEventListener('click', () => {
      document.getElementById('validatorCodeInput').value = '';
      state.validatorLastCode = '';
      document.getElementById('validatorResult').hidden = true;
    });

    // Sincronizar checkbox TNE con el grupo de medios de pago
    document.getElementById('fieldPaymentMethodsGroup').addEventListener('change', (e) => {
      const cb = e.target;
      if (cb.type !== 'checkbox') return;
      if (cb.value === 'TNE') {
        document.getElementById('fieldRequiresStudentId').checked = cb.checked;
      }
      if (cb.value !== 'Abierto' && cb.checked) {
        const openCb = document.querySelector('#fieldPaymentMethodsGroup input[value="Abierto"]');
        if (openCb) openCb.checked = false;
      }
      renderLivePreview();
    });

    document.getElementById('fieldRequiresStudentId').addEventListener('change', (e) => {
      const tneCb = document.querySelector('#fieldPaymentMethodsGroup input[value="TNE"]');
      if (tneCb) tneCb.checked = e.target.checked;
      renderLivePreview();
    });

    // CRUD Form
    const form = document.getElementById('couponForm');
    form.addEventListener('submit', handleCouponFormSubmit);
    form.addEventListener('input', renderLivePreview);
    form.addEventListener('change', renderLivePreview);

    document.getElementById('cancelEditBtn').addEventListener('click', resetCouponForm);
    document.getElementById('newCouponResetBtn').addEventListener('click', resetCouponForm);

    // Tabla Admin
    document.getElementById('adminTableSearch').addEventListener('input', (e) => {
      state.adminTableQuery = e.target.value;
      renderAdminTable();
    });

    document.getElementById('adminTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-admin-action]');
      if (!btn) return;
      const id = btn.dataset.id;
      const action = btn.dataset.adminAction;

      if (action === 'edit') {
        loadCouponIntoForm(id);
      } else if (action === 'toggle') {
        const res = store.toggleActive(id);
        if (res.ok) {
          showToast(
            `Cupón ${res.coupon.code} ${res.coupon.active ? 'activado' : 'pausado'}.`,
            'success'
          );
          renderAdmin();
        }
      } else if (action === 'preview') {
        openRedeemModal(id);
      } else if (action === 'delete') {
        if (state.pendingDeleteId !== id) {
          state.pendingDeleteId = id;
          renderAdminTable();
          setTimeout(() => {
            if (state.pendingDeleteId === id) {
              state.pendingDeleteId = null;
              renderAdminTable();
            }
          }, 4000);
          return;
        }
        state.pendingDeleteId = null;
        if (state.editingId === id) resetCouponForm();
        store.deleteCoupon(id);
        showToast('Cupón eliminado del catálogo.', 'success');
        renderAdmin();
      }
    });

    // Import / Export / Reset
    document.getElementById('exportJsonBtn').addEventListener('click', handleExportJSON);
    document.getElementById('importJsonBtn').addEventListener('click', () => {
      document.getElementById('importJsonInput').click();
    });
    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      handleImportFile(e.target.files[0]);
      e.target.value = '';
    });

    document.getElementById('resetSeedBtn').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      if (!state.pendingResetConfirm) {
        state.pendingResetConfirm = true;
        btn.textContent = '¿Confirmar restaurar?';
        setTimeout(() => {
          if (state.pendingResetConfirm) {
            state.pendingResetConfirm = false;
            btn.textContent = '↺ Restaurar muestra';
          }
        }, 4000);
        return;
      }
      state.pendingResetConfirm = false;
      btn.textContent = '↺ Restaurar muestra';
      store.resetToSeed();
      resetCouponForm();
      renderAdmin();
      renderClient();
      showToast('Catálogo restaurado con los 12 cupones de muestra.', 'success');
    });
  }

  /* =========================================================================
   * Arranque
   * ========================================================================= */
  function init() {
    if (Array.isArray(window.CROWFFERS_EMBEDDED_SOURCES)) {
      store.setSources(window.CROWFFERS_EMBEDDED_SOURCES);
    }
    if (Array.isArray(window.CROWFFERS_EMBEDDED_CANDIDATES)) {
      store.setCandidates(window.CROWFFERS_EMBEDDED_CANDIDATES);
    }

    initTheme();
    populateStaticSelects();
    resetCouponForm();
    bindEvents();
    renderClient();
    // Carga silenciosa en vivo si estamos sobre HTTP/HTTPS (GitHub Pages)
    syncFromRepository(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
