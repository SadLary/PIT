import { openUrl } from "@tauri-apps/plugin-opener";

export async function openEmailDraft(input: {
  email: string;
  subject: string;
  body: string;
}) {
  const url = `mailto:${encodeURIComponent(input.email)}?subject=${encodeURIComponent(input.subject)}&body=${encodeURIComponent(input.body)}`;
  await openUrl(url);
}

export async function openWhatsAppDraft(phone: string, text: string) {
  const normalizedPhone = phone.replace(/[^\d]/g, "");
  if (!normalizedPhone) throw new Error("У клиента не указан номер телефона.");
  await openUrl(`https://wa.me/${normalizedPhone}?text=${encodeURIComponent(text)}`);
}
