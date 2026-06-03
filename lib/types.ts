export type ReceiptStatus = "queued" | "processing" | "review" | "confirmed" | "failed";

export type AccountTitle = {
  id: string;
  title_name: string;
  code: number;
};

export type JournalEntry = {
  id: string;
  receipt_id: string;
  date: string;
  amount: number;
  tax_amount: number;
  tax_category: string;
  account_title_id: string;
  memo: string;
  confidence: number;
  ai_reason: string;
  credit_account: string;
};

export type Receipt = {
  id: string;
  file_name: string;
  img_url: string;
  status: ReceiptStatus;
  vendor: string;
  ocr_text: string;
  created_at: string;
  journal_entry?: JournalEntry;
};

export type CompanySettings = {
  company_name: string;
  default_credit_account: string;
  force_mappings: Array<{
    vendor_keyword: string;
    account_title_id: string;
  }>;
};
