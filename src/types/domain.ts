export type BillingType = "hourly" | "fixed";
export type ProjectStatus = "active" | "archived";

export type Client = {
  id: string;
  name: string;
  contactName: string;
  email: string | null;
  phone: string | null;
  address: string;
  countryCode: string | null;
  taxId: string;
  kpp: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  correspondentAccount: string;
  iban: string;
  swift: string;
};

export type ClientInput = {
  name: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  kpp: string;
  bankName: string;
  bankCode: string;
  accountNumber: string;
  correspondentAccount: string;
  iban: string;
  swift: string;
};

export type Project = {
  id: string;
  clientId: string | null;
  clientName: string | null;
  name: string;
  color: string;
  billingType: BillingType;
  hourlyRate: number | null;
  currencyCode: string;
  budgetAmount: number | null;
  status: ProjectStatus;
  trackedSeconds: number;
  earnedAmount: number;
};

export type ProjectInput = {
  name: string;
  clientId: string | null;
  newClientName: string;
  color: string;
  billingType: BillingType;
  hourlyRate: number | null;
  currencyCode: string;
  budgetAmount: number | null;
};
