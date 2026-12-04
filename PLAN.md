# Crowffers — Documentación Técnica (`PLAN.md`)

> Versión interactiva completa disponible en [`plan-crowffers.html`](./plan-crowffers.html).

## 1. Arquitectura

La aplicación sigue una arquitectura modular sin dependencias externas ni pasos de compilación obligatorios, compatible tanto con servidores estáticos (GitHub Pages) como con apertura directa desde disco (`file://`):

```text
crowffers/
├── plan-crowffers.html        # Plan interactivo de implementación (MVP v1.1)
├── README.md                  # Guía de uso rápido
├── PLAN.md                    # Esta documentación técnica
├── index.html                 # Aplicación modular (Cliente + Admin)
├── styles.css                 # Tokens visuales en :root (modo claro y oscuro)
├── crowffers-standalone.html  # Empaquetado en 1 solo archivo 100% offline
├── data/
│   └── cupones.json           # Catálogo semilla / respaldo en formato v1.1
├── js/
│   ├── seed-data.js           # Semilla embebida compatible con file://
│   ├── codes.js               # Generadores SVG offline: QR Code + Code 128B
│   ├── store.js               # Estado, reglas de vigencia, filtros, CRUD, JSON
│   └── app.js                 # Controlador DOM (Cliente, Modal, Admin)
├── scripts/
│   └── build-standalone.mjs   # Generador de crowffers-standalone.html
└── tests/
    └── run-tests.mjs          # Pruebas automatizadas en Node.js
```

## 2. Reglas de Estado Derivado

Calculadas en `js/store.js` (`getCouponStatus`):

1. `inactivo`: `active === false`.
2. `vencido`: fecha `expiresAt` (`AAAA-MM-DD`) anterior a la fecha actual.
3. `agotado`: `maxRedemptions > 0` y `redemptionCount >= maxRedemptions`.
4. `por_vencer`: activo, con cupos y entre `0` y `expiringSoonDays` (`7`) días restantes.
5. `activo`: vigente, habilitado y con más de 7 días restantes.

## 3. Generación de Códigos Offline (`js/codes.js`)

- **QR Code**: Implementación en JavaScript puro según ISO/IEC 18004 (Modo Byte UTF-8, corrección de errores nivel M, Reed-Solomon sobre GF(256), versiones 1–8 automáticas, evaluación de las 8 máscaras y zona silenciosa de 4 módulos).
- **Code 128 (Set B)**: Implementación según ISO/IEC 15417 con tabla completa de 107 símbolos, checksum módulo 103 y zona silenciosa de 10 módulos.

## 4. Persistencia y Respaldo

- `localStorage`:
  - `crowffers_catalog_v1`: catálogo completo en esquema `1.1`.
  - `crowffers_favorites_v1`: IDs de cupones guardados por el estudiante.
  - `crowffers_theme_v1`: preferencia de tema (`light` / `dark`).
- `cupones.json`: exportable e importable desde la vista **Administrar** con validación de esquema y detección de códigos duplicados.

## 5. Re-tematización rápida

Todas las variables de color, tipografía, radios y sombras viven al inicio de `styles.css` bajo `:root` y `[data-theme="dark"]`.
