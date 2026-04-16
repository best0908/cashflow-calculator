---
name: finance-dashboard-ui
description: Design and build clean, professional financial dashboard UIs with a dark-neutral aesthetic, data-driven layouts, metric cards, Chart.js trend charts with zero-baseline annotations, savings rate progress bars, and financial health insights. Use this skill whenever the user asks for a financial tool, cash flow calculator, budget tracker, expense dashboard, investment summary, personal finance health check, or any data-heavy UI that needs to feel trustworthy and easy to read at a glance. Also trigger for requests like "professional UI", "clean dashboard", "data visualization", "俐落", "專業感", "財務", "現金流", "收支", even if they don't use the word "dashboard".
---

# Finance Dashboard UI Skill

Build clean, professional, data-forward financial interfaces. The aesthetic is calm and trustworthy — neutral surfaces, clear hierarchy, semantic color only where it carries meaning (green = positive, red = negative, blue = informational).

---

## Core Design Philosophy

- **Data first**: Numbers are the hero. Typography and spacing serve legibility.
- **Semantic color only**: Green for positive/healthy, red for negative/warning, blue for neutral data, amber for caution. Never decorative.
- **Zero noise**: No gradients on surfaces, no decorative shapes, no rounded-corner excess. Flat cards, clean borders.
- **Step-by-step flow**: Guide users through input → result → insight. Never dump everything at once.
- **Responsive by default**: All grids use `minmax(0, 1fr)` and collapse gracefully on mobile.

---

## Color System

> ⚠️ **CRITICAL: Do NOT use CSS variables for light/dark theme switching.**
> CSS variables are unreliable in widget/iframe environments — text becomes invisible because color values don't inherit correctly.
> **Always hardcode all colors using JavaScript theme objects and apply them directly via `element.style.color`, `element.style.background`, etc.**

### JS Theme Objects (always use this pattern)

```js
const L = { // Light mode
  page: '#F7F8FA', card: '#FFFFFF', input: '#F1F3F6', border: '#D0D4DC', borderSoft: '#E4E7ED',
  tPrimary: '#16191E', tSecondary: '#5A6070', tTertiary: '#9BA3B2',
  tabActiveBg: '#16191E', tabActiveColor: '#FFFFFF',
  tabInactiveBg: '#FFFFFF', tabInactiveColor: '#16191E', tabInactiveBorder: '#B0B6C4',
  trackBg: '#D0D4DC',    // 淺灰，在白色頁面上可見（不要用白色，會消失）
  trackBorder: '#B0B6C4',
  thumbBg: '#FFFFFF',
  grid: 'rgba(0,0,0,0.06)', tick: '#9BA3B2'
};
const D = { // Dark mode
  page: '#0F1117', card: '#1A1D27', input: '#22263A', border: '#2C3148', borderSoft: '#242840',
  tPrimary: '#E8EAF0', tSecondary: '#8A90A8', tTertiary: '#555D78',
  tabActiveBg: '#E8EAF0', tabActiveColor: '#0F1117',
  tabInactiveBg: '#1A1D27', tabInactiveColor: '#C0C4D6', tabInactiveBorder: '#3A3F58',
  trackBg: '#C0C4D6',    // 亮灰！不能用深色，否則在深色頁面上消失
  trackBorder: '#8A90A8',
  thumbBg: '#0F1117',
  grid: 'rgba(255,255,255,0.06)', tick: '#555D78'
};

function T() { return isDark ? D : L; }
```

Apply on every theme change by directly setting `.style` on each element:
```js
function applyTheme() {
  const t = T();
  document.getElementById('shell').style.background = t.page;
  document.getElementById('title').style.color = t.tPrimary;
  // ... apply to every element individually
  updateTabs(); // tabs need separate treatment (see below)
  buildCharts(); // rebuild charts with new tick/grid colors
}
```

### Tab / Button Color — NEVER use CSS variables

Tabs and buttons are the most common failure point. Always set colors explicitly in JS:

```js
function updateTabs() {
  const t = T();
  [0, 1].forEach(i => {
    const btn = document.getElementById('tab' + i);
    if (i === activeTab) {
      btn.style.background = t.tabActiveBg;
      btn.style.color = t.tabActiveColor;
      btn.style.borderColor = t.tabActiveBg;
    } else {
      btn.style.background = t.tabInactiveBg;
      btn.style.color = t.tabInactiveColor;      // ← This is the critical line
      btn.style.borderColor = t.tabInactiveBorder;
    }
  });
}
```

