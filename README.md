# Aeolus

Aeolus（埃俄羅斯）是希臘神話的風神；靠風吹響的風弦琴（Aeolian harp）以他為名。這裡也是用空氣演奏。

對著鏡頭，用手在空中演奏。一個網站，四個房間：

- **鋼琴**：手對著桌面彈，鏡頭看手指敲下去的動作發聲。
- **吉他**：一手按和弦，一手撥弦。
- **特雷門琴**：手的高度、速度、遠近和張開程度決定旋律；音都落在和聲裡，怎麼揮都成音樂。
- **遊樂場**：兩手在空中捏住、拉出一條弦，放開就留在那裡，撥它會響。

影像只在自己的瀏覽器裡處理，不會上傳。

## 使用

```
npm ci
npm run build   # 產生 dist/site（放上網站用）和 dist/Aeolus.html（單一檔案，點兩下就能開）
npm test        # 用模擬手勢檢查觸發規則
npm run dev     # 在 http://localhost:8123 開起來看
```

放上網站時要用 https，瀏覽器才會給鏡頭。`test/browser.mjs` 和 `test/mouse.mjs` 是在瀏覽器裡跑的檢查，要另外有 Playwright 和 Chrome。

## 檔案

- `src/hands.js`：手部辨識、敲擊判斷
- `src/piano.js`、`guitar.js`、`theremin.js`、`playground.js`：四個房間
- `src/melody.js`：特雷門琴的作曲規則
- `src/audio.js`：聲音
- `src/etch.js`：首頁的橫線畫法
- `src/plates.js`：旁邊三張資料圖（音符、頻譜、五度圈）

圖片、音源與字型的來源見 `CREDITS.txt`，署名不能拿掉。
