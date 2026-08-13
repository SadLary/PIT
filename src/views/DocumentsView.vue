<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import PageHeader from "@/components/PageHeader.vue";
import {
  createInvoice,
  createActFromInvoice,
  listInvoices,
  updateInvoiceStatus,
  type Invoice,
  type ManualInvoiceLine,
} from "@/services/invoices";
import { exportInvoicePdf } from "@/services/invoicePdf";
import { listClients } from "@/services/projects";
import {
  listReceivables,
  registerPayment,
  type ReceivableInvoice,
} from "@/services/payments";
import { openEmailDraft, openWhatsAppDraft } from "@/services/communications";
import type { Client } from "@/types/domain";
const invoices = ref<Invoice[]>([]);
const clients = ref<Client[]>([]);
const showForm = ref(false);
const clientId = ref("");
const dueDate = ref("");
const periodFrom = ref("");
const periodTo = ref("");
const manualLines = ref<{ kind: ManualInvoiceLine["kind"]; description: string; amount: string }[]>([]);
const message = ref("");
const saving = ref(false);
const exportingId = ref<string | null>(null);
const receivables = ref<ReceivableInvoice[]>([]);
const filterStatus = ref<"all" | ReceivableInvoice["status"]>("all");
const selectedPayment = ref<ReceivableInvoice | null>(null);
const reminderInvoice = ref<ReceivableInvoice | null>(null);
const reminderText = ref("");
const paymentAmount = ref("");
const paymentDate = ref(new Date().toISOString().slice(0, 10));
const paymentNote = ref("");
const paymentSaving = ref(false);
const totalDrafts = computed(() =>
  invoices.value
    .filter((i) => i.documentType === "invoice" && i.status === "draft")
    .reduce((s, i) => s + i.totalAmount, 0),
);
const money = (a: number, c = "RUB") =>
  new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: c,
    maximumFractionDigits: 2,
  }).format(a / 100);
