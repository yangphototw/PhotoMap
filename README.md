# 拾景 PhotoMap

[開啟網站](https://yangphototw.github.io/PhotoMap/) · [公開投稿](https://github.com/yangphototw/PhotoMap/issues)

在地圖點選位置或拖入照片，確認 GPS 或手動定位。右滑想去，左滑略過，鍵盤方向鍵也可使用。照片一律公開上傳，不保存本機照片副本。清除網站資料會移除本機收藏紀錄與編輯金鑰。

## 舊 GitHub Issue 投稿

舊版照片由 GitHub Issues 附件保存。網站逐頁讀取最多 2,000 筆開啟中的 Issues 和 PR，顯示符合格式的投稿，每則最多八張。每兩分鐘更新，回到分頁時亦會檢查，有 GitHub 匿名 API 頻率限制。可在 Issue 編輯、留言或關閉下架。關閉不會刪除附件。

## 開發與發布

使用 Node 24，依序執行 `npm ci`、`npm run dev`。發布前執行 `npm run build` 和 `npm test`，測試使用本機 Edge 和模擬的 GitHub 回應。將 docs 與原始碼一起推送至 main，GitHub Pages 從 /docs 發布。

地圖由 OpenStreetMap 提供，地名查詢使用 Photon。輸入兩字並停頓 360 毫秒後會自動傳送搜尋文字與地圖中心至 Photon 取得建議。可點選建議或用上下鍵和 Enter 選取，Esc 關閉。地圖與上傳表單均可搜尋台灣門牌、地標、Google Maps 連結或座標。短網址僅解析 maps.app.goo.gl 對 Google 地圖的直接轉址，請核對候選結果並微調實際拍攝位置。

## 地圖主題

預設使用灰、白、黑的簡約地圖，右上角可切換為經典彩色地圖。主地圖與新增照片的定位地圖共用設定，保存在目前瀏覽器。採用 OpenFreeMap 向量圖磚，優先採用繁體中文地名，再使用 OpenCC 轉換其他中文名稱，找不到中文時顯示當地地名。若圖源設定無法取得，會退回 OpenStreetMap 原始圖磚，屆時地名依圖磚所示。

## 照片中繼資料

網站在瀏覽器內讀取原檔的 EXIF，依 GPS 設定位置，可再手動修改。光圈、快門、ISO、焦距及相機型號隨照片記錄儲存，缺少欄位時顯示「—」。公開投稿會將參數寫入 Issue 內文的 PhotoMap-EXIF 行，請保留該行。若手動附加多張照片，這組參數只對應第一張。舊照片未儲存的參數無法回推。

## 站內匿名投稿

當 uploads.json 有設定且 Worker 回報就緒時，表單顯示「一鍵公開上傳」。使用者無須 GitHub 帳號，署名選填。正式站照片由 Google Drive 儲存，Cloudflare Worker 透過公開景點編號提供 JPEG。舊 GitHub 圖庫保留原始網址。

### 正式站儲存管理

網站使用 Cloudflare SQLite Durable Object（PhotoLibrary）保存景點、編輯驗證值、Drive 檔案對照與累計用量，背景排隊處理投稿。照片上限 1,000,000,000,000 bytes，以 JPEG 位元組數計算，未預先占用 Drive。每 10,000 張分資料夾，請勿手動移動、替換或分享檔案。上傳中斷時已預扣的容量會保留，避免超額；請由管理員比對後處理。滿額或授權失效時無法新增照片。地圖與滑卡透過 Worker 取得 Drive 預覽圖，詳情讀取完整 JPEG。圖庫超過 200 筆時依地圖範圍、景點名稱或已選景點編號查詢，按需取得下一頁。

管理員用戶端只使用 drive.file。重新授權使用相同的 Google Cloud 專案及桌面用戶端，將下載的 JSON 置於 Windows 下載資料夾，設定環境變數 PHOTOMAP_OWNER 為管理帳戶信箱後執行 node worker/connect-drive.mjs，於本機瀏覽器開啟顯示的網址並授權。程式只向 Wrangler 傳送 DRIVE_OWNER，不要提交 JSON、權杖或工作階段資料。使用 npx wrangler deploy --keep-vars 發布。第一次啟用會從舊 GitHub index.json 匯入，背景逐筆複製 JPEG，不刪舊檔。啟用後以 SQLite 為準，請勿還原舊版 Worker 寫入 GitHub。

### 多人投稿與監控

前端只在當前頁面記憶體保留待送資料，未送達前請勿關頁，伺服器回覆 202 後可關頁。每次投稿使用唯一編號，重送時查詢原進度。每個 IP 每分鐘最多 3 次，排隊版另設每分鐘 120 次的流量限制。圖庫最多暫存 120 筆、256 MiB，讀取上傳請求另有限制。繁忙時回覆 429，前端稍後重送。每批並行處理最多 4 個景點，暫時錯誤最多再試 4 次。只有整筆完成才更新景點並廣播版本，完成紀錄在後續排程中清理超過 7 天的項目。同景點有在途寫入或版本落後會回覆 409，使用者可從「上傳進度」比對並重編草稿。

將指定管理員的 Google 驗證信箱去空白並轉小寫，以 SHA-256 十六進位摘要寫入 Worker Secret ADMIN_DIGEST。重新登入後從「管理紀錄 → 圖庫監控」查看統計。回源次數不包含快取命中，即時連線以分頁計算，失敗率只計已結案的排隊任務。node worker/simulation.mjs 測試模擬併發與權限，node worker/emulator.mjs 驗證本機 Workers 排程及 WebSocket，兩者均不寫入真實雲端硬碟。

### 舊 GitHub 照片庫維護步驟（不適用於 Drive 圖庫）

1. 用 [GitHub 細粒度權杖](https://github.com/settings/personal-access-tokens/new?name=PhotoMap-Uploads&contents=write) 限定 Only select repositories → PhotoMap-Photos，僅給 Contents 讀寫及預設 Metadata 讀取。記下到期日。勿將權杖存入原始碼、uploads.json、命令列或聊天。
2. 在本專案的 PowerShell 執行 `.\worker\enable.ps1`。未登入時輸入 LOGIN 走瀏覽器授權，已登入正確帳戶時輸入 YES。Windows 需要系統金鑰圈支援，本機已安裝。若帳號尚未開通 workers.dev，依 Wrangler 提示設定子網域。
3. 等到隱藏輸入提示再貼權杖。腳本透過 Wrangler 傳至 Worker 的 PHOTOS_TOKEN secret，檢查服務後僅提交兩份 uploads.json 網址並推送 main。GitHub Pages 部署完成後重整。更換到期權杖可用 `npx wrangler secret put PHOTOS_TOKEN`。
4. 查看景點詳情中的投稿編號，在本機執行 `.\worker\remove-photo.ps1 -Id 投稿編號`，核對後輸入 DELETE。此操作使用管理員 GitHub 權限，從最新版本移除照片與索引，歷史提交和快取仍可能保留原檔。僅適用於新照片庫，舊 Issue 請於 GitHub 關閉。

單張限 2 MiB、長邊 1920px，限一般基線 JPEG。每個 Cloudflare 節點每 IP 約 3 次／分鐘、總共約 12 次／分鐘。舊 GitHub 照片清單限 250 筆或 300 MiB（不含 Git 歷史）。匿名投稿不含人工審核，署名無身分驗證。請勿公開敏感內容。

## 照片排版

點「＋」一次選取 1 至 6 張照片，也可拖曳或在縮圖列繼續加入。原圖採用第一張的比例，另有 4:5、3:4、1:1、1.91:1 和 9:16。選擇版型後點照片或縮圖，使用左右箭頭調換順序、旋轉、拖曳平移或雙指縮放。「完整顯示」會保留整張影像，留白區可切換黑底或白底。

公開投稿會輸出一張合成的 JPEG，長邊最多 1920px，自動調整品質以符合 2 MiB 上限。輸出後不保留可分層編輯的原檔。組圖的相機資訊與預設座標來自第一張，手動指定的位置優先。

## 拍攝機位與方位

定位後按「微調位置與方向」，輕點地圖或自由拖曳藍點，放大可調得更細。移動機位不會自動置中，按「回到機位」可手動置中。切到「拍攝方向」可點選目標、拖曳角度滑桿或按 ±1°。方位角由正北起順時針計算，只自動套用標示為真北的 GPSImgDirection。方向可留空，箭頭僅代表水平朝向，不代表鏡頭視角範圍。地圖座標保存六位小數，實際定位誤差仍取決於 GPS 與底圖。可在自己投稿的編輯頁重新微調。

## Instagram 署名

可選填 IG 帳號或個人檔案網址，公開顯示在景點列表、詳情及滑卡，標示未驗證。用 @帳號搜尋作品。可於「我的紀錄 → Instagram 帳號設定」新增、移除及固定常用帳號。登入 Google 後同步個人帳號設定與更新時間。預設帳號優先於網址中的帳號，單篇切換不影響已固定的預設。未固定時，依序使用網址及上次使用的帳號。每筆可另加最多 5 位共同攝影師，公開署名不會更動編輯權限或歸入他人的作品地圖。此功能不會匯入 IG 作品。

## 系列作品與攝影師地圖

新增景點可選「IG 貼文」，貼上 Instagram 的 /p/、/reel/ 或 /tv/ 直接網址，封面區會載入 Instagram 嵌入預覽。可固定預設帳號，未固定時依網址或上次投稿帶入。可另選封面，未另選時滑卡與詳情使用嵌入貼文，地圖縮圖顯示 IG 圖示。請手動確認位置。無法嵌入時可開啟原文。沒有 IG OAuth、爬取或自動下載。

景點詳情的「我也拍過」沿用所屬景點編號，仍可獨立指定機位、朝向和拍攝資訊。一般投稿與編輯也能從目前載入的景點中選擇。已收錄其他作品的根景點不可改掛到另一景點。

Google 登入後可逐筆勾選「加入我的公開作品地圖」。從我的紀錄或已收錄的作品打開地圖，複製 ?photographer=公開編號 分享。公開編號由伺服器核對工作階段後在個人 Durable Object 產生，與 Google 資料及 IG 署名分開。只有保留投稿編輯金鑰的瀏覽器可變更作品。取消勾選後投稿仍公開。

## 編輯與補照片

景點詳情提供「編輯景點」和「新增照片」。標題、署名、心得、機位、方向及封面都能更新。每個景點共可放 8 張，補上的照片會獨立顯示，可左右滑動或按箭頭查看。原先的組圖在相簿內算一張，不能拆回圖層。公開更新由 Cloudflare SQLite 儲存。請勿上傳敏感位置。

新投稿由原瀏覽器保存隨機編輯金鑰，圖庫僅存 SHA-256 驗證值。清除網站資料或換裝置會失去權限。舊匿名投稿若沒有驗證值，請在要編輯的瀏覽器開啟「舊投稿編輯授權」，由管理員在此專案的 PowerShell 執行畫面提供的 claim.ps1 指令，核對景點和瀏覽器驗證碼後輸入 CLAIM。只可認領尚未綁定的投稿，請勿授權給未確認身分的訪客。舊 GitHub Issue 仍在原貼文編輯。

## 想去與略過

滑卡與地圖的選擇會立即寫入目前瀏覽器，首次開啟會接續舊版 choices。收藏第三個景點時只提醒一次，可選「稍後再說」。按頁首的儲存狀態可查看未載入的筆數、匯出或匯入 JSON。匯入只補上尚未選擇的景點。IG 等內建瀏覽器、無痕模式與一般瀏覽器的資料可能分開，清除資料前請先匯出或確認已同步。備份不含照片、編輯金鑰或登入資料。

Google 登入為選用功能。登入時合併紀錄，同一景點以較新的裝置時間為準。連線中斷時，已開啟的頁面可以繼續記錄，恢復連線後會補送。同步內容為景點 ID、選擇（含取消）、IG 帳號設定與更新時間。Worker 驗證 Google ID token 後，依帳號識別碼雜湊分配獨立 SQLite Durable Object，保存選擇與登入憑證雜湊，登入期限 30 天。登出會清除此瀏覽器的帳號紀錄，未同步的項目請先備份。各裝置仍需各自載入景點，舊版未公開的照片不會自動上傳。

### 啟用 Google 登入

1. 在 [Google Auth Platform](https://console.cloud.google.com/auth/clients) 設定應用程式，建立網頁應用程式 OAuth 用戶端，已授權 JavaScript 來源填入 https://yangphototw.github.io（不含路徑）。依實際開放對象設定測試使用者或發布狀態。
2. 在專案目錄執行 npm ci，登入 Wrangler，執行 npx wrangler deploy --keep-vars 以套用 wrangler.jsonc 內的 SQLite 遷移。保留既有 PHOTOS_TOKEN。
3. 執行 npx wrangler secret put GOOGLE_CLIENT_ID 並輸入公開的 Client ID（結尾為 .apps.googleusercontent.com）。不需要用戶端密鑰。查看 Worker 的 /health 回應確認 clientId。尚未設定時可使用本機保存及匯出匯入。
4. 執行 npm run build 和 npm test。自動測試使用模擬 Google 登入及記憶體 SQLite，正式登入另以兩個瀏覽器手動驗證。
