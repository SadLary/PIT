import { getDatabase } from "@/services/database";

export type ReceivableInvoice = {
  id: string;
  number: string;
  clientName: string | null;
  clientEmail: string | null;
  clientPhone: string | null;
  issueDate: string;
  dueDate: string | null;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  currencyCode: string;
  status: "draft" | "sent" | "partial" | "paid" | "overdue";
};

export type Payment = {
  id: string;
  amount: number;
  currencyCode: string;
  paidAt: string;
  note: string | null;
};

export async function listPayments(invoiceId: string) {
  const database = await getDatabase();
  const rows = await database.select<any[]>(
    "SELECT id, amount, currency_code, paid_at, note FROM payments WHERE invoice_id = $1 ORDER BY paid_at DESC, created_at DESC",
    [invoiceId],
  );
  return rows.map((row): Payment => ({
    id: row.id,
    amount: Number(row.amount),
    currencyCode: row.currency_code,
    paidAt: row.paid_at,
    note: row.note,
  }));
}

export async function listReceivables() {
  const database = await getDatabase();
  const rows = await database.select<any[]>(
    `SELECT invoices.id, invoices.number, invoices.status, invoices.issue_date, invoices.due_date,
      invoices.total_amount, invoices.currency_code, clients.name AS client_name,
      clients.email AS client_email, clients.phone AS client_phone,
      COALESCE(SUM(payments.amount), 0) AS paid_amount
     FROM invoices
     LEFT JOIN clients ON clients.id = invoices.client_id
     LEFT JOIN payments ON payments.invoice_id = invoices.id
     WHERE invoices.document_type = 'invoice'
     GROUP BY invoices.id
     ORDER BY invoices.due_date IS NULL, invoices.due_date, invoices.created_at DESC`,
  );
  const today = new Date().toISOString().slice(0, 10);
  return rows.map((row): ReceivableInvoice => {
    const totalAmount = Number(row.total_amount);
    const paidAmount = Number(row.paid_amount);
    const outstandingAmount = Math.max(0, totalAmount - paidAmount);
    const status =
      outstandingAmount === 0
        ? "paid"
        : paidAmount > 0
          ? "partial"
          : row.status === "draft"
            ? "draft"
          : row.due_date && row.due_date < today
            ? "overdue"
            : row.status === "sent"
              ? "sent"
              : "draft";
    return {
      id: row.id,
      number: row.number,
      clientName: row.client_name,
      clientEmail: row.client_email,
      clientPhone: row.client_phone,
      issueDate: row.issue_date,
      dueDate: row.due_date,
      totalAmount,
      paidAmount,
      outstandingAmount,
      currencyCode: row.currency_code,
      status,
    };
  });
}

export async function registerPayment(input: {
  invoiceId: string;
  amount: number;
  currencyCode: string;
  paidAt: string;
  note: string;
}) {
  if (!input.amount || input.amount < 1) {
    throw new Error("Укажите сумму оплаты больше нуля.");
  }
  const database = await getDatabase();
  await database.execute(
    `INSERT INTO payments (id, invoice_id, amount, currency_code, paid_at, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      crypto.randomUUID(),
      input.invoiceId,
      input.amount,
      input.currencyCode,
      input.paidAt,
      input.note || null,
    ],
  );
  const invoices = await listReceivables();
  const invoice = invoices.find((item) => item.id === input.invoiceId);
  if (!invoice) return;
  await database.execute("UPDATE invoices SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2", [
    invoice.status === "paid" ? "paid" : invoice.status === "partial" ? "partial" : "draft",
    input.invoiceId,
  ]);
}