### Semantic Hex (hardcoded — CSS vars don't work inside Chart.js canvas)

| Role | Hex | Use |
|---|---|---|
| Positive / Income | `#1D9E75` | Green fills, positive result banners |
| Positive light | `#EAF3DE` | Banner background |
| Positive border | `#C0DD97` | Banner border |
| Positive text | `#27500A` | Banner amount, dark text on light green |
| Negative / Expense | `#E24B4A` | Red fills, zero-line, negative banners |
| Negative light | `#FCEBEB` | Negative banner background |
| Negative text | `#791F1F` | Dark text on light red |
| Data blue | `#378ADD` | Income lines, progress bars, neutral data |
| Caution amber | `#BA7517` | Warning insights |
| Neutral gray | `#888780` | Supporting data, other categories |

---

## Typography

```css
font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', sans-serif;
```

- Page title: `20px`, weight `500`
- Section label: `11px`, weight `500`, `letter-spacing: 0.08em`, `text-transform: uppercase`
- Card title: `13px`, weight `500`, `color: var(--color-text-secondary)`
- Metric value: `17–22px`, weight `500`
- Body / hint: `12–13px`, weight `400`, `color: var(--color-text-tertiary)`

---

## Component Patterns

### Page Header
```html
<div style="font-size:20px;font-weight:500;color:var(--color-text-primary);margin-bottom:4px;">頁面標題</div>
<div style="font-size:13px;color:var(--color-text-tertiary);margin-bottom:1.6rem;">副標題說明文字</div>
```

### Theme Toggle Switch (☀️ / 🌙)

Use an icon + sliding toggle + icon layout. **No text labels** — icons are universally understood and avoid the invisible-text problem.

```html
<div onclick="toggleTheme()" style="display:flex;align-items:center;gap:8px;cursor:pointer;flex-shrink:0;">
  <span style="font-size:15px;">☀️</span>
  <div id="track" style="width:44px;height:24px;border-radius:999px;position:relative;transition:background 0.22s,border-color 0.22s;">
    <div id="thumb" style="width:18px;height:18px;border-radius:50%;position:absolute;top:2px;left:2px;transition:transform 0.22s,background 0.22s;"></div>
  </div>
  <span style="font-size:15px;">🌙</span>
</div>
```

> ⚠️ **開關顏色關鍵原則：track 顏色必須與頁面背景形成對比，而不是跟隨頁面背景色。**
> 亮色模式：track 用淺灰（不是白色）；暗色模式：track 用亮灰（不是深色），否則開關會消失在背景裡。

在 JS theme 物件中設定：
```js
const L = {
  // ...其他顏色...
  trackBg: '#D0D4DC',    // 淺灰，在白色頁面上可見
  trackBorder: '#B0B6C4',
  thumbBg: '#FFFFFF',    // 白色 thumb 在灰色 track 上清楚
};
const D = {
  // ...其他顏色...
  trackBg: '#C0C4D6',    // ← 亮灰！不能用深色，否則在深色頁面上消失
  trackBorder: '#8A90A8',
  thumbBg: '#0F1117',    // 深色 thumb 在亮灰 track 上清楚
};
```

Update via JS on theme change:
```js
const track = document.getElementById('track');
const thumb = document.getElementById('thumb');
track.style.background = t.trackBg;
track.style.border = `1.5px solid ${t.trackBorder}`;
thumb.style.background = t.thumbBg;
thumb.style.transform = isDark ? 'translateX(20px)' : 'translateX(0)';
```

### Period Tabs (月 / 季 切換)
```html
<div style="display:flex;gap:6px;margin-bottom:1.6rem;">
  <button style="padding:7px 18px;border-radius:999px;border:0.5px solid var(--color-border-secondary);
    background:var(--color-text-primary);color:var(--color-background-primary);
    font-size:13px;font-weight:500;cursor:pointer;">每月</button>
  <button style="padding:7px 18px;border-radius:999px;border:0.5px solid var(--color-border-secondary);
    background:transparent;color:var(--color-text-secondary);
    font-size:13px;font-weight:500;cursor:pointer;">每季</button>
</div>
```

