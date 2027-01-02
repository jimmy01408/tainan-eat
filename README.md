# 台南現在吃什麼

依現在時間和你的位置，推薦台南營業中的小吃。

- 改店家：編輯 `src/shops.json`，再執行 `python3 build.py`。
- 改畫面或功能：編輯 `src/` 其他檔案後重新建置，不要直接改 `index.html`、`rate.html`。
- 牛肉湯評比：`src/rate.*`，建置成 `rate.html`。
- 代碼格式：`NRT1=` 是評分，`NRN1=` 是備註（選填，每 32 字有一個空格），都是 base64url 的 JSON 加檢查碼。最後統計時兩段都要解讀，備註要一起納入分析。
- 測試：`python3 tests/redteam.py` 與 `python3 tests/rate.py`（需要 Playwright 與 Chrome）。
- 資安標準：見 `SECURITY.md`。

營業時間整理自 2027-01-01 的公開資訊，不會自動更新。名單是個人整理，不是官方評鑑。
