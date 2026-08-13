import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { getDatabase, isTauriRuntime } from "./database";

const TABLES = [
  "clients",
  "projects",
  "time_entries",
  "user_settings",
  "invoices",
  "invoice_time_entries",
  "payments",
] as const;

type BackupTable = (typeof TABLES)[number];
type BackupPayload = {
  app: "PIT";
  version: 1;
  exportedAt: string;
  tables: Record<BackupTable, Record<string, unknown>[]>;
};

function backupFileName() {
  const date = new Date().toISOString().slice(0, 10);
  return `pit-backup-${date}.json`;
}

export async function exportBackup() {
  if (!isTauriRuntime())
    throw new Error("Экспорт доступен только в приложении PIT.");

  const destination = await save({
    defaultPath: backupFileName(),
    filters: [{ name: "Резервная копия PIT", extensions: ["json"] }],
  });
  if (!destination) return false;

  const database = await getDatabase();
  const tables = {} as BackupPayload["tables"];

  for (const table of TABLES) {
    tables[table] = await database.select<Record<string, unknown>[]>(
      `SELECT * FROM ${table}`,
    );
  }

  const payload: BackupPayload = {
    app: "PIT",
    version: 1,
    exportedAt: new Date().toISOString(),
    tables,
  };

  await writeTextFile(destination, JSON.stringify(payload, null, 2));
  return true;
}

function assertBackup(value: unknown): asserts value is BackupPayload {
  if (!value || typeof value !== "object")
    throw new Error("Файл резервной копии повреждён.");
  const backup = value as Partial<BackupPayload>;
  if (backup.app !== "PIT" || backup.version !== 1 || !backup.tables) {
    throw new Error("Это не поддерживаемая резервная копия PIT.");
  }
}

export async function importBackup() {
  if (!isTauriRuntime())
    throw new Error("Импорт доступен только в приложении PIT.");

  const selected = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Резервная копия PIT", extensions: ["json"] }],
  });
  if (!selected || Array.isArray(selected)) return false;

  const parsed: unknown = JSON.parse(await readTextFile(selected));
  assertBackup(parsed);
  const database = await getDatabase();

  await database.execute("PRAGMA foreign_keys = OFF");
  try {
    for (const table of [...TABLES].reverse())
      await database.execute(`DELETE FROM ${table}`);

    for (const table of TABLES) {
      for (const row of parsed.tables[table] ?? []) {
        const columns = Object.keys(row);
        if (!columns.length) continue;
        const values = columns.map((column) => row[column]);
        await database.execute(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`,
          values,
        );
      }
    }
  } finally {
    await database.execute("PRAGMA foreign_keys = ON");
  }

  return true;
}