### Numbered Step Label
```html
<div style="font-size:11px;font-weight:500;letter-spacing:0.08em;text-transform:uppercase;
  color:var(--color-text-tertiary);margin-bottom:10px;display:flex;align-items:center;gap:8px;">
  <span style="width:18px;height:18px;border-radius:50%;
    background:var(--color-text-primary);color:var(--color-background-primary);
    font-size:10px;display:flex;align-items:center;justify-content:center;font-weight:500;">1</span>
  步驟標題
</div>
```

### Section Card (input container)
```html
<div style="background:var(--color-background-primary);border:0.5px solid var(--color-border-tertiary);
  border-radius:14px;padding:1.1rem 1.3rem;margin-bottom:14px;">
  <!-- content -->
</div>
```

### Input Grid (2 columns)
```html
<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
  <div style="display:flex;flex-direction:column;gap:5px;">
    <div style="font-size:12px;color:var(--color-text-secondary);font-weight:500;">欄位名稱</div>
    <div style="font-size:11px;color:var(--color-text-tertiary);">說明提示</div>
    <div style="display:flex;align-items:center;gap:6px;
      background:var(--color-background-secondary);border-radius:8px;padding:8px 12px;
      border:0.5px solid var(--color-border-tertiary);">
      <span style="font-size:12px;color:var(--color-text-tertiary);font-weight:500;">NT$</span>
      <span style="font-size:15px;font-weight:500;color:var(--color-text-primary);">0</span>
    </div>
  </div>
</div>
```

### Result Banner — Positive
```html
<div style="border-radius:12px;padding:16px 20px;margin-bottom:14px;
  background:#EAF3DE;border:1px solid #C0DD97;
  display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
  <div>
    <div style="font-size:11px;font-weight:500;letter-spacing:0.06em;text-transform:uppercase;color:#3B6D11;margin-bottom:4px;">
      現金流狀態
    </div>
    <div style="font-size:28px;font-weight:500;color:#27500A;">+ NT$60,000</div>
  </div>
  <span style="font-size:12px;padding:5px 14px;border-radius:999px;
    font-weight:500;background:#C0DD97;color:#27500A;">正向現金流 ↑</span>
</div>
```

### Result Banner — Negative
Replace colors: bg `#FCEBEB`, border `#F7C1C1`, text `#A32D2D` / `#791F1F`, tag bg `#F7C1C1`.

### Metric Cards Row (3 columns)
```html
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px;">
  <div style="background:var(--color-background-secondary);border-radius:10px;padding:12px 14px;">
    <div style="font-size:11px;color:var(--color-text-tertiary);margin-bottom:5px;font-weight:500;">總收入</div>
    <div style="font-size:17px;font-weight:500;color:var(--color-text-primary);">195,000</div>
    <div style="font-size:11px;color:var(--color-text-tertiary);margin-top:2px;">本季</div>
  </div>
  <!-- repeat for 支出, 儲蓄率 -->
</div>
```

### Financial Insight List
```html
<div style="background:var(--color-background-primary);border:0.5px solid var(--color-border-tertiary);
  border-radius:14px;padding:1.1rem 1.3rem;margin-bottom:14px;">
  <div style="font-size:13px;font-weight:500;color:var(--color-text-secondary);margin-bottom:12px;">財務洞察</div>

  <!-- Green insight -->
  <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:10px;">
    <div style="width:8px;height:8px;border-radius:50%;background:#639922;flex-shrink:0;margin-top:5px;"></div>
    <div>
      <div style="font-size:13px;color:var(--color-text-primary);line-height:1.5;">洞察標題</div>
      <div style="font-size:12px;color:var(--color-text-tertiary);">補充說明</div>
    </div>
  </div>

  <!-- Amber insight: dot background #BA7517 -->
  <!-- Red insight: dot background #E24B4A -->
</div>
```

### Savings Rate Bar (with red minimum marker)
```html
<div style="margin-top:12px;">
  <div style="display:flex;justify-content:space-between;font-size:12px;
    color:var(--color-text-secondary);margin-bottom:5px;">
    <span>儲蓄率</span><span>30.8%</span>
  </div>
  <div style="height:8px;background:var(--color-background-secondary);border-radius:99px;
    overflow:hidden;position:relative;">
    <div style="height:100%;width:30.8%;border-radius:99px;background:#378ADD;"></div>
    <div style="position:absolute;top:-3px;left:20%;width:2px;height:14px;
      background:#E24B4A;border-radius:1px;"></div>
  </div>
  <div style="font-size:11px;color:var(--color-text-tertiary);margin-top:4px;">
    紅線 = 建議最低標準 20%
  </div>
</div>
```

