/**
 * Time formatting and conversion utilities for 12-hour format across Zakirly Academy OS
 */

export type TimePeriod = 'AM' | 'PM';

/**
 * Format any time string (HH:mm 24-hour, Excel time, or existing 12-hour)
 * into a clean, uniform Arabic 12-hour format e.g. "05:00 م" or "09:30 ص".
 */
export function formatTime12H(timeStr?: string | null): string {
  if (!timeStr) return '';
  const str = String(timeStr).trim();
  if (!str) return '';

  // Check if it already has Arabic AM/PM markers
  const hasArPM = str.includes('م') || str.includes('مساء');
  const hasArAM = str.includes('ص') || str.includes('صباح');

  // Check if it has English AM/PM
  const hasEnPM = /pm/i.test(str);
  const hasEnAM = /am/i.test(str);

  // Extract hours and minutes
  const match = str.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) {
    // If just a single number like "5" or "17"
    const singleNumMatch = str.match(/^(\d{1,2})$/);
    if (singleNumMatch) {
      const h = parseInt(singleNumMatch[1], 10);
      if (h >= 12) {
        const h12 = h === 12 ? 12 : h - 12;
        return `${String(h12).padStart(2, '0')}:00 م`;
      } else {
        const h12 = h === 0 ? 12 : h;
        return `${String(h12).padStart(2, '0')}:00 ص`;
      }
    }
    return str;
  }

  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);

  if (hasArPM || hasEnPM) {
    // It's PM
    const h12 = h > 12 ? (h % 12 === 0 ? 12 : h % 12) : (h === 0 ? 12 : h);
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} م`;
  }

  if (hasArAM || hasEnAM) {
    // It's AM
    const h12 = h > 12 ? (h % 12 === 0 ? 12 : h % 12) : (h === 0 ? 12 : h);
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ص`;
  }

  // It's a standard 24-hour time string like "17:00" or "09:30"
  if (h >= 12) {
    const h12 = h === 12 ? 12 : h - 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} م`;
  } else {
    const h12 = h === 0 ? 12 : h;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ص`;
  }
}

/**
 * Format a time range into 12-hour format e.g. "05:00 م - 06:00 م"
 */
export function formatTimeRange12H(start?: string | null, end?: string | null): string {
  const fStart = formatTime12H(start);
  const fEnd = formatTime12H(end);
  if (!fStart && !fEnd) return '';
  if (!fEnd) return fStart;
  if (!fStart) return fEnd;
  return `${fStart} - ${fEnd}`;
}

/**
 * Detailed Arabic description for a time, e.g. "05:00 م (مساءً)"
 */
export function formatTime12HWithDesc(timeStr?: string | null): string {
  const formatted = formatTime12H(timeStr);
  if (!formatted) return '';
  if (formatted.endsWith('م')) {
    return `${formatted} (مساءً)`;
  }
  if (formatted.endsWith('ص')) {
    return `${formatted} (صباحاً)`;
  }
  return formatted;
}

/**
 * Convert any time string (12-hour or 24-hour) to standard 24-hour HH:mm
 * for database storage and calculations.
 */
export function normalizeTo24H(timeStr?: string | null): string {
  if (!timeStr) return '17:00';
  const str = String(timeStr).trim();
  if (!str) return '17:00';

  const match = str.match(/(\d{1,2})[:.](\d{2})/);
  if (!match) return '17:00';

  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);

  const isPM = /pm|م|مساء/i.test(str);
  const isAM = /am|ص|صباح/i.test(str);

  if (isPM) {
    if (h < 12) h += 12;
  } else if (isAM) {
    if (h === 12) h = 0;
  }

  // Ensure bounds
  h = Math.max(0, Math.min(23, h));
  const safeM = Math.max(0, Math.min(59, m));

  return `${String(h).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`;
}

/**
 * Split a time string into 12-hour components (hour 1-12, minute 0-59, period AM/PM)
 */
export function split12H(timeStr?: string | null): { hour12: number; minute: number; period: TimePeriod } {
  const time24 = normalizeTo24H(timeStr);
  const [h24, m] = time24.split(':').map(Number);

  if (h24 >= 12) {
    return {
      hour12: h24 === 12 ? 12 : h24 - 12,
      minute: m || 0,
      period: 'PM',
    };
  } else {
    return {
      hour12: h24 === 0 ? 12 : h24,
      minute: m || 0,
      period: 'AM',
    };
  }
}

/**
 * Combine 12-hour components back into standard 24-hour HH:mm string
 */
export function combine12HTo24H(hour12: number, minute: number, period: TimePeriod): string {
  let h = Number(hour12) || 12;
  const m = Number(minute) || 0;

  if (period === 'PM') {
    if (h < 12) h += 12;
  } else {
    if (h === 12) h = 0;
  }

  h = Math.max(0, Math.min(23, h));
  const safeM = Math.max(0, Math.min(59, m));

  return `${String(h).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`;
}

