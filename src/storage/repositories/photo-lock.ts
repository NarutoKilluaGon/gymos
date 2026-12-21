import * as LocalAuthentication from "expo-local-authentication";
import { getStorage, setStorage } from "@/storage/storage";

const PHOTO_LOCK_KEY = "@gymos/photo_lock";

export async function getPhotoLock(): Promise<boolean> {
  const locked = await getStorage<boolean>(PHOTO_LOCK_KEY);
  return Boolean(locked);
}

export async function setPhotoLock(locked: boolean): Promise<void> {
  await setStorage(PHOTO_LOCK_KEY, locked);
}

export async function authenticatePhotoAccess(): Promise<boolean> {
  const isLocked = await getPhotoLock();
  if (!isLocked) return true;

  try {
    const hasHardware = await LocalAuthentication.hasHardwareAsync();
    const isEnrolled = await LocalAuthentication.isEnrolledAsync();

    if (!hasHardware || !isEnrolled) {
      return true; // Gracefully allow if device has no biometric hardware/enrollment
    }

    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock photos",
      fallbackLabel: "Use passcode",
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
    });

    return result.success;
  } catch {
    return true; // Fallback
  }
}
