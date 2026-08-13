import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { invoke } from "@tauri-apps/api/core";
import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import type { Invoice } from "@/services/invoices";

type SnapshotEntry = {
  project_name?: string | null;
  started_at: string;
  duration_seconds: number;
  hourly_rate: number | null;
  amount: number;
  description?: string | null;
  is_manual?: boolean;
};

type InvoiceSnapshot = {
  profile?: Record<string, string | undefined>;
  client?: Record<string, string | null | undefined>;
  entries?: SnapshotEntry[];
};

pdfMake.addVirtualFileSystem(pdfFonts);

const formatMoney = (amount: number, currencyCode: string) =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: currencyCode,
    maximumFractionDigits: 2,
  }).format(amount / 100);

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${hours} ч ${minutes} мин`;
};

function russianAmountInWords(amount: number) {
  const units = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"];
  const teens = ["десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"];
  const tens = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"];
  const hundreds = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"];
  const belowThousand = (value: number, feminine = false) => {
    const result = [hundreds[Math.floor(value / 100)]];
    const rest = value % 100;
    if (rest >= 10 && rest < 20) result.push(teens[rest - 10]);
    else {
      const unit = rest % 10;
      result.push(tens[Math.floor(rest / 10)], feminine && unit === 1 ? "одна" : feminine && unit === 2 ? "две" : units[unit]);
    }
    return result.filter(Boolean).join(" ");
  };
  const plural = (value: number, forms: [string, string, string]) => {
    const lastTwo = value % 100;
    const last = value % 10;
    return lastTwo >= 11 && lastTwo <= 14 ? forms[2] : last === 1 ? forms[0] : last >= 2 && last <= 4 ? forms[1] : forms[2];
  };
  const rubles = Math.floor(amount / 100);
  const kopecks = String(Math.abs(amount) % 100).padStart(2, "0");
  const thousands = Math.floor(rubles / 1000);
  const words = [
    thousands ? belowThousand(thousands, true) : "",
    thousands ? plural(thousands, ["тысяча", "тысячи", "тысяч"]) : "",
    rubles % 1000 ? belowThousand(rubles % 1000) : thousands ? "" : "ноль",
  ].filter(Boolean).join(" ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} ${plural(rubles, ["рубль", "рубля", "рублей"])} ${kopecks} ${plural(Number(kopecks), ["копейка", "копейки", "копеек"])}`;
}

const formatDate = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat("ru-RU").format(new Date(`${value}T12:00:00`))
    : "—";

function details(profile: Record<string, string | undefined>) {
  return [
    profile.businessType === "self_employed"
      ? "Самозанятый"
      : profile.businessType === "ip"
        ? "Индивидуальный предприниматель"
        : profile.businessType === "llc"
          ? "Общество с ограниченной ответственностью"
          : undefined,
    profile.displayName,
    profile.email,
    profile.phone,
    profile.address,
    profile.taxId && `ИНН / налоговый номер: ${profile.taxId}`,
    profile.kpp && `КПП: ${profile.kpp}`,
    profile.bankName,
    profile.bankCode && `БИК / код банка: ${profile.bankCode}`,
    profile.accountNumber && `Счёт: ${profile.accountNumber}`,
    profile.correspondentAccount && `Корр. счёт: ${profile.correspondentAccount}`,
    profile.iban && `IBAN: ${profile.iban}`,
    profile.swift && `SWIFT: ${profile.swift}`,
  ].filter(Boolean);
}

function clientDetails(client: Record<string, string | null | undefined>) {
  return [
    client.name,
    client.contactName,
    client.email,
    client.phone,
    client.address,
    client.taxId && `ИНН / налоговый номер: ${client.taxId}`,
    client.kpp && `КПП: ${client.kpp}`,
    client.bankName,
    client.bankCode && `БИК / код банка: ${client.bankCode}`,
    client.accountNumber && `Счёт: ${client.accountNumber}`,
    client.correspondentAccount && `Корр. счёт: ${client.correspondentAccount}`,
    client.iban && `IBAN: ${client.iban}`,
    client.swift && `SWIFT: ${client.swift}`,
  ].filter(Boolean);
}

function russianPartyDetails(party: Record<string, string | null | undefined>) {
  return [
    party.displayName ?? party.name,
    party.address,
    party.taxId && `ИНН: ${party.taxId}`,
    party.kpp && `КПП: ${party.kpp}`,
  ].filter(Boolean);
}

export function getInvoiceSnapshot(invoice: Invoice): InvoiceSnapshot {
  return invoice.snapshot as InvoiceSnapshot;
}

