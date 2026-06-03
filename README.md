# Read Receipt

領収書PDF/画像をアップロードし、OCR結果とAI推論の下書きをレビューして、弥生会計の仕訳日記帳CSVを出力するMVPです。

## 構成

- Frontend: Next.js
- Backend: FastAPI
- OCR/AI: MVPではモック実装。`backend/main.py` の `run_mock_ocr` と `infer_journal_entry` をGoogle Vision API / OpenAI API呼び出しへ差し替えます。

## 起動

```powershell
npm install
npm run dev
```

別ターミナルで:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r backend\requirements.txt
.\.venv\Scripts\python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

フロントは `http://localhost:3000`、APIは `http://127.0.0.1:8000` で起動します。

## 実装済み

- 複数領収書アップロード
- 非同期解析ジョブ
- OCR抽出値のモック生成
- 店舗名、金額、税区分、強制マッピングによる仕訳推論
- 修正可能なレビューグリッド
- 確定処理
- 弥生会計形式CSVダウンロード
- 会社設定、貸方科目、店舗別マッピング
