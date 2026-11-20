/**
 * Hermes compatibility: older React Native/Hermes TextDecoder implementations
 * do not accept the "utf-16le" label used by some dependencies.
 *
 * Keep native TextDecoder for all encodings it supports and add only the missing
 * UTF-16LE path. This is a compatibility shim; it does not change app crypto.
 */
const globalObject = globalThis as typeof globalThis & {
  TextDecoder?: any;
};

const NativeTextDecoder = globalObject.TextDecoder;

if (NativeTextDecoder) {
  class HermesCompatibleTextDecoder {
    private readonly encoding: string;
    private readonly native: any;

    constructor(label = 'utf-8', options?: any) {
      this.encoding = String(label).toLowerCase().replace(/_/g, '-');
      if (this.encoding !== 'utf-16le' && this.encoding !== 'utf16le') {
        this.native = new NativeTextDecoder(label, options);
      }
    }

    decode(input?: ArrayBufferView | ArrayBuffer | null, options?: any): string {
      if (this.encoding !== 'utf-16le' && this.encoding !== 'utf16le') {
        return this.native.decode(input, options);
      }

      if (input == null) return '';

      let bytes: Uint8Array;
      if (input instanceof ArrayBuffer) {
        bytes = new Uint8Array(input);
      } else {
        bytes = new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      }

      const length = bytes.length - (bytes.length % 2);
      const codeUnits = new Uint16Array(length / 2);

      for (let i = 0; i < length; i += 2) {
        codeUnits[i / 2] = bytes[i] | (bytes[i + 1] << 8);
      }

      let result = '';
      const chunkSize = 8192;
      for (let i = 0; i < codeUnits.length; i += chunkSize) {
        result += String.fromCharCode(...codeUnits.subarray(i, i + chunkSize));
      }
      return result;
    }
  }

  globalObject.TextDecoder = HermesCompatibleTextDecoder;
}
