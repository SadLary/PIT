import { getDatabase } from "@/services/database";

type FinishedSession = {
  projectId: string;
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  hourlyRate: number | null;
  currencyCode: string;
};
export type TimeEntry = {
  id: string;
  projectId: string | null;
  projectName: string | null;
  projectColor: string | null;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
  hourlyRate: number | null;
  currencyCode: string;
  amount: number;
  description: string | null;
  isBillable: boolean;
};

export async function saveTimeEntry(session: FinishedSession) {
  const amount = session.hourlyRate
    ? Math.round((session.durationSeconds / 3600) * session.hourlyRate)
    : 0;
  const database = await getDatabase();
  await database.execute(
    `INSERT INTO time_entries (id, project_id, started_at, ended_at, duration_seconds, hourly_rate, currency_code, amount) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      crypto.randomUUID(),
      session.projectId,
      new Date(session.startedAt).toISOString(),
      new Date(session.endedAt).toISOString(),
      session.durationSeconds,
      session.hourlyRate,
      session.currencyCode,
      amount,
    ],
  );
}

export async function saveBreakTime(input: {
  projectId: string;
  endedAt: number;
  durationSeconds: number;
}) {
  const database = await getDatabase();
  const startedAt = input.endedAt - input.durationSeconds * 1000;
  await database.execute(
    `INSERT INTO time_entries (id, project_id, started_at, ended_at, duration_seconds, hourly_rate, currency_code, amount, description, is_billable)
     VALUES ($1, $2, $3, $4, $5, NULL, 'RUB', 0, 'Перерыв: контроль простоя', 0)`,
    [
      crypto.randomUUID(),
      input.projectId,
      new Date(startedAt).toISOString(),
      new Date(input.endedAt).toISOString(),
      input.durationSeconds,
    ],
  );
}

export async function listTimeEntries(
  filters: { projectId?: string; from?: string; to?: string } = {},
) {
  const database = await getDatabase();
  const rows = await database.select<any[]>(
    `SELECT time_entries.*, projects.name AS project_name, projects.color AS project_color FROM time_entries LEFT JOIN projects ON projects.id = time_entries.project_id WHERE ($1 IS NULL OR time_entries.project_id = $1) AND ($2 IS NULL OR time_entries.started_at >= $2) AND ($3 IS NULL OR time_entries.started_at <= $3) ORDER BY time_entries.started_at DESC`,
    [filters.projectId ?? null, filters.from ?? null, filters.to ?? null],
  );
  return rows.map((row): TimeEntry => ({
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    projectColor: row.project_color,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    durationSeconds: Number(row.duration_seconds),
    hourlyRate: row.hourly_rate === null ? null : Number(row.hourly_rate),
    currencyCode: row.currency_code,
    amount: Number(row.amount),
    description: row.description,
    isBillable: Boolean(row.is_billable),
  }));
}

export async function addManualTimeEntry(input: {
  projectId: string;
  date: string;
  durationMinutes: number;
  hourlyRate: number | null;
  currencyCode: string;
  description: string;
  isBillable: boolean;
}) {
  const durationSeconds = Math.round(input.durationMinutes * 60);
  const amount =
    input.isBillable && input.hourlyRate
      ? Math.round((durationSeconds / 3600) * input.hourlyRate)
      : 0;
  const timestamp = new Date(`${input.date}T12:00:00`).toISOString();
  const database = await getDatabase();
  await database.execute(
    `INSERT INTO time_entries (id, project_id, started_at, ended_at, duration_seconds, hourly_rate, currency_code, amount, description, is_billable) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [
      crypto.randomUUID(),
      input.projectId,
      timestamp,
      timestamp,
      durationSeconds,
      input.hourlyRate,
      input.currencyCode,
      amount,
      input.description || null,
      input.isBillable ? 1 : 0,
    ],
  );
}

export async function deleteTimeEntry(id: string) {
  const database = await getDatabase();
  await database.execute("DELETE FROM time_entries WHERE id = $1", [id]);
}