### Goal Progress Row
```html
<div style="margin-bottom:14px;">
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
    <span style="font-size:13px;font-weight:500;color:var(--color-text-primary);">目標名稱</span>
    <span style="font-size:12px;color:var(--color-text-tertiary);">45% · 目標 200,000</span>
  </div>
  <div style="height:5px;background:var(--color-background-secondary);border-radius:99px;overflow:hidden;">
    <div style="height:100%;width:45%;border-radius:99px;background:#378ADD;"></div>
  </div>
  <div style="display:flex;justify-content:space-between;font-size:11px;
    color:var(--color-text-tertiary);margin-top:5px;">
    <span>已存 90,000</span><span>還差 110,000</span>
  </div>
</div>
```

---

## Chart.js Patterns

Always load from CDN:
```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js"></script>
```

### Zero-Baseline Annotation Plugin
**Always include this** for financial charts — draws a red dashed line at y=0 so users can instantly judge positive vs negative cash flow.

```js
const zeroLinePlugin = {
  id: 'zeroLine',
  afterDraw(chart) {
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    const yZero = y.getPixelForValue(0);
    if (yZero < chart.chartArea.top || yZero > chart.chartArea.bottom) return;
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#E24B4A';
    ctx.moveTo(left, yZero);
    ctx.lineTo(right, yZero);
    ctx.stroke();
    ctx.restore();
  }
};
```

Pass as `plugins: [zeroLinePlugin]` in the Chart constructor (second argument).

### Trend Line Chart (收支趨勢)
```js
new Chart(document.getElementById('trendChart'), {
  type: 'line',
  plugins: [zeroLinePlugin],
  data: {
    labels: ['Q3/23','Q4/23','Q1/24','Q2/24','Q3/24','Q4/24','Q1/25'],
    datasets: [
      {
        label: '收入', data: incomeData,
        borderColor: '#378ADD', backgroundColor: 'rgba(55,138,221,0.07)',
        tension: 0.35, pointRadius: 4, pointBackgroundColor: '#378ADD',
        borderWidth: 2, fill: false
      },
      {
        label: '支出', data: expenseData,
        borderColor: '#E24B4A', backgroundColor: 'rgba(226,75,74,0.07)',
        tension: 0.35, pointRadius: 4, pointBackgroundColor: '#E24B4A',
        borderWidth: 2, fill: false
      },
      {
        label: '結餘', data: balanceData,
        borderColor: '#1D9E75', backgroundColor: 'rgba(29,158,117,0.10)',
        tension: 0.35, pointRadius: 5, borderDash: [6, 3], fill: false,
        /* Color each point by sign */
        pointBackgroundColor: balanceData.map(v => v >= 0 ? '#1D9E75' : '#E24B4A'),
        pointBorderColor:     balanceData.map(v => v >= 0 ? '#1D9E75' : '#E24B4A'),
        borderWidth: 2
      }
    ]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: ctx => {
            const v = ctx.raw;
            const suffix = ctx.datasetIndex === 2 ? (v >= 0 ? ' ▲ 正向' : ' ▼ 負向') : '';
            return ctx.dataset.label + '：NT$ ' + v.toLocaleString() + suffix;
          }
        }
      }
    },
    scales: {
      x: { ticks: { font: { size: 11 }, autoSkip: false }, grid: { color: 'rgba(128,128,128,0.07)' } },
      y: {
        ticks: { font: { size: 11 }, callback: v => (v >= 0 ? '' : '-') + '$' + Math.abs(v / 1000) + 'k' },
        grid: { color: 'rgba(128,128,128,0.07)' },
        grace: '10%'
      }
    }
  }
});
```

### Balance Bar Chart (結餘正負長條)
```js
new Chart(document.getElementById('balanceChart'), {
  type: 'bar',
  plugins: [zeroLinePlugin],
  data: {
    labels,
    datasets: [{
      label: '結餘',
      data: balanceData,
      backgroundColor: balanceData.map(v => v >= 0 ? 'rgba(29,158,117,0.75)' : 'rgba(226,75,74,0.75)'),
      borderRadius: 5,
      borderWidth: 0
    }]
  },
  options: {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: ctx => {
            const v = ctx.raw;
            return 'NT$ ' + v.toLocaleString() + (v >= 0 ? ' ▲ 正向現金流' : ' ▼ 負向現金流');
          }
        }
      }
    },
    scales: {
      x: { ticks: { font: { size: 11 }, autoSkip: false }, grid: { display: false } },
      y: {
        ticks: { font: { size: 11 }, callback: v => (v >= 0 ? '+' : '') + v / 1000 + 'k' },
        grid: { color: 'rgba(128,128,128,0.07)' },
        grace: '15%'
      }
    }
  }
});
```

