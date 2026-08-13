import { WebviewWindow } from "@tauri-apps/api/webviewWindow";

export async function openTimerWidget() {
  const existing = await WebviewWindow.getByLabel("widget");
  if (existing) {
    await existing.show();
    await existing.setFocus();
    return;
  }
  new WebviewWindow("widget", {
    url: "/widget",
    title: "PIT — таймер",
    width: 360,
    height: 230,
    minWidth: 320,
    minHeight: 210,
    maxWidth: 420,
    maxHeight: 300,
    alwaysOnTop: true,
    transparent: true,
    decorations: false,
    resizable: true,
  });
}
