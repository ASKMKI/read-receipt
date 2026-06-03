import type { AccountTitle, CompanySettings, JournalEntry, Receipt } from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, options);

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `API request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

export async function uploadReceipts(files: File[]): Promise<Receipt[]> {
  const formData = new FormData();
  files.forEach((file) => formData.append("files", file));

  return request<Receipt[]>("/api/receipts/upload", {
    method: "POST",
    body: formData
  });
}

export async function getReceipts(): Promise<Receipt[]> {
  return request<Receipt[]>("/api/receipts");
}

export async function getAccountTitles(): Promise<AccountTitle[]> {
  return request<AccountTitle[]>("/api/account-titles");
}

export async function getCompanySettings(): Promise<CompanySettings> {
  return request<CompanySettings>("/api/company-settings");
}

export async function updateCompanySettings(settings: CompanySettings): Promise<CompanySettings> {
  return request<CompanySettings>("/api/company-settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings)
  });
}

export async function updateJournalEntry(entry: JournalEntry): Promise<JournalEntry> {
  return request<JournalEntry>(`/api/journal-entries/${entry.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry)
  });
}

export async function confirmReceipt(receiptId: string): Promise<Receipt> {
  return request<Receipt>(`/api/receipts/${receiptId}/confirm`, {
    method: "POST"
  });
}

export async function downloadCsvUrl(): Promise<string> {
  return `${API_BASE}/api/csv-exports`;
}
