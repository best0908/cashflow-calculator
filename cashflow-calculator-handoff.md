# 現金流健檢計算機 — 工作交接文件

## 專案概述

目標是打造一個讓**普羅大眾**都能清楚了解自己財務狀況的現金流健檢計算機。
不是記帳 app，而是**財務健檢表**的概念 — 一個月或一季填寫一次，快速掌握整體資金流向。

---

## 設計理念

- **不記流水帳**：不需要每天記錄每筆消費，只需填寫大類的估算值
- **定期健檢**：每月或每季填寫一次即可
- **一眼判讀**：正向現金流 vs 負向現金流，讓使用者第一眼就能看懂自己的財務狀況
- **趨勢追蹤**：透過圖表跨期比較，了解財務走向

---

## 介面風格

### 主題
- **專業俐落風格**，非少女泡泡風
- 支援**亮色 / 暗色模式切換**（☀️ / 🌙 滑桿切換，無文字）
- 字體：`-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', sans-serif`

### 色彩系統（重要）

> ⚠️ **所有顏色必須用 JS hardcode，不可使用 CSS 變數做主題切換**
> CSS 變數在 widget/iframe 環境中會導致文字顏色消失

```js
const L = { // 亮色模式
  page: '#F7F8FA', card: '#FFFFFF', input: '#F1F3F6', border: '#D0D4DC', borderSoft: '#E4E7ED',
  tPrimary: '#16191E', tSecondary: '#5A6070', tTertiary: '#9BA3B2',
  tabActiveBg: '#16191E', tabActiveColor: '#FFFFFF',
  tabInactiveBg: '#FFFFFF', tabInactiveColor: '#16191E', tabInactiveBorder: '#B0B6C4',
  trackBg: '#E2E5EA', trackBorder: '#C8CDD8', thumbBg: '#FFFFFF',
  grid: 'rgba(0,0,0,0.06)', tick: '#9BA3B2'
};
const D = { // 暗色模式
  page: '#0F1117', card: '#1A1D27', input: '#22263A', border: '#2C3148', borderSoft: '#242840',
  tPrimary: '#E8EAF0', tSecondary: '#8A90A8', tTertiary: '#555D78',
  tabActiveBg: '#E8EAF0', tabActiveColor: '#0F1117',
  tabInactiveBg: '#1A1D27', tabInactiveColor: '#C0C4D6', tabInactiveBorder: '#3A3F58',
  trackBg: '#22263A', trackBorder: '#3A3F58', thumbBg: '#0F1117',
  grid: 'rgba(255,255,255,0.06)', tick: '#555D78'
};
```

### 語義色（固定不隨主題變動）

| 用途 | 顏色 |
|---|---|
| 正向現金流 / 收入 | `#1D9E75` |
| 正向 banner 底色 | `#EAF3DE` |
| 正向 border | `#C0DD97` |
| 正向文字 | `#27500A` |
| 負向現金流 / 支出 / 零軸線 | `#E24B4A` |
| 負向 banner 底色 | `#FCEBEB` |
| 負向文字 | `#791F1F` |
| 資料藍（收入折線、進度條） | `#378ADD` |
| 警示橘 | `#BA7517` |

---

## 功能規格（5 個步驟）

### Step 1 — 收入來源

| 欄位 | 說明 |
|---|---|
| 固定收入 | 薪資、租金收入等 |
| 變動收入 | 接案、獎金、投資收益等 |

### Step 2 — 支出分類

| 欄位 | 說明 |
|---|---|
| 固定支出 | 房租、貸款、保險等 |
| 生活費用 | 餐飲、交通、日常購物 |
| 娛樂社交 | 外出、旅遊、訂閱服務 |
| 其他支出 | 醫療、進修、雜項 |

### Step 3 — 健檢結果（自動計算）

- **現金流狀態橫幅**：正向（綠色）/ 負向（紅色）
- **三格指標卡**：總收入、總支出、儲蓄率
- 儲蓄率公式：`(總收入 - 總支出) / 總收入 × 100%`
- 儲蓄率建議標準：`≥ 20%`（紅線標示）

### Step 4 — 趨勢走向（Chart.js 圖表）

**圖表一：收支趨勢折線圖（近 N 期）**
- 三條線：收入（藍）、支出（紅）、結餘（綠虛線）
- 結餘資料點顏色：正值 = 綠點、負值 = 紅點
- **紅色虛線 0 軸基準線**（重要）：讓使用者一眼判斷正/負向現金流
- tooltip 顯示「▲ 正向」或「▼ 負向」

**圖表二：每期現金流結餘長條圖**
- 正值長條 = 綠色、負值長條 = 紅色
- 同樣有紅色虛線 0 軸基準線

