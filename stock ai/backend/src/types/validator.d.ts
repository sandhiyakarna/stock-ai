declare module 'validator' {
  export function isEmail(str: string, options?: { allow_display_name?: boolean; require_display_name?: boolean; allow_utf8_local_part?: boolean; require_tld?: boolean; blacklisted_chars?: string; host_blacklist?: string[]; host_whitelist?: string[]; }): boolean;
  export function isURL(str: string, options?: { protocols?: string[]; require_tld?: boolean; require_protocol?: boolean; require_host?: boolean; require_port?: boolean; allow_underscores?: boolean; host_whitelist?: string[]; host_blacklist?: string[]; }): boolean;
  export function isUUID(str: string, version?: string): boolean;
  export function isJWT(str: string): boolean;
  export function isMimeType(str: string): boolean;
  export function isBase64(str: string, options?: { urlSafe?: boolean }): boolean;
  export function isHexColor(str: string): boolean;
  export function isIP(str: string, version?: 4 | 6): boolean;
  export function isJSON(str: string): boolean;
  export function isJWT(str: string): boolean;
  export function isAscii(str: string): boolean;
  export function isDataURI(str: string): boolean;
  export function isEmpty(str: string, options?: { ignore_whitespace?: boolean }): boolean;
  export function isLength(str: string, options?: { min?: number; max?: number }): boolean;
  export function isNumeric(str: string, options?: { no_symbols?: boolean }): boolean;
  export function isWhitelisted(str: string, chars: string | string[]): boolean;
  export function blacklist(str: string, chars: string): string;
  export function whitelist(str: string, chars: string): string;
  export function escape(str: string): string;
  export function unescape(str: string): string;
  export function normalizeEmail(email: string, options?: { all_lowercase?: boolean; gmail_lowercase?: boolean; gmail_remove_dots?: boolean; gmail_remove_subaddress?: boolean; gmail_convert_googlemaildotcom?: boolean; outlookdotcom_lowercase?: boolean; outlookdotcom_remove_subaddress?: boolean; yahoo_lowercase?: boolean; yahoo_remove_subaddress?: boolean; icloud_lowercase?: boolean; icloud_remove_subaddress?: boolean; }): string;
}
