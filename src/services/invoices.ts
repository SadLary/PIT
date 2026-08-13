import { getDatabase } from "@/services/database";
import { loadUserProfile } from "@/services/settings";

export type Invoice = {
  id: string;
  number: string;
  clientName: string | null;
  status: string;
  issueDate: string;
  dueDate: string | null;
  totalAmount: number;
  taxAmount: number;
  currencyCode: string;
  documentType: "invoice" | "act";
  sourceInvoiceId: string | null;
  snapshot: Record<string, unknown>;
};

export type ManualInvoiceLine = {
  description: string;
  amount: number;
  kind: "service" | "expense" | "discount" | "tax";
};

export async function listInvoices() {
  const db = await getDatabase();
  const rows = await db.select<any[]>(
    `SELECT invoices.*, clients.name AS client_name FROM invoices LEFT JOIN clients ON clients.id = invoices.client_id ORDER BY invoices.created_at DESC`,
  );
  return rows.map((row): Invoice => ({
    id: row.id,
    number: row.number,
    clientName: row.client_name,
    status: row.status,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    totalAmount: Number(row.total_amount),
    taxAmount: Number(row.tax_amount ?? 0),
    currencyCode: row.currency_code,
    documentType: row.document_type ?? "invoice",
    sourceInvoiceId: row.source_invoice_id ?? null,
    snapshot: JSON.parse(row.document_snapshot_json),
  }));
}

export async function createInvoice(
  clientId: string,
  dueDate: string,
  manualLines: ManualInvoiceLine[] = [],
  period?: { from?: string; to?: string },
) {
  const db = await getDatabase();
  const profile = await loadUserProfile();
  const clients = await db.select<any[]>(
    "SELECT id, name, email, phone, country_code, billing_details_json FROM clients WHERE id = $1",
    [clientId],
  );
  const client = clients[0];
  const entries = await db.select<any[]>(
    `SELECT time_entries.*, projects.name AS project_name, projects.billing_type, projects.budget_amount FROM time_entries JOIN projects ON projects.id = time_entries.project_id WHERE projects.client_id = $1 AND time_entries.is_billable = 1 AND NOT EXISTS (SELECT 1 FROM invoice_time_entries WHERE invoice_time_entries.time_entry_id = time_entries.id) AND ($2 IS NULL OR time_entries.started_at >= $2) AND ($3 IS NULL OR time_entries.started_at <= $3) ORDER BY time_entries.started_at`,
    [clientId, period?.from ? `${period.from}T00:00:00.000Z` : null, period?.to ? `${period.to}T23:59:59.999Z` : null],
  );
  const validManualLines = manualLines.filter((line) => line.description.trim() && line.amount !== 0);
  if (!client || (!entries.length && !validManualLines.length))
    throw new Error(
      "У выбранного клиента нет невыставленных оплачиваемых записей времени.",
    );
  const sequence = await db.select<any[]>(
    "SELECT value_json FROM user_settings WHERE key = $1",
    ["invoice_sequence"],
  );
  const next = Number(sequence[0] ? JSON.parse(sequence[0].value_json) : 1);
  const number = `PIT-${String(next).padStart(4, "0")}`;
  const manualEntries = validManualLines.map((line) => ({
    project_name: null,
    started_at: new Date().toISOString(),
    duration_seconds: 0,
    hourly_rate: null,
    amount: line.amount,
    description: line.description.trim(),
    is_manual: true,
  }));
  // A fixed-price project is billed once per invoice, even if it has several sessions.
  const billedFixedProjects = new Set<string>();
  const invoiceEntries = entries.map((entry) => {
    if (entry.billing_type !== "fixed" && entry.billing_type !== "daily") return entry;
    if (billedFixedProjects.has(entry.project_id)) return { ...entry, amount: 0 };
    billedFixedProjects.add(entry.project_id);
    return { ...entry, amount: Number(entry.budget_amount ?? 0), hourly_rate: null };
  });
  const total = [...invoiceEntries, ...manualEntries].reduce((sum, entry) => sum + Number(entry.amount), 0);
  const vatRate = Number(profile.vatMode) || 0;
  const taxAmount = vatRate ? Math.round((total * vatRate) / (100 + vatRate)) : 0;
  const currency = entries[0]?.currency_code ?? profile.currencyCode;
  const id = crypto.randomUUID();
  const clientDetails = JSON.parse(client.billing_details_json || "{}") as Record<string, string>;
  const snapshot = {
    profile,
    client: {
      id: client.id,
      name: client.name,
      email: client.email,
      phone: client.phone,
      countryCode: client.country_code,
      ...clientDetails,
    },
    entries: [...invoiceEntries.filter((entry) => Number(entry.amount) !== 0), ...manualEntries],
  };
  await db.execute(
    `INSERT INTO invoices (id, client_id, number, status, currency_code, issue_date, due_date, subtotal, tax_amount, total_amount, document_snapshot_json, document_type) VALUES ($1,$2,$3,'draft',$4,date('now'),$5,$6,$7,$6,$8,'invoice')`,
    [
      id,
      clientId,
      number,
      currency,
      dueDate || null,
      total,
      taxAmount,
      JSON.stringify(snapshot),
    ],
  );
  for (const entry of entries)
    await db.execute(
      "INSERT INTO invoice_time_entries (invoice_id, time_entry_id) VALUES ($1, $2)",
      [id, entry.id],
    );
  await db.execute(
    `INSERT INTO user_settings (key, value_json, updated_at) VALUES ($1,$2,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=CURRENT_TIMESTAMP`,
    ["invoice_sequence", JSON.stringify(next + 1)],
  );
  return id;
}

export async function createActFromInvoice(source: Invoice) {
  const db = await getDatabase();
  const sequence = await db.select<any[]>("SELECT value_json FROM user_settings WHERE key = $1", ["act_sequence"]);
  const next = Number(sequence[0] ? JSON.parse(sequence[0].value_json) : 1);
  const id = crypto.randomUUID();
  const number = `ACT-${String(next).padStart(4, "0")}`;
  const snapshot = { ...source.snapshot, sourceInvoiceNumber: source.number };
  await db.execute(
    `INSERT INTO invoices (id, client_id, number, status, currency_code, issue_date, due_date, subtotal, total_amount, document_snapshot_json, document_type, source_invoice_id) SELECT $1, client_id, $2, 'draft', currency_code, date('now'), NULL, subtotal, total_amount, $3, 'act', $4 FROM invoices WHERE id = $4`,
    [id, number, JSON.stringify(snapshot), source.id],
  );
  await db.execute(
    `INSERT INTO user_settings (key, value_json, updated_at) VALUES ($1,$2,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=CURRENT_TIMESTAMP`,
    ["act_sequence", JSON.stringify(next + 1)],
  );
  return id;
}

export async function updateInvoiceStatus(id: string, status: "draft" | "sent") {
  const database = await getDatabase();
  await database.execute(
    "UPDATE invoices SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2",
    [status, id],
  );
}
