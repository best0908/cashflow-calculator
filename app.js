/* ================================================================
   ⚙️  CONFIGURATION
   ──────────────────────────────────────────────────────────────
   啟用 Google 登入：
   1. 前往 https://console.cloud.google.com/
   2. 建立專案 → API 和服務 → 憑證
   3. 建立「OAuth 2.0 用戶端 ID」，類型選「網頁應用程式」
   4. 「授權的 JavaScript 來源」填入你的網站網址
      （本機測試可填 http://localhost 或 http://127.0.0.1）
   5. 複製「用戶端 ID」，貼到下方 GOOGLE_CLIENT_ID
   ================================================================ */
const GOOGLE_CLIENT_ID = '65575410329-08ctqbpvclo2rl8qk5b2flk6tiu1cmrn.apps.googleusercontent.com';

/* ── Firebase configuration (fill in firebase-config.js) ── */
const FIREBASE_CONFIG = window.CASHFLOW_FIREBASE_CONFIG || {};
const FIREBASE_REQUIRED_KEYS = ['apiKey', 'authDomain', 'projectId', 'appId'];
const FIREBASE_COLLECTION = 'cashflowUsers';
const STORAGE_SCHEMA_VERSION = 1;
const ADMIN_CONFIG_COLLECTION = 'adminConfig';
const USER_REGISTRY_COLLECTION = 'userRegistry';
/* 固定的超級管理員，不可被移除 */
const BOOTSTRAP_ADMINS = ['arxre7777@gmail.com'];
const DEFAULT_INCOME_CATEGORIES = [
  { id:'fixed', name:'固定收入', hint:'薪資、津貼等每期固定收入', custom:false },
  { id:'variable', name:'變動收入', hint:'獎金、接案等不固定收入', custom:false }
];
const DEFAULT_EXPENSE_CATEGORIES = [
  { id:'fixed', name:'固定支出', hint:'房租、貸款等每期固定支出', custom:false },
  { id:'living', name:'生活費用', hint:'飲食、交通、水電等必要支出', custom:false },
  { id:'entertainment', name:'娛樂社交', hint:'聚餐、旅遊、休閒娛樂等支出', custom:false },
  { id:'other', name:'其他支出', hint:'臨時性或未分類的其他支出', custom:false }
];

/* ── State ── */
let isDark = false;
let activeTab = 0;
let currentUser = null; // { id, name, email, picture, isGuest, firebaseUid }
let firebaseReady = false;
let firebaseAuth = null;
let firebaseDb = null;
let userDataCache = null;
let activeDataOwnerId = null;
let saveDebounceTimer = null;
let pendingCloudPayload = null;
let pendingCloudUid = null;
let lastFirebaseError = '';
let serviceWorkerRegistered = false;
let googleSigninRendered = false;

/* ── Admin state ── */
let isAdmin = false;
let adminViewTargetUid = null;   // 管理員正在查看的使用者 Firebase UID，null = 自己
let adminViewTargetInfo = null;  // { uid, email, name, picture }
let adminConfigCache = null;     // { admins: ['email1', ...] }
let userRegistryCache = [];      // [{ uid, email, name, picture }]

/* ── Theme palettes ── */
const L = {
  page:'#F7F8FA', card:'#FFFFFF', input:'#F1F3F6', border:'#D0D4DC', borderSoft:'#E4E7ED',
  tPrimary:'#16191E', tSecondary:'#5A6070', tTertiary:'#9BA3B2',
  tabActiveBg:'#16191E', tabActiveColor:'#FFFFFF',
  tabInactiveBg:'#FFFFFF', tabInactiveColor:'#16191E', tabInactiveBorder:'#B0B6C4',
  trackBg:'#D0D4DC', trackBorder:'#B0B6C4', thumbBg:'#FFFFFF',
  grid:'rgba(0,0,0,0.06)', tick:'#9BA3B2',
  inputBorder:'#D0D4DC', inputPrefix:'#9BA3B2', inputText:'#16191E',
  divider:'#E4E7ED'
};
const D = {
  page:'#0F1117', card:'#1C1F2E', input:'#252A3D', border:'#333A55', borderSoft:'#2A3048',
  tPrimary:'#F0F2FA',   tSecondary:'#A8B2CC',   tTertiary:'#7A87A8',
  tabActiveBg:'#F0F2FA', tabActiveColor:'#0F1117',
  tabInactiveBg:'#1C1F2E', tabInactiveColor:'#C8D0E8', tabInactiveBorder:'#3D4560',
  trackBg:'#C8D0E8', trackBorder:'#8A90A8', thumbBg:'#0F1117',
  grid:'rgba(255,255,255,0.08)', tick:'#7A87A8',
  inputBorder:'#333A55', inputPrefix:'#7A87A8', inputText:'#F0F2FA',
  divider:'#2C3350'
};
function T(){ return isDark ? D : L; }

/* ── Helpers ── */
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function el(id){ return document.getElementById(id); }
function updateThemeColorMeta(){
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute('content', isDark ? '#0F1117' : '#F7F8FA');
}

function isStandaloneMode(){
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function applyDisplayModeState(){
  document.documentElement.classList.toggle('is-standalone', isStandaloneMode());
}

function registerServiceWorker(){
  if(serviceWorkerRegistered || !('serviceWorker' in navigator)) return;
  serviceWorkerRegistered = true;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then(registration => registration.update().catch(() => {}))
      .catch(error => {
        console.warn('Service worker registration failed:', error);
      });
  }, { once:true });
}

function applyReadOnlyViewState(){
  const readOnly = isAdminViewMode();
  const mainApp = el('main-app');
  if(mainApp) mainApp.classList.toggle('is-readonly', readOnly);

  const saveSection = el('save-section');
  if(saveSection) saveSection.style.display = readOnly ? 'none' : '';

  const addGoalForm = el('add-goal-form');
  if(addGoalForm) addGoalForm.style.display = readOnly ? 'none' : '';

  document.querySelectorAll('.history-actions,.goal-del,.ptab-actions,.add-person-tab').forEach(node => {
    node.style.display = readOnly ? 'none' : '';
  });
}

/* ================================================================
   AUTH
================================================================ */
function getSessionKey(){ return 'cf_session_v2'; }
function getUserDataKey(uid){ return 'cf_v2_' + uid; }

function getGuestUser(){
  return { id:'guest', name:'訪客', email:'', picture:'', isGuest:true, firebaseUid:null };
}

function cloneData(data){
  return data == null ? data : JSON.parse(JSON.stringify(data));
}

function normalizeEmail(email){
  return String(email || '').trim().toLowerCase();
}

function getCurrentUserProfile(){
  if(!currentUser || currentUser.isGuest || !currentUser.firebaseUid) return null;
  return {
    uid: currentUser.firebaseUid,
    email: normalizeEmail(currentUser.email),
    name: currentUser.name || '',
    picture: currentUser.picture || ''
  };
}

function normalizeRegistryUser(user){
  if(!user || !user.uid) return null;
  return {
    uid: user.uid,
    email: normalizeEmail(user.email),
    name: user.name || '',
    picture: user.picture || ''
  };
}

function isFirebaseConfigured(){
  return FIREBASE_REQUIRED_KEYS.every(key => typeof FIREBASE_CONFIG[key] === 'string' && FIREBASE_CONFIG[key].trim());
}

function initFirebaseServices(){
  if(firebaseReady || !window.firebase || !isFirebaseConfigured()) return firebaseReady;
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(FIREBASE_CONFIG);
  firebaseAuth = app.auth();
  firebaseDb = app.firestore();
  firebaseAuth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(error => {
    console.error('Firebase auth persistence setup failed:', error);
  });
  firebaseReady = true;
  return true;
}

function canUseCloudStorage(){
  if(!firebaseReady || !firebaseDb) return false;
  // 管理員查看他人資料時，仍需存取 Cloud（讀取對方的 Firestore doc）
  if(isAdmin && adminViewTargetUid) return true;
  return !!(currentUser && !currentUser.isGuest && currentUser.firebaseUid);
}

function getCurrentDataOwnerId(){
  // 管理員查看他人時，資料主體是目標使用者
  if(isAdmin && adminViewTargetUid) return adminViewTargetUid;
  if(!currentUser) return 'guest';
  return currentUser.isGuest ? 'guest' : (currentUser.firebaseUid || currentUser.id);
}

function isAdminViewMode(){
  return isAdmin && !!adminViewTargetUid;
}

function saveSession(user){ localStorage.setItem(getSessionKey(), JSON.stringify(user)); }
function loadSession(){
  try { return JSON.parse(localStorage.getItem(getSessionKey())); } catch { return null; }
}

function updateStorageNote(){
  const pill = el('save-pill');
  if(!pill) return;
  if(!currentUser || currentUser.isGuest){
    pill.textContent = '訪客模式資料會留在目前裝置';
    return;
  }
  if(lastFirebaseError && !canUseCloudStorage()){
    pill.textContent = `已登入 Google，Firebase 同步失敗：${lastFirebaseError}`;
    return;
  }
  pill.textContent = canUseCloudStorage()
    ? '已登入Google，資料自動儲存'
    : '已登入 Google，目前先暫存在這台裝置';
}

function waitForFirebaseAuthUser(timeoutMs = 2500){
  if(!firebaseAuth) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled = false;
    let unsubscribe = () => {};
    const finish = user => {
      if(settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(user || null);
    };
    const timer = setTimeout(() => finish(firebaseAuth.currentUser), timeoutMs);
    unsubscribe = firebaseAuth.onAuthStateChanged(user => finish(user), () => finish(null));
  });
}

async function signIntoFirebaseWithGoogleToken(idToken){
  if(!firebaseAuth || !idToken) return null;
  const credential = firebase.auth.GoogleAuthProvider.credential(idToken, null);
  const result = await firebaseAuth.signInWithCredential(credential);
  return result.user || null;
}

