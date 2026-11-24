/**
 * Small in-memory diagnostic ring buffer.
 *
 * Logs are device-local and are never uploaded. Message text, ciphertext,
 * authentication tokens, user IDs, and cryptographic key material are omitted
 * or redacted before an entry is retained or copied.
 */
export type DiagnosticLevel = 'info' | 'warn' | 'error';

type DiagnosticMetadata = {
  platform?: string;
  osVersion?: string;
  appVersion?: string;
};

const MAX_ENTRIES = 160;
const entries: string[] = [];

function redactText(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+=*/gi, 'Bearer [REDACTED]')
    .replace(
      /((?:password|secret|access[_-]?token|refresh[_-]?token|authorization|api[_-]?key|private[_-]?key|ciphertext|plaintext)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^,\s]+)/gi,
      '$1[REDACTED]'
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    // Firebase UIDs and long opaque identifiers are not needed to diagnose stages.
    .replace(/\b[A-Za-z0-9_-]{24,}\b/g, '[REDACTED_ID]')
    // Catch long base64-like values in native error messages or stack traces.
    .replace(/\b[A-Za-z0-9+/]{48,}={0,2}\b/g, '[REDACTED_DATA]')
    .slice(0, 1800);
}

function cleanDetails(details: Record<string, unknown> = {}): Record<string, string | number | boolean | null> {
  const safe: Record<string, string | number | boolean | null> = {};
  const sensitiveField = /(authorization|token|password|secret|private.?key|identity.?key|signed.?pre.?key|one.?time.?pre.?key|public.?key|cipher|plaintext|payload|email|uid|credential)/i;

  for (const [key, value] of Object.entries(details)) {
    if (sensitiveField.test(key)) {
      safe[key] = '[REDACTED]';
    } else if (typeof value === 'string') {
      safe[key] = redactText(value);
    } else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      safe[key] = value;
    } else if (value !== undefined) {
      safe[key] = '[OMITTED]';
    }
  }
  return safe;
}

export const DiagnosticLog = {
  record(
    event: string,
    level: DiagnosticLevel = 'info',
    details: Record<string, unknown> = {}
  ): void {
    try {
      const entry = {
        time: new Date().toISOString(),
        level,
        // Event names are fixed developer-defined labels, not user data.
        // Do not run opaque-ID redaction on them: many diagnostic labels are long snake_case strings.
        event: String(event).replace(/[^A-Za-z0-9_. -]/g, '').slice(0, 120),
        details: cleanDetails(details),
      };
      entries.push(JSON.stringify(entry));
      while (entries.length > MAX_ENTRIES) entries.shift();
    } catch {
      // Diagnostics must never break chat or encryption flows.
    }
  },

  errorDetails(error: unknown): Record<string, string> {
    const candidate = error && typeof error === 'object'
      ? error as { name?: unknown; message?: unknown; code?: unknown; stack?: unknown }
      : null;
    const rawText = candidate?.message ?? error;
    return {
      errorName: typeof candidate?.name === 'string' ? redactText(candidate.name) : 'UnknownError',
      errorCode: typeof candidate?.code === 'string' ? redactText(candidate.code) : '',
      errorText: redactText(typeof rawText === 'string' ? rawText : String(rawText)),
      errorStack: typeof candidate?.stack === 'string' ? redactText(candidate.stack) : '',
    };
  },

  count(): number {
    return entries.length;
  },

  exportText(metadata: DiagnosticMetadata = {}): string {
    const header = [
      'Folio Notes diagnostic log',
      `generatedAt=${new Date().toISOString()}`,
      `appVersion=${metadata.appVersion ?? '1.0.0'}`,
      `platform=${metadata.platform ?? 'unknown'}`,
      `osVersion=${metadata.osVersion ?? 'unknown'}`,
      'storage=device-local in-memory ring buffer; not uploaded',
      'privacy=message content, ciphertext, private keys, tokens, emails and user identifiers are omitted or redacted',
      `retainedEvents=${entries.length}`,
      '--- events ---',
    ];
    return [...header, ...entries].join('\n');
  },
};