function decimalOnly(value: string) { return value.replace(/[^\d,.\s-]/g, ""); }
async function load() {
  [invoices.value, clients.value, receivables.value] = await Promise.all([
    listInvoices(),
    listClients(),
    listReceivables(),
  ]);
}
function receivable(invoice: Invoice) {
  return receivables.value.find((item) => item.id === invoice.id);
}
const filteredInvoices = computed(() =>
  invoices.value
    .filter((invoice) => invoice.documentType === "invoice")
    .filter((invoice) => filterStatus.value === "all" || receivable(invoice)?.status === filterStatus.value),
);
async function create() {
  saving.value = true;
  try {
    const lines = manualLines.value.map((line) => ({
      kind: line.kind,
      description: line.description,
      amount: Math.round(Number(line.amount.replace(",", ".")) * 100),
    }));
    const invoiceId = await createInvoice(clientId.value, dueDate.value, lines, { from: periodFrom.value, to: periodTo.value });
    await load();
    const invoice = invoices.value.find((item) => item.id === invoiceId);
    if (invoice) {
      await createActFromInvoice(invoice);
    }
    showForm.value = false;
    clientId.value = "";
    dueDate.value = "";
    periodFrom.value = "";
    periodTo.value = "";
    manualLines.value = [];
    message.value = "Черновик счёта и акт выполненных работ созданы.";
    await load();
  } catch (e) {
    message.value =
      e instanceof Error ? e.message : "Не удалось создать инвойс.";
  } finally {
    saving.value = false;
  }
}
function addManualLine() {
  manualLines.value.push({ kind: "service", description: "", amount: "" });
}
function removeManualLine(index: number) {
  manualLines.value.splice(index, 1);
}
async function download(invoice: Invoice) {
  exportingId.value = invoice.id;
  try {
    const act = invoices.value.find((item) => item.documentType === "act" && item.sourceInvoiceId === invoice.id);
    const saved = await exportInvoicePdf(invoice, act);
    if (saved) message.value = act ? `Счёт ${invoice.number} и акт сохранены в одном PDF.` : `Счёт ${invoice.number} сохранён в PDF.`;
  } catch (error) {
    message.value =
      error instanceof Error ? error.message : "Не удалось сформировать PDF.";
  } finally {
    exportingId.value = null;
  }
}
async function markAsSent(invoice: Invoice) {
  try {
    await updateInvoiceStatus(invoice.id, "sent");
    message.value = `${invoice.number} отмечен как отправленный.`;
    await load();
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Не удалось обновить статус.";
  }
}
function openPayment(invoice: ReceivableInvoice) {
  selectedPayment.value = invoice;
  paymentAmount.value = (invoice.outstandingAmount / 100).toFixed(2);
  paymentDate.value = new Date().toISOString().slice(0, 10);
  paymentNote.value = "";
}
async function savePayment() {
  if (!selectedPayment.value) return;
  paymentSaving.value = true;
  try {
    await registerPayment({
      invoiceId: selectedPayment.value.id,
      amount: Math.round(Number(paymentAmount.value.replace(",", ".")) * 100),
      currencyCode: selectedPayment.value.currencyCode,
      paidAt: paymentDate.value,
      note: paymentNote.value,
    });
    selectedPayment.value = null;
    message.value = "Оплата сохранена локально.";
    await load();
  } catch (error) {
    message.value = error instanceof Error ? error.message : "Не удалось сохранить оплату.";
  } finally {
    paymentSaving.value = false;
  }
}
function openReminder(invoice: ReceivableInvoice) {
  reminderInvoice.value = invoice;
  const deadline = invoice.dueDate ? ` Срок оплаты: ${invoice.dueDate}.` : "";
  reminderText.value = `Здравствуйте${invoice.clientName ? `, ${invoice.clientName}` : ""}! Напоминаю об оплате инвойса ${invoice.number} на сумму ${money(invoice.outstandingAmount, invoice.currencyCode)}.${deadline} Буду признателен за подтверждение срока оплаты.`;
}
async function copyReminder() {
  try {
    await navigator.clipboard.writeText(reminderText.value);
    message.value = "Текст напоминания скопирован.";
  } catch {
    message.value = "Не удалось скопировать текст автоматически. Скопируйте его вручную.";
  }
}
async function sendByEmail() {
  if (!reminderInvoice.value?.clientEmail) return (message.value = "У клиента не указан email.");
  await openEmailDraft({ email: reminderInvoice.value.clientEmail, subject: `Напоминание об оплате ${reminderInvoice.value.number}`, body: reminderText.value });
}
async function sendByWhatsApp() {
  if (!reminderInvoice.value?.clientPhone) return (message.value = "У клиента не указан телефон.");
  await openWhatsAppDraft(reminderInvoice.value.clientPhone, reminderText.value);
}
onMounted(load);
</script>
<template>
  <div class="documents-header">
    <PageHeader
      eyebrow="Счета и акты"
      title="Счета"
      description="Создавайте инвойсы, контролируйте оплаты и отправляйте напоминания."
    />
    <button class="primary-button new-invoice-button" @click="showForm = true">
      + Новый инвойс
    </button>
  </div>
  <section class="summary card">
    <span>Черновики</span><strong>{{ money(totalDrafts) }}</strong
    ><small>на основе невыставленного времени</small>
  </section>
  <div class="invoice-filters" aria-label="Фильтр счетов">
    <button :class="{ active: filterStatus === 'all' }" @click="filterStatus = 'all'">Все</button>
    <button :class="{ active: filterStatus === 'draft' }" @click="filterStatus = 'draft'">Черновики</button>
    <button :class="{ active: filterStatus === 'sent' }" @click="filterStatus = 'sent'">Ожидают оплату</button>
    <button :class="{ active: filterStatus === 'partial' }" @click="filterStatus = 'partial'">Частично</button>
    <button :class="{ active: filterStatus === 'paid' }" @click="filterStatus = 'paid'">Оплачены</button>
    <button :class="{ active: filterStatus === 'overdue' }" @click="filterStatus = 'overdue'">Просрочены</button>
  </div>
  <p v-if="message" class="message">{{ message }}</p>
  <section v-if="!invoices.length" class="card empty">
    Инвойсов пока нет.
  </section>
  <section v-else-if="filteredInvoices.length" class="card invoices">
    <article v-for="invoice in filteredInvoices" :key="invoice.id">
      <div>
        <strong>{{ invoice.number }}</strong>
        <p>
          {{ invoice.clientName || "Без клиента" }} · {{ invoice.issueDate }}
        </p>
      </div>
      <span :class="['status', invoice.documentType === 'act' ? 'act' : receivable(invoice)?.status]">{{ invoice.documentType === "act" ? "Акт" : receivable(invoice)?.status === "sent" ? "Ожидает оплаты" : receivable(invoice)?.status === "paid" ? "Оплачен" : receivable(invoice)?.status === "partial" ? "Частично оплачен" : receivable(invoice)?.status === "overdue" ? "Просрочен" : "Черновик" }}</span>
      <div class="invoice-amount"><strong>{{ money(invoice.documentType === "act" ? invoice.totalAmount : receivable(invoice)?.paidAmount || receivable(invoice)?.outstandingAmount || invoice.totalAmount, invoice.currencyCode) }}</strong></div>
      <div class="invoice-actions">
        <button
          class="primary-button"
          :disabled="exportingId === invoice.id"
          @click="download(invoice)"
        >
          {{ exportingId === invoice.id ? "Готовим…" : "PDF" }}
        </button>
        <button v-if="invoice.documentType === 'invoice' && receivable(invoice)?.status === 'overdue' && invoice.status !== 'draft'" class="primary-button" @click="openReminder(receivable(invoice)!)">Напомнить</button>
        <button v-if="invoice.documentType === 'invoice' && invoice.status === 'draft'" class="primary-button" @click="markAsSent(invoice)">Отправить</button>
        <button v-else-if="invoice.documentType === 'invoice' && receivable(invoice)?.outstandingAmount" class="primary-button" @click="openPayment(receivable(invoice)!)">Учесть оплату</button>
      </div>
    </article>
  </section>
  <section v-else class="card empty">По выбранному фильтру инвойсов нет.</section>
  <Transition name="modal">
    <div v-if="showForm" class="backdrop" @mousedown.self="showForm = false">
      <form class="form" @submit.prevent="create">
      <h2>Новый инвойс</h2>
      <label
        >Клиент<select v-model="clientId" required>
          <option value="">Выберите клиента</option>
          <option v-for="client in clients" :key="client.id" :value="client.id">
            {{ client.name }}
          </option>
        </select></label
      ><label>Срок оплаты<input v-model="dueDate" type="date" /></label>
      <div class="form-period"><label>Период с<input v-model="periodFrom" type="date" /></label><label>по<input v-model="periodTo" type="date" /></label></div>
      <section class="manual-lines">
        <div class="manual-lines-header"><strong>Дополнительные строки</strong><button type="button" @click="addManualLine">+ Добавить</button></div>
        <div v-for="(line, index) in manualLines" :key="index" class="manual-line">
          <select v-model="line.kind"><option value="service">Услуга</option><option value="expense">Расход</option><option value="discount">Скидка</option><option value="tax">Налог</option></select>
          <input v-model="line.description" placeholder="Описание" />
          <input v-model="line.amount" inputmode="decimal" placeholder="Сумма" @input="line.amount = decimalOnly(line.amount)" />
          <button type="button" aria-label="Удалить строку" @click="removeManualLine(index)">×</button>
        </div>
      </section>
      <footer>
        <button type="button" @click="showForm = false">Отмена</button
        ><button class="primary-button" :disabled="saving">Создать</button>
      </footer>
      </form>
    </div>
  </Transition>
  <Transition name="modal">
    <div v-if="selectedPayment" class="backdrop" @mousedown.self="selectedPayment = null">
      <form class="form" @submit.prevent="savePayment">
      <h2>Учесть оплату</h2>
      <p>{{ selectedPayment.number }} · остаток {{ money(selectedPayment.outstandingAmount, selectedPayment.currencyCode) }}</p>
      <label>Сумма<input v-model="paymentAmount" inputmode="decimal" required @input="paymentAmount = decimalOnly(paymentAmount)" /></label>
      <label>Дата оплаты<input v-model="paymentDate" type="date" required /></label>
      <label>Комментарий<input v-model="paymentNote" placeholder="Например, перевод по СБП" /></label>
      <footer><button type="button" @click="selectedPayment = null">Отмена</button><button class="primary-button" :disabled="paymentSaving">Сохранить</button></footer>
      </form>
    </div>
  </Transition>
  <Transition name="modal">
    <div v-if="reminderInvoice" class="backdrop" @mousedown.self="reminderInvoice = null">
      <section class="form reminder-modal">
      <header><div><h2>Напоминание об оплате</h2><p>{{ reminderInvoice.number }} · остаток {{ money(reminderInvoice.outstandingAmount, reminderInvoice.currencyCode) }}</p></div><button @click="reminderInvoice = null">Закрыть</button></header>
      <textarea v-model="reminderText" aria-label="Текст напоминания" rows="7" />
      <footer class="reminder-actions"><button @click="copyReminder">Копировать</button><button :disabled="!reminderInvoice.clientEmail" @click="sendByEmail">Email</button><button class="primary-button" :disabled="!reminderInvoice.clientPhone" @click="sendByWhatsApp">WhatsApp</button></footer>
      </section>
    </div>
  </Transition>