async function ensureFirebaseUser(idToken = null){
  initFirebaseServices();
  if(!firebaseAuth) return null;

  if(firebaseAuth.currentUser){
    return firebaseAuth.currentUser;
  }

  if(idToken){
    return signIntoFirebaseWithGoogleToken(idToken);
  }

  return waitForFirebaseAuthUser();
}

async function flushPendingCloudSave(){
  if(!pendingCloudPayload || !pendingCloudUid || !firebaseDb) return;
  const payload = pendingCloudPayload;
  const uid = pendingCloudUid;
  pendingCloudPayload = null;
  pendingCloudUid = null;
  const owner = getCurrentUserProfile();
  await firebaseDb.collection(FIREBASE_COLLECTION).doc(uid).set({
    schemaVersion: STORAGE_SCHEMA_VERSION,
    data: payload,
    owner: owner || null,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  }, { merge: true });
}

function queueCloudSave(data){
  if(!canUseCloudStorage()) return;
  if(isAdminViewMode()) return; // 查看他人時不儲存
  pendingCloudPayload = cloneData(data);
  pendingCloudUid = currentUser.firebaseUid;
  if(saveDebounceTimer) clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    flushPendingCloudSave().catch(error => console.error('Firebase save failed:', error));
  }, 400);
}

/* Called by Google Identity Services after sign-in */
async function handleGoogleCredential(response){
  const guestSnapshot = currentUser && currentUser.isGuest ? cloneData(loadUserData()) : null;
  try {
    const parts = response.credential.split('.');
    const payload = JSON.parse(atob(parts[1].replace(/-/g,'+').replace(/_/g,'/')));
    let firebaseUser = null;
    try {
      firebaseUser = await ensureFirebaseUser(response.credential);
      lastFirebaseError = '';
    } catch (firebaseError) {
      lastFirebaseError = firebaseError && (firebaseError.code || firebaseError.message) ? (firebaseError.code || firebaseError.message) : 'unknown_error';
      console.error('Firebase Google sign-in failed, fallback to local mode:', firebaseError);
    }
    currentUser = {
      id: 'g_' + payload.sub,
      name: payload.name,
      email: payload.email,
      picture: payload.picture || '',
      isGuest: false,
      firebaseUid: firebaseUser ? firebaseUser.uid : null
    };
    saveSession(currentUser);
    // 登記使用者 + 確認管理員身份
    await registerUserInRegistry(currentUser);
    await checkAdminStatus();
    showApp();
    await initApp({ bootstrapData: guestSnapshot });
  } catch(error){
    console.error(error);
    alert('Google 登入失敗，請稍後再試。');
  }
}

/* ================================================================
   ADMIN SYSTEM
================================================================ */

/* 判斷某 email 是否為管理員 */
function isAdminEmail(email){
  const normalized = normalizeEmail(email);
  if(!normalized) return false;
  if(BOOTSTRAP_ADMINS.includes(normalized)) return true;
  return !!(adminConfigCache && adminConfigCache.admins && adminConfigCache.admins.includes(normalized));
}

/* 從 Firestore 讀取管理員名單 */
async function loadAdminConfig(){
  if(!firebaseDb) return { admins: [...BOOTSTRAP_ADMINS] };
  try {
    const snap = await firebaseDb.collection(ADMIN_CONFIG_COLLECTION).doc('settings').get();
    if(snap.exists){
      const data = snap.data();
      const stored = Array.isArray(data.admins) ? data.admins.map(normalizeEmail).filter(Boolean) : [];
      return { admins: [...new Set([...BOOTSTRAP_ADMINS, ...stored])] };
    } else {
      await firebaseDb.collection(ADMIN_CONFIG_COLLECTION).doc('settings').set({ admins: BOOTSTRAP_ADMINS });
      return { admins: [...BOOTSTRAP_ADMINS] };
    }
  } catch(e){
    console.warn('loadAdminConfig failed:', e);
    return { admins: [...BOOTSTRAP_ADMINS] };
  }
}

/* 儲存管理員名單到 Firestore */
async function saveAdminConfig(admins){
  if(!firebaseDb || !isAdmin) return;
  const merged = [...new Set([...BOOTSTRAP_ADMINS, ...admins.map(normalizeEmail).filter(Boolean)])];
  try {
    await firebaseDb.collection(ADMIN_CONFIG_COLLECTION).doc('settings').set({ admins: merged });
    adminConfigCache = { admins: merged };
    isAdmin = isAdminEmail(currentUser && currentUser.email);
  } catch(e){
    alert('儲存管理員設定失敗：' + (e.message || e));
  }
}

