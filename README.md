# Crowffers — Valparaíso, Chile

Catálogo y directorio web **100% autocontenido y offline** (HTML, CSS, JS y JSON) de cupones y ofertas de verano para universitarios en Valparaíso y Viña del Mar.

## Enlaces Web (GitHub Pages)

- **Aplicación principal:** https://kriih.github.io/crowffers/
- **Plan de implementación interactivo:** https://kriih.github.io/crowffers/plan-crowffers.html
- **Versión 1 solo archivo (offline):** https://kriih.github.io/crowffers/crowffers-standalone.html

## Funcionalidades principales

### Vista Cliente (`Explorar`)
- Tarjetas con **colores por categoría ("Ticket tintado arriba")**, leyenda visual en los chips y escala de grises para cupones vencidos/agotados.
- **💳 Mi Billetera**: selecciona tus tarjetas, bancos, apps o TNE (guardados en `localStorage`) para filtrar automáticamente lo que realmente puedes canjear.
- Buscador en tiempo real + filtros combinados por **categoría**, **sector/barrio**, **tienda**, **tipo de oferta**, **fuente/origen**, **solo TNE**, **guardados (favoritos)** y **estado**.
- Alerta destacada de cupones próximos a vencer (`≤ 7 días`).
- Modal de canje con dirección, horario, medio de pago, compra mínima en CLP, **fuente/origen del cupón** con enlace directo, Google Maps, Instagram/WhatsApp, copia rápida y códigos **QR (ISO/IEC 18004)** y **Code 128 (ISO/IEC 15417)** generados en SVG sin internet.

### Vista Administrador (`Administrar`, sin PIN)
- **Bandeja de Pendientes (`data/candidatos.json`)**: revisa, edita, aprueba o descarta cupones candidatos recolectados desde tus fuentes antes de publicarlos.
- **Fuentes principales (`data/fuentes.json`) + Captura rápida**: accesos directos a fuentes/watchlists y pegado inteligente de texto/caption de Instagram o WhatsApp para pre-llenar el formulario CRUD.
- **Validador de canjes:** verifica vigencia, TNE/medio de pago y cupos disponibles, descontando disponibilidad al confirmar.
- **CRUD completo** con vista previa en vivo + **Sincronización automática desde el repo** en GitHub Pages + **Importar / Exportar `cupones.json`** (esquema `v1.3`).

### Automatización en GitHub (100% gratis)
- **GitHub Actions (`.github/workflows/sync-sources.yml`)**: corre `scripts/fetch-sources.mjs` diariamente (o manualmente con *Run workflow*) y abre/actualiza un **Pull Request** con la tabla de nuevos candidatos.
- **Comunidad (`.github/ISSUE_TEMPLATE/proponer-cupon.yml`)**: formulario público en GitHub Issues para proponer cupones.

## Uso local (sin servidor)

1. Abre `index.html` directamente en tu navegador (o `crowffers-standalone.html` si prefieres un único archivo portable con fuentes y candidatos embebidos).
2. Todos los cambios se guardan automáticamente en `localStorage` y pueden exportarse a `data/cupones.json`.

## Scripts de desarrollo y pruebas

```bash
# Ejecutar recolección de fuentes públicas hacia data/candidatos.json
node scripts/fetch-sources.mjs

# Regenerar versión de un solo archivo
node scripts/build-standalone.mjs

# Ejecutar pruebas automatizadas
node tests/run-tests.mjs
```
