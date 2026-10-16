import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getPhotoLock,
  setPhotoLock,
  authenticatePhotoAccess,
} from "@/storage/repositories/photo-lock";
import * as LocalAuthentication from "expo-local-authentication";

jest.mock("expo-local-authentication", () => ({
  hasHardwareAsync: jest.fn(),
  isEnrolledAsync: jest.fn(),
  authenticateAsync: jest.fn(),
}));

describe("Batch X6: Optional photo lock", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  it("defaults to false (unlocked)", async () => {
    const isLocked = await getPhotoLock();
    expect(isLocked).toBe(false);
  });

  it("persists photo lock setting when toggled", async () => {
    await setPhotoLock(true);
    expect(await getPhotoLock()).toBe(true);

    await setPhotoLock(false);
    expect(await getPhotoLock()).toBe(false);
  });

  it("allows access immediately when lock is disabled", async () => {
    await setPhotoLock(false);
    const result = await authenticatePhotoAccess();
    expect(result).toBe(true);
    expect(LocalAuthentication.authenticateAsync).not.toHaveBeenCalled();
  });

  it("requests biometric authentication when lock is enabled", async () => {
    await setPhotoLock(true);
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({
      success: true,
    });

    const result = await authenticatePhotoAccess();
    expect(result).toBe(true);
    expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        promptMessage: "Unlock photos",
      }),
    );
  });

  it("returns false if user cancels or biometric fails", async () => {
    await setPhotoLock(true);
    (LocalAuthentication.hasHardwareAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.isEnrolledAsync as jest.Mock).mockResolvedValue(true);
    (LocalAuthentication.authenticateAsync as jest.Mock).mockResolvedValue({
      success: false,
    });

    const result = await authenticatePhotoAccess();
    expect(result).toBe(false);
  });
});
