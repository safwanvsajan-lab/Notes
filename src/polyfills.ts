import 'react-native-get-random-values';
import QuickCrypto, { install } from 'react-native-quick-crypto';
import { Buffer as RuntimeBuffer } from '@craftzdog/react-native-buffer';

// ---------------------------------------------------------------------------
// 1. Pure-JS fallback for react-native-quick-base64 JSI globals.
//    @craftzdog/react-native-buffer delegates Buffer.toString('base64') and
//    Buffer.from(str, 'base64') to react-native-quick-base64, which calls
//    global.base64FromArrayBuffer / global.base64ToArrayBuffer.
//    If the QuickBase64 native module failed to install on iOS, both globals
//    are undefined and every base64 call throws "undefined is not a function".
// ---------------------------------------------------------------------------
const B64_STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < 64; i += 1) {
  B64_LOOKUP[B64_STD.charCodeAt(i)] = i;
}
B64_LOOKUP['-'.charCodeAt(0)] = 62;
B64_LOOKUP['_'.charCodeAt(0)] = 63;

function jsBase64FromArrayBuffer(
  data: ArrayBuffer | ArrayBufferView | string,
  urlSafe = false
): string {
  let bytes: Uint8Array;
  if (typeof data === 'string') {
    bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 1) {
      bytes[i] = data.charCodeAt(i) & 0xff;
    }
  } else if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else if (ArrayBuffer.isView(data)) {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else {
    throw new TypeError('base64FromArrayBuffer expected ArrayBuffer, ArrayBufferView, or string');
  }

  const alphabet = urlSafe ? B64_URL : B64_STD;
  const len = bytes.length;
  let out = '';
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      alphabet[(n >>> 18) & 63] +
      alphabet[(n >>> 12) & 63] +
      alphabet[(n >>> 6) & 63] +
      alphabet[n & 63];
  }
  const rem = len - i;
  if (rem === 1) {
    const n = bytes[i];
    out += alphabet[(n >>> 2) & 63] + alphabet[(n << 4) & 63] + (urlSafe ? '' : '==');
  } else if (rem === 2) {
    const n = (bytes[i] << 8) | bytes[i + 1];
    out +=
      alphabet[(n >>> 10) & 63] +
      alphabet[(n >>> 4) & 63] +
      alphabet[(n << 2) & 63] +
      (urlSafe ? '' : '=');
  }
  return out;
}

function jsBase64ToArrayBuffer(
  b64: string,
  removeLinebreaks = false
): ArrayBuffer {
  let cleaned = removeLinebreaks ? b64.replace(/[\r\n]/g, '') : b64;
  cleaned = cleaned.replace(/[\s=]+$/g, '').replace(/[^A-Za-z0-9+/_\-]/g, '');
  const len = cleaned.length;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);

  let outIdx = 0;
  let i = 0;
  for (; i + 3 < len; i += 4) {
    const c0 = B64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const c1 = B64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    const c2 = B64_LOOKUP[cleaned.charCodeAt(i + 2)] ?? 0;
    const c3 = B64_LOOKUP[cleaned.charCodeAt(i + 3)] ?? 0;
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    out[outIdx++] = (n >>> 16) & 0xff;
    out[outIdx++] = (n >>> 8) & 0xff;
    out[outIdx++] = n & 0xff;
  }

  const rem = len - i;
  if (rem === 2) {
    const c0 = B64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const c1 = B64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    out[outIdx++] = ((c0 << 2) | (c1 >>> 4)) & 0xff;
  } else if (rem === 3) {
    const c0 = B64_LOOKUP[cleaned.charCodeAt(i)] ?? 0;
    const c1 = B64_LOOKUP[cleaned.charCodeAt(i + 1)] ?? 0;
    const c2 = B64_LOOKUP[cleaned.charCodeAt(i + 2)] ?? 0;
    const n = (c0 << 10) | (c1 << 4) | (c2 >>> 2);
    out[outIdx++] = (n >>> 8) & 0xff;
    out[outIdx++] = n & 0xff;
  }

  return out.buffer;
}

if (typeof (globalThis as any).base64FromArrayBuffer !== 'function') {
  (globalThis as any).base64FromArrayBuffer = jsBase64FromArrayBuffer;
}
if (typeof (globalThis as any).base64ToArrayBuffer !== 'function') {
  (globalThis as any).base64ToArrayBuffer = jsBase64ToArrayBuffer;
}

