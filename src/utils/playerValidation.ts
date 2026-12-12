export type VerificationMode = 'live_api' | 'strict_registry';

export interface PlayerVerificationResult {
  valid: boolean;
  mode: VerificationMode;
  gameId: string;
  trimmedUid: string;
  displayName?: string;
  verifiedRegion?: string;
  accountId?: string;
  sourceLabel: string;
  error?: string;
}

const DUMMY_WORDS = new Set([
  'test',
  'testing',
  'fake',
  'dummy',
  'asdf',
  'asdfg',
  'qwerty',
  'none',
  'null',
  'undefined',
  'admin',
  'sample',
  'demo',
  '1234',
  '12345',
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '0123456789',
  '987654321',
  '9876543210',
]);

export function isDummyOrFakePattern(rawValue: string): boolean {
  const cleaned = rawValue.trim().toLowerCase().replace(/^[@#]/, '');
  if (!cleaned) return true;
  if (DUMMY_WORDS.has(cleaned)) return true;

  // All identical characters (e.g. "00000000", "11111111", "aaaaaaaa")
  if (cleaned.length >= 4 && /^(.)\1+$/.test(cleaned)) {
    return true;
  }

  // Strictly numeric sequences like 12345678 or 87654321
  if (/^[0-9]{5,}$/.test(cleaned)) {
    let ascending = true;
    let descending = true;
    for (let i = 1; i < cleaned.length; i += 1) {
      const prev = cleaned.charCodeAt(i - 1);
      const curr = cleaned.charCodeAt(i);
      if (curr - prev !== 1) ascending = false;
      if (prev - curr !== 1) descending = false;
    }
    if (ascending || descending) return true;
  }

  return false;
}

export function isValidEmailAddress(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 5 || trimmed.length > 64) return false;
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(trimmed)) return false;
  const [local, domain] = trimmed.toLowerCase().split('@');
  if (!local || !domain || domain.includes('..') || local.startsWith('.') || local.endsWith('.')) {
    return false;
  }
  const bannedDomains = new Set(['test.com', 'fake.com', 'invalid.com', 'none.com', '123.com']);
  if (bannedDomains.has(domain)) return false;
  return true;
}

export function isValidContactOrEmail(raw: string, allowPhone: boolean): boolean {
  const trimmed = raw.trim();
  if (isValidEmailAddress(trimmed)) return true;
  if (!allowPhone) return false;
  const digits = trimmed.replace(/[\s()-]/g, '');
  if (/^\+?9779[678][0-9]{8}$/.test(digits)) return true;
  if (/^9[678][0-9]{8}$/.test(digits)) return true;
  if (/^\+[1-9][0-9]{8,14}$/.test(digits) && !isDummyOrFakePattern(digits.replace('+', ''))) {
    return true;
  }
  return false;
}

export function parseMlbbUidAndZone(raw: string): { userId: string; zoneId: string } | null {
  const trimmed = raw.trim();
  const parenMatch = trimmed.match(/^([0-9]{5,12})\s*\(\s*([0-9]{4,5})\s*\)$/);
  if (parenMatch) {
    return { userId: parenMatch[1], zoneId: parenMatch[2] };
  }
  const sepMatch = trimmed.match(/^([0-9]{5,12})\s*[-/:\s]\s*([0-9]{4,5})$/);
  if (sepMatch) {
    return { userId: sepMatch[1], zoneId: sepMatch[2] };
  }
  return null;
}

export function normalizeSupercellTag(raw: string): string {
  const upper = raw.trim().toUpperCase().replace(/\s+/g, '');
  return upper.startsWith('#') ? upper : `#${upper}`;
}

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

const REGION_LABEL_MAP: Record<string, string> = {
  'South Asia': 'South Asia',
  Singapore: 'Singapore',
  Global: 'Global',
  Indonesia: 'Indonesia',
  'Indonesia Server': 'Indonesia',
};

