# Crowffers — Valparaíso, Chile

Catálogo y directorio web **100% autocontenido y offline** (HTML, CSS, JS y JSON) de cupones y ofertas de verano para universitarios en Valparaíso y Viña del Mar.

## Enlaces Web (GitHub Pages)

- **Aplicación principal:** https://kriih.github.io/crowffers/
- **Plan de implementación interactivo:** https://kriih.github.io/crowffers/plan-crowffers.html
- **Versión 1 solo archivo (offline):** https://kriih.github.io/crowffers/crowffers-standalone.html

## Funcionalidades principales

### Vista Cliente (`Explorar`)
- Catálogo de ofertas de picadas, cafés de cerro, panoramas, ropa vintage, playa/deporte y servicios de Valparaíso y Viña del Mar.
- Buscador en tiempo real + filtros combinados por **categoría**, **sector/barrio**, **tienda**, **tipo de oferta**, **fuente/origen**, **solo TNE**, **guardados (favoritos)** y **estado**.
- Alerta destacada de cupones próximos a vencer (`≤ 7 días`).
- Tarjetas y modal de canje con dirección, horario, compra mínima en CLP, **fuente/origen del cupón** (con enlace directo al origen cuando aplica), enlaces a **Google Maps** e **Instagram/WhatsApp**, botón para copiar el código y códigos **QR (ISO/IEC 18004)** y **Code 128 (ISO/IEC 15417)** generados en SVG sin internet.

### Vista Administrador (`Administrar`, sin PIN)
- Cambio instantáneo desde la barra superior entre **Explorar** y **Administrar**.
- **Validador de canjes:** ingresa un código para revisar vigencia, TNE y cupos disponibles, y descuenta un cupo al confirmar el canje.
- **CRUD completo** (incluyendo tipo de fuente, origen y enlace a la fuente) con vista previa en vivo de la tarjeta, QR y código de barras.
- **Importar / Exportar `cupones.json`** (esquema `v1.2`, retrocompatible con `v1.1`) para respaldar o sincronizar en Google Drive (`Cupones/`) y botón para restaurar los 12 cupones de muestra.

## Uso local (sin servidor)

1. Abre `index.html` directamente en tu navegador (o `crowffers-standalone.html` si prefieres un único archivo portable).
2. Todos los cambios se guardan automáticamente en `localStorage` y pueden exportarse a `data/cupones.json`.

## Scripts de desarrollo y pruebas

```bash
# Regenerar versión de un solo archivo
node scripts/build-standalone.mjs

# Ejecutar pruebas automatizadas
node tests/run-tests.mjs
```
