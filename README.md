# 會議時間填寫頁

請老師、家長點自己的連結，選可以開會的時段；主辦的老師用排程工具一次排好所有會議。

- `index.html`：填寫頁。連結長得像 `網站/#個人代號`，不用登入。
- `plan/index.html`：排程工具。
- `guide/index.html`：給主辦老師看的使用說明，圖在 `guide/img/`。
- `source/`：原始程式。`src/` 改好以後，執行 `sh source/check.sh`，會重新產生上面三頁。
- `source/guide/`：使用說明的文字和拍圖的程式。工具的畫面改了以後，先執行 `node source/guide/shots.js` 重拍，再執行 `sh source/check.sh`。圖用的是編出來的示範資料。
- `source/test/`：測試。執行 `sh source/test/all.sh`，需要 Node.js 和 Playwright，會用假的收件箱，不會碰到真的資料。

## 資料放在哪裡

這個儲存庫只有程式，沒有任何名單或時間。

大家填的時間存在主辦老師自己的 Google 帳號（Google Apps Script，程式是 `source/src/server.gs`）。管理密碼在主辦老師的電腦產生，不會出現在這裡。每個人的連結只看得到自己那一份。

## 填寫期限

老師和家長各有一個期限，寫在每個人的內容裡（`by` 是日期，`end` 是截止的時間）。過了期限，填寫頁只能看、不能送出。萬一還是送進收件箱，排程工具會比對收件時間，不會放進名單。把期限往後改，原本的連結就能再填。收件程式不用跟著改。

## 更新網站

網站由 `gh-pages` 分支提供，推上去大約一分鐘內生效。

`source/site.json` 的 `home` 填收件箱代號，連結就不用帶一長串代號。