// ---------------------------------------------------------------------------
// 2. Preserve react-native-get-random-values BEFORE QuickCrypto.install()
// ---------------------------------------------------------------------------
const nativeGetRandomValues = (
  globalThis as unknown as {
    crypto?: { getRandomValues?: <T extends ArrayBufferView>(array: T) => T };
  }
).crypto?.getRandomValues?.bind((globalThis as unknown as { crypto?: unknown }).crypto);

// ---------------------------------------------------------------------------
// 3. Hermes TextDecoder UTF-16LE polyfill (required by libsignal)
// ---------------------------------------------------------------------------
const OriginalTextDecoder = globalThis.TextDecoder;
type DecoderOptions = { fatal?: boolean; ignoreBOM?: boolean };

class PatchedTextDecoder {
  private _encoding: string;
  private fatal: boolean;
  private ignoreBOM: boolean;
  private delegate?: TextDecoder;

  constructor(label = 'utf-8', options?: DecoderOptions) {
    const normalized = String(label).trim().toLowerCase().replace(/_/g, '-');
    this.fatal = Boolean(options?.fatal);
    this.ignoreBOM = Boolean(options?.ignoreBOM);
    if (['utf-16le', 'utf16le', 'ucs-2', 'ucs2', 'utf-16', 'utf16'].includes(normalized)) {
      this._encoding = 'utf-16le';
    } else {
      this._encoding = normalized;
      this.delegate = new OriginalTextDecoder(label, options as any);
    }
  }

  decode(input?: ArrayBufferView | ArrayBuffer | null, options?: { stream?: boolean }): string {
    if (this._encoding !== 'utf-16le') return this.delegate!.decode(input as any, options);
    if (input == null) return '';
    const bytes = input instanceof ArrayBuffer
      ? new Uint8Array(input)
      : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    let start = 0;
    if (!this.ignoreBOM && bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) start = 2;
    if (!this.ignoreBOM && bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      const units: number[] = [];
      for (let i = 2; i + 1 < bytes.length; i += 2) units.push((bytes[i] << 8) | bytes[i + 1]);
      return String.fromCharCode(...units);
    }
    const units: number[] = [];
    for (let i = start; i + 1 < bytes.length; i += 2) units.push(bytes[i] | (bytes[i + 1] << 8));
    if ((bytes.length - start) % 2 !== 0 && this.fatal) throw new TypeError('The encoded data was not valid for encoding utf-16le');
    return String.fromCharCode(...units);
  }

  get encoding() { return this._encoding; }
}

(globalThis as any).TextDecoder = PatchedTextDecoder;
install();

// Ensure global.Buffer is always defined
if (typeof (globalThis as any).Buffer === 'undefined') {
  (globalThis as any).Buffer = RuntimeBuffer;
}

// Re-assert base64 JSI fallbacks after install() just in case
if (typeof (globalThis as any).base64FromArrayBuffer !== 'function') {
  (globalThis as any).base64FromArrayBuffer = jsBase64FromArrayBuffer;
}
if (typeof (globalThis as any).base64ToArrayBuffer !== 'function') {
  (globalThis as any).base64ToArrayBuffer = jsBase64ToArrayBuffer;
}

// Restore crypto.getRandomValues wiped out by react-native-quick-crypto@0.7.17 install()
const globalCryptoObj = ((globalThis as any).crypto ??= {});
if (typeof globalCryptoObj.getRandomValues !== 'function' && typeof nativeGetRandomValues === 'function') {
  globalCryptoObj.getRandomValues = nativeGetRandomValues;
}

// Guard QuickCrypto.randomBytes with CSPRNG fallback if native randomFillSync is unavailable
if (typeof nativeGetRandomValues === 'function') {
  const originalRandomBytes = (QuickCrypto as any).randomBytes;
  let quickCryptoRandomWorks = false;
  if (typeof originalRandomBytes === 'function') {
    try {
      const probe = originalRandomBytes(1);
      quickCryptoRandomWorks = Boolean(probe && probe.length === 1);
    } catch {
      quickCryptoRandomWorks = false;
    }
  }

  if (!quickCryptoRandomWorks) {
    const safeRandomBytes = (
      size: number,
      callback?: (err: Error | null, buf?: any) => void
    ) => {
      const bytes = new Uint8Array(size);
      nativeGetRandomValues(bytes);
      const buf = RuntimeBuffer.from(bytes);
      if (typeof callback === 'function') {
        callback(null, buf);
        return;
      }
      return buf;
    };
    (QuickCrypto as any).randomBytes = safeRandomBytes;
    globalCryptoObj.randomBytes = safeRandomBytes;
  }
}
