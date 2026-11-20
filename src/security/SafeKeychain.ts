import { NativeModules, Platform } from 'react-native';
import * as KeychainNamespace from 'react-native-keychain';

export interface SafeKeychainOptions {
  service: string;
  requireBiometry?: boolean;
  promptTitle?: string;
}

type Credentials = { username: string; password: string };
type KeychainLike = {
  getGenericPassword?: (options?: Record<string, unknown>) => Promise<false | Credentials>;
  setGenericPassword?: (
    username: string,
    password: string,
    options?: Record<string, unknown>
  ) => Promise<false | Record<string, unknown>>;
  resetGenericPassword?: (options?: Record<string, unknown>) => Promise<boolean>;
  ACCESSIBLE?: Record<string, string>;
  ACCESS_CONTROL?: Record<string, string>;
  SECURITY_LEVEL?: Record<string, string>;
  default?: KeychainLike;
};

const APP_BIOMETRY_USERNAME_SUFFIX = ':app-biometry';
const DEVICE_BIOMETRY_USERNAME_SUFFIX = ':device-biometry';

function resolveKeychainModule(): KeychainLike {
  const ns = KeychainNamespace as unknown as KeychainLike;
  if (typeof ns.setGenericPassword === 'function' && typeof ns.getGenericPassword === 'function') {
    return ns;
  }
  if (
    ns.default &&
    typeof ns.default.setGenericPassword === 'function' &&
    typeof ns.default.getGenericPassword === 'function'
  ) {
    return ns.default;
  }
  return ns;
}

function getNativeKeychainManager(): Record<string, (...args: unknown[]) => Promise<unknown>> | null {
  const mgr = (NativeModules as Record<string, unknown>)?.RNKeychainManager;
  if (mgr && typeof mgr === 'object') {
    return mgr as Record<string, (...args: unknown[]) => Promise<unknown>>;
  }
  return null;
}

function buildOptions(opts: SafeKeychainOptions, includeAccessControl: boolean): Record<string, unknown> {
  const kc = resolveKeychainModule();
  const result: Record<string, unknown> = {
    service: opts.service,
    accessible: kc.ACCESSIBLE?.WHEN_UNLOCKED_THIS_DEVICE_ONLY ?? 'AccessibleWhenUnlockedThisDeviceOnly',
  };

  if (opts.promptTitle) {
    result.authenticationPrompt = {
      title: opts.promptTitle,
      cancel: 'Cancel',
    };
  }

  if (includeAccessControl && opts.requireBiometry) {
    result.accessControl = kc.ACCESS_CONTROL?.BIOMETRY_CURRENT_SET ?? 'BiometryCurrentSet';
  }

  // SECURITY_LEVEL exists for Android only. Never pass it on iOS.
  if (Platform.OS === 'android') {
    const hardwareLevel = kc.SECURITY_LEVEL?.SECURE_HARDWARE;
    if (hardwareLevel !== undefined) result.securityLevel = hardwareLevel;
  }

  return result;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error === 'string') return error;
  try { return JSON.stringify(error); } catch { return String(error); }
}

function isMissingBiometryEntitlement(error: unknown): boolean {
  const message = errorText(error);
  return /-34018|errSecMissingEntitlement|missing entitlement/i.test(message);
}

export const SafeKeychain = {
  async getGenericPassword(opts: SafeKeychainOptions): Promise<Credentials | null> {
    const kc = resolveKeychainModule();
    const nativeOptions = buildOptions(opts, false);

    if (typeof kc.getGenericPassword === 'function') {
      const result = await kc.getGenericPassword(nativeOptions);
      return result && typeof result.password === 'string' ? result : null;
    }

    const manager = getNativeKeychainManager();
    if (manager && typeof manager.getGenericPasswordForOptions === 'function') {
      const result = (await manager.getGenericPasswordForOptions(nativeOptions)) as
        | false
        | Credentials
        | null;
      return result && typeof result.password === 'string' ? result : null;
    }

    throw new Error(
      'Native RNKeychainManager is unavailable in this build. Re-run Expo prebuild and pod install.'
    );
  },

  async setGenericPassword(
    username: string,
    password: string,
    opts: SafeKeychainOptions
  ): Promise<void> {
    const kc = resolveKeychainModule();

    const attemptSet = async (storedUsername: string, includeAccessControl: boolean): Promise<void> => {
      const nativeOptions = buildOptions(opts, includeAccessControl);
      if (typeof kc.setGenericPassword === 'function') {
        const result = await kc.setGenericPassword(storedUsername, password, nativeOptions);
        if (result === false) throw new Error('Keychain.setGenericPassword returned false.');
        return;
      }

      const manager = getNativeKeychainManager();
      if (manager && typeof manager.setGenericPasswordForOptions === 'function') {
        const result = await manager.setGenericPasswordForOptions(nativeOptions, storedUsername, password);
        if (result === false) throw new Error('RNKeychainManager.setGenericPasswordForOptions returned false.');
        return;
      }

      throw new Error(
        'Native RNKeychainManager is unavailable in this build. Re-run Expo prebuild and pod install.'
      );
    };

    if (!opts.requireBiometry) {
      await attemptSet(username, false);
      return;
    }

    try {
      await attemptSet(`${username}${DEVICE_BIOMETRY_USERNAME_SUFFIX}`, true);
    } catch (error) {
      // Only downgrade for the known iOS sideload entitlement failure. Other
      // Keychain errors must fail closed rather than silently weaken storage.
      if (Platform.OS !== 'ios' || !isMissingBiometryEntitlement(error)) throw error;

      // The app must issue an explicit biometric prompt on reads of this item;
      // the username marker tells BiometricGate that this fallback was used.
      await attemptSet(`${username}${APP_BIOMETRY_USERNAME_SUFFIX}`, false);
    }
  },

  async resetGenericPassword(service: string): Promise<void> {
    const kc = resolveKeychainModule();
    const nativeOptions = { service };

    if (typeof kc.resetGenericPassword === 'function') {
      await kc.resetGenericPassword(nativeOptions);
      return;
    }

    const manager = getNativeKeychainManager();
    if (manager && typeof manager.resetGenericPasswordForOptions === 'function') {
      await manager.resetGenericPasswordForOptions(nativeOptions);
      return;
    }

    throw new Error(
      'Native RNKeychainManager is unavailable in this build. Re-run Expo prebuild and pod install.'
    );
  },
};
