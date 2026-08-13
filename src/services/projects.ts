import { getDatabase } from "@/services/database";
import type { Client, ClientInput, Project, ProjectInput } from "@/types/domain";

type ProjectRow = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  name: string;
  color: string;
  billing_type: Project["billingType"];
  hourly_rate: number | null;
  currency_code: string;
  budget_amount: number | null;
  status: Project["status"];
  tracked_seconds: number;
  earned_amount: number;
};

type ClientRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  country_code: string | null;
  billing_details_json: string;
};

const toProject = (row: ProjectRow): Project => ({
  id: row.id,
  clientId: row.client_id,
  clientName: row.client_name,
  name: row.name,
  color: row.color,
  billingType: (row.billing_type as string) === "daily" ? "fixed" : row.billing_type,
  hourlyRate: row.hourly_rate,
  currencyCode: row.currency_code,
  budgetAmount: row.budget_amount,
  status: row.status,
  trackedSeconds: Number(row.tracked_seconds ?? 0),
  earnedAmount: Number(row.earned_amount ?? 0),
});

const toClient = (row: ClientRow): Client => {
  const details = JSON.parse(row.billing_details_json || "{}") as {
    contactName?: string;
    address?: string;
    taxId?: string;
    kpp?: string;
    bankName?: string;
    bankCode?: string;
    accountNumber?: string;
    correspondentAccount?: string;
    iban?: string;
    swift?: string;
  };
  return {
    id: row.id,
    name: row.name,
    contactName: details.contactName ?? "",
    email: row.email,
    phone: row.phone,
    address: details.address ?? "",
    countryCode: row.country_code,
    taxId: details.taxId ?? "",
    kpp: details.kpp ?? "",
    bankName: details.bankName ?? "",
    bankCode: details.bankCode ?? "",
    accountNumber: details.accountNumber ?? "",
    correspondentAccount: details.correspondentAccount ?? "",
    iban: details.iban ?? "",
    swift: details.swift ?? "",
  };
};

export async function listClients() {
  const database = await getDatabase();
  const rows = await database.select<ClientRow[]>(
    "SELECT id, name, email, phone, country_code, billing_details_json FROM clients ORDER BY name COLLATE NOCASE",
  );
  return rows.map(toClient);
}

export async function createClient(input: ClientInput) {
  const database = await getDatabase();
  await database.execute(
    "INSERT INTO clients (id, name, email, phone, billing_details_json) VALUES ($1, $2, $3, $4, $5)",
    [
      crypto.randomUUID(),
      input.name.trim(),
      input.email.trim() || null,
      input.phone.trim() || null,
      JSON.stringify(clientBillingDetails(input)),
    ],
  );
}

export async function updateClient(id: string, input: ClientInput) {
  const database = await getDatabase();
  await database.execute(
    `UPDATE clients
     SET name = $1, email = $2, phone = $3, billing_details_json = $4, updated_at = CURRENT_TIMESTAMP
     WHERE id = $5`,
    [
      input.name.trim(),
      input.email.trim() || null,
      input.phone.trim() || null,
      JSON.stringify(clientBillingDetails(input)),
      id,
    ],
  );
}

function clientBillingDetails(input: ClientInput) {
  return {
    contactName: input.contactName.trim(),
    address: input.address.trim(),
    taxId: input.taxId.trim(),
    kpp: input.kpp.trim(),
    bankName: input.bankName.trim(),
    bankCode: input.bankCode.trim(),
    accountNumber: input.accountNumber.trim(),
    correspondentAccount: input.correspondentAccount.trim(),
    iban: input.iban.trim(),
    swift: input.swift.trim(),
  };
}

export async function deleteClient(id: string) {
  const database = await getDatabase();
  await database.execute("DELETE FROM clients WHERE id = $1", [id]);
}

export async function listProjects(status: Project["status"] = "active") {
  const database = await getDatabase();
  const rows = await database.select<ProjectRow[]>(
    `SELECT
      projects.id, projects.client_id, clients.name AS client_name, projects.name, projects.color,
      projects.billing_type, projects.hourly_rate, projects.currency_code, projects.budget_amount, projects.status,
      COALESCE(SUM(CASE WHEN time_entries.is_billable = 1 THEN time_entries.duration_seconds ELSE 0 END), 0) AS tracked_seconds,
      COALESCE(SUM(time_entries.amount), 0) AS earned_amount
    FROM projects
    LEFT JOIN clients ON clients.id = projects.client_id
    LEFT JOIN time_entries ON time_entries.project_id = projects.id
    WHERE projects.status = $1
    GROUP BY projects.id
    ORDER BY projects.updated_at DESC`,
    [status],
  );
  return rows.map(toProject);
}

async function resolveClientId(input: ProjectInput) {
  if (input.newClientName.trim()) {
    const database = await getDatabase();
    const id = crypto.randomUUID();
    await database.execute("INSERT INTO clients (id, name) VALUES ($1, $2)", [
      id,
      input.newClientName.trim(),
    ]);
    return id;
  }
  return input.clientId;
}

export async function createProject(input: ProjectInput) {
  const database = await getDatabase();
  const id = crypto.randomUUID();
  const clientId = await resolveClientId(input);
  const rate = input.billingType === "hourly" ? input.hourlyRate : null;

  await database.execute(
    `INSERT INTO projects (id, client_id, name, color, billing_type, hourly_rate, currency_code, budget_amount)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      clientId,
      input.name.trim(),
      input.color,
      input.billingType,
      rate,
      input.currencyCode,
      input.budgetAmount,
    ],
  );

  if (rate !== null) {
    await database.execute(
      `INSERT INTO project_rate_history (id, project_id, hourly_rate, currency_code, effective_from)
       VALUES ($1, $2, $3, $4, date('now'))`,
      [crypto.randomUUID(), id, rate, input.currencyCode],
    );
  }
}

export async function updateProject(
  id: string,
  input: ProjectInput,
  previousRate: number | null,
) {
  const database = await getDatabase();
  const clientId = await resolveClientId(input);
  const rate = input.billingType === "hourly" ? input.hourlyRate : null;

  await database.execute(
    `UPDATE projects
     SET client_id = $1, name = $2, color = $3, billing_type = $4, hourly_rate = $5,
         currency_code = $6, budget_amount = $7, updated_at = CURRENT_TIMESTAMP
     WHERE id = $8`,
    [
      clientId,
      input.name.trim(),
      input.color,
      input.billingType,
      rate,
      input.currencyCode,
      input.budgetAmount,
      id,
    ],
  );

  if (rate !== null && rate !== previousRate) {
    await database.execute(
      `INSERT INTO project_rate_history (id, project_id, hourly_rate, currency_code, effective_from)
       VALUES ($1, $2, $3, $4, date('now'))`,
      [crypto.randomUUID(), id, rate, input.currencyCode],
    );
  }
}

export async function archiveProject(id: string) {
  const database = await getDatabase();
  await database.execute(
    "UPDATE projects SET status = 'archived', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
    [id],
  );
}

export async function restoreProject(id: string) {
  const database = await getDatabase();
  await database.execute(
    "UPDATE projects SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = $1",
    [id],
  );
}

export async function deleteProject(id: string) {
  const database = await getDatabase();
  await database.execute("DELETE FROM projects WHERE id = $1", [id]);
}
