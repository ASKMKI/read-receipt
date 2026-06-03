"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RefreshCcw,
  Save,
  Settings,
  UploadCloud
} from "lucide-react";
import { ChangeEvent, DragEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  confirmReceipt,
  downloadCsvUrl,
  getAccountTitles,
  getCompanySettings,
  getReceipts,
  updateCompanySettings,
  updateJournalEntry,
  uploadReceipts
} from "@/lib/api";
import type { AccountTitle, CompanySettings, JournalEntry, Receipt } from "@/lib/types";

const statusLabel: Record<Receipt["status"], string> = {
  queued: "待機",
  processing: "解析中",
  review: "要確認",
  confirmed: "確定",
  failed: "失敗"
};

function yen(value: number) {
  return new Intl.NumberFormat("ja-JP", { style: "currency", currency: "JPY" }).format(value);
}

export default function Home() {
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [accountTitles, setAccountTitles] = useState<AccountTitle[]>([]);
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const refresh = useCallback(async () => {
    const [nextReceipts, titles, companySettings] = await Promise.all([
      getReceipts(),
      getAccountTitles(),
      getCompanySettings()
    ]);
    setReceipts(nextReceipts);
    setAccountTitles(titles);
    setSettings(companySettings);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh().catch((err: Error) => setError(err.message));
  }, [refresh]);

  useEffect(() => {
    if (!receipts.some((receipt) => receipt.status === "queued" || receipt.status === "processing")) {
      return;
    }
    const timer = window.setInterval(() => {
      refresh().catch((err: Error) => setError(err.message));
    }, 1200);
    return () => window.clearInterval(timer);
  }, [receipts, refresh]);

  const summary = useMemo(() => {
    const review = receipts.filter((receipt) => receipt.status === "review").length;
    const confirmed = receipts.filter((receipt) => receipt.status === "confirmed").length;
    const total = receipts.reduce((sum, receipt) => sum + (receipt.journal_entry?.amount ?? 0), 0);
    return { review, confirmed, total };
  }, [receipts]);

  async function handleFiles(files: FileList | File[]) {
    const selected = Array.from(files).filter((file) => file.type.startsWith("image/") || file.type === "application/pdf");
    if (selected.length === 0) {
      setError("画像またはPDFを選択してください。");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const uploaded = await uploadReceipts(selected);
      setReceipts((current) => [...uploaded, ...current]);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "アップロードに失敗しました。");
    } finally {
      setBusy(false);
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    void handleFiles(event.dataTransfer.files);
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) {
      void handleFiles(event.target.files);
      event.target.value = "";
    }
  }

  async function patchEntry(receipt: Receipt, patch: Partial<JournalEntry>) {
    if (!receipt.journal_entry) return;
    const updated = await updateJournalEntry({ ...receipt.journal_entry, ...patch });
    setReceipts((current) =>
      current.map((item) => (item.id === receipt.id ? { ...item, journal_entry: updated } : item))
    );
  }

  async function confirm(receiptId: string) {
    const updated = await confirmReceipt(receiptId);
    setReceipts((current) => current.map((item) => (item.id === receiptId ? updated : item)));
  }

  async function saveSettings() {
    if (!settings) return;
    setSettings(await updateCompanySettings(settings));
    setShowSettings(false);
  }

  async function exportCsv() {
    window.location.href = await downloadCsvUrl();
  }

  return (
    <main className="min-h-screen">
      <header className="border-b border-line bg-white/75">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-5 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-semibold text-accent">Read Receipt</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-normal text-ink">領収書AI仕訳レビュー</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink hover:border-accent"
              onClick={() => void refresh()}
              title="更新"
            >
              <RefreshCcw size={16} />
              更新
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm font-semibold text-ink hover:border-accent"
              onClick={() => setShowSettings((value) => !value)}
              title="会社設定"
            >
              <Settings size={16} />
              会社設定
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-accent px-4 text-sm font-semibold text-white hover:bg-[#176455]"
              onClick={() => void exportCsv()}
              title="CSVダウンロード"
            >
              <Download size={16} />
              CSV出力
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-5 px-5 py-6 lg:grid-cols-[340px_1fr]">
        <aside className="space-y-5">
          <label
            onDragOver={(event) => event.preventDefault()}
            onDrop={onDrop}
            className="flex min-h-[220px] cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-accent/50 bg-white p-6 text-center shadow-sm hover:border-accent"
          >
            {busy ? <Loader2 className="animate-spin text-accent" size={38} /> : <UploadCloud className="text-accent" size={38} />}
            <span className="mt-4 text-base font-semibold text-ink">領収書PDF/画像をドロップ</span>
            <span className="mt-2 text-sm text-ink/65">複数ファイルをまとめて解析できます</span>
            <input className="sr-only" type="file" multiple accept="image/*,application/pdf" onChange={onFileChange} />
          </label>

          <section className="rounded-lg border border-line bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-ink">処理状況</h2>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-paper p-3">
                <p className="text-xl font-semibold">{summary.review}</p>
                <p className="mt-1 text-xs text-ink/65">要確認</p>
              </div>
              <div className="rounded-md bg-paper p-3">
                <p className="text-xl font-semibold">{summary.confirmed}</p>
                <p className="mt-1 text-xs text-ink/65">確定</p>
              </div>
              <div className="rounded-md bg-paper p-3">
                <p className="text-xl font-semibold">{receipts.length}</p>
                <p className="mt-1 text-xs text-ink/65">総件数</p>
              </div>
            </div>
            <div className="mt-4 rounded-md border border-line p-3">
              <p className="text-xs font-semibold text-ink/65">仕訳合計</p>
              <p className="mt-1 text-xl font-semibold text-ink">{yen(summary.total)}</p>
            </div>
          </section>

          {showSettings && settings ? (
            <section className="rounded-lg border border-line bg-white p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-ink">会社設定・科目マスタ</h2>
              <label className="mt-4 block text-xs font-semibold text-ink/70">
                会社名
                <input
                  className="mt-1 h-10 w-full rounded-md border border-line px-3 outline-none focus:shadow-focus"
                  value={settings.company_name}
                  onChange={(event) => setSettings({ ...settings, company_name: event.target.value })}
                />
              </label>
              <label className="mt-3 block text-xs font-semibold text-ink/70">
                貸方勘定科目
                <input
                  className="mt-1 h-10 w-full rounded-md border border-line px-3 outline-none focus:shadow-focus"
                  value={settings.default_credit_account}
                  onChange={(event) => setSettings({ ...settings, default_credit_account: event.target.value })}
                />
              </label>
              <div className="mt-4">
                <p className="text-xs font-semibold text-ink/70">強制マッピング</p>
                <div className="mt-2 space-y-2">
                  {settings.force_mappings.map((mapping, index) => (
                    <div className="grid grid-cols-[1fr_1fr] gap-2" key={`${mapping.vendor_keyword}-${index}`}>
                      <input
                        className="h-9 rounded-md border border-line px-2 text-sm outline-none focus:shadow-focus"
                        value={mapping.vendor_keyword}
                        onChange={(event) => {
                          const next = [...settings.force_mappings];
                          next[index] = { ...mapping, vendor_keyword: event.target.value };
                          setSettings({ ...settings, force_mappings: next });
                        }}
                      />
                      <select
                        className="h-9 rounded-md border border-line px-2 text-sm outline-none focus:shadow-focus"
                        value={mapping.account_title_id}
                        onChange={(event) => {
                          const next = [...settings.force_mappings];
                          next[index] = { ...mapping, account_title_id: event.target.value };
                          setSettings({ ...settings, force_mappings: next });
                        }}
                      >
                        {accountTitles.map((title) => (
                          <option key={title.id} value={title.id}>
                            {title.title_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-ink px-4 text-sm font-semibold text-white"
                onClick={() => void saveSettings()}
              >
                <Save size={16} />
                保存
              </button>
            </section>
          ) : null}
        </aside>

        <section className="min-w-0">
          {error ? (
            <div className="mb-4 flex items-center gap-2 rounded-md border border-warning/40 bg-[#fff7ed] px-4 py-3 text-sm text-ink">
              <AlertTriangle size={18} className="text-warning" />
              {error}
            </div>
          ) : null}

          <div className="overflow-hidden rounded-lg border border-line bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-sm font-semibold text-ink">仕訳レビュー</h2>
              <div className="inline-flex items-center gap-2 text-xs text-ink/65">
                <FileSpreadsheet size={15} />
                弥生会計 仕訳日記帳CSV
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse text-sm">
                <thead className="bg-paper text-left text-xs font-semibold text-ink/70">
                  <tr>
                    <th className="px-3 py-3">状態</th>
                    <th className="px-3 py-3">日付</th>
                    <th className="px-3 py-3">店舗</th>
                    <th className="px-3 py-3">借方科目</th>
                    <th className="px-3 py-3 text-right">金額</th>
                    <th className="px-3 py-3">税区分</th>
                    <th className="px-3 py-3">摘要</th>
                    <th className="px-3 py-3">AI確信度</th>
                    <th className="px-3 py-3">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-ink/60">
                        領収書をアップロードすると解析結果がここに表示されます。
                      </td>
                    </tr>
                  ) : (
                    receipts.map((receipt) => (
                      <ReceiptRow
                        key={receipt.id}
                        receipt={receipt}
                        accountTitles={accountTitles}
                        onPatch={(patch) => void patchEntry(receipt, patch)}
                        onConfirm={() => void confirm(receipt.id)}
                      />
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function ReceiptRow({
  receipt,
  accountTitles,
  onPatch,
  onConfirm
}: {
  receipt: Receipt;
  accountTitles: AccountTitle[];
  onPatch: (patch: Partial<JournalEntry>) => void;
  onConfirm: () => void;
}) {
  const entry = receipt.journal_entry;
  const pending = receipt.status === "queued" || receipt.status === "processing";

  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-3 py-3 align-top">
        <span className="inline-flex min-w-[64px] items-center justify-center rounded-md bg-paper px-2 py-1 text-xs font-semibold text-ink">
          {statusLabel[receipt.status]}
        </span>
      </td>
      <td className="px-3 py-3 align-top">
        {entry ? (
          <input
            type="date"
            className="h-9 w-[138px] rounded-md border border-line px-2 outline-none focus:shadow-focus"
            value={entry.date}
            onChange={(event) => onPatch({ date: event.target.value })}
          />
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 align-top">
        <div className="max-w-[150px]">
          <p className="font-semibold text-ink">{receipt.vendor || receipt.file_name}</p>
          <p className="mt-1 truncate text-xs text-ink/55" title={receipt.ocr_text}>
            {receipt.ocr_text || "OCR待機中"}
          </p>
        </div>
      </td>
      <td className="px-3 py-3 align-top">
        {entry ? (
          <select
            className="h-9 w-[140px] rounded-md border border-line px-2 outline-none focus:shadow-focus"
            value={entry.account_title_id}
            onChange={(event) => onPatch({ account_title_id: event.target.value })}
          >
            {accountTitles.map((title) => (
              <option key={title.id} value={title.id}>
                {title.title_name}
              </option>
            ))}
          </select>
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 text-right align-top">
        {entry ? (
          <input
            type="number"
            className="h-9 w-[110px] rounded-md border border-line px-2 text-right outline-none focus:shadow-focus"
            value={entry.amount}
            onChange={(event) => onPatch({ amount: Number(event.target.value) })}
          />
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 align-top">
        {entry ? (
          <select
            className="h-9 w-[120px] rounded-md border border-line px-2 outline-none focus:shadow-focus"
            value={entry.tax_category}
            onChange={(event) => onPatch({ tax_category: event.target.value })}
          >
            <option value="課税10%">課税10%</option>
            <option value="軽減8%">軽減8%</option>
            <option value="対象外">対象外</option>
          </select>
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 align-top">
        {entry ? (
          <input
            className="h-9 w-[180px] rounded-md border border-line px-2 outline-none focus:shadow-focus"
            value={entry.memo}
            onChange={(event) => onPatch({ memo: event.target.value })}
          />
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 align-top">
        {entry ? (
          <div className="w-[112px]">
            <div className="h-2 overflow-hidden rounded-full bg-paper">
              <div className="h-full bg-accent" style={{ width: `${Math.round(entry.confidence * 100)}%` }} />
            </div>
            <p className="mt-2 text-xs text-ink/60" title={entry.ai_reason}>
              {Math.round(entry.confidence * 100)}% {entry.ai_reason}
            </p>
          </div>
        ) : (
          <LoadingCell pending={pending} />
        )}
      </td>
      <td className="px-3 py-3 align-top">
        <button
          type="button"
          className="inline-flex h-9 items-center gap-2 rounded-md bg-accent px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:bg-ink/25"
          disabled={!entry || receipt.status === "confirmed"}
          onClick={onConfirm}
          title="確定"
        >
          <CheckCircle2 size={15} />
          OK
        </button>
      </td>
    </tr>
  );
}

function LoadingCell({ pending }: { pending: boolean }) {
  return pending ? (
    <span className="inline-flex items-center gap-2 text-xs text-ink/55">
      <Loader2 size={14} className="animate-spin" />
      解析中
    </span>
  ) : (
    <span className="text-xs text-ink/45">未生成</span>
  );
}