### Chart Legend (always custom HTML, never Chart.js default)
```html
<div style="display:flex;gap:14px;flex-wrap:wrap;">
  <span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--color-text-tertiary);">
    <span style="width:10px;height:10px;border-radius:2px;background:#378ADD;"></span>收入
  </span>
  <span style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--color-text-tertiary);">
    <span style="width:10px;height:10px;border-radius:2px;background:#E24B4A;"></span>支出
  </span>
</div>
```

### Canvas wrapper (always use this, never set height on canvas itself)
```html
<div style="position:relative;width:100%;height:240px;">
  <canvas id="myChart" role="img" aria-label="圖表描述">文字替代說明</canvas>
</div>
```

---

## Chart Zero-Line Annotation Note
Always add below each trend chart:
```html
<div style="font-size:11px;color:var(--color-text-tertiary);margin-top:8px;display:flex;align-items:center;gap:6px;">
  <span style="display:inline-block;width:24px;height:1.5px;background:#E24B4A;vertical-align:middle;"></span>
  零基準線：結餘在線上方為正向現金流，低於線則為負向現金流
</div>
```

---

## RWD Rules

```css
@media (max-width: 480px) {
  .input-grid  { grid-template-columns: 1fr; }
  .metrics-row { grid-template-columns: 1fr 1fr; }
  .result-banner { flex-direction: column; align-items: flex-start; }
}
```

---

## localStorage Pattern (for persistent financial data)

```js
const KEY = 'financeData_v1';

function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || defaultData;
  } catch { return defaultData; }
}
```

---

## Insight Dot Color Rules

| Color | Hex | Meaning |
|---|---|---|
| Green dot | `#639922` | Healthy, on track |
| Amber dot | `#BA7517` | Caution, worth monitoring |
| Red dot | `#E24B4A` | Problem, action needed |

---

## Dos and Don'ts

| ✅ Do | ❌ Don't |
|---|---|
| **JS hardcode all colors** via theme objects (L/D) | Use CSS variables `var(--color-*)` for theme switching — invisible in widgets |
| Set button/tab colors explicitly in `updateTabs()` | Rely on CSS class color inheritance for buttons |
| Call `applyTheme()` on every toggle | Only change `className` and expect CSS to handle colors |
| Zero-baseline red dashed line on all financial charts | Omit the zero line |
| Custom HTML chart legend with square swatches | Use Chart.js default legend |
| Numbered step labels to guide user flow | Dump all inputs on one screen |
| `minmax(0, 1fr)` on all grid columns | `1fr` alone (causes overflow) |
| Point color by sign on balance line | Single color for all points |
| `grace: '10%'` on y-axis | Let zero-line clip outside chart |
| `autoSkip: false` on x-axis | Let labels skip and confuse |
| ☀️ / 🌙 icon toggle, no text | Text-only toggle button (text disappears in light mode) |
| 開關 track 用**對比色**（亮色模式淺灰，暗色模式亮灰） | 開關 track 跟隨頁面背景色（開關會消失不見） |
| Rebuild charts after theme switch | Keep old charts (grid/tick colors won't update) |

---

## Release / Cache Invalidation Rule

If the project uses a `service worker` or PWA shell caching, treat cache invalidation as part of every real release.

- When changing `index.html`, `app.js`, `styles.css`, `manifest.webmanifest`, icons, or any UI text/interaction that users must see immediately, **also bump the cache version in `sw.js`**.
- Do not assume redeploying files is enough. Users may still be running an older cached shell.
- If a user says "I still see the old button/page/text", check `sw.js` cache version before assuming the new code failed.
- After important UI fixes, recommend a hard refresh or service worker refresh path.

### Required release checklist

- Update app files
- Bump `CACHE_VERSION` in `sw.js`
- Redeploy
- Verify the live site is serving the new shell, not a cached old shell
