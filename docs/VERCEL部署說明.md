# 把訊息偵探社放到 Vercel

這份說明給不寫程式的老師。網站是靜態檔案，不用設定資料庫，也不用填 API 金鑰。

下面按 2026 年 Vercel 網站上常見的流程來寫。按鈕文字如果和你看到的差一點，以畫面上的意思為準，不確定的地方會標出來。

## 1. 用 GitHub 登入

1. 打開 [https://vercel.com](https://vercel.com)。
2. 選 **Sign Up** 或 **Log In**。
3. 選 **Continue with GitHub**。
4. 若 GitHub 詢問是否授權 Vercel，同意它讀取你要部署的倉庫。

不確定：有的帳號會先問要放在個人（Hobby）還是團隊。個人 Hobby 就可以。私人倉庫在 Hobby 也可以部署。

## 2. 匯入倉庫

1. 進入 Dashboard。
2. 按 **Add New…**，再按 **Project**。
3. 在 Import Git Repository 裡找到 `aitest-ai/message-detective`。
4. 若清單沒有它，按 **Adjust GitHub App Permissions**，把這個倉庫勾進來，再回到 Vercel。

不確定：按鈕有時寫 **Add New**，沒有刪節號。意思相同。

## 3. 設定這個專案

這個專案沒有打包步驟，檔案就在倉庫根目錄。

| 欄位 | 要填的值 |
| --- | --- |
| Framework Preset | **Other** |
| Root Directory | `./`（預設即可） |
| Build Command | 留空。若它自動填了 `npm run build` 或其他指令，清掉。 |
| Output Directory | 留空，或填 `.`。不要填 `public`，這個專案沒有 `public` 資料夾。 |
| Install Command | 留空。 |
| Environment Variables | 不要新增。沒有金鑰。 |

然後按 **Deploy**。

## 4. 網址在哪裡

部署完成後，畫面上會有一個 `https://` 開頭的網址，常見是 `https://message-detective-xxxx.vercel.app`，實際字會由 Vercel 產生。

之後也可以在該專案的 **Settings → Domains** 看到同一個網址。

不確定：第一次的網址不一定剛好叫 `message-detective.vercel.app`，以畫面上的為準。

## 5. 以後改了程式會不會自己更新

會。這個專案用 Git 連接。你把更新推到 GitHub 的 `main` 分支後，Vercel 會自動再部署一次正式站。

到該專案的 **Deployments** 可以看有沒有新的一筆，狀態變成 Ready 就可以重新打開網址。

## 6. 怎麼確認離線還開得了

1. 用手機或電腦的瀏覽器，在有網路時打開上面的網址，等到開始畫面出現。
2. 打開飛航模式，或關掉 Wi-Fi。
3. 重新整理。

應仍看得到「訊息偵探社：信心下注」。第一次一定要先在有網路時打開過。很久沒打開、或使用無痕視窗時，有的手機會把離線檔清掉，這一點需要在真實的 iPad 或 Android 平板上再確認。

學生的作答紀錄存在那台裝置裡，不會因為 Vercel 重新部署就自動上傳。