/* 在 Firestore userRegistry 登記目前登入的使用者 */
async function registerUserInRegistry(user){
  if(!firebaseDb || !user || user.isGuest || !user.firebaseUid) return;
  const normalized = normalizeRegistryUser(user);
  try {
    await firebaseDb.collection(USER_REGISTRY_COLLECTION).doc(user.firebaseUid).set({
      uid: normalized.uid,
      email: normalized.email,
      name: normalized.name,
      picture: normalized.picture,
      lastSeen: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
    await firebaseDb.collection(FIREBASE_COLLECTION).doc(normalized.uid).set({
      owner: normalized,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true });
  } catch(e){
    console.warn('registerUserInRegistry failed:', e);
  }
}

async function loadCashflowUserBackfill(){
  if(!firebaseDb || !isAdmin) return [];
  try {
    const snap = await firebaseDb.collection(FIREBASE_COLLECTION).get();
    return snap.docs.map(doc => {
      const raw = doc.data() || {};
      const owner = normalizeRegistryUser(raw.owner || {});
      return owner || {
        uid: doc.id,
        email: '',
        name: raw.ownerName || '',
        picture: raw.ownerPicture || ''
      };
    }).filter(Boolean);
  } catch(e){
    console.warn('loadCashflowUserBackfill failed:', e);
    return [];
  }
}

/* 讀取所有已登記的使用者（僅管理員） */
async function loadUserRegistry(){
  if(!firebaseDb || !isAdmin) return [];
  let registryUsers = [];
  let backfillUsers = [];

  try {
    const snap = await firebaseDb.collection(USER_REGISTRY_COLLECTION).get();
    registryUsers = snap.docs
      .map(d => normalizeRegistryUser(d.data()))
      .filter(Boolean);
  } catch(e){
    console.warn('loadUserRegistry collection read failed:', e);
  }

  try {
    backfillUsers = await loadCashflowUserBackfill();
  } catch(e){
    console.warn('loadCashflowUserBackfill failed:', e);
  }

  const merged = new Map();
  [...backfillUsers, ...registryUsers].forEach(user => {
    if(!user || !user.uid) return;
    const previous = merged.get(user.uid) || {};
    merged.set(user.uid, {
      uid: user.uid,
      email: user.email || previous.email || '',
      name: user.name || previous.name || '',
      picture: user.picture || previous.picture || ''
    });
  });

  return [...merged.values()]
    .sort((a, b) => {
      const aSelf = currentUser && a.uid === currentUser.firebaseUid ? -1 : 0;
      const bSelf = currentUser && b.uid === currentUser.firebaseUid ? -1 : 0;
      if(aSelf !== bSelf) return aSelf - bSelf;
      return String(a.email || a.name || a.uid || '').localeCompare(String(b.email || b.name || b.uid || ''), 'zh-Hant');
    });
}

/* 檢查目前登入者是否為管理員，並載入 admin config */
async function checkAdminStatus(){
  if(!currentUser || currentUser.isGuest || !currentUser.email){
    isAdmin = false;
    adminConfigCache = null;
    adminViewTargetUid = null;
    adminViewTargetInfo = null;
    return;
  }
  currentUser.email = normalizeEmail(currentUser.email);
  // 先用 bootstrap 清單做即時判斷
  isAdmin = BOOTSTRAP_ADMINS.includes(currentUser.email);
  // 再從 Firestore 取最新名單
  if(firebaseReady && firebaseDb){
    adminConfigCache = await loadAdminConfig();
    isAdmin = isAdminEmail(currentUser.email);
  }
  if(!isAdmin){
    adminViewTargetUid = null;
    adminViewTargetInfo = null;
  }
}

/* 管理員切換查看目標使用者 */
async function adminViewUser(uid, email, name, picture){
  if(!isAdmin) return;
  saveCurrentFormData();
  adminViewTargetUid = uid;
  adminViewTargetInfo = { uid, email: normalizeEmail(email), name, picture: picture || '' };
  userDataCache = null;
  activeDataOwnerId = null;
  await initApp();
  renderAdminViewBanner();
  renderAdminPanel();
}

async function adminViewUserByUid(uid){
  const target = userRegistryCache.find(user => user.uid === uid);
  if(!target) return;
  await adminViewUser(target.uid, target.email, target.name, target.picture || '');
}

/* 管理員返回自己的資料 */
async function exitAdminView(){
  adminViewTargetUid = null;
  adminViewTargetInfo = null;
  userDataCache = null;
  activeDataOwnerId = null;
  await initApp();
  renderAdminViewBanner();
  renderAdminPanel();
}

/* 新增管理員 */
async function addAdminByEmail(){
  const email = prompt('請輸入要新增為管理員的 Google 帳號（Email）');
  if(!email) return;
  const trimmed = normalizeEmail(email);
  if(!trimmed.includes('@')){ alert('請輸入有效的 Email'); return; }
  const admins = adminConfigCache ? [...adminConfigCache.admins] : [...BOOTSTRAP_ADMINS];
  if(admins.includes(trimmed)){ alert('此帳號已是管理員'); return; }
  admins.push(trimmed);
  await saveAdminConfig(admins);
  renderAdminPanel();
  alert(`✅ 已將 ${trimmed} 設為管理員`);
}

/* 移除管理員 */
async function removeAdmin(email){
  const normalized = normalizeEmail(email);
  if(BOOTSTRAP_ADMINS.includes(normalized)){ alert('無法移除超級管理員'); return; }
  if(!confirm(`確定移除「${normalized}」的管理員權限？`)) return;
  const admins = (adminConfigCache ? [...adminConfigCache.admins] : [...BOOTSTRAP_ADMINS])
    .filter(e => e !== normalized);
  await saveAdminConfig(admins);
  await checkAdminStatus();
  renderAdminPanel();
}

/* 渲染管理員檢視橫幅 */
function renderAdminViewBanner(){
  const banner = el('admin-view-banner');
  if(!banner) return;
  const readOnly = isAdmin && !!adminViewTargetInfo;
  applyReadOnlyViewState();
  if(!readOnly){
    banner.style.display = 'none';
    return;
  }
  banner.style.display = 'flex';
  const pic = adminViewTargetInfo.picture
    ? `<img src="${escHtml(adminViewTargetInfo.picture)}" referrerpolicy="no-referrer" style="width:22px;height:22px;border-radius:50%;flex-shrink:0;">`
    : `<div style="width:22px;height:22px;border-radius:50%;background:#BA7517;display:flex;align-items:center;justify-content:center;font-size:11px;color:#fff;font-weight:700;flex-shrink:0;">${(adminViewTargetInfo.name||'?')[0].toUpperCase()}</div>`;
  banner.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:0;">
      ${pic}
      <div style="min-width:0;">
        <span style="font-size:12px;font-weight:700;color:#7A4500;">⚠ 管理員檢視</span>
        <span style="font-size:12px;color:#7A4500;margin-left:6px;">正在查看 <b>${escHtml(adminViewTargetInfo.name)}</b> (${escHtml(adminViewTargetInfo.email)}) 的資料，變更不會被儲存</span>
      </div>
    </div>
    <button onclick="exitAdminView()" style="flex-shrink:0;padding:5px 14px;border-radius:7px;font-size:12px;font-weight:600;cursor:pointer;border:1.5px solid #BA7517;background:transparent;color:#7A4500;font-family:inherit;white-space:nowrap;">返回我的資料</button>`;
}

/* 渲染管理員面板 */
async function renderAdminPanel(){
  const panel = el('admin-panel');
  if(!panel) return;
  if(!isAdmin){ panel.style.display = 'none'; return; }
  panel.style.display = 'block';

  const t = T();
  userRegistryCache = await loadUserRegistry();
  const adminList = adminConfigCache ? adminConfigCache.admins : [...BOOTSTRAP_ADMINS];

  // 使用者清單
  const selfUid = currentUser && currentUser.firebaseUid;
  const usersHtml = userRegistryCache.length === 0
    ? `<div style="font-size:12px;color:${t.tTertiary};padding:8px 0;">尚無其他使用者登入過此系統</div>`
    : userRegistryCache.map(u => {
        const isSelf = u.uid === selfUid;
        const isViewing = adminViewTargetUid === u.uid;
        const pic = u.picture
          ? `<img src="${escHtml(u.picture)}" referrerpolicy="no-referrer" style="width:28px;height:28px;border-radius:50%;flex-shrink:0;">`
          : `<div style="width:28px;height:28px;border-radius:50%;background:#378ADD;display:flex;align-items:center;justify-content:center;font-size:12px;color:#fff;font-weight:700;flex-shrink:0;">${(u.name||'?')[0].toUpperCase()}</div>`;
        const badge = isSelf ? `<span style="font-size:10px;background:#1D9E75;color:#fff;padding:2px 7px;border-radius:99px;margin-left:6px;">我</span>`
          : isAdminEmail(u.email) ? `<span style="font-size:10px;background:#378ADD;color:#fff;padding:2px 7px;border-radius:99px;margin-left:6px;">管理員</span>` : '';
        const viewBtn = isSelf
          ? (isViewing ? '' : '')
          : isViewing
            ? `<button onclick="exitAdminView()" style="padding:4px 12px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border:1.5px solid #BA7517;background:rgba(186,117,23,0.1);color:#7A4500;font-family:inherit;">返回自己</button>`
            : `<button onclick="adminViewUserByUid(this.dataset.uid)" data-uid="${escHtml(u.uid)}" style="padding:4px 12px;border-radius:6px;font-size:11px;font-weight:600;cursor:pointer;border:1.5px solid ${t.border};background:transparent;color:${t.tSecondary};font-family:inherit;">查看資料</button>`;
        return `<div class="admin-user-row" style="border-bottom:1px solid ${t.divider};">
          ${pic}
          <div style="flex:1;min-width:0;">
            <div style="font-size:13px;font-weight:500;color:${t.tPrimary};display:flex;align-items:center;flex-wrap:wrap;">${escHtml(u.name || u.email || u.uid || '(未知)')}${badge}</div>
            <div style="font-size:11px;color:${t.tTertiary};">${escHtml(u.email || u.uid || '')}</div>
          </div>
          ${viewBtn}
        </div>`;
      }).join('');

  // 管理員清單
  const adminListHtml = adminList.map(email => {
    const isBootstrap = BOOTSTRAP_ADMINS.includes(email);
    const delBtn = isBootstrap ? '' : `<button onclick="removeAdmin(this.dataset.email)" data-email="${escHtml(email)}" style="padding:3px 9px;border-radius:5px;font-size:10px;font-weight:600;cursor:pointer;border:1px solid #E24B4A;background:transparent;color:#E24B4A;font-family:inherit;">移除</button>`;
    return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid ${t.divider};">
      <span style="font-size:12px;color:${t.tPrimary};">${escHtml(email)}${isBootstrap?`<span style="font-size:10px;color:${t.tTertiary};margin-left:6px;">（超級管理員）</span>`:''}</span>
      ${delBtn}
    </div>`;
  }).join('');

  panel.innerHTML = `
    <div class="admin-panel-inner" style="background:${t.card};border:1px solid ${t.border};border-radius:14px;padding:1.1rem 1.4rem;margin-bottom:14px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;flex-wrap:wrap;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:13px;font-weight:700;color:${t.tPrimary};">🔑 管理員面板</span>
        </div>
        <button onclick="toggleAdminPanel()" style="background:none;border:none;cursor:pointer;font-size:12px;color:${t.tTertiary};padding:3px 8px;border-radius:5px;font-family:inherit;">收起 ▲</button>
      </div>
      <div id="admin-panel-body">
        <div style="margin-bottom:14px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${t.tTertiary};margin-bottom:10px;">使用者列表</div>
          <div id="admin-users-list">${usersHtml}</div>
        </div>
        <div style="border-top:1px solid ${t.divider};padding-top:14px;margin-top:4px;">
          <div style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${t.tTertiary};margin-bottom:10px;">管理員設定</div>
          <div id="admin-list">${adminListHtml}</div>
          <button onclick="addAdminByEmail()" style="margin-top:10px;padding:6px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;border:2px dashed ${t.border};background:transparent;color:${t.tSecondary};font-family:inherit;">＋ 新增管理員</button>
        </div>
      </div>
    </div>`;

  const body = el('admin-panel-body');
  const btn = panel.querySelector('button[onclick="toggleAdminPanel()"]');
  if(body) body.style.display = adminPanelCollapsed ? 'none' : 'block';
  if(btn) btn.textContent = adminPanelCollapsed ? '展開 ▼' : '收起 ▲';
}

let adminPanelCollapsed = true;
function toggleAdminPanel(){
  adminPanelCollapsed = !adminPanelCollapsed;
  const body = el('admin-panel-body');
  const btn = el('admin-panel') && el('admin-panel').querySelector('button[onclick="toggleAdminPanel()"]');
  if(body) body.style.display = adminPanelCollapsed ? 'none' : 'block';
  if(btn) btn.textContent = adminPanelCollapsed ? '展開 ▼' : '收起 ▲';
}

function openLoginModal(){
  el('auth-overlay').style.display = 'block';
}

function closeLoginModal(){
  el('auth-overlay').style.display = 'none';
}

function continueAsGuest(){
  closeLoginModal();
}

async function logout(){
  saveCurrentFormData();
  try {
    await flushPendingCloudSave();
  } catch(error){
    console.error('Unable to flush Firebase data before logout:', error);
  }
  if(window.google && google.accounts && google.accounts.id){
    google.accounts.id.disableAutoSelect();
  }
  if(firebaseAuth && firebaseAuth.currentUser){
    try {
      await firebaseAuth.signOut();
    } catch(error){
      console.error('Firebase sign out failed:', error);
    }
  }
  currentUser = getGuestUser();
  lastFirebaseError = '';
  isAdmin = false;
  adminViewTargetUid = null;
  adminViewTargetInfo = null;
  adminConfigCache = null;
  userRegistryCache = [];
  saveSession(currentUser);
  userDataCache = null;
  activeDataOwnerId = null;
  await initApp();
  closeLoginModal();
  updateHeaderUI();
}

function showApp(){
  closeLoginModal();
  updateHeaderUI();
}