</template>
<style scoped>
.summary {
  display: grid;
  gap: 5px;
  max-width: 300px;
}
.documents-header :deep(.page-header) {
  margin-bottom: 12px;
}
.new-invoice-button {
  margin-bottom: 26px;
}
.invoice-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 22px 0 0;
}
.invoice-filters button {
  border: 1px solid #dbe4f0;
  border-radius: 999px;
  padding: 7px 11px;
  background: #fff;
  color: #506f96;
  font-size: 12px;
  font-weight: 700;
}
.invoice-filters button.active {
  border-color: #3e6f9f;
  background: #e7f0fb;
  color: #315c88;
}
.summary span,
.summary small,
.invoices p {
  color: #71849e;
  font-size: 12px;
}
.summary strong {
  font-size: 25px;
}
.message {
  color: #3e6f9f;
  font-weight: 700;
}
.empty {
  min-height: 180px;
  display: grid;
  place-items: center;
  color: #71867f;
}
.invoices {
  display: grid;
  gap: 5px;
  margin-top: 30px;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}
.invoices article {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) 110px 90px minmax(280px, 360px);
  align-items: center;
  gap: 16px;
  padding: 17px 20px;
  border: 1px solid #dce5f0;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 3px 12px #26466f08;
}
.invoice-actions {
  display: flex;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
.invoice-actions button,
.preview-card header button {
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  background: #fff;
  color: #506f96;
  padding: 7px 10px;
  font-weight: 700;
}
.invoice-actions button {
  padding: 8px 10px;
  font-size: 13px;
  white-space: nowrap;
}
.invoice-actions .primary-button {
  border-color: #3e6f9f;
  background: #3e6f9f;
  color: #fff;
}
.invoices p {
  margin: 4px 0 0;
}
.invoice-amount {
  text-align: right;
}
.status {
  justify-self: center;
  background: #f4edc7;
  color: #79641c;
  padding: 4px 8px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 700;
}
.status.sent {
  background: #e8f0f8;
  color: #336f9b;
}
.status.partial {
  background: #f4edc7;
  color: #79641c;
}
.status.paid {
  background: #e7f0fb;
  color: #426d9e;
}
.status.act { background: #eee9fa; color: #67538f; }
.backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  background: #1e365a66;
}
.form {
  width: min(100% - 40px, 480px);
  background: #fff;
  border-radius: 17px;
  padding: 25px;
}
.form h2 {
  margin: 0 0 18px;
}
.form p {
  margin: 7px 0 18px;
  color: #71849e;
  font-size: 12px;
}
.form label {
  display: grid;
  gap: 7px;
  margin-top: 14px;
  color: #506986;
  font-size: 13px;
  font-weight: 700;
}
.form-period { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.form input,
.form select {
  border: 1px solid #dce7e1;
  border-radius: 8px;
  padding: 10px;
}
.form footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
}
.manual-lines { display: grid; gap: 8px; margin-top: 20px; }
.manual-lines-header { display: flex; align-items: center; justify-content: space-between; color: #506986; font-size: 13px; }
.manual-lines-header button { border: 0; background: none; color: #3e6f9f; font-weight: 700; }
.manual-line { display: grid; grid-template-columns: 100px minmax(0, 1fr) 82px 28px; gap: 7px; align-items: center; }
.manual-line input, .manual-line select { min-width: 0; }
.manual-line button { border: 0; background: none; color: #a54332; font-size: 20px; }
.form footer button:first-child {
  border: 0;
  background: none;
  color: #607a99;
  font-weight: 700;
}
.preview-card {
  width: min(100% - 40px, 620px);
  max-height: min(760px, calc(100vh - 40px));
  overflow: auto;
  background: #fff;
  border-radius: 17px;
  padding: 25px;
}
.preview-card header,
.preview-card footer,
.preview-card dl,
.preview-lines p {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.preview-card h2,
.preview-card p {
  margin: 0;
}
.preview-card header span,
.preview-card header p,
.preview-card dt {
  color: #70857e;
  font-size: 12px;
}
.preview-card dl {
  margin: 24px 0 10px;
}
.preview-card dl div {
  display: grid;
  gap: 4px;
}
.preview-card dd {
  margin: 0;
  font-weight: 700;
}
.preview-lines {
  border-top: 1px solid #edf1ee;
  border-bottom: 1px solid #edf1ee;
  margin-top: 16px;
}
.preview-lines p {
  padding: 11px 0;
  border-bottom: 1px solid #edf1ee;
}
.preview-lines p:last-child {
  border: 0;
}
.preview-card footer {
  align-items: center;
  margin-top: 20px;
}
.history-modal header,
.history-list article,
.reminder-modal header {
  display: flex;
  justify-content: space-between;
  gap: 16px;
}
.history-modal header,
.reminder-modal header { align-items: flex-start; }
.history-modal header h2,
.reminder-modal header h2 { margin-bottom: 0; }
.history-modal header p,
.reminder-modal header p { margin: 5px 0 18px; }
.history-modal header button,
.reminder-modal header button {
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  padding: 7px 10px;
  background: #fff;
  color: #506f96;
  font-weight: 700;
}
.history-list { margin-top: 20px; border-top: 1px solid #edf2f8; }
.history-list article { padding: 12px 0; border-bottom: 1px solid #edf2f8; }
.history-list article div { display: grid; gap: 4px; }
.history-list span,
.empty-history { color: #71849e; font-size: 12px; }
.empty-history { margin: 28px 0 8px; }
.reminder-modal textarea {
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  padding: 10px;
  font: inherit;
  line-height: 1.45;
}
.form footer.reminder-actions button {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  border: 1px solid #dbe4f0;
  border-radius: 8px;
  padding: 8px 12px;
  background: #fff;
  color: #506f96;
  font-size: 13px;
  font-weight: 700;
  white-space: nowrap;
}
.form footer.reminder-actions .primary-button {
  border-color: #3e6f9f;
  background: #3e6f9f;
  color: #fff;
}
.reminder-actions button:disabled { cursor: not-allowed; opacity: 0.45; }
@media (max-width: 920px) {
  .invoices article { grid-template-columns: 1fr auto; }
  .status { justify-self: end; }
  .invoice-actions { grid-column: 1 / -1; justify-content: flex-start; }
}
</style>
