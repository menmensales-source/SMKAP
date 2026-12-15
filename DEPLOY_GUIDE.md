# SMK Air Putih 贩卖部 2027 系统 — GitHub Pages + Firebase + Google Sheet 上线手册

本系统已配置为 **100% 纯静态 HTML/CSS/JS**，可直接挂在 **GitHub Pages**（零服务器费用），配合 **Firebase Spark 免费版（单文档库存，每天约仅占 6% 免费额度）** 与 **Google Sheets（3 表自动财务统计，财务零解码）**。

---

## 一、如何更新书单与替换实拍图片

1. **书单与价格**：直接编辑 [public/items.json](public/items.json)（简码如 `BT01`、`ACC02`、`F1BM` 固定不变）。家长每次打开网页都会自动拉取最新版本。
2. **A 区与 Option 实拍图**：将手机拍好的照片放入 `public/images/`（例如 `BT01.jpg`、`ACC02.jpg`），并把 `public/items.json` 中对应商品的 `"image"` 改成 `"images/BT01.jpg"` 即可。
3. **新增商品（`+item`）**：在 `public/items.json` 新增一项后推送到 GitHub，进入员工后台 `/staff` 点一下 **「同步 items.json 到库存」**，新商品库存会自动补进 Firebase，不影响老商品实时库存。

---

## 二、5 分钟配置 Firebase 免费版（Spark Plan）

1. 打开 [Firebase Console](https://console.firebase.google.com/) 创建项目（如 `smkap-koperasi-2027`）。
2. **开启 Authentication**：`Build` → `Authentication` → 启用 **Email/Password**（家长手机号在底层自动映射，重复手机号自动锁死，零短信费）。
3. **开启 Firestore Database**：位置选 **`asia-southeast1 (Singapore)`**。
4. **发布安全规则与索引**：
   - 将项目根目录的 `firestore.rules` 粘贴到 Firebase Console → `Firestore Database` → `Rules` 点 **Publish**。
   - 如有索引提示，可按 `firestore.indexes.json` 或点击浏览器控制台提示链接一键创建。
5. **建第一位管理员账号（全程纯手机号，免填 Email！）**：
   - 打开首页 `/` 点「首次注册」，直接用你自己的**手机号 + 密码**注册一次。
   - 打开 Firebase Console → `Firestore Database → Data → users` → 点开刚刚生成的那条记录 → 把字段 **`role`** 从 `parent` 改成 **`admin`** 保存即可！
   - 以后无论是网页员工台 `/staff/` 还是 Windows 打印站 `SMKAP-PrintStation.exe`，都直接用你的**手机号 + 密码**登录！
   - 首次登录 `/staff/` → 进入「库存 · Sheet 同步 · 设置」→ 点 **「同步 items.json 到库存」** 一键写入全部 75 项书目到单文档 `inventory/live`！

---

## 三、2 分钟配置 Google Sheet（3 表自动财务统计）

1. 新建一份 Google Sheet，点击顶部菜单 **扩展程序 (Extensions) → Apps Script**。
2. 将本项目里的 **`google-apps-script/Code.gs`** 全部复制粘贴进去并保存。
3. 在顶部函数下拉框选择 **`setupSheets`** 点击 **运行 (Run)**（授权通过）：
   - 自动生成 **`Orders`**（订单总表）、**`Item_Sales`**（自动拆解为每本书一行）、**`Finance_Summary`**（纯 `SUMIFS` 公式自动算出 POS 对账总额 & 53 项商品卖出总量，财务零解码！）。
4. 点击右上角 **部署 (Deploy) → 新建部署 (New deployment)**：
   - 类型选 **Web 应用 (Web app)**，执行身份选 **我 (Me)**，谁可以访问选 **任何人 (Anyone)**。
   - 复制生成的 Web App URL（结尾 `/exec`）。

---

## 四、一键挂上 GitHub Pages（纯静态 HTML）

1. 在 GitHub 建一个仓库并推送本项目代码到 `main` 分支。
2. 打开仓库 `Settings → Secrets and variables → Actions`：
   - 在 **Secrets** 填入 Firebase 配置和 Google Sheet 链接：
     - `NEXT_PUBLIC_FIREBASE_API_KEY`
     - `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
     - `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
     - `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
     - `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
     - `NEXT_PUBLIC_FIREBASE_APP_ID`
     - `NEXT_PUBLIC_SHEET_WEBHOOK_URL`（第 3 步复制的 `/exec` 网址）
     - `NEXT_PUBLIC_SHEET_SYNC_SECRET`（可选，与 `Code.gs` 保持一致）
   - 在 **Variables** 可填入 `NEXT_PUBLIC_KOPERASI_WHATSAPP`（学校客服 WhatsApp，如 `60123456789`）。
3. 打开仓库 `Settings → Pages` → Source 选择 **GitHub Actions**。
4. 推送代码后，`.github/workflows/deploy-pages.yml` 会自动打包纯静态 HTML（`out/`）并上线，几分钟后即可访问：
   - 客户下单页：`https://你的账号.github.io/仓库名/`
   - 客户查单页：`https://你的账号.github.io/仓库名/orders/`
   - 员工管理页：`https://你的账号.github.io/仓库名/staff/`

---

## 五、打包区 Laptop 独立 80mm POS 打印站（`SMKAP-PrintStation.exe` · 推荐！）

打包区单独放一台 Laptop 接 80mm USB POS 打印机（完全不与收银台 POS 冲突）：
1. 将 **`windows-print-station/SMKAP-PrintStation.exe`** 与 **`print-config.json`** 复制到打包 Laptop 桌面。
2. 双击打开 `SMKAP-PrintStation.exe`（Windows 10/11 免安装任何插件），顶部下拉框选好 80mm POS 打印机，可先点 **「测试打 80mm」** 验证字体与自动切纸。
3. 点 **「🔑 Firebase 登录/设置」** 填入 Firebase API Key、Project ID 与员工邮箱密码登录后：
   - 打包员在手机端把订单点成 **`Ready`**，Laptop 这边点 **「🔄 刷新待打印」**（或勾 `15秒自动刷`）即可拉出所有待打印包裹。
   - 点 **「🖨️ 打印选中订单」** 或 **「⚡ 批量打印全部待打印」**，直接静默吐纸（1 个孩子 1 页自动切纸），并自动回写 Firebase 标记 **`labelPrinted: true`（贴纸已印）** 防重打！

*(备用方案：如需直接在网页浏览器静默打印，也可给 Chrome 快捷方式加 `--kiosk-printing` 参数。)*