function updateHeaderUI(){
  const isGoogle = currentUser && !currentUser.isGuest;
  const t = T();
  const lbw = el('login-btn-wrap');
  const uiw = el('user-info-wrap');
  if(isGoogle){
    if(lbw) lbw.style.display = 'none';
    if(uiw) uiw.style.display = 'flex';
    const aw = el('topbar-avatar-wrap');
    if(aw){
      if(currentUser.picture){
        aw.innerHTML = `<img class="user-avatar" src="${escHtml(currentUser.picture)}" referrerpolicy="no-referrer">`;
      } else {
        const ini = (currentUser.name || '?')[0].toUpperCase();
        aw.innerHTML = `<div class="user-avatar-ph" style="width:28px;height:28px;font-size:12px;background:#378ADD;">${ini}</div>`;
      }
    }
    const nameEl = el('topbar-user-name');
    if(nameEl) nameEl.textContent = currentUser.name || '';
  } else {
    if(lbw) lbw.style.display = 'flex';
    if(uiw) uiw.style.display = 'none';
  }
  const lBtn = el('login-top-btn');
  if(lBtn){ lBtn.style.borderColor = t.border; lBtn.style.color = t.tSecondary; lBtn.style.background = t.card; }
  const oBtn = el('logout-top-btn');
  if(oBtn){ oBtn.style.borderColor = t.border; oBtn.style.color = t.tSecondary; oBtn.style.background = t.card; }
  const nameEl2 = el('topbar-user-name');
  if(nameEl2) nameEl2.style.color = t.tPrimary;
  // 管理員徽章
  const adminBadge = el('topbar-admin-badge');
  if(adminBadge) adminBadge.style.display = isAdmin ? 'inline-flex' : 'none';
  updateStorageNote();
}

/* ================================================================
   USER DATA & PERSON DATA
================================================================ */
function defaultPersonRecord(){
  return {
    activeTab:0,
    incomeCategories: DEFAULT_INCOME_CATEGORIES.map(category => ({ ...category, value:'' })),
    expenseCategories: DEFAULT_EXPENSE_CATEGORIES.map(category => ({ ...category, value:'' })),
    goals:[],
    history:[]
  };
}
function defaultUserData(){
  const pid = 'p_' + Date.now().toString(36);
  return { isDark:false, people:[{id:pid,name:'我自己'}], activePerson:pid, personData:{[pid]:defaultPersonRecord()} };
}

function getDefaultCategories(type){
  return (type === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES)
    .map(category => ({ ...category, value:'' }));
}

function normalizeCategoryEntry(type, category, index){
  const defaults = type === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
  const fallback = defaults[index] || null;
  const src = category && typeof category === 'object' ? category : {};
  const id = typeof src.id === 'string' && src.id.trim()
    ? src.id.trim()
    : (fallback ? fallback.id : `${type}_${Date.now().toString(36)}_${index}`);
  const matchedDefault = defaults.find(item => item.id === id) || fallback;
  return {
    id,
    name: typeof src.name === 'string' && src.name.trim()
      ? src.name.trim()
      : (matchedDefault ? matchedDefault.name : `${type === 'income' ? '收入' : '支出'}項目 ${index + 1}`),
    hint: typeof src.hint === 'string'
      ? src.hint
      : (matchedDefault ? matchedDefault.hint : ''),
    value: src.value != null ? String(src.value) : '',
    custom: matchedDefault ? false : (typeof src.custom === 'boolean' ? src.custom : true)
  };
}

function normalizeCategoryList(type, categories, legacyObject){
  const defaults = getDefaultCategories(type);
  if(Array.isArray(categories) && categories.length > 0){
    const normalized = categories.map((category, index) => normalizeCategoryEntry(type, category, index));
    const existingIds = new Set(normalized.map(category => category.id));
    defaults.forEach(defaultCategory => {
      if(!existingIds.has(defaultCategory.id)){
        normalized.push({ ...defaultCategory });
      }
    });
    return normalized;
  }
  const migrated = defaults.map(category => ({ ...category }));
  if(legacyObject && typeof legacyObject === 'object'){
    migrated.forEach(category => {
      if(legacyObject[category.id] != null){
        category.value = String(legacyObject[category.id]);
      }
    });
  }
  return migrated;
}

