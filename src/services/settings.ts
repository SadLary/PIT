import { getDatabase } from "@/services/database";

export type UserProfile = {
  displayName: string;
  email: string;
  phone: string;
  address: string;
  defaultHourlyRate: number;
  currencyCode: string;
  region: "RU" | "KZ" | "INTL";
  businessType: "self_employed" | "ip" | "llc";
  taxId: string;
  kpp: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  correspondentAccount: string;
  iban: string;
  swift: string;
  paymentUrl: string;
  vatMode: "none" | "10" | "20";
  paymentPurpose: string;
  idleDetectionEnabled: boolean;
  idleThresholdMinutes: number;
};

export const defaultProfile: UserProfile = {
  displayName: "",
  email: "",
  phone: "",
  address: "",
  defaultHourlyRate: 0,
  currencyCode: "RUB",
  region: "RU",
  businessType: "self_employed",
  taxId: "",
  kpp: "",
  bankName: "",
  bankCode: "",
  accountNumber: "",
  correspondentAccount: "",
  iban: "",
  swift: "",
  paymentUrl: "",
  vatMode: "none",
  paymentPurpose: "Оплата услуг по договору",
  idleDetectionEnabled: false,
  idleThresholdMinutes: 10,
};

export async function loadUserProfile() {
  const database = await getDatabase();
  const rows = await database.select<{ value_json: string }[]>(
    "SELECT value_json FROM user_settings WHERE key = $1",
    ["profile"],
  );
  if (!rows[0]) return { ...defaultProfile };
  return {
    ...defaultProfile,
    ...JSON.parse(rows[0].value_json),
  } as UserProfile;
}

export async function saveUserProfile(profile: UserProfile) {
  const database = await getDatabase();
  await database.execute(
    `INSERT INTO user_settings (key, value_json, updated_at) VALUES ($1, $2, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = CURRENT_TIMESTAMP`,
    ["profile", JSON.stringify(profile)],
  );
}