function buildInvoiceDocumentDefinition(invoice: Invoice) {
  const snapshot = getInvoiceSnapshot(invoice);
  const profile = snapshot.profile ?? {};
  const client = snapshot.client ?? {};
  const entries = snapshot.entries ?? [];
  const isRussianInvoice = profile.region === "RU";
  const isAct = invoice.documentType === "act";
  const vatLabel =
    profile.vatMode === "20"
      ? "НДС 20%"
      : profile.vatMode === "10"
        ? "НДС 10%"
        : "Без НДС";
  const vatRate = Number(profile.vatMode) || 0;
  const vatAmount = invoice.taxAmount || (vatRate ? Math.round((invoice.totalAmount * vatRate) / (100 + vatRate)) : 0);
  const documentDefinition = {
    pageSize: "A4",
    pageMargins: [44, 48, 44, 48],
    defaultStyle: { font: "Roboto", fontSize: 9, color: "#183c35" },
    content: [
      {
        columns: [
          [
            { text: "PIT", style: "brand" },
            { text: isAct ? "АКТ ВЫПОЛНЕННЫХ РАБОТ" : isRussianInvoice ? "СЧЁТ НА ОПЛАТУ" : "Инвойс", style: "title" },
            { text: isRussianInvoice || isAct ? `№ ${invoice.number} от ${formatDate(invoice.issueDate)}` : invoice.number, style: "number" },
          ],
          [
            { text: "Дата выставления", style: "label", alignment: "right" },
            { text: formatDate(invoice.issueDate), alignment: "right" },
            { text: "Срок оплаты", style: "label", alignment: "right", margin: [0, 10, 0, 0] },
            { text: formatDate(invoice.dueDate), alignment: "right" },
          ],
        ],
      },
      ...(isRussianInvoice
        ? [
            {
              table: {
                widths: [110, "*", 82, "*"],
                body: [
                  [
                    { text: "Банк получателя", style: "bankLabel" },
                    { text: profile.bankName || "Не указан" },
                    { text: "БИК", style: "bankLabel" },
                    { text: profile.bankCode || "—" },
                  ],
                  [
                    { text: "Получатель", style: "bankLabel" },
                    { text: profile.displayName || "Не указан" },
                    { text: "р/с", style: "bankLabel" },
                    { text: profile.accountNumber || "—" },
                  ],
                  [
                    { text: "Корр. счёт", style: "bankLabel" },
                    { text: profile.correspondentAccount || "—", colSpan: 3 },
                    {},
                    {},
                  ],
                ],
              },
              layout: {
                hLineColor: () => "#d4dfeb",
                vLineColor: () => "#d4dfeb",
                paddingLeft: () => 6,
                paddingRight: () => 6,
                paddingTop: () => 5,
                paddingBottom: () => 5,
              },
              margin: [0, 24, 0, 0],
            },
          ]
        : []),
      {
        columns: [
          {
            width: "*",
            stack: [
              { text: "Исполнитель", style: "section", margin: [0, 0, 0, 6] },
              { text: (isRussianInvoice ? russianPartyDetails(profile) : details(profile)).join("\n") || "Данные исполнителя не указаны" },
            ],
          },
          {
            width: "*",
            stack: [
              { text: "Заказчик", style: "section", margin: [0, 0, 0, 6] },
              { text: (isRussianInvoice ? russianPartyDetails(client) : clientDetails(client)).join("\n") || "Не указан" },
            ],
          },
        ],
        columnGap: 28,
        margin: [0, 30, 0, 0],
      },
      { text: isAct ? "Выполненные работы" : "Работы и время", style: "section", margin: [0, 25, 0, 8] },
      {
        table: {
          headerRows: 1,
          widths: [65, "*", 55, 65, 65],
          body: [
            ["Дата", "Проект / описание", "Время", "Ставка", "Сумма"].map((text) => ({ text, style: "tableHeader" })),
            ...entries.map((entry) => [
              formatDate(entry.started_at.slice(0, 10)),
              [entry.project_name, entry.description].filter(Boolean).join("\n") || "Рабочая сессия",
              entry.is_manual ? "—" : formatDuration(Number(entry.duration_seconds)),
              entry.is_manual || entry.hourly_rate === null ? "—" : formatMoney(Number(entry.hourly_rate), invoice.currencyCode),
              formatMoney(Number(entry.amount), invoice.currencyCode),
            ]),
          ],
        },
        layout: {
          hLineColor: () => "#dce7e1",
          vLineColor: () => "#dce7e1",
          paddingLeft: () => 6,
          paddingRight: () => 6,
          paddingTop: () => 6,
          paddingBottom: () => 6,
        },
      },
      ...(profile.paymentUrl
        ? [
            {
              columns: [
                { text: "Оплатить по ссылке", style: "section", margin: [0, 24, 0, 0] },
                { qr: profile.paymentUrl, fit: 68, alignment: "right" },
              ],
            },
            { text: profile.paymentUrl, style: "footnote", alignment: "right", margin: [0, 3, 0, 0] },
          ]
        : []),
      {
        columns: [
          {
            stack: [
              { text: vatRate ? "Итого с НДС" : "Итого", style: "totalLabel", alignment: "right" },
              ...(isRussianInvoice ? [{ text: vatRate ? `В том числе ${vatLabel}: ${formatMoney(vatAmount, invoice.currencyCode)}` : vatLabel, style: "footnote", alignment: "right", margin: [0, 3, 0, 0] }] : []),
            ],
          },
          { text: formatMoney(invoice.totalAmount, invoice.currencyCode), style: "total", width: 115, alignment: "right" },
        ],
        margin: [0, 18, 0, 0],
      },
      ...(isRussianInvoice && profile.paymentPurpose
        ? [{ text: `Назначение платежа: ${profile.paymentPurpose}`, style: "footnote", margin: [0, 14, 0, 0] }]
        : []),
      ...(isRussianInvoice
        ? [
            {
              text: `Всего наименований: ${entries.length}, на сумму ${formatMoney(invoice.totalAmount, invoice.currencyCode)}. ${vatLabel}.`,
              style: "footnote",
              margin: [0, 12, 0, 0],
            },
            {
              text: `Сумма прописью: ${russianAmountInWords(invoice.totalAmount)}.`,
              style: "footnote",
              margin: [0, 5, 0, 0],
            },
            {
              columns: isAct
                ? [
                    { text: "Исполнитель\n________________ / __________________", style: "signatureLabel" },
                    { text: "Заказчик\n________________ / __________________", style: "signatureLabel", alignment: "right" },
                  ]
                : [
                    { text: "Генеральный директор", style: "signatureLabel" },
                    { text: "________________ / __________________", style: "signatureLine", alignment: "right" },
                  ],
              margin: [0, 44, 0, 0],
            },
            ...(isAct
              ? []
              : [{ columns: [{ text: "Главный бухгалтер", style: "signatureLabel" }, { text: "________________ / __________________", style: "signatureLine", alignment: "right" }], margin: [0, 18, 0, 0] }]),
          ]
        : []),
      { text: "Документ создан локально в PIT.", style: "footnote", margin: [0, 38, 0, 0] },
    ],
    styles: {
      brand: { fontSize: 14, bold: true, color: "#1e685b" },
      title: { fontSize: 25, bold: true, margin: [0, 6, 0, 0] },
      number: { color: "#70857e", margin: [0, 3, 0, 0] },
      label: { fontSize: 8, color: "#70857e" },
      section: { fontSize: 11, bold: true, color: "#1e685b" },
      tableHeader: { bold: true, color: "#49675d", fillColor: "#edf5f1" },
      bankLabel: { bold: true, color: "#49675d", fillColor: "#f1f5fa" },
      totalLabel: { fontSize: 11, bold: true },
      total: { fontSize: 14, bold: true, color: "#1e685b" },
      footnote: { fontSize: 8, color: "#70857e" },
      signatureLabel: { fontSize: 9, bold: true },
      signatureLine: { fontSize: 9, color: "#49675d" },
    },
  };
  return documentDefinition;
}

export async function exportInvoicePdf(invoice: Invoice, attachedAct?: Invoice) {
  const documentDefinition = buildInvoiceDocumentDefinition(invoice) as any;
  if (attachedAct) {
    const actDefinition = buildInvoiceDocumentDefinition(attachedAct) as any;
    documentDefinition.content = [
      ...documentDefinition.content,
      { text: "", pageBreak: "before" },
      ...actDefinition.content,
    ];
  }
  const filePath = await save({
    defaultPath: `${invoice.number}.pdf`,
    filters: [{ name: "PDF", extensions: ["pdf"] }],
  });
  if (!filePath) return false;

  const blob = await pdfMake.createPdf(documentDefinition as any).getBlob();
  await writeFile(filePath, new Uint8Array(await blob.arrayBuffer()));
  await invoke("open_pdf_file", { path: filePath });
  // Explorer can keep the reveal command pending on Windows. Do not let it block
  // a successfully generated document or its automatic opening.
  void revealItemInDir(filePath).catch((error) =>
    console.warn("Не удалось показать PDF в папке.", error),
  );
  return filePath;
}