**零軸線 Plugin（必須加入）：**
```js
const zeroPlugin = {
  id: 'zeroLine',
  afterDraw(chart) {
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    const yZ = y.getPixelForValue(0);
    if (yZ < chart.chartArea.top || yZ > chart.chartArea.bottom) return;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#E24B4A';
    ctx.moveTo(left, yZ);
    ctx.lineTo(right, yZ);
    ctx.stroke();
    ctx.restore();
  }
};
```

### Step 5 — 目標進度追蹤

- 可新增多筆存款目標
- 每筆顯示：目標名稱、目標金額、已存金額、進度條、還差多少
- 進度條顏色：藍（`#378ADD`）、綠（`#1D9E75`）、紫（`#7F77DD`）交替

---

## 頁面控制元件

### 期間切換（月 / 季）
- 兩顆膠囊型按鈕
- 選中：深色底 + 白字；未選中：白底 + 深色字 + 灰色邊框
- **按鈕顏色必須用 JS 直接設定**，不可用 CSS class 繼承

### 亮色 / 暗色切換開關
```
☀️  [──●  ]  🌙   ← 亮色模式（預設）
☀️  [  ●──]  🌙   ← 暗色模式
```
- 純圖示，無文字
- 切換時重新 `applyTheme()` + `buildCharts()`

---

## 資料儲存

- 使用 **localStorage**，不需後端
- Key：`cashflowData_v1`
- 儲存內容：所有輸入值（收入、支出各欄位）、期間選擇、存款目標列表、歷史紀錄（供圖表使用）
- 每次輸入修改後自動存檔，重開頁面自動載入

### 歷史紀錄結構（供趨勢圖使用）
```js
{
  records: [
    {
      period: 'Q1/25',        // 期間標籤
      income: 195000,          // 總收入
      expense: 135000,         // 總支出
      balance: 60000           // 結餘
    },
    // ... 過去各期資料
  ],
  goals: [
    {
      id: 'xxx',
      name: '緊急備用金',
      target: 200000,
      saved: 90000
    }
  ]
}
```

---

## 財務洞察邏輯

根據計算結果自動產生文字洞察，用彩色圓點標示嚴重程度：

| 圓點顏色 | Hex | 意義 |
|---|---|---|
| 綠色 | `#639922` | 健康，表現良好 |
| 橘色 | `#BA7517` | 需注意，可改善 |
| 紅色 | `#E24B4A` | 問題，需採取行動 |

**判斷邏輯範例：**
- 儲蓄率 ≥ 20% → 綠色
- 儲蓄率 10–20% → 橘色
- 儲蓄率 < 10% 或負向現金流 → 紅色
- 固定支出 > 總收入 35% → 橘色警示
- 連續正向現金流 → 綠色鼓勵

---

## RWD 規格

```css
/* 手機版 */
@media (max-width: 480px) {
  .input-grid  { grid-template-columns: 1fr; }        /* 單欄 */
  .metrics     { grid-template-columns: 1fr 1fr; }    /* 兩欄 */
  .topbar      { flex-direction: column; gap: 12px; } /* 標題與切換開關換行 */
}
```

---

## 技術規格

- **單一 HTML 檔案**，無後端，無框架
- Chart.js 版本：`4.4.1`（從 cdnjs.cloudflare.com 載入）
- 字體：系統字體（不載入 Google Fonts，避免公司網路封鎖）
- 部署：GitHub Pages（`index.html` 放在 repo 根目錄）
- GitHub repo：`best0908/DayCounts`（已有，可另建新 repo）

---

## 目前完成狀態

- [x] 需求分析與設計方向確認
- [x] 介面設計稿（含亮色/暗色切換 mockup）
- [x] Chart.js 零軸線 plugin 完成
- [x] 亮色/暗色切換機制確認（JS hardcode 方式）
- [ ] **完整可用的 HTML 檔案（待產出）**
- [ ] localStorage 資料儲存實作
- [ ] 歷史紀錄功能（讓趨勢圖有真實資料）
- [ ] 存款目標新增 / 刪除功能
- [ ] 財務洞察自動判斷邏輯
- [ ] RWD 調整與測試
- [ ] GitHub Pages 部署

---

## 給下一個對話的指示

請接續以下工作：

1. 根據本文件的規格，產出**完整可用的 `index.html`** 檔案
2. 所有顏色用 JS hardcode（參考上方 `L` / `D` 物件），不可用 CSS 變數做主題切換
3. 輸入欄位要可以實際輸入數字，每次輸入後自動重新計算並更新畫面
4. localStorage 自動儲存所有資料
5. 歷史紀錄用手動「儲存本期紀錄」按鈕新增，趨勢圖讀取歷史資料顯示
6. 存款目標可以新增 / 刪除
7. 完成後上傳至 GitHub Pages

**設計風格參考 skill：`finance-dashboard-ui`**
