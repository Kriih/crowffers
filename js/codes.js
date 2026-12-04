/**
 * Crowffers — Generador 100% Offline de QR Code (ISO/IEC 18004) y Code 128 (ISO/IEC 15417) en SVG
 * Sin dependencias externas ni acceso a red.
 */
(function (root, factory) {
  const exportsObj = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = exportsObj;
  }
  root.CrowffersCodes = exportsObj;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* =========================================================================
   * 1. CODE 128 (Set B) — ISO/IEC 15417
   * ========================================================================= */
  const CODE128_PATTERNS = [
    '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
    '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
    '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
    '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
    '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
    '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
    '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
    '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
    '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
    '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
    '114131','311141','411131','211412','211214','211232','2331112'
  ];

  function sanitizeCode128Text(raw) {
    const clean = String(raw == null ? '' : raw)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '')
      .trim();
    return clean || 'CROWFFERS';
  }

  function encodeCode128B(rawText) {
    const text = sanitizeCode128Text(rawText);
    const START_B = 104;
    const STOP = 106;
    const codes = [START_B];
    let checksum = START_B;

    for (let i = 0; i < text.length; i++) {
      const value = text.charCodeAt(i) - 32;
      codes.push(value);
      checksum += value * (i + 1);
    }

    const checkValue = checksum % 103;
    codes.push(checkValue);
    codes.push(STOP);

    const widths = codes.map((c) => CODE128_PATTERNS[c]).join('');
    let totalModules = 0;
    for (let i = 0; i < widths.length; i++) {
      totalModules += Number(widths[i]);
    }

    return {
      text,
      codes,
      checksum: checkValue,
      widths,
      totalModules
    };
  }

  function generateCode128SVG(rawText, options) {
    const opts = options || {};
    const barHeight = opts.barHeight || 64;
    const moduleWidth = opts.moduleWidth || 2;
    const quietModules = opts.quietModules != null ? opts.quietModules : 10;
    const showText = opts.showText !== false;
    const encoded = encodeCode128B(rawText);

    const totalModules = encoded.totalModules + quietModules * 2;
    const width = totalModules * moduleWidth;
    const topPad = 10;
    const textArea = showText ? 24 : 10;
    const height = topPad + barHeight + textArea;

    let x = quietModules * moduleWidth;
    let pathParts = [];

    for (let i = 0; i < encoded.widths.length; i++) {
      const w = Number(encoded.widths[i]) * moduleWidth;
      if (i % 2 === 0) {
        pathParts.push(`M${x},${topPad}h${w}v${barHeight}h-${w}z`);
      }
      x += w;
    }

    const labelEl = showText
      ? `<text x="${width / 2}" y="${topPad + barHeight + 17}" text-anchor="middle" fill="#111827" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="13" font-weight="700" letter-spacing="1.5">${escapeXml(encoded.text)}</text>`
      : '';

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Código de barras Code 128: ${escapeXml(encoded.text)}" shape-rendering="crispEdges">`,
      `<rect width="${width}" height="${height}" fill="#ffffff" rx="6"/>`,
      `<path d="${pathParts.join('')}" fill="#111827"/>`,
      labelEl,
      `</svg>`
    ].join('');
  }

  /* =========================================================================
   * 2. QR CODE (ISO/IEC 18004, Byte Mode, ECC Level M, Versions 1..8)
   * ========================================================================= */
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGaloisField() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const rem = new Uint8Array(ecCount);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecCount - 1; j++) {
        rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      rem[ecCount - 1] = gfMul(gen[ecCount], factor);
    }
    return rem;
  }

  // ECC Level M table (ISO/IEC 18004 Table 9), Versions 1..8
  const QR_VERSIONS_M = [
    null,
    { version: 1, size: 21, totalData: 16, ecPerBlock: 10, groups: [[1, 16]], align: [] },
    { version: 2, size: 25, totalData: 28, ecPerBlock: 16, groups: [[1, 28]], align: [6, 18] },
    { version: 3, size: 29, totalData: 44, ecPerBlock: 26, groups: [[1, 44]], align: [6, 22] },
    { version: 4, size: 33, totalData: 64, ecPerBlock: 18, groups: [[2, 32]], align: [6, 26] },
    { version: 5, size: 37, totalData: 86, ecPerBlock: 24, groups: [[2, 43]], align: [6, 30] },
    { version: 6, size: 41, totalData: 108, ecPerBlock: 16, groups: [[4, 27]], align: [6, 34] },
    { version: 7, size: 45, totalData: 124, ecPerBlock: 18, groups: [[4, 31]], align: [6, 22, 38] },
    { version: 8, size: 49, totalData: 154, ecPerBlock: 22, groups: [[2, 38], [2, 39]], align: [6, 24, 42] }
  ];

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const encoded = unescape(encodeURIComponent(str));
    const bytes = [];
    for (let i = 0; i < encoded.length; i++) {
      bytes.push(encoded.charCodeAt(i));
    }
    return bytes;
  }

  function selectQrVersion(byteLen) {
    // Byte mode header for V1..V9: 4 bits mode + 8 bits count = 12 bits (+4 terminator = 2 bytes overhead)
    for (let v = 1; v < QR_VERSIONS_M.length; v++) {
      const capacityBytes = QR_VERSIONS_M[v].totalData - 2;
      if (byteLen <= capacityBytes) return QR_VERSIONS_M[v];
    }
    return QR_VERSIONS_M[QR_VERSIONS_M.length - 1];
  }

  function buildQrCodewords(bytes, spec) {
    const maxPayload = spec.totalData - 2;
    const payload = bytes.length > maxPayload ? bytes.slice(0, maxPayload) : bytes;

    const bits = [];
    function pushBits(val, count) {
      for (let i = count - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    }

    // Mode: Byte (0100), Length: 8 bits (for V1..V9)
    pushBits(0b0100, 4);
    pushBits(payload.length, 8);
    for (let i = 0; i < payload.length; i++) {
      pushBits(payload[i], 8);
    }

    const totalBits = spec.totalData * 8;
    const terminatorLen = Math.min(4, totalBits - bits.length);
    pushBits(0, terminatorLen);

    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataCodewords.push(b);
    }

    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataCodewords.length < spec.totalData) {
      dataCodewords.push(padBytes[padIdx % 2]);
      padIdx++;
    }

    // Split into RS blocks & interleave
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    let maxDataLen = 0;
    for (const [blockCount, dataPerBlock] of spec.groups) {
      for (let b = 0; b < blockCount; b++) {
        const block = dataCodewords.slice(offset, offset + dataPerBlock);
        offset += dataPerBlock;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, spec.ecPerBlock));
        if (dataPerBlock > maxDataLen) maxDataLen = dataPerBlock;
      }
    }

    const result = [];
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) result.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < spec.ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        result.push(ecBlocks[b][i]);
      }
    }

    return result;
  }

  function computeFormatBits(mask) {
    // ECC Level M = 00
    const data = (0b00 << 3) | (mask & 0b111);
    let rem = data << 10;
    const poly = 0x537;
    for (let i = 14; i >= 10; i--) {
      if ((rem >>> i) & 1) {
        rem ^= poly << (i - 10);
      }
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function computeVersionBits(version) {
    let rem = version << 12;
    const poly = 0x1f25;
    for (let i = 17; i >= 12; i--) {
      if ((rem >>> i) & 1) {
        rem ^= poly << (i - 12);
      }
    }
    return (version << 12) | rem;
  }

  function applyMaskPredicate(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function evaluatePenalty(grid, size) {
    let penalty = 0;

    // N1: adjacent same-color modules in rows & cols
    for (let r = 0; r < size; r++) {
      let runColor = grid[r][0];
      let runLen = 1;
      for (let c = 1; c < size; c++) {
        if (grid[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c++) {
      let runColor = grid[0][c];
      let runLen = 1;
      for (let r = 1; r < size; r++) {
        if (grid[r][c] === runColor) {
          runLen++;
        } else {
          if (runLen >= 5) penalty += 3 + (runLen - 5);
          runColor = grid[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) penalty += 3 + (runLen - 5);
    }

    // N2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
          penalty += 3;
        }
      }
    }

    // N3: finder-like pattern 10111010000 or 00001011101
    function matchFinderLike(arr) {
      let hits = 0;
      for (let i = 0; i <= arr.length - 11; i++) {
        const p1 =
          arr[i] === 1 && arr[i + 1] === 0 && arr[i + 2] === 1 && arr[i + 3] === 1 &&
          arr[i + 4] === 1 && arr[i + 5] === 0 && arr[i + 6] === 1 &&
          arr[i + 7] === 0 && arr[i + 8] === 0 && arr[i + 9] === 0 && arr[i + 10] === 0;
        const p2 =
          arr[i] === 0 && arr[i + 1] === 0 && arr[i + 2] === 0 && arr[i + 3] === 0 &&
          arr[i + 4] === 1 && arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 1 &&
          arr[i + 8] === 1 && arr[i + 9] === 0 && arr[i + 10] === 1;
        if (p1 || p2) hits++;
      }
      return hits * 40;
    }
    for (let r = 0; r < size; r++) penalty += matchFinderLike(grid[r]);
    const colBuf = new Uint8Array(size);
    for (let c = 0; c < size; c++) {
      for (let r = 0; r < size; r++) colBuf[r] = grid[r][c];
      penalty += matchFinderLike(colBuf);
    }

    // N4: dark ratio balance
    let dark = 0;
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] === 1) dark++;
      }
    }
    const pct = (dark * 100) / (size * size);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    penalty += k * 10;

    return penalty;
  }

  function encodeQRMatrix(rawText) {
    const text = String(rawText == null ? '' : rawText).trim() || 'CROWFFERS';
    const bytes = toUtf8Bytes(text);
    const spec = selectQrVersion(bytes.length);
    const size = spec.size;
    const codewords = buildQrCodewords(bytes, spec);

    const isFunction = Array.from({ length: size }, () => new Uint8Array(size));
    const base = Array.from({ length: size }, () => new Uint8Array(size));

    function setFunctionModule(r, c, dark) {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      base[r][c] = dark ? 1 : 0;
      isFunction[r][c] = 1;
    }

    // Finder patterns + 1-module white separators
    function drawFinder(top, left) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = top + dr;
          const c = left + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
          const inInner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
          setFunctionModule(r, c, inOuter && (onBorder || inInner));
        }
      }
    }
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns (V2+)
    const centers = spec.align;
    for (let i = 0; i < centers.length; i++) {
      for (let j = 0; j < centers.length; j++) {
        const rCenter = centers[i];
        const cCenter = centers[j];
        // Skip overlaps with finder patterns
        if (
          (rCenter <= 8 && cCenter <= 8) ||
          (rCenter <= 8 && cCenter >= size - 9) ||
          (rCenter >= size - 9 && cCenter <= 8)
        ) {
          continue;
        }
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunctionModule(rCenter + dr, cCenter + dc, dist !== 1);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!isFunction[6][i]) setFunctionModule(6, i, i % 2 === 0);
      if (!isFunction[i][6]) setFunctionModule(i, 6, i % 2 === 0);
    }

    // Reserve format information cells + fixed dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        isFunction[8][i] = 1;
        isFunction[i][8] = 1;
      }
    }
    for (let i = size - 8; i < size; i++) {
      isFunction[8][i] = 1;
      isFunction[i][8] = 1;
    }
    setFunctionModule(size - 8, 8, true);

    // Version info for V7+
    if (spec.version >= 7) {
      const vBits = computeVersionBits(spec.version);
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(b, a, bit);
        setFunctionModule(a, b, bit);
      }
    }

    // Place data bits in 2-column zigzag
    const dataBits = [];
    for (let i = 0; i < codewords.length; i++) {
      for (let bit = 7; bit >= 0; bit--) {
        dataBits.push((codewords[i] >>> bit) & 1);
      }
    }

    let bitIdx = 0;
    let upward = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // skip vertical timing column
      for (let step = 0; step < size; step++) {
        const r = upward ? size - 1 - step : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = right - dx;
          if (!isFunction[r][c]) {
            base[r][c] = bitIdx < dataBits.length ? dataBits[bitIdx] : 0;
            bitIdx++;
          }
        }
      }
      upward = !upward;
    }

    function applyFormat(grid, mask) {
      const fmt = computeFormatBits(mask);
      // Copy 1: around top-left finder
      const topLeftCoords = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
      ];
      for (let i = 0; i < 15; i++) {
        const bit = (fmt >>> (14 - i)) & 1;
        const [r, c] = topLeftCoords[i];
        grid[r][c] = bit;
      }
      // Copy 2: bottom-left vertical (bits 14..8) & top-right horizontal (bits 7..0)
      for (let i = 0; i < 7; i++) {
        grid[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;
      }
      for (let i = 0; i < 8; i++) {
        grid[8][size - 8 + i] = (fmt >>> (7 - i)) & 1;
      }
    }

    // Try all 8 masks and pick the lowest penalty
    let bestMask = 0;
    let bestPenalty = Infinity;
    let bestGrid = null;

    for (let mask = 0; mask < 8; mask++) {
      const candidate = Array.from({ length: size }, (_, r) => {
        const row = new Uint8Array(size);
        for (let c = 0; c < size; c++) {
          const v = base[r][c];
          row[c] = !isFunction[r][c] && applyMaskPredicate(mask, r, c) ? v ^ 1 : v;
        }
        return row;
      });
      applyFormat(candidate, mask);
      const score = evaluatePenalty(candidate, size);
      if (score < bestPenalty) {
        bestPenalty = score;
        bestMask = mask;
        bestGrid = candidate;
      }
    }

    return {
      text,
      version: spec.version,
      size,
      mask: bestMask,
      matrix: bestGrid
    };
  }

  function generateQRCodeSVG(rawText, options) {
    const opts = options || {};
    const quietZone = opts.quietZone != null ? opts.quietZone : 4;
    const pixelSize = opts.size || 200;
    const qr = encodeQRMatrix(rawText);
    const totalModules = qr.size + quietZone * 2;

    const pathParts = [];
    for (let r = 0; r < qr.size; r++) {
      const row = qr.matrix[r];
      let c = 0;
      while (c < qr.size) {
        if (row[c] === 1) {
          let run = 1;
          while (c + run < qr.size && row[c + run] === 1) run++;
          pathParts.push(`M${c + quietZone},${r + quietZone}h${run}v1h-${run}z`);
          c += run;
        } else {
          c++;
        }
      }
    }

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="Código QR: ${escapeXml(qr.text)}" shape-rendering="crispEdges">`,
      `<rect width="${totalModules}" height="${totalModules}" fill="#ffffff"/>`,
      `<path d="${pathParts.join('')}" fill="#111827"/>`,
      `</svg>`
    ].join('');
  }

  return {
    sanitizeCode128Text,
    encodeCode128B,
    generateCode128SVG,
    encodeQRMatrix,
    generateQRCodeSVG
  };
});
