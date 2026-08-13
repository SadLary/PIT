import { getDatabase } from "@/services/database";
import { listReceivables } from "@/services/payments";

export type CurrencyTotal = { currencyCode: string; amount: number };
export type FinancialRadar = {
  readyToInvoice: CurrencyTotal[];
  expected: CurrencyTotal[];
  overdue: CurrencyTotal[];
};

export type RadarPeriod = "week" | "month" | "year" | "all";

function periodStart(period: RadarPeriod) {
  if (period === "all") return null;
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  if (period === "week") {
    const daysSinceMonday = (date.getDay() + 6) % 7;
    date.setDate(date.getDate() - daysSinceMonday);
  }
  if (period === "month") date.setDate(1);
  if (period === "year") {
    date.setMonth(0);
    date.setDate(1);
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function groupByCurrency(items: CurrencyTotal[]) {
  return Object.values(
    items.reduce<Record<string, CurrencyTotal>>((result, item) => {
      const current = result[item.currencyCode] ?? { currencyCode: item.currencyCode, amount: 0 };
      current.amount += item.amount;
      result[item.currencyCode] = current;
      return result;
    }, {}),
  );
}

export async function getFinancialRadar(period: RadarPeriod = "month"): Promise<FinancialRadar> {
  const database = await getDatabase();
  const from = periodStart(period);
  const [unbilledRows, receivables] = await Promise.all([
    database.select<{ currency_code: string; amount: number }[]>(
      `SELECT currency_code, COALESCE(SUM(amount), 0) AS amount FROM time_entries
       WHERE is_billable = 1 AND ($1 IS NULL OR started_at >= $1) AND NOT EXISTS (
         SELECT 1 FROM invoice_time_entries WHERE invoice_time_entries.time_entry_id = time_entries.id
       ) GROUP BY currency_code`,
      [from],
    ),
    listReceivables(),
  ]);
  return {
    readyToInvoice: unbilledRows.map((row) => ({ currencyCode: row.currency_code, amount: Number(row.amount) })),
    expected: groupByCurrency(receivables.filter((item) => item.status !== "paid" && (!from || item.issueDate >= from)).map((item) => ({ currencyCode: item.currencyCode, amount: item.outstandingAmount }))),
    overdue: groupByCurrency(receivables.filter((item) => item.status === "overdue" && (!from || item.issueDate >= from)).map((item) => ({ currencyCode: item.currencyCode, amount: item.outstandingAmount }))),
  };
}
