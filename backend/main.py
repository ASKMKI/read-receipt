from __future__ import annotations

import asyncio
import csv
import io
import random
import re
from datetime import date, datetime
from typing import Literal
from uuid import uuid4

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field


ReceiptStatus = Literal["queued", "processing", "review", "confirmed", "failed"]


class AccountTitle(BaseModel):
    id: str
    title_name: str
    code: int


class ForceMapping(BaseModel):
    vendor_keyword: str
    account_title_id: str


class CompanySettings(BaseModel):
    company_name: str
    default_credit_account: str
    force_mappings: list[ForceMapping]


class JournalEntry(BaseModel):
    id: str
    receipt_id: str
    date: str
    amount: int
    tax_amount: int
    tax_category: str
    account_title_id: str
    memo: str
    confidence: float = Field(ge=0, le=1)
    ai_reason: str
    credit_account: str


class Receipt(BaseModel):
    id: str
    file_name: str
    img_url: str
    status: ReceiptStatus
    vendor: str
    ocr_text: str
    created_at: str
    journal_entry: JournalEntry | None = None


app = FastAPI(title="Read Receipt API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


ACCOUNT_TITLES = [
    AccountTitle(id="acct-supplies", title_name="消耗品費", code=811),
    AccountTitle(id="acct-travel", title_name="旅費交通費", code=831),
    AccountTitle(id="acct-vehicle", title_name="車両費", code=833),
    AccountTitle(id="acct-meeting", title_name="会議費", code=818),
    AccountTitle(id="acct-communication", title_name="通信費", code=826),
    AccountTitle(id="acct-fixed-asset", title_name="工具器具備品", code=201),
    AccountTitle(id="acct-tax-free", title_name="租税公課", code=812),
]

settings = CompanySettings(
    company_name="サンプル株式会社",
    default_credit_account="未払金",
    force_mappings=[
        ForceMapping(vendor_keyword="ENEOS", account_title_id="acct-vehicle"),
        ForceMapping(vendor_keyword="Amazon", account_title_id="acct-supplies"),
        ForceMapping(vendor_keyword="JR", account_title_id="acct-travel"),
    ],
)

receipts: dict[str, Receipt] = {}
journal_entries: dict[str, JournalEntry] = {}
csv_exports: list[dict[str, str]] = []


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/account-titles", response_model=list[AccountTitle])
def list_account_titles() -> list[AccountTitle]:
    return ACCOUNT_TITLES


@app.get("/api/company-settings", response_model=CompanySettings)
def get_company_settings() -> CompanySettings:
    return settings


@app.put("/api/company-settings", response_model=CompanySettings)
def put_company_settings(next_settings: CompanySettings) -> CompanySettings:
    global settings
    valid_ids = {title.id for title in ACCOUNT_TITLES}
    for mapping in next_settings.force_mappings:
        if mapping.account_title_id not in valid_ids:
            raise HTTPException(status_code=400, detail="Unknown account title")
    settings = next_settings
    return settings


@app.get("/api/receipts", response_model=list[Receipt])
def list_receipts() -> list[Receipt]:
    return sorted(receipts.values(), key=lambda receipt: receipt.created_at, reverse=True)


@app.post("/api/receipts/upload", response_model=list[Receipt])
async def upload_receipts(background_tasks: BackgroundTasks, files: list[UploadFile] = File(...)) -> list[Receipt]:
    created: list[Receipt] = []
    for file in files:
        receipt = Receipt(
            id=str(uuid4()),
            file_name=file.filename or "receipt",
            img_url=f"memory://{file.filename or 'receipt'}",
            status="queued",
            vendor="",
            ocr_text="",
            created_at=datetime.utcnow().isoformat(),
        )
        receipts[receipt.id] = receipt
        created.append(receipt)
        background_tasks.add_task(process_receipt, receipt.id)

    return created


@app.put("/api/journal-entries/{entry_id}", response_model=JournalEntry)
def update_journal_entry(entry_id: str, entry: JournalEntry) -> JournalEntry:
    if entry_id not in journal_entries:
        raise HTTPException(status_code=404, detail="Journal entry not found")
    if entry.id != entry_id:
        raise HTTPException(status_code=400, detail="Entry ID mismatch")

    entry.tax_amount = calculate_tax(entry.amount, entry.tax_category)
    journal_entries[entry_id] = entry
    receipt = receipts.get(entry.receipt_id)
    if receipt:
        receipt.journal_entry = entry
        if receipt.status == "confirmed":
            receipt.status = "review"
    return entry


@app.post("/api/receipts/{receipt_id}/confirm", response_model=Receipt)
def confirm_receipt(receipt_id: str) -> Receipt:
    receipt = get_receipt_or_404(receipt_id)
    if not receipt.journal_entry:
        raise HTTPException(status_code=400, detail="Journal entry is not ready")
    receipt.status = "confirmed"
    receipts[receipt.id] = receipt
    return receipt


@app.get("/api/csv-exports")
def export_csv() -> StreamingResponse:
    confirmed = [receipt for receipt in list_receipts() if receipt.status == "confirmed" and receipt.journal_entry]
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["伝票番号", "日付", "借方勘定科目", "借方金額", "貸方勘定科目", "貸方金額", "摘要"])

    for index, receipt in enumerate(confirmed, start=1):
        entry = receipt.journal_entry
        account_title = get_account_title(entry.account_title_id).title_name
        writer.writerow(
            [
                index,
                format_yayoi_date(entry.date),
                account_title,
                entry.amount,
                entry.credit_account,
                entry.amount,
                entry.memo,
            ]
        )

    csv_exports.append({"id": str(uuid4()), "file_path": "memory://yayoi_journal.csv"})
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue().encode("utf-8-sig")]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="yayoi_journal.csv"'},
    )


