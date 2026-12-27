/**
 * Pure browser + Node + edge-runtime utilities for SendrKit Email & SMS composers.
 * Contains zero Node built-ins or external dependencies so UI bundlers stay lightweight.
 */

const GSM7_BASIC = new Set([
  '@', '£', '$', '¥', 'è', 'é', 'ù', 'ì', 'ò', 'Ç', '\n', 'Ø', 'ø', '\r', 'Å', 'å',
  'Δ', '_', 'Φ', 'Γ', 'Λ', 'Ω', 'Π', 'Ψ', 'Σ', 'Θ', 'Ξ', '\x1B', 'Æ', 'æ', 'ß', 'É',
  ' ', '!', '"', '#', '¤', '%', '&', '\'', '(', ')', '*', '+', ',', '-', '.', '/',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ':', ';', '<', '=', '>', '?',
  '¡', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O',
  'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', 'Ä', 'Ö', 'Ñ', 'Ü', '§',
  '¿', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o',
  'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z', 'ä', 'ö', 'ñ', 'ü', 'à',
]);

const GSM7_EXTENDED = new Set(['\f', '^', '{', '}', '\\', '[', '~', ']', '|', '€']);

export interface SmartQuoteSanitizeResult {
  sanitized: string;
  replacedCount: number;
}

export interface SmsSegmentSummary {
  encoding: 'GSM-7' | 'UCS-2';
  charCount: number;
  unitCount: number;
  segments: number;
  remainingInSegment: number;
  nonGsmChars: string[];
}

/**
 * Normalizes smart punctuation (curly quotes, em/en dashes, ellipsis, NBSP, zero-width chars)
 * into clean GSM-7 characters so SMS messages do not unexpectedly fall back to 70-char UCS-2 segments.
 */
export function sanitizeSmartQuotes(input: string): SmartQuoteSanitizeResult {
  const text = String(input ?? '');
  let replacedCount = 0;
  const sanitized = text.replace(
    /[\u2018\u2019\u201A\u201B\u201C\u201D\u201E\u201F\u2013\u2014\u2026\u00A0\u200B\u200C\u200D\uFEFF]/g,
    (ch) => {
      replacedCount += 1;
      if (ch === '\u2018' || ch === '\u2019' || ch === '\u201A' || ch === '\u201B') return "'";
      if (ch === '\u201C' || ch === '\u201D' || ch === '\u201E' || ch === '\u201F') return '"';
      if (ch === '\u2013' || ch === '\u2014') return '-';
      if (ch === '\u2026') return '...';
      if (ch === '\u00A0') return ' ';
      return '';
    },
  );
  return { sanitized, replacedCount };
}

/**
 * Calculates GSM-7 (160/153 septets) vs UCS-2 (70/67 UTF-16 code units) SMS segmentation.
 */
export function calculateSmsSegments(input: string): SmsSegmentSummary {
  const text = String(input ?? '');
  const charCount = Array.from(text).length;
  let gsmSeptets = 0;
  const nonGsmSet = new Set<string>();

  for (const ch of Array.from(text)) {
    if (GSM7_BASIC.has(ch)) {
      gsmSeptets += 1;
    } else if (GSM7_EXTENDED.has(ch)) {
      gsmSeptets += 2;
    } else {
      nonGsmSet.add(ch);
    }
  }

  if (nonGsmSet.size === 0) {
    if (gsmSeptets === 0) {
      return {
        encoding: 'GSM-7',
        charCount: 0,
        unitCount: 0,
        segments: 0,
        remainingInSegment: 160,
        nonGsmChars: [],
      };
    }
    const singleLimit = 160;
    const concatLimit = 153;
    if (gsmSeptets <= singleLimit) {
      return {
        encoding: 'GSM-7',
        charCount,
        unitCount: gsmSeptets,
        segments: 1,
        remainingInSegment: singleLimit - gsmSeptets,
        nonGsmChars: [],
      };
    }
    const segments = Math.ceil(gsmSeptets / concatLimit);
    return {
      encoding: 'GSM-7',
      charCount,
      unitCount: gsmSeptets,
      segments,
      remainingInSegment: segments * concatLimit - gsmSeptets,
      nonGsmChars: [],
    };
  }

  const ucs2Units = text.length;
  const singleLimit = 70;
  const concatLimit = 67;
  if (ucs2Units <= singleLimit) {
    return {
      encoding: 'UCS-2',
      charCount,
      unitCount: ucs2Units,
      segments: 1,
      remainingInSegment: singleLimit - ucs2Units,
      nonGsmChars: [...nonGsmSet],
    };
  }
  const segments = Math.ceil(ucs2Units / concatLimit);
  return {
    encoding: 'UCS-2',
    charCount,
    unitCount: ucs2Units,
    segments,
    remainingInSegment: segments * concatLimit - ucs2Units,
    nonGsmChars: [...nonGsmSet],
  };
}

/**
 * Validates standard email address syntax cleanly without trailing/consecutive dot bugs.
 */
export function isValidEmailAddress(value: string): boolean {
  const email = String(value ?? '').trim();
  if (!email || email.length > 254) return false;
  return /^(?!.*\.\.)[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email);
}

/**
 * Checks whether an E.164 phone number is a US/NANP Toll-Free number.
 */
export function isUsTollFreeNumber(value: string): boolean {
  return /^\+18(?:00|33|44|55|66|77|88)\d{7}$/.test(String(value ?? '').trim());
}

/**
 * Checks whether an E.164 phone number is a US/NANP local 10-digit number (excluding toll-free).
 */
export function isUsLocalNumber(value: string): boolean {
  const phone = String(value ?? '').trim();
  return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(phone) && !isUsTollFreeNumber(phone);
}

/**
 * Checks whether an E.164 phone number is a valid US/NANP local or toll-free number.
 */
export function isUsE164Number(value: string): boolean {
  return isUsLocalNumber(value) || isUsTollFreeNumber(value);
}
