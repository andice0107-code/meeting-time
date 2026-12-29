# 會議時間填寫頁

請老師、家長點自己的連結，選可以開會的時段；主辦的老師用排程工具一次排好所有會議。

- `index.html`：填寫頁。連結長得像 `網站/#個人代號`，不用登入。
- `plan/index.html`：排程工具。
- `source/`：原始程式。`src/` 改好以後，執行 `sh source/check.sh`，會重新產生上面兩頁。
- `source/test/`：測試。執行 `sh source/test/all.sh`，需要 Node.js 和 Playwright，會用假的收件箱，不會碰到真的資料。

## 資料放在哪裡

這個儲存庫只有程式，沒有任何名單或時間。

大家填的時間存在主辦老師自己的 Google 帳號（Google Apps Script，程式是 `source/src/server.gs`）。管理密碼在主辦老師的電腦產生，不會出現在這裡。每個人的連結只看得到自己那一份。

## 更新網站

網站由 `gh-pages` 分支提供，推上去大約一分鐘內生效。

`source/site.json` 的 `home` 填收件箱代號，連結就不用帶一長串代號。
