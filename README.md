# COLCON 2026 Scoreboard

DIT Robotics 新生專題競賽 COLCON 2026 的計分系統：投影看板、裁判計分、隊伍分析、計時台。

## 結構

| 檔案 | 內容 |
|---|---|
| `head.html` | 版面與樣式 |
| `logic.js` | 計分規則、勝負比序、積分、淘汰賽、隊伍分析 |
| `timer.js` | 比賽計時、提示音、揭曉動畫 |
| `ui.js` | 頁面、儲存與多裝置同步 |
| `build.sh` | 把以上檔案組成單一 `index.html` |

```sh
./build.sh        # 產生 index.html
```

網頁以 Claude artifact 形式發布，比賽資料存在 artifact 的資料庫，不在這個 repo 裡。

## 測試

```sh
python3 tests/oracle_test.py     # 計分與規則書的獨立實作交叉比對
node tests/run_tourney.js        # 積分、比序、棄權、淘汰賽、揭曉模式
node tests/qual_test.js          # 出線形勢：隨機補完剩餘預賽，檢查「出線／淘汰」判斷
python3 tests/e2e.py             # 多裝置端對端（需要 Playwright）
python3 tests/fuzz.py            # 隨機連點 + 網路中斷壓力測試
python3 tests/sweep.py           # 所有頁面 × 螢幕尺寸的錯誤與版面檢查
python3 tests/tapsafe.py         # 同步更新時點擊不遺失
```

瀏覽器測試會使用 Playwright 內建的 Chromium；要指定其他 Chrome，設定環境變數 `CHROME`。

## 版本

| 標籤 | 內容 |
|---|---|
| `v1.0` | 初版：看板、計分、分析、設定 |
| `v2.0` | 看板改為 COLCON 簡報風格 |
| `v2.1` | 計時台、提示音、終場揭曉模式、可靠度修正 |