/**
 * Calculate end time given start time and duration in minutes
 */
export function calculateEndTime(
  startTimeStr: string,
  durationMinutes: number
): { endTime24: string; endTime12H: string } {
  const normStart = normalizeTo24H(startTimeStr);
  const [h, m] = normStart.split(':').map(Number);
  const dur = Number(durationMinutes) || 60;

  const totalM = m + dur;
  const endH = (h + Math.floor(totalM / 60)) % 24;
  const endM = totalM % 60;

  const endTime24 = `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
  const endTime12H = formatTime12H(endTime24);

  return { endTime24, endTime12H };
}

/**
 * Common preset lesson times for quick 1-click selection
 */
export const PRESET_LESSON_TIMES = [
  { time24: '14:00', label12: '02:00 م', periodName: 'ظهراً' },
  { time24: '15:00', label12: '03:00 م', periodName: 'عصراً' },
  { time24: '16:00', label12: '04:00 م', periodName: 'عصراً' },
  { time24: '17:00', label12: '05:00 م', periodName: 'مساءً' },
  { time24: '18:00', label12: '06:00 م', periodName: 'مساءً' },
  { time24: '19:00', label12: '07:00 م', periodName: 'مساءً' },
  { time24: '20:00', label12: '08:00 م', periodName: 'مساءً' },
  { time24: '21:00', label12: '09:00 م', periodName: 'ليلاً' },
];

export interface CountryTimezoneOption {
  code: string;
  nameAr: string;
  timeZone: string;
  fallbackOffsetFromEgypt: number; // hours relative to Egypt if Intl fails
}

export const STUDENT_COUNTRIES: CountryTimezoneOption[] = [
  { code: 'EG', nameAr: 'مصر', timeZone: 'Africa/Cairo', fallbackOffsetFromEgypt: 0 },
  { code: 'SA', nameAr: 'السعودية', timeZone: 'Asia/Riyadh', fallbackOffsetFromEgypt: 1 },
  { code: 'AE', nameAr: 'الإمارات', timeZone: 'Asia/Dubai', fallbackOffsetFromEgypt: 2 },
  { code: 'KW', nameAr: 'الكويت', timeZone: 'Asia/Kuwait', fallbackOffsetFromEgypt: 1 },
  { code: 'QA', nameAr: 'قطر', timeZone: 'Asia/Qatar', fallbackOffsetFromEgypt: 1 },
  { code: 'BH', nameAr: 'البحرين', timeZone: 'Asia/Bahrain', fallbackOffsetFromEgypt: 1 },
  { code: 'OM', nameAr: 'سلطنة عمان', timeZone: 'Asia/Muscat', fallbackOffsetFromEgypt: 2 },
  { code: 'JO', nameAr: 'الأردن', timeZone: 'Asia/Amman', fallbackOffsetFromEgypt: 1 },
  { code: 'PS', nameAr: 'فلسطين', timeZone: 'Asia/Gaza', fallbackOffsetFromEgypt: 0 },
  { code: 'LB', nameAr: 'لبنان', timeZone: 'Asia/Beirut', fallbackOffsetFromEgypt: 0 },
  { code: 'IQ', nameAr: 'العراق', timeZone: 'Asia/Baghdad', fallbackOffsetFromEgypt: 1 },
  { code: 'SY', nameAr: 'سوريا', timeZone: 'Asia/Damascus', fallbackOffsetFromEgypt: 1 },
  { code: 'YE', nameAr: 'اليمن', timeZone: 'Asia/Aden', fallbackOffsetFromEgypt: 1 },
  { code: 'LY', nameAr: 'ليبيا', timeZone: 'Africa/Tripoli', fallbackOffsetFromEgypt: 0 },
  { code: 'SD', nameAr: 'السودان', timeZone: 'Africa/Khartoum', fallbackOffsetFromEgypt: 0 },
  { code: 'TN', nameAr: 'تونس', timeZone: 'Africa/Tunis', fallbackOffsetFromEgypt: -1 },
  { code: 'DZ', nameAr: 'الجزائر', timeZone: 'Africa/Algiers', fallbackOffsetFromEgypt: -1 },
  { code: 'MA', nameAr: 'المغرب', timeZone: 'Africa/Casablanca', fallbackOffsetFromEgypt: -1 },
  { code: 'TR', nameAr: 'تركيا', timeZone: 'Europe/Istanbul', fallbackOffsetFromEgypt: 1 },
  { code: 'GB', nameAr: 'المملكة المتحدة', timeZone: 'Europe/London', fallbackOffsetFromEgypt: -2 },
  { code: 'DE', nameAr: 'ألمانيا', timeZone: 'Europe/Berlin', fallbackOffsetFromEgypt: -1 },
  { code: 'FR', nameAr: 'فرنسا', timeZone: 'Europe/Paris', fallbackOffsetFromEgypt: -1 },
  { code: 'NL', nameAr: 'هولندا', timeZone: 'Europe/Amsterdam', fallbackOffsetFromEgypt: -1 },
  { code: 'IT', nameAr: 'إيطاليا', timeZone: 'Europe/Rome', fallbackOffsetFromEgypt: -1 },
  { code: 'US_E', nameAr: 'أمريكا (شرق)', timeZone: 'America/New_York', fallbackOffsetFromEgypt: -7 },
  { code: 'US_C', nameAr: 'أمريكا (وسط)', timeZone: 'America/Chicago', fallbackOffsetFromEgypt: -8 },
  { code: 'US_W', nameAr: 'أمريكا (غرب)', timeZone: 'America/Los_Angeles', fallbackOffsetFromEgypt: -10 },
  { code: 'CA', nameAr: 'كندا (تورونتو)', timeZone: 'America/Toronto', fallbackOffsetFromEgypt: -7 },
  { code: 'AU', nameAr: 'أستراليا (سيدني)', timeZone: 'Australia/Sydney', fallbackOffsetFromEgypt: 8 },
];

export function findStudentCountry(countryCodeOrName?: string): CountryTimezoneOption {
  if (!countryCodeOrName) return STUDENT_COUNTRIES[0];
  const clean = String(countryCodeOrName).trim().toLowerCase();
  const found = STUDENT_COUNTRIES.find(
    (c) =>
      c.code.toLowerCase() === clean ||
      c.nameAr.toLowerCase() === clean ||
      c.nameAr.includes(countryCodeOrName.trim())
  );
  return found || STUDENT_COUNTRIES[0];
}

function getTimeZoneOffsetMinutes(timeZone: string, date: Date = new Date()): number | null {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = get('hour');
    if (hour === 24) hour = 0;
    const minute = get('minute');
    const second = get('second');
    const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    return Math.round((asUtc - date.getTime()) / 60000);
  } catch {
    return null;
  }
}

/**
 * Returns the live offset in hours between a student's country and Egypt (Africa/Cairo).
 */
export function getCountryOffsetFromEgyptHours(countryCodeOrName?: string): number {
  const country = findStudentCountry(countryCodeOrName);
  if (country.code === 'EG') return 0;
  const now = new Date();
  const cairoMins = getTimeZoneOffsetMinutes('Africa/Cairo', now);
  const targetMins = getTimeZoneOffsetMinutes(country.timeZone, now);
  if (cairoMins !== null && targetMins !== null) {
    return Math.round(((targetMins - cairoMins) / 60) * 2) / 2;
  }
  return country.fallbackOffsetFromEgypt;
}

/**
 * Converts a 24H Egypt time (HH:mm) to the student's country local time.
 */
export function convertEgyptTimeToCountry(
  egyptTimeStr?: string | null,
  countryCodeOrName?: string
): {
  time24: string;
  time12: string;
  dayShift: -1 | 0 | 1;
  offsetHours: number;
  countryCode: string;
  countryNameAr: string;
} {
  const country = findStudentCountry(countryCodeOrName);
  const norm = normalizeTo24H(egyptTimeStr || '17:00');
  const [h, m] = norm.split(':').map(Number);
  const offsetHours = getCountryOffsetFromEgyptHours(country.code);
  const totalMinutes = h * 60 + m + Math.round(offsetHours * 60);

  let dayShift: -1 | 0 | 1 = 0;
  let wrapped = totalMinutes;
  if (wrapped < 0) {
    wrapped += 1440;
    dayShift = -1;
  } else if (wrapped >= 1440) {
    wrapped -= 1440;
    dayShift = 1;
  }

  const outH = Math.floor(wrapped / 60) % 24;
  const outM = wrapped % 60;
  const time24 = `${String(outH).padStart(2, '0')}:${String(outM).padStart(2, '0')}`;
  return {
    time24,
    time12: formatTime12H(time24),
    dayShift,
    offsetHours,
    countryCode: country.code,
    countryNameAr: country.nameAr,
  };
}

/**
 * Returns today's YYYY-MM-DD date string strictly in Egypt time (Africa/Cairo).
 */
export function getEgyptDateString(date: Date = new Date()): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const formatted = formatter.format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {}
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Returns current Egypt time in 24-hour HH:mm format and day of week (0=Sun..6=Sat).
 */
export function getEgyptNowInfo(date: Date = new Date()): {
  dateStr: string;
  time24: string;
  minutesSinceMidnight: number;
  dayNum: number;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    let h = Number(get('hour')) || 0;
    if (h === 24) h = 0;
    const m = Number(get('minute')) || 0;
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
    return {
      dateStr,
      time24: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      minutesSinceMidnight: h * 60 + m,
      dayNum: weekdayMap[get('weekday')] ?? date.getDay(),
    };
  } catch {
    const h = date.getHours();
    const m = date.getMinutes();
    return {
      dateStr: getEgyptDateString(date),
      time24: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
      minutesSinceMidnight: h * 60 + m,
      dayNum: date.getDay(),
    };
  }
}

