import { isRegistered } from "@tauri-apps/plugin-global-shortcut";
import { isTauriRuntime } from "@/services/database";

export const TIMER_HOTKEY = "CommandOrControl+Alt+P";

export async function isTimerHotkeyRegistered() {
  if (!isTauriRuntime()) return false;
  return isRegistered(TIMER_HOTKEY);
}
