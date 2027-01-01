# Aeolus

Aeolus（埃俄羅斯）是希臘神話的風神；靠風吹響的風弦琴（Aeolian harp）以他為名。這裡也是用空氣演奏。

對著鏡頭，用手在空中演奏。

- **水琴**：手像在水面下撥動，每滑過一個手掌的距離就濺起一個音，停下來就安靜。
- **風弦琴**：一整排弦橫在空中。慢慢經過是風聲，快快掃過是撥弦。
- **特雷門琴**：手的高度、速度、圓度、遠近決定旋律。
- **遊樂場**：兩手捏住、拉出一條弦，可以邊拉邊彈，放開就留在空中。

前三件都有兩種模式。普通模式怎麼揮都好聽；進階模式由手直接控制音高和音量，和真的特雷門琴一樣。

影像只在自己的瀏覽器裡處理，不會上傳。

## 使用

```
npm ci
npm run build   # 產生 dist/site（放上網站用）和 dist/Aeolus.html（單一檔案，點兩下就能開）
npm test        # 用模擬手勢檢查觸發規則
npm run dev     # 在 http://localhost:8123 開起來看
npm run deploy  # 檢查、打包，推到 gh-pages（公開網站）；加 -- --dry 只看會改什麼
```

放上網站時要用 https，瀏覽器才會給鏡頭。

在瀏覽器裡跑的檢查要另外有 Playwright 和 Chrome：先 `npm i --no-save playwright`，開著 `npm run dev`，再執行 `npm run test:page`。它用滑鼠走過每個房間，檢查有沒有聲音、手停住時畫面會不會動。

## 檔案

- `src/hands.js`：手部資料與追蹤
- `src/motion.js`：速度、圓度、圓心、下沉
- `src/room.js`：三件樂器共用的和聲、時鐘、伴奏
- `src/water.js`、`harp.js`、`theremin.js`、`playground.js`：四個房間
- `src/melody.js`：特雷門琴的作曲規則
- `src/audio.js`：聲音
- `src/home.js`：首頁那面掛畫的牆；游標碰到畫會輕輕響
- `src/plates.js`：旁邊三張資料圖（音符、頻譜、五度圈）

圖片、音源與字型的來源見 `CREDITS.txt`，署名不能拿掉。
