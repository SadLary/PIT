import Database from "@tauri-apps/plugin-sql";

let databasePromise: Promise<Database> | undefined;

export function isTauriRuntime() {
  return "__TAURI_INTERNALS__" in window;
}

export function getDatabase() {
  if (!isTauriRuntime()) {
    throw new Error("Локальная база доступна только в приложении PIT.");
  }

  databasePromise ??= Database.load("sqlite:pit.db");
  return databasePromise;
}

export async function initializeDatabase() {
  const database = await getDatabase();
  await database.execute("PRAGMA foreign_keys = ON");
  return database;
}