function normalizePersonRecord(record){
  const base = defaultPersonRecord();
  const src = record && typeof record === 'object' ? record : {};
  const incomeCategories = normalizeCategoryList('income', src.incomeCategories, src.income);
  const expenseCategories = normalizeCategoryList('expense', src.expenseCategories, src.expense);
  return {
    activeTab: src.activeTab === 1 ? 1 : 0,
    incomeCategories,
    expenseCategories,
    goals: Array.isArray(src.goals) ? src.goals : base.goals,
    history: Array.isArray(src.history) ? src.history.map((r,i) => r && r.id ? r : {...r, id: (r.period||'').replace(/\//g,'')+i}) : base.history
  };
}

function normalizeUserData(data){
  const base = defaultUserData();
  const src = data && typeof data === 'object' ? data : {};
  const rawPeople = Array.isArray(src.people) && src.people.length > 0 ? src.people : base.people;
  const people = rawPeople.map((person, index) => ({
    id: person && typeof person.id === 'string' && person.id ? person.id : `p_${Date.now().toString(36)}_${index}`,
    name: person && typeof person.name === 'string' && person.name.trim() ? person.name.trim() : `成員 ${index + 1}`
  }));
  const personIds = new Set(people.map(person => person.id));
  const activePerson = personIds.has(src.activePerson) ? src.activePerson : people[0].id;
  const personData = {};
  people.forEach(person => {
    personData[person.id] = normalizePersonRecord(src.personData && src.personData[person.id]);
  });
  return {
    isDark: !!src.isDark,
    people,
    activePerson,
    personData
  };
}

function readLocalUserData(uid){
  if(!uid) return null;
  try {
    const raw = localStorage.getItem(getUserDataKey(uid));
    if(!raw) return null;
    return normalizeUserData(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeLocalUserData(uid, data){
  if(!uid) return;
  localStorage.setItem(getUserDataKey(uid), JSON.stringify(normalizeUserData(data)));
}

async function loadUserDataFromStorage(options = {}){
  const { bootstrapData = null } = options;
  if(!currentUser){
    userDataCache = defaultUserData();
    activeDataOwnerId = null;
    return userDataCache;
  }

  const ownerId = getCurrentDataOwnerId();
  const localData = readLocalUserData(ownerId) || (!currentUser.isGuest ? readLocalUserData(currentUser.id) : null);

  if(currentUser.isGuest || !canUseCloudStorage()){
    userDataCache = normalizeUserData(localData || bootstrapData || defaultUserData());
    activeDataOwnerId = ownerId;
    writeLocalUserData(ownerId, userDataCache);
    return userDataCache;
  }

  try {
    const cloudDocId = ownerId;
    const snapshot = await firebaseDb.collection(FIREBASE_COLLECTION).doc(cloudDocId).get();
    let nextData = null;
    if(snapshot.exists){
      const raw = snapshot.data();
      nextData = normalizeUserData(raw && raw.data ? raw.data : raw);
      if(!isAdminViewMode() && currentUser && !currentUser.isGuest && currentUser.firebaseUid === cloudDocId){
        await firebaseDb.collection(FIREBASE_COLLECTION).doc(cloudDocId).set({
          owner: getCurrentUserProfile(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
    } else {
      nextData = normalizeUserData(localData || bootstrapData || defaultUserData());
      if(!isAdminViewMode()){
        await firebaseDb.collection(FIREBASE_COLLECTION).doc(cloudDocId).set({
          schemaVersion: STORAGE_SCHEMA_VERSION,
          data: nextData,
          owner: getCurrentUserProfile(),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }
    }
    userDataCache = nextData;
    activeDataOwnerId = ownerId;
    if(!isAdminViewMode()){
      writeLocalUserData(ownerId, userDataCache);
    }
    return userDataCache;
  } catch(error){
    console.error('Firebase load failed:', error);
    userDataCache = normalizeUserData(localData || bootstrapData || defaultUserData());
    activeDataOwnerId = ownerId;
    if(!isAdminViewMode()){
      writeLocalUserData(ownerId, userDataCache);
    }
    return userDataCache;
  }
}

function loadUserData(){
  const ownerId = getCurrentDataOwnerId();
  if(userDataCache && activeDataOwnerId === ownerId) return userDataCache;
  const localData = readLocalUserData(ownerId);
  userDataCache = normalizeUserData(localData || defaultUserData());
  activeDataOwnerId = ownerId;
  return userDataCache;
}
function saveUserData(data){
  if(!currentUser) return;
  if(isAdminViewMode()) return; // 查看他人時不寫入
  const normalized = normalizeUserData(data);
  const ownerId = getCurrentDataOwnerId();
  userDataCache = normalized;
  activeDataOwnerId = ownerId;
  writeLocalUserData(ownerId, normalized);
  if(canUseCloudStorage()){
    queueCloudSave(normalized);
  }
}
function getPersonData(pid){
  const ud = loadUserData();
  return ud.personData[pid] || defaultPersonRecord();
}
function getActivePerson(){
  const ud = loadUserData();
  return ud.people.find(p => p.id === ud.activePerson) || ud.people[0];
}

function getCategoryKey(type){
  return type === 'income' ? 'incomeCategories' : 'expenseCategories';
}

function getCategories(type){
  const ap = getActivePerson();
  if(!ap) return [];
  const pr = getPersonData(ap.id);
  const key = getCategoryKey(type);
  return Array.isArray(pr[key]) ? pr[key] : getDefaultCategories(type);
}

function getCategoryById(type, id){
  return getCategories(type).find(category => category.id === id) || null;
}

function getCategoryValue(type, id){
  const category = getCategoryById(type, id);
  return category ? (parseFloat(category.value) || 0) : 0;
}

function getCategoryTotal(type){
  return getCategories(type).reduce((sum, category) => sum + (parseFloat(category.value) || 0), 0);
}

function setCategories(type, categories){
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  if(!ud.personData[ap.id]) ud.personData[ap.id] = defaultPersonRecord();
  ud.personData[ap.id][getCategoryKey(type)] = categories.map(category => ({
    id: category.id,
    name: category.name,
    hint: category.hint,
    value: category.value != null ? String(category.value) : '',
    custom: !!category.custom
  }));
  saveUserData(ud);
}

function promptAddCategory(type){
  if(isAdminViewMode()) return;
  const label = type === 'income' ? '收入' : '支出';
  const name = prompt(`請輸入新的${label}項目名稱`);
  if(name === null) return;
  const trimmedName = name.trim();
  if(!trimmedName){ alert('名稱不可為空'); return; }
  const hint = prompt(`請輸入「${trimmedName}」的說明（可留空）`, '') || '';
  const categories = getCategories(type);
  categories.push({
    id: `${type}_${Date.now().toString(36)}`,
    name: trimmedName,
    hint: hint.trim(),
    value: '',
    custom: true
  });
  setCategories(type, categories);
  renderFinancialInputs();
  recalc();
}

function editCategory(type, id){
  if(isAdminViewMode()) return;
  const categories = getCategories(type);
  const category = categories.find(item => item.id === id);
  if(!category) return;
  const newName = prompt('項目名稱', category.name);
  if(newName === null) return;
  const trimmedName = newName.trim();
  if(!trimmedName){ alert('名稱不可為空'); return; }
  const newHint = prompt('項目說明', category.hint || '');
  if(newHint === null) return;
  category.name = trimmedName;
  category.hint = newHint.trim();
  setCategories(type, categories);
  renderFinancialInputs();
  recalc();
}

function deleteCategory(type, id){
  if(isAdminViewMode()) return;
  const categories = getCategories(type);
  const category = categories.find(item => item.id === id);
  if(!category) return;
  if(!category.custom){
    alert('預設項目不可刪除，可以改名使用。');
    return;
  }
  if(!confirm(`確定刪除「${category.name}」？`)) return;
  setCategories(type, categories.filter(item => item.id !== id));
  renderFinancialInputs();
  recalc();
}

/* ================================================================
   PEOPLE MANAGEMENT
================================================================ */
function switchPerson(pid){
  saveCurrentFormData();
  const ud = loadUserData();
  ud.activePerson = pid;
  saveUserData(ud);
  loadPersonIntoForm();
  renderPeopleTabs();
  recalc();
  buildCharts();
}

function addPerson(name){
  const ud = loadUserData();
  const pid = 'p_' + Date.now().toString(36);
  ud.people.push({id:pid, name});
  if(!ud.personData[pid]) ud.personData[pid] = defaultPersonRecord();
  saveUserData(ud);
  return pid;
}

function deletePerson(pid){
  const ud = loadUserData();
  if(ud.people.length <= 1){ alert('至少需要保留一位人員'); return; }
  const name = (ud.people.find(p => p.id === pid)||{}).name || '此人員';
  if(!confirm(`確定要刪除「${name}」及其所有資料嗎？`)) return;
  ud.people = ud.people.filter(p => p.id !== pid);
  delete ud.personData[pid];
  if(ud.activePerson === pid) ud.activePerson = ud.people[0].id;
  saveUserData(ud);
  loadPersonIntoForm();
  renderPeopleTabs();
  recalc();
  buildCharts();
}

function renamePerson(pid){
  const ud = loadUserData();
  const person = ud.people.find(p => p.id === pid);
  if(!person) return;
  const newName = prompt('請輸入新名稱', person.name);
  if(newName === null) return;
  const trimmed = newName.trim();
  if(!trimmed){ alert('名稱不可為空'); return; }
  person.name = trimmed;
  saveUserData(ud);
  renderPeopleTabs();
  renderRankings();
}

function renderPeopleTabs(){
  const ud = loadUserData();
  const people = ud.people;
  const apid = ud.activePerson;
  const t = T();
  const container = el('people-tabs-row');

  const readOnly = isAdminViewMode();
  container.innerHTML = people.map(p => {
    const active = p.id === apid;
    const wrapBorder = active ? t.tabActiveBg : t.tabInactiveBorder;
    const tabStyle = active
      ? `background:${t.tabActiveBg};color:${t.tabActiveColor};`
      : `background:${t.tabInactiveBg};color:${t.tabInactiveColor};`;
    const iconColor = active ? t.tabActiveColor : t.tTertiary;
    const showDel = people.length > 1 ? '' : 'visibility:hidden;';
    const actionsHtml = readOnly ? '' : `
      <div class="ptab-actions">
        <span class="ptab-action-btn" title="改名" style="color:${iconColor};" onclick="renamePerson('${p.id}')">✎</span>
        <span class="ptab-action-btn ptab-del" title="刪除" style="color:${iconColor};${showDel}" onclick="deletePerson('${p.id}')">✕</span>
      </div>`;
    return `<div class="person-tab-wrap" style="border-color:${wrapBorder};background:${active ? t.tabActiveBg : t.tabInactiveBg};">
      <button class="person-tab" style="${tabStyle}" onclick="switchPerson('${p.id}')">
        <span>${escHtml(p.name)}</span>
      </button>
      ${actionsHtml}
    </div>`;
  }).join('') +
    (readOnly ? '' : `<button class="add-person-tab" style="color:${t.tSecondary};border-color:${t.border};" onclick="showAddPersonForm()">
      ＋ 新增
    </button>`);

  // Apply theme to people label and form elements
  const plbl = el('people-label');
  if(plbl) plbl.style.color = t.tTertiary;
  const apInput = el('ap-input');
  if(apInput){ apInput.style.borderColor = t.border; apInput.style.color = t.tPrimary; apInput.style.background = t.input; }
  const apCancel = el('ap-cancel');
  if(apCancel){ apCancel.style.borderColor = t.border; apCancel.style.color = t.tSecondary; }

  renderRankings();
}

function showAddPersonForm(){
  el('add-person-form-wrap').style.display = 'block';
  el('ap-input').value = '';
  el('ap-input').focus();
}
function cancelAddPerson(){
  el('add-person-form-wrap').style.display = 'none';
}
function confirmAddPerson(){
  const name = el('ap-input').value.trim();
  if(!name){ alert('請輸入姓名'); return; }
  const pid = addPerson(name);
  cancelAddPerson();
  switchPerson(pid);
}

function renderFinancialInputs(){
  const t = T();
  const readOnly = isAdminViewMode();

  [
    { type:'income', containerId:'income-items', addRowId:'income-add-row' },
    { type:'expense', containerId:'expense-items', addRowId:'expense-add-row' }
  ].forEach(section => {
    const container = el(section.containerId);
    if(!container) return;
    const categories = getCategories(section.type);
    container.innerHTML = categories.map(category => `
      <div class="ig">
        <div class="category-head">
          <div class="category-title-wrap">
            <div class="il">${escHtml(category.name)}</div>
            <div class="ih">${escHtml(category.hint || '可自訂此項目的說明')}</div>
          </div>
          ${readOnly ? '' : `
            <div class="category-actions">
              <button class="category-action-btn" type="button" title="編輯" style="color:${t.tSecondary};" onclick="editCategory('${section.type}','${category.id}')">✎</button>
              <button class="category-action-btn" type="button" title="${category.custom ? '刪除' : '預設項目不可刪除'}" style="color:${category.custom ? t.tTertiary : t.border};" onclick="deleteCategory('${section.type}','${category.id}')">✕</button>
            </div>`}
        </div>
        <div class="money-wrap" style="background:${t.input};border-color:${t.inputBorder};">
          <span class="money-prefix" style="color:${t.inputPrefix};">NT$</span>
          <input
            class="money-input js-category-input"
            type="number"
            min="0"
            placeholder="0"
            data-cat-type="${section.type}"
            data-cat-id="${category.id}"
            value="${escHtml(category.value || '')}"
            oninput="recalc()"
          />
        </div>
      </div>`).join('');

    const addRow = el(section.addRowId);
    if(addRow){
      addRow.style.display = readOnly ? 'none' : 'flex';
      const btn = addRow.querySelector('.category-add-btn');
      if(btn){
        btn.style.color = t.tSecondary;
        btn.style.borderColor = t.border;
        btn.style.background = 'transparent';
      }
      addRow.style.borderColor = t.divider;
    }
  });
}

/* ================================================================
   FORM I/O
================================================================ */
function saveCurrentFormData(){
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  const pr = ud.personData[ap.id] || defaultPersonRecord();
  pr.activeTab = activeTab;
  pr.incomeCategories = getCategories('income').map(category => ({ ...category }));
  pr.expenseCategories = getCategories('expense').map(category => ({ ...category }));
  document.querySelectorAll('.js-category-input').forEach(input => {
    const type = input.dataset.catType;
    const id = input.dataset.catId;
    const key = getCategoryKey(type);
    if(!Array.isArray(pr[key])) return;
    const target = pr[key].find(category => category.id === id);
    if(target) target.value = input.value;
  });
  ud.personData[ap.id] = pr;
  ud.isDark = isDark;
  saveUserData(ud);
}

function loadPersonIntoForm(){
  const ap = getActivePerson();
  if(!ap) return;
  const pr = getPersonData(ap.id);
  activeTab = pr.activeTab || 0;
  renderFinancialInputs();
}

/* ================================================================
   CALCULATION
================================================================ */
function getNum(id){ return parseFloat(el(id).value) || 0; }

function recalc(){
  saveCurrentFormData();
  const totalIncome = getCategoryTotal('income');
  const totalExpense = getCategoryTotal('expense');
  const balance = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (balance / totalIncome * 100) : null;
  const periodLabel = activeTab === 0 ? '本月' : '本季';
  const banner = el('result-banner');

  if(totalIncome === 0 && totalExpense === 0){
    banner.style.background = isDark ? '#1A1D27' : '#F1F3F6';
    banner.style.border = `1px solid ${isDark ? '#2C3148' : '#D0D4DC'}`;
    el('banner-status').style.color = isDark ? '#555D78' : '#9BA3B2';
    el('banner-amount').style.color = isDark ? '#8A90A8' : '#5A6070';
    el('banner-amount').textContent = 'NT$ 0';
    el('banner-tag').style.background = isDark ? '#22263A' : '#E4E7ED';
    el('banner-tag').style.color = isDark ? '#8A90A8' : '#5A6070';
    el('banner-tag').textContent = '請填入收支資料';
  } else if(balance >= 0){
    banner.style.background = '#EAF3DE'; banner.style.border = '1px solid #C0DD97';
    el('banner-status').style.color = '#3B6D11';
    el('banner-amount').style.color = '#27500A';
    el('banner-amount').textContent = '+ NT$' + balance.toLocaleString();
    el('banner-tag').style.background = '#C0DD97'; el('banner-tag').style.color = '#27500A';
    el('banner-tag').textContent = `${periodLabel}正向現金流 ↑`;
  } else {
    banner.style.background = '#FCEBEB'; banner.style.border = '1px solid #F7C1C1';
    el('banner-status').style.color = '#A32D2D';
    el('banner-amount').style.color = '#791F1F';
    el('banner-amount').textContent = '- NT$' + Math.abs(balance).toLocaleString();
    el('banner-tag').style.background = '#F7C1C1'; el('banner-tag').style.color = '#791F1F';
    el('banner-tag').textContent = `${periodLabel}負向現金流 ↓`;
  }
  el('banner-status').textContent = `${periodLabel}現金流狀態`;
  el('mv1').textContent = totalIncome.toLocaleString();
  el('mv2').textContent = totalExpense.toLocaleString();
  el('ms1').textContent = periodLabel;
  el('ms2').textContent = periodLabel;
  el('mv3').textContent = savingsRate !== null ? savingsRate.toFixed(1) + '%' : '-';
  el('rate-val').textContent = savingsRate !== null ? savingsRate.toFixed(1) + '%' : '-';
  el('rate-fill').style.width = savingsRate !== null ? Math.min(Math.max(savingsRate,0),100) + '%' : '0%';

  renderInsights(totalIncome, totalExpense, balance, savingsRate);
  renderRankings();
}

function renderInsights(income, expense, balance, savingsRate){
  const list = el('insights-list');
  const t = T();
  const rows = [];
  if(income === 0 && expense === 0){
    list.innerHTML = `<div style="font-size:13px;color:${t.tTertiary};padding:4px 0;">填入收支資料後，這裡將顯示財務洞察。</div>`;
    return;
  }
  if(savingsRate !== null){
    if(savingsRate >= 20) rows.push({dot:'#639922', text:`儲蓄率 ${savingsRate.toFixed(1)}%，達到建議標準`, sub:'每期穩定儲蓄，長期財務健康'});
    else if(savingsRate >= 10) rows.push({dot:'#BA7517', text:`儲蓄率 ${savingsRate.toFixed(1)}%，略低於建議標準 20%`, sub:'建議嘗試減少非必要支出，提高儲蓄比例'});
    else if(savingsRate >= 0) rows.push({dot:'#E24B4A', text:`儲蓄率 ${savingsRate.toFixed(1)}%，遠低於建議標準`, sub:'財務壓力較大，建議檢視固定支出與生活費用'});
    else rows.push({dot:'#E24B4A', text:'本期為負向現金流，支出超過收入', sub:'建議盡速找出可削減的支出項目'});
  }
  const fixedExp = getCategoryValue('expense', 'fixed');
  if(income > 0 && fixedExp > 0){
    const r = fixedExp / income * 100;
    if(r > 40) rows.push({dot:'#E24B4A', text:`固定支出佔收入 ${r.toFixed(0)}%，比例偏高`, sub:'房租或貸款若超過 40%，財務彈性受限'});
    else if(r > 30) rows.push({dot:'#BA7517', text:`固定支出佔收入 ${r.toFixed(0)}%，尚在合理範圍`, sub:'建議維持在 30% 以下以保留足夠彈性'});
    else rows.push({dot:'#639922', text:`固定支出佔收入 ${r.toFixed(0)}%，比例健康`, sub:'固定成本控制良好，財務彈性充足'});
  }
  const entExp = getCategoryValue('expense', 'entertainment');
  if(income > 0 && entExp > 0){
    const r = entExp / income * 100;
    if(r > 15) rows.push({dot:'#BA7517', text:`娛樂社交佔收入 ${r.toFixed(0)}%，稍偏高`, sub:'建議維持在收入的 10–15% 以內'});
    else rows.push({dot:'#639922', text:`娛樂社交佔收入 ${r.toFixed(0)}%，控制良好`, sub:'生活品質與財務規劃取得平衡'});
  }
  list.innerHTML = rows.map(r => `
    <div class="insight-row">
      <div class="idot" style="background:${r.dot};"></div>
      <div>
        <div class="itext" style="color:${T().tPrimary};">${r.text}</div>
        <div class="isub" style="color:${T().tTertiary};">${r.sub}</div>
      </div>
    </div>`).join('');
}

/* ================================================================
   GOALS
================================================================ */
const GOAL_COLORS = ['#378ADD','#1D9E75','#7F77DD','#BA7517','#E24B4A'];

function loadGoals(){
  const ap = getActivePerson();
  return ap ? (getPersonData(ap.id).goals || []) : [];
}
function saveGoals(goals){
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  if(!ud.personData[ap.id]) ud.personData[ap.id] = defaultPersonRecord();
  ud.personData[ap.id].goals = goals;
  saveUserData(ud);
}
function addGoal(){
  if(isAdminViewMode()) return;
  const name = el('inp-gname').value.trim();
  const target = parseFloat(el('inp-gtarget').value) || 0;
  const saved = parseFloat(el('inp-gsaved').value) || 0;
  if(!name || target <= 0) return;
  const goals = loadGoals();
  goals.push({id: Date.now().toString(36), name, target, saved});
  saveGoals(goals);
  el('inp-gname').value = ''; el('inp-gtarget').value = ''; el('inp-gsaved').value = '';
  renderGoals();
}
function deleteGoal(id){
  if(isAdminViewMode()) return;
  if(!confirm('確定刪除這個目標？')) return;
  saveGoals(loadGoals().filter(g => g.id !== id));
  renderGoals();
}

function editGoal(id){
  if(isAdminViewMode()) return;
  const goals = loadGoals();
  const g = goals.find(x => x.id === id);
  if(!g) return;
  const newName = prompt('目標名稱', g.name);
  if(newName === null) return;
  const newTarget = prompt('目標金額 (NT$)', g.target);
  if(newTarget === null) return;
  const newSaved = prompt('目前已存 (NT$)', g.saved);
  if(newSaved === null) return;
  const trimName = newName.trim();
  const target = parseFloat(newTarget) || 0;
  const saved = parseFloat(newSaved) || 0;
  if(!trimName || target <= 0){ alert('名稱與目標金額不可為空'); return; }
  g.name = trimName;
  g.target = target;
  g.saved = saved;
  saveGoals(goals);
  renderGoals();
}
function renderGoals(){
  const goals = loadGoals();
  const t = T();
  const list = el('goals-list');
  const readOnly = isAdminViewMode();
  const agf = el('add-goal-form');
  if(agf) agf.style.display = readOnly ? 'none' : '';
  if(goals.length === 0){
    list.innerHTML = `<div class="history-empty" style="color:${t.tTertiary};">${readOnly ? '此使用者尚無儲蓄目標' : '還沒有目標，在下方新增吧'}</div>`;
    return;
  }
  list.innerHTML = goals.map((g, i) => {
    const pct = Math.min(Math.round(g.saved / g.target * 100), 100);
    const color = GOAL_COLORS[i % GOAL_COLORS.length];
    const diff = g.target - g.saved;
    const editDelBtns = readOnly ? '' : `
          <button class="goal-del" style="color:${t.tSecondary};" onclick="editGoal('${g.id}')" title="編輯">✎</button>
          <button class="goal-del" style="color:${t.tTertiary};" onclick="deleteGoal('${g.id}')" title="刪除">✕</button>`;
    return `<div class="goal-item" style="background:${t.input};border-color:${t.border};">
      <div class="goal-header">
        <span class="goal-name" style="color:${t.tPrimary};">${escHtml(g.name)}</span>
        <div style="display:flex;align-items:center;gap:6px;">
          <span class="goal-pct" style="color:${t.tTertiary};">${pct}% · 目標 ${g.target.toLocaleString()}</span>
          ${editDelBtns}
        </div>
      </div>
      <div class="goal-bar-bg" style="background:${t.border};">
        <div class="goal-bar-fill" style="width:${pct}%;background:${color};"></div>
      </div>
      <div class="goal-meta">
        <span style="color:${t.tTertiary};">已存 ${g.saved.toLocaleString()}</span>
        <span style="color:${t.tTertiary};">${diff > 0 ? '還差 ' + diff.toLocaleString() : '🎉 已達標！'}</span>
      </div>
    </div>`;
  }).join('');
}

/* ================================================================
   HISTORY & CHARTS
================================================================ */
function loadHistory(){
  const ap = getActivePerson();
  return ap ? (getPersonData(ap.id).history || []) : [];
}

function clearCurrentForm(){
  if(isAdminViewMode()) return;
  if(!confirm('確定要清除本期所有收支資料？')) return;
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  if(!ud.personData[ap.id]) ud.personData[ap.id] = defaultPersonRecord();
  const pr = ud.personData[ap.id];
  pr.incomeCategories = getCategories('income').map(category => ({ ...category, value:'' }));
  pr.expenseCategories = getCategories('expense').map(category => ({ ...category, value:'' }));
  ud.personData[ap.id] = pr;
  saveUserData(ud);
  renderFinancialInputs();
  document.querySelectorAll('.js-category-input').forEach(input => { input.value = ''; });
  recalc();
  buildCharts();
  renderRankings();
}

function saveRecord(){
  if(isAdminViewMode()) return;
  const income = getCategoryTotal('income');
  const expense = getCategoryTotal('expense');
  if(income === 0 && expense === 0){ alert('請先填入收支資料再儲存。'); return; }
  const now = new Date();
  const period = activeTab === 0
    ? `${now.getFullYear().toString().slice(2)}/${String(now.getMonth()+1).padStart(2,'0')}`
    : `Q${Math.ceil((now.getMonth()+1)/3)}/${now.getFullYear().toString().slice(2)}`;
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  if(!ud.personData[ap.id]) ud.personData[ap.id] = defaultPersonRecord();
  const pr = ud.personData[ap.id];
  pr.history = pr.history || [];
  pr.history.push({id: Date.now().toString(36), period, income, expense, balance: income - expense});
  if(pr.history.length > 12) pr.history.shift();
  saveUserData(ud);
  buildCharts();
  renderRankings();
  alert(`✅ 已儲存「${period}」的紀錄！`);
}

function deleteRecord(rid){
  if(isAdminViewMode()) return;
  if(!confirm('確定刪除這筆紀錄？')) return;
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  const pr = ud.personData[ap.id];
  if(!pr) return;
  pr.history = (pr.history || []).filter(r => r.id !== rid);
  saveUserData(ud);
  buildCharts();
  renderRankings();
}

function editRecord(rid){
  if(isAdminViewMode()) return;
  const history = loadHistory();
  const rec = history.find(r => r.id === rid);
  if(!rec) return;
  const newPeriod = prompt('期別（例：25/06 或 Q2/25）', rec.period);
  if(newPeriod === null) return;
  const newIncome = prompt('收入金額', rec.income);
  if(newIncome === null) return;
  const newExpense = prompt('支出金額', rec.expense);
  if(newExpense === null) return;
  const income = parseFloat(newIncome) || 0;
  const expense = parseFloat(newExpense) || 0;
  const ap = getActivePerson();
  if(!ap) return;
  const ud = loadUserData();
  const pr = ud.personData[ap.id];
  if(!pr) return;
  const idx = pr.history.findIndex(r => r.id === rid);
  if(idx === -1) return;
  pr.history[idx] = {id: rid, period: newPeriod.trim() || rec.period, income, expense, balance: income - expense};
  saveUserData(ud);
  buildCharts();
  renderRankings();
}

function renderHistoryList(){
  const container = el('history-list-wrap');
  if(!container) return;
  const history = loadHistory();
  const t = T();
  if(history.length === 0){
    container.innerHTML = `<div class="history-empty" style="color:${t.tTertiary};">尚無歷史紀錄</div>`;
    return;
  }
  const readOnly = isAdminViewMode();
  const rows = [...history].reverse().map(r => {
    const balColor = r.balance >= 0 ? '#1D9E75' : '#E24B4A';
    const balSign = r.balance >= 0 ? '+' : '';
    const actionBtns = readOnly ? '' : `
      <div class="history-actions">
        <button class="hist-btn" style="color:${t.tSecondary};border-color:${t.border};" onclick="editRecord('${r.id}')">編輯</button>
        <button class="hist-btn hist-del" style="color:#E24B4A;border-color:#E24B4A;" onclick="deleteRecord('${r.id}')">刪除</button>
      </div>`;
    return `<div class="history-row" style="border-bottom:1px solid ${t.divider};">
      <div class="history-period" style="color:${t.tSecondary};">${escHtml(r.period)}</div>
      <div class="history-numbers">
        <span style="color:#1D9E75;">↑ ${r.income.toLocaleString()}</span>
        <span style="color:#E24B4A;">↓ ${r.expense.toLocaleString()}</span>
        <span style="font-weight:600;color:${balColor};">${balSign}${r.balance.toLocaleString()}</span>
      </div>
      ${actionBtns}
    </div>`;
  }).join('');
  container.innerHTML = rows;
}

let tC, bC;
const zeroPlugin = {
  id:'zeroLine',
  afterDraw(chart){
    const{ctx,chartArea:{left,right},scales:{y}}=chart;
    const yZ=y.getPixelForValue(0);
    if(yZ<chart.chartArea.top||yZ>chart.chartArea.bottom)return;
    ctx.save();ctx.beginPath();ctx.setLineDash([6,4]);
    ctx.lineWidth=1.5;ctx.strokeStyle='#E24B4A';
    ctx.moveTo(left,yZ);ctx.lineTo(right,yZ);ctx.stroke();ctx.restore();
  }
};

function buildCharts(){
  renderHistoryList();
  if(tC) tC.destroy();
  if(bC) bC.destroy();
  const history = loadHistory();
  const t = T();
  if(history.length === 0){
    const c1 = el('trendChart'), c2 = el('balanceChart');
    c1.getContext('2d').clearRect(0,0,c1.width,c1.height);
    c2.getContext('2d').clearRect(0,0,c2.width,c2.height);
    return;
  }
  const labels = history.map(r => r.period);
  const income = history.map(r => r.income);
  const expense = history.map(r => r.expense);
  const balance = history.map(r => r.balance);
  tC = new Chart(el('trendChart'),{
    type:'line', plugins:[zeroPlugin],
    data:{labels, datasets:[
      {label:'收入',data:income,borderColor:'#378ADD',backgroundColor:'rgba(55,138,221,0.07)',tension:0.35,pointRadius:4,pointBackgroundColor:'#378ADD',borderWidth:2,fill:false},
      {label:'支出',data:expense,borderColor:'#E24B4A',backgroundColor:'rgba(226,75,74,0.07)',tension:0.35,pointRadius:4,pointBackgroundColor:'#E24B4A',borderWidth:2,fill:false},
      {label:'結餘',data:balance,borderColor:'#1D9E75',tension:0.35,pointRadius:5,borderDash:[6,3],fill:false,
        pointBackgroundColor:balance.map(v=>v>=0?'#1D9E75':'#E24B4A'),
        pointBorderColor:balance.map(v=>v>=0?'#1D9E75':'#E24B4A'),borderWidth:2}
    ]},
    options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>{const v=ctx.raw;const s=ctx.datasetIndex===2?(v>=0?' ▲ 正向':' ▼ 負向'):'';return ctx.dataset.label+'：NT$ '+v.toLocaleString()+s;}}}},
      scales:{
        x:{ticks:{font:{size:11},autoSkip:false,color:t.tick},grid:{color:t.grid}},
        y:{ticks:{font:{size:11},color:t.tick,callback:v=>{const abs=Math.abs(v/1000);return (v>=0?'':'-')+'$'+abs+'k';}},grid:{color:t.grid},grace:'10%'}
      }
    }
  });
  bC = new Chart(el('balanceChart'),{
    type:'bar', plugins:[zeroPlugin],
    data:{labels, datasets:[{label:'結餘',data:balance,
      backgroundColor:balance.map(v=>v>=0?'rgba(29,158,117,0.75)':'rgba(226,75,74,0.75)'),
      borderRadius:5,borderWidth:0}]},
    options:{responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>{const v=ctx.raw;return 'NT$ '+v.toLocaleString()+(v>=0?' ▲ 正向':' ▼ 負向');}}}},
      scales:{
        x:{ticks:{font:{size:11},autoSkip:false,color:t.tick},grid:{display:false}},
        y:{ticks:{font:{size:11},color:t.tick,callback:v=>(v>=0?'+':'')+v/1000+'k'},grid:{color:t.grid},grace:'15%'}
      }
    }
  });
}

/* ================================================================
   RANKINGS
================================================================ */
const RANK_MEDALS = ['🥇','🥈','🥉'];

function getRankingData(){
  const ud = loadUserData();
  return ud.people.map(p => {
    const pr = ud.personData[p.id] || defaultPersonRecord();
    const hist = pr.history || [];
    let income = 0, expense = 0, balance = 0;
    if(hist.length > 0){
      const last = hist[hist.length - 1];
      income = last.income; expense = last.expense; balance = last.balance;
    } else if(p.id === ud.activePerson){
      income = getCategoryTotal('income');
      expense = getCategoryTotal('expense');
      balance = income - expense;
    }
    return {id:p.id, name:p.name, income, expense, balance};
  });
}

function renderRankings(){
  const ud = loadUserData();
  const people = ud.people || [];
  const rankSection = el('rankings-section');
  if(people.length < 2){ rankSection.style.display = 'none'; return; }
  rankSection.style.display = 'block';
  const t = T();
  const data = getRankingData();

  // Cash flow ranking (balance, desc)
  const cfRanked = [...data].sort((a,b) => b.balance - a.balance);
  const maxAbs = Math.max(...cfRanked.map(d => Math.abs(d.balance)), 1);
  el('cf-rank-list').innerHTML = cfRanked.map((d, i) => {
    const barW = Math.abs(d.balance) / maxAbs * 100;
    const barColor = d.balance >= 0 ? '#1D9E75' : '#E24B4A';
    const amtColor = d.balance >= 0 ? '#1D9E75' : '#E24B4A';
    const medal = i < 3 ? RANK_MEDALS[i] : `${i+1}`;
    const medalBg = i < 3 ? ['rgba(255,215,0,0.15)','rgba(192,192,192,0.15)','rgba(205,127,50,0.15)'][i] : t.input;
    const amt = (d.balance >= 0 ? '+' : '') + 'NT$ ' + d.balance.toLocaleString();
    return `<div class="rank-item" style="border-color:${t.divider};">
      <div class="rank-medal" style="background:${medalBg};font-size:${i<3?'18px':'12px'};font-weight:700;color:${i<3?'inherit':t.tSecondary};">${medal}</div>
      <div class="rank-info">
        <div class="rank-name" style="color:${t.tPrimary};">${escHtml(d.name)}</div>
        <div class="rank-bar-bg" style="background:${t.border};">
          <div class="rank-bar-fill" style="width:${barW.toFixed(1)}%;background:${barColor};"></div>
        </div>
      </div>
      <div class="rank-amount" style="color:${amtColor};">${amt}</div>
    </div>`;
  }).join('');

  // Expense ranking (expense, desc)
  const expRanked = [...data].sort((a,b) => b.expense - a.expense);
  const maxExp = Math.max(...expRanked.map(d => d.expense), 1);
  el('exp-rank-list').innerHTML = expRanked.map((d, i) => {
    const barW = d.expense / maxExp * 100;
    const medal = i < 3 ? RANK_MEDALS[i] : `${i+1}`;
    const medalBg = i < 3 ? ['rgba(255,215,0,0.15)','rgba(192,192,192,0.15)','rgba(205,127,50,0.15)'][i] : t.input;
    return `<div class="rank-item" style="border-color:${t.divider};">
      <div class="rank-medal" style="background:${medalBg};font-size:${i<3?'18px':'12px'};font-weight:700;color:${i<3?'inherit':t.tSecondary};">${medal}</div>
      <div class="rank-info">
        <div class="rank-name" style="color:${t.tPrimary};">${escHtml(d.name)}</div>
        <div class="rank-bar-bg" style="background:${t.border};">
          <div class="rank-bar-fill" style="width:${barW.toFixed(1)}%;background:#E24B4A;"></div>
        </div>
      </div>
      <div class="rank-amount" style="color:${t.tPrimary};">NT$ ${d.expense.toLocaleString()}</div>
    </div>`;
  }).join('');

  // Theme on ranking cards
  ['c-cf-rank','c-exp-rank'].forEach(id => {
    const e = el(id); if(e){ e.style.background = t.card; e.style.borderColor = t.border; }
  });
  ['ct-cf-rank','ct-exp-rank'].forEach(id => {
    const e = el(id); if(e) e.style.color = t.tSecondary;
  });
  ['cf-rank-sub','exp-rank-sub','sl6'].forEach(id => {
    const e = el(id); if(e) e.style.color = t.tTertiary;
  });
  const sn6 = el('sn6');
  if(sn6){ sn6.style.background = T().tPrimary; sn6.style.color = T().page; }
}

/* ================================================================
   THEME
================================================================ */
function applyTheme(){
  const t = T();
  el('body').style.background = t.page;
  document.documentElement.style.background = t.page;
  updateThemeColorMeta();

  // Text colors
  ['ttl'].forEach(id => { const e=el(id); if(e) e.style.color=t.tPrimary; });
  ['sub','sl1','sl2','sl3','sl4','sl5','znt1','znt2','rate-hint','save-hint'].forEach(id => {
    const e=el(id); if(e) e.style.color=t.tTertiary;
  });
  ['ct-insight','ct-trend','ct-balance','cs-trend'].forEach(id => {
    const e=el(id); if(e) e.style.color=t.tSecondary;
  });
  ['ml1','ml2','ml3','ms3','rate-lbl'].forEach(id => { const e=el(id); if(e) e.style.color=t.tTertiary; });
  ['mv1','mv2','mv3'].forEach(id => { const e=el(id); if(e) e.style.color=t.tPrimary; });
  ['ll1','ll2','ll3'].forEach(id => { const e=el(id); if(e) e.style.color=t.tTertiary; });
  ['il-fi','il-vi','il-fe','il-le','il-ee','il-oe'].forEach(id => { const e=el(id); if(e) e.style.color=t.tSecondary; });
  ['ih-fi','ih-vi','ih-fe','ih-le','ih-ee','ih-oe'].forEach(id => { const e=el(id); if(e) e.style.color=t.tTertiary; });
  ['fl-gname','fl-gtarget','fl-gsaved'].forEach(id => { const e=el(id); if(e) e.style.color=t.tSecondary; });

  // Cards
  ['c-income','c-expense','c-trend','c-balance','c-insight','c-goals'].forEach(id => {
    const e=el(id); if(e){ e.style.background=t.card; e.style.borderColor=t.border; }
  });
  ['m1','m2','m3'].forEach(id => { const e=el(id); if(e) e.style.background=t.input; });

  // Money inputs
  ['mw-fi','mw-vi','mw-fe','mw-le','mw-ee','mw-oe'].forEach(id => {
    const e=el(id); if(e){ e.style.background=t.input; e.style.borderColor=t.inputBorder; }
  });
  ['mp-fi','mp-vi','mp-fe','mp-le','mp-ee','mp-oe'].forEach(id => {
    const e=el(id); if(e) e.style.color=t.inputPrefix;
  });
  document.querySelectorAll('.money-input').forEach(e => e.style.color=t.inputText);

  // Misc
  const rt=el('rate-track'); if(rt) rt.style.background=t.input;
  const rs=el('rate-section'); if(rs) rs.style.borderColor=t.divider;
  const ss=el('save-section'); if(ss) ss.style.borderColor=t.divider;
  ['inp-gname','inp-gtarget','inp-gsaved'].forEach(id => {
    const e=el(id); if(e){ e.style.borderColor=t.border; e.style.color=t.tPrimary; e.style.background=t.input; }
  });
  const agf=el('add-goal-form'); if(agf) agf.style.borderColor=t.divider;
  const agb=el('add-goal-btn'); if(agb){ agb.style.borderColor=t.border; agb.style.color=t.tSecondary; }
  const hls=el('history-list-section'); if(hls) hls.style.borderColor=t.divider;
  const hlt=el('history-list-title'); if(hlt) hlt.style.color=t.tTertiary;
  [1,2,3,4,5].forEach(i => {
    const e=el('sn'+i); if(e){ e.style.background=t.tPrimary; e.style.color=t.page; }
  });

  // Toggle switch
  const track=el('track'), thumb=el('thumb');
  if(track){ track.style.background=t.trackBg; track.style.border=`1.5px solid ${t.trackBorder}`; }
  if(thumb){ thumb.style.background=t.thumbBg; thumb.style.transform=isDark?'translateX(20px)':'translateX(0)'; }

  updateTabs();
  updateHeaderUI();
  renderPeopleTabs();
  renderFinancialInputs();
  renderGoals();
}

function updateTabs(){
  const t = T();
  [0,1].forEach(i => {
    const btn=el('tab'+i);
    if(!btn) return;
    if(i===activeTab){ btn.style.background=t.tabActiveBg; btn.style.color=t.tabActiveColor; btn.style.borderColor=t.tabActiveBg; }
    else { btn.style.background=t.tabInactiveBg; btn.style.color=t.tabInactiveColor; btn.style.borderColor=t.tabInactiveBorder; }
  });
}

function toggleTheme(){
  isDark = !isDark;
  saveCurrentFormData();
  applyTheme();
  buildCharts();
}

function setTab(i){
  activeTab = i;
  updateTabs();
  saveCurrentFormData();
  recalc();
}

/* ================================================================
   INIT
================================================================ */
async function initApp(options = {}){
  const ud = await loadUserDataFromStorage(options);
  isDark = ud.isDark || false;
  loadPersonIntoForm();
  applyTheme();
  recalc();
  buildCharts();
  renderPeopleTabs();
  renderRankings();
  updateStorageNote();
  renderAdminViewBanner();
  renderAdminPanel();
  applyReadOnlyViewState();
}

function renderGoogleSigninButton(){
  const section = el('google-signin-section');
  const container = el('google-btn-container');
  if(!section || !container || !(window.google && google.accounts && google.accounts.id)){
    return false;
  }
  const configured = GOOGLE_CLIENT_ID !== 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com';
  if(!configured){
    section.innerHTML = `
      <div class="auth-setup-note">
        <strong>啟用 Google 登入：</strong><br>
        請將原始碼頂部的 <code>GOOGLE_CLIENT_ID</code> 替換為你的 Google OAuth 用戶端 ID。<br>
        <a href="https://console.cloud.google.com/" target="_blank" rel="noopener">前往 Google Cloud Console 取得 ID →</a>
      </div>`;
    googleSigninRendered = true;
    return true;
  }
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID,
    callback: handleGoogleCredential,
    auto_select: false
  });
  container.innerHTML = '';
  google.accounts.id.renderButton(container, {
    theme: 'outline', size: 'large', text: 'signin_with',
    shape: 'rectangular', logo_alignment: 'left', width: 300
  });
  googleSigninRendered = true;
  return true;
}

/* Called by Google Identity Services when library is ready */
window.onGoogleLibraryLoad = function(){
  googleSigninRendered = false;
  renderGoogleSigninButton();
};

async function init(){
  if(window.google && !googleSigninRendered){
    renderGoogleSigninButton();
  }
  applyDisplayModeState();
  registerServiceWorker();
  const displayModeQuery = window.matchMedia('(display-mode: standalone)');
  if(displayModeQuery.addEventListener){
    displayModeQuery.addEventListener('change', applyDisplayModeState);
  } else if(displayModeQuery.addListener){
    displayModeQuery.addListener(applyDisplayModeState);
  }
  initFirebaseServices();
  const session = loadSession();
  if(session){
    currentUser = session;
  } else {
    currentUser = getGuestUser();
    saveSession(currentUser);
  }
  if(currentUser && !currentUser.isGuest && firebaseReady){
    const authUser = await ensureFirebaseUser();
    if(authUser){
      currentUser.firebaseUid = authUser.uid;
      lastFirebaseError = '';
      saveSession(currentUser);
      await registerUserInRegistry(currentUser);
    }
    await checkAdminStatus();
  }
  await initApp();
  updateHeaderUI();
}

init().catch(error => {
  console.error('App init failed:', error);
  currentUser = getGuestUser();
  saveSession(currentUser);
  initApp()
    .then(() => updateHeaderUI())
    .catch(innerError => console.error('Guest fallback init failed:', innerError));
});
