# 拾景 PhotoMap

[開啟網站](https://yangphototw.github.io/PhotoMap/) · [公開投稿](https://github.com/yangphototw/PhotoMap/issues)

在地圖點選位置或拖入照片，確認 GPS 或手動定位。右滑想去，左滑略過，鍵盤方向鍵也可使用。愛心、略過與本機照片各自保存在目前瀏覽器，清除網站資料會移除紀錄。

## 投稿與管理

選「公開投稿」後，複製照片或下載處理過的 JPG，在 GitHub Issue 內文末尾貼上或附加照片，等附件完成再送出。請保留預填標題前綴和第一行座標。只分享有權公開的作品，請避開住家等敏感位置。處理過的照片長邊最高 1920px，座標及部分相機參數會公開。若另附原檔，原始中繼資料也可能公開。

公開照片由 GitHub Issues 附件保存。網站讀取最新 100 筆開啟中的 Issues 和 PR，顯示符合格式的投稿，每則最多八張。每兩分鐘更新，回到分頁時亦會檢查，有 GitHub 匿名 API 頻率限制。可在 Issue 編輯、留言或關閉下架。關閉不會刪除附件。刪除本機副本不會影響 GitHub。

## 開發與發布

使用 Node 24，依序執行 `npm ci`、`npm run dev`。發布前執行 `npm run build` 和 `npm test`，測試使用本機 Edge 和模擬的 GitHub 回應。將 docs 與原始碼一起推送至 main，GitHub Pages 從 /docs 發布。

地圖由 OpenStreetMap 提供，地名查詢使用 Photon。搜尋地名時會傳送查詢文字與地圖中心。示範照片來自 [Unsplash](https://unsplash.com/license)，攝影者與各張來源見 [samples.json](samples.json) 及景點詳情。

## 地圖主題

預設使用灰、白、黑的簡約地圖，右上角可切換為經典彩色地圖。主地圖與新增照片的定位地圖共用設定，保存在目前瀏覽器。採用 OpenFreeMap 向量圖磚，優先採用繁體中文地名，再使用 OpenCC 轉換其他中文名稱，找不到中文時顯示當地地名。若圖源設定無法取得，會退回 OpenStreetMap 原始圖磚，屆時地名依圖磚所示。

## 照片中繼資料

網站在瀏覽器內讀取原檔的 EXIF，依 GPS 設定位置，可再手動修改。光圈、快門、ISO、焦距及相機型號隨照片記錄儲存，缺少欄位時顯示「—」。公開投稿會將參數寫入 Issue 內文的 PhotoMap-EXIF 行，請保留該行。若手動附加多張照片，這組參數只對應第一張。舊照片未儲存的參數無法回推。