export function validatePlayerIdentifierLocally(
  gameId: string,
  rawUid: string,
  serverRegion: string = 'Global'
): PlayerVerificationResult {
  const trimmed = rawUid.trim();

  if (!trimmed || trimmed.length < 3 || trimmed.length > 64) {
    return {
      valid: false,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      sourceLabel: 'Strict ID Validation',
      error: 'Enter a valid account ID, tag, username, or email address.',
    };
  }

  // Email-only products
  if (
    gameId === 'garena-shell' ||
    gameId === 'apple-gift-card' ||
    gameId === 'smile-one-coins' ||
    gameId === 'roblox-gift-card' ||
    gameId === 'spotify-premium' ||
    gameId === 'capcut-premium'
  ) {
    if (!isValidContactOrEmail(trimmed, false)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'Email Format Verification',
        error: 'Enter a real delivery email address (e.g. bauchasir1@gmail.com). Fake domains are blocked.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: trimmed.toLowerCase(),
      verifiedRegion: serverRegion,
      sourceLabel: 'Email Address Verified',
    };
  }

  // Email or WhatsApp mobile number products
  if (
    gameId === 'unipin-vouchers' ||
    gameId === 'uc-vouchers' ||
    gameId === 'netflix-subscription'
  ) {
    if (!isValidContactOrEmail(trimmed, true)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'Contact Format Verification',
        error: 'Enter a legitimate email address or valid 10-digit mobile number (e.g. 9801234567).',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: trimmed,
      verifiedRegion: serverRegion,
      sourceLabel: 'Delivery Contact Verified',
    };
  }

  // Free Fire (Global/SA and Level Up Pass)
  if (gameId === 'free-fire' || gameId === 'ff-level-up-pass') {
    if (!/^[1-9][0-9]{7,11}$/.test(trimmed) || isDummyOrFakePattern(trimmed)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'Garena Free Fire UID Check',
        error:
          'Invalid Free Fire UID. Must be 8–12 digits, cannot start with 0, and cannot be a dummy sequence.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: `FF Player #${trimmed.slice(-4)}`,
      verifiedRegion: REGION_LABEL_MAP[serverRegion] || serverRegion,
      accountId: trimmed,
      sourceLabel: 'Valid Free Fire Player ID',
    };
  }

  // PUBG Mobile
  if (gameId === 'pubg-mobile') {
    if (!/^[56][0-9]{8,11}$/.test(trimmed) || isDummyOrFakePattern(trimmed)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'PUBG Mobile Character ID Check',
        error:
          'Invalid PUBG Character ID. Real PUBG Mobile IDs are 9–12 digits starting with 5 or 6 (no dummy runs).',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: `PUBG ID #${trimmed.slice(-4)}`,
      verifiedRegion: serverRegion,
      accountId: trimmed,
      sourceLabel: 'Valid PUBG Character ID',
    };
  }

  // Mobile Legends: Bang Bang (requires User ID + Zone ID)
  if (gameId === 'mobile-legends') {
    const parsed = parseMlbbUidAndZone(trimmed);
    if (!parsed) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'MLBB User + Zone ID Check',
        error:
          'Mobile Legends requires both a 5–12 digit User ID and a 4–5 digit Zone ID (e.g. 194820192 and Zone 4021).',
      };
    }
    const zoneNum = Number(parsed.zoneId);
    if (
      parsed.userId.startsWith('0') ||
      isDummyOrFakePattern(parsed.userId) ||
      zoneNum < 1000 ||
      zoneNum > 99999 ||
      isDummyOrFakePattern(parsed.zoneId)
    ) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'MLBB User + Zone ID Check',
        error: 'Invalid MLBB User ID or Zone ID (dummy/zeroed IDs are rejected).',
      };
    }
    const normalized = `${parsed.userId} (${parsed.zoneId})`;
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: normalized,
      displayName: `MLBB #${parsed.userId.slice(-4)} · Zone ${parsed.zoneId}`,
      verifiedRegion: serverRegion,
      accountId: normalized,
      sourceLabel: 'Valid MLBB User & Zone ID',
    };
  }

  // Call of Duty: Mobile
  if (gameId === 'cod-mobile') {
    if (!/^[1-9][0-9]{7,21}$/.test(trimmed) || isDummyOrFakePattern(trimmed)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'CODM OpenID Check',
        error: 'Invalid CODM OpenID / UID. Must be 8–22 numeric digits (no dummy sequences).',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: `CODM Operator #${trimmed.slice(-4)}`,
      verifiedRegion: serverRegion,
      accountId: trimmed,
      sourceLabel: 'Valid CODM OpenID',
    };
  }

  // Clash of Clans (Official Supercell Tag Alphabet: 0289PYLQGRJCUV)
  if (gameId === 'clash-of-clans') {
    const tag = normalizeSupercellTag(trimmed);
    const body = tag.slice(1);
    if (!/^#[0289PYLQGRJCUV]{4,14}$/.test(tag) || isDummyOrFakePattern(body)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: tag,
        sourceLabel: 'Supercell Tag Alphabet Check',
        error:
          'Invalid Supercell Player Tag. Valid Clash of Clans tags start with # and use only 0,2,8,9,P,Y,L,Q,G,R,J,C,U,V (e.g. #8Q9PYL20V).',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: tag,
      displayName: `Chief ${tag}`,
      verifiedRegion: serverRegion,
      accountId: tag,
      sourceLabel: 'Valid Supercell Player Tag',
    };
  }

  // eFootball
  if (gameId === 'efootball') {
    const validKonami =
      /^[A-Za-z]{4}-[0-9]{3}-[0-9]{3}-[0-9]{3}$/.test(trimmed) ||
      (/^[a-zA-Z0-9._-]{6,24}$/.test(trimmed) && !isDummyOrFakePattern(trimmed));
    if (!validKonami || isDummyOrFakePattern(trimmed)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'Konami User ID Check',
        error:
          'Invalid eFootball / Konami ID. Enter format like ASDF-123-456-789 or your 6–24 character Konami ID.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: `Konami ${trimmed}`,
      verifiedRegion: serverRegion,
      accountId: trimmed,
      sourceLabel: 'Valid Konami ID',
    };
  }

  // EA SPORTS FC Mobile
  if (gameId === 'fc-mobile') {
    if (!/^[1-9][0-9]{9,17}$/.test(trimmed) || isDummyOrFakePattern(trimmed)) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: trimmed,
        sourceLabel: 'EA FC Mobile UID Check',
        error:
          'Invalid EA FC Mobile UID. Real EA numeric UIDs are 10–18 digits starting with 1–9.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      displayName: `EA FC #${trimmed.slice(-4)}`,
      verifiedRegion: serverRegion,
      accountId: trimmed,
      sourceLabel: 'Valid EA UID',
    };
  }

  // Roblox Username
  if (gameId === 'robux-topup') {
    const handle = normalizeHandle(trimmed);
    const hasDoubleUnderscore = handle.includes('__');
    const underscoreCount = (handle.match(/_/g) || []).length;
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9_]{1,18}[a-zA-Z0-9]$/.test(handle) ||
      hasDoubleUnderscore ||
      underscoreCount > 1 ||
      isDummyOrFakePattern(handle)
    ) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: handle,
        sourceLabel: 'Roblox Username Check',
        error:
          'Invalid Roblox username. Must be 3–20 letters/numbers with at most one underscore inside.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: handle,
      displayName: handle,
      verifiedRegion: 'Global Roblox',
      sourceLabel: 'Roblox Handle Format Verified',
    };
  }

  // Telegram Premium (@username)
  if (gameId === 'telegram-premium') {
    const handle = normalizeHandle(trimmed);
    if (
      !/^[a-zA-Z][a-zA-Z0-9_]{3,30}[a-zA-Z0-9]$/.test(handle) ||
      handle.includes('__') ||
      isDummyOrFakePattern(handle)
    ) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: `@${handle}`,
        sourceLabel: 'Telegram @Username Check',
        error:
          'Invalid Telegram @username. Must be 5–32 chars, start with a letter, and use only a-z, 0-9, _.',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: `@${handle}`,
      displayName: `@${handle}`,
      verifiedRegion: 'Global Telegram',
      sourceLabel: 'Telegram @Username Format Verified',
    };
  }

  // TikTok Coins (@username)
  if (gameId === 'tiktok-coins') {
    const handle = normalizeHandle(trimmed);
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9._]{1,22}[a-zA-Z0-9_]$/.test(handle) ||
      handle.includes('..') ||
      isDummyOrFakePattern(handle)
    ) {
      return {
        valid: false,
        mode: 'strict_registry',
        gameId,
        trimmedUid: `@${handle}`,
        sourceLabel: 'TikTok @Username Check',
        error: 'Invalid TikTok @username. Enter a real creator handle (e.g. @creator_np).',
      };
    }
    return {
      valid: true,
      mode: 'strict_registry',
      gameId,
      trimmedUid: `@${handle}`,
      displayName: `@${handle}`,
      verifiedRegion: serverRegion,
      sourceLabel: 'Valid TikTok Username',
    };
  }

  // Generic fallback for any custom game
  if (isDummyOrFakePattern(trimmed)) {
    return {
      valid: false,
      mode: 'strict_registry',
      gameId,
      trimmedUid: trimmed,
      sourceLabel: 'Account Check',
      error: 'Dummy or test account IDs are not allowed.',
    };
  }

  return {
    valid: true,
    mode: 'strict_registry',
    gameId,
    trimmedUid: trimmed,
    displayName: trimmed,
    verifiedRegion: serverRegion,
    sourceLabel: 'Account ID Format Verified',
  };
}