async def process_receipt(receipt_id: str) -> None:
    receipt = receipts.get(receipt_id)
    if not receipt:
        return

    receipt.status = "processing"
    receipts[receipt_id] = receipt
    await asyncio.sleep(0.8)

    try:
        ocr_result = run_mock_ocr(receipt.file_name)
        entry = infer_journal_entry(receipt.id, ocr_result)
        receipt.vendor = ocr_result["vendor"]
        receipt.ocr_text = ocr_result["text"]
        receipt.status = "review"
        receipt.journal_entry = entry
        receipts[receipt_id] = receipt
        journal_entries[entry.id] = entry
    except Exception:
        receipt.status = "failed"
        receipts[receipt_id] = receipt


def run_mock_ocr(file_name: str) -> dict[str, str | int]:
    normalized = file_name.lower()
    candidates = [
        ("ENEOS", 5400, "ガソリン代", "課税10%"),
        ("Amazon Business", 12800, "事務用品購入", "課税10%"),
        ("JR東日本", 1540, "移動交通費", "課税10%"),
        ("セブンイレブン", 864, "来客用飲料", "軽減8%"),
        ("NTT", 9900, "通信費", "課税10%"),
    ]

    if "eneos" in normalized:
        vendor, amount, memo, tax_category = candidates[0]
    elif "amazon" in normalized:
        vendor, amount, memo, tax_category = candidates[1]
    elif "jr" in normalized or "taxi" in normalized:
        vendor, amount, memo, tax_category = candidates[2]
    elif "seven" in normalized or "711" in normalized:
        vendor, amount, memo, tax_category = candidates[3]
    elif "ntt" in normalized:
        vendor, amount, memo, tax_category = candidates[4]
    else:
        vendor, amount, memo, tax_category = random.choice(candidates)

    extracted_date = extract_date_from_name(file_name)
    text = f"{vendor}\n{extracted_date}\n合計 {amount}円\n{memo}\n税区分 {tax_category}"
    return {"vendor": vendor, "amount": amount, "memo": memo, "tax_category": tax_category, "date": extracted_date, "text": text}


def infer_journal_entry(receipt_id: str, ocr_result: dict[str, str | int]) -> JournalEntry:
    vendor = str(ocr_result["vendor"])
    amount = int(ocr_result["amount"])
    tax_category = str(ocr_result["tax_category"])
    account_title_id = "acct-supplies"
    confidence = 0.72
    reason = "標準ルール"

    forced = next((mapping for mapping in settings.force_mappings if mapping.vendor_keyword.lower() in vendor.lower()), None)
    if forced:
        account_title_id = forced.account_title_id
        confidence = 0.94
        reason = "強制マッピング"
    elif amount > 300000:
        account_title_id = "acct-fixed-asset"
        confidence = 0.9
        reason = "30万円超"
    elif "JR" in vendor or "タクシー" in vendor:
        account_title_id = "acct-travel"
        confidence = 0.86
        reason = "交通系店舗"
    elif "NTT" in vendor:
        account_title_id = "acct-communication"
        confidence = 0.88
        reason = "通信会社"
    elif tax_category == "対象外":
        account_title_id = "acct-tax-free"
        confidence = 0.8
        reason = "消費税なし"
    elif "セブン" in vendor:
        account_title_id = "acct-meeting"
        confidence = 0.65
        reason = "軽減税率を検出"

    return JournalEntry(
        id=str(uuid4()),
        receipt_id=receipt_id,
        date=str(ocr_result["date"]),
        amount=amount,
        tax_amount=calculate_tax(amount, tax_category),
        tax_category=tax_category,
        account_title_id=account_title_id,
        memo=str(ocr_result["memo"]),
        confidence=confidence,
        ai_reason=reason,
        credit_account=settings.default_credit_account,
    )


def calculate_tax(amount: int, tax_category: str) -> int:
    if tax_category == "軽減8%":
        return round(amount * 8 / 108)
    if tax_category == "課税10%":
        return round(amount * 10 / 110)
    return 0


def extract_date_from_name(file_name: str) -> str:
    match = re.search(r"(20\d{2})[-_]?(\d{2})[-_]?(\d{2})", file_name)
    if match:
        return f"{match.group(1)}-{match.group(2)}-{match.group(3)}"
    return date.today().isoformat()


def format_yayoi_date(value: str) -> str:
    parsed = datetime.strptime(value, "%Y-%m-%d")
    return parsed.strftime("%Y/%m/%d")


def get_account_title(account_title_id: str) -> AccountTitle:
    for title in ACCOUNT_TITLES:
        if title.id == account_title_id:
            return title
    raise HTTPException(status_code=400, detail="Unknown account title")


def get_receipt_or_404(receipt_id: str) -> Receipt:
    receipt = receipts.get(receipt_id)
    if not receipt:
        raise HTTPException(status_code=404, detail="Receipt not found")
    return receipt
