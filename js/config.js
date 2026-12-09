// 公開設定

// 展示模式：網址加上 ?demo 時啟用（例：…/ntnu-math-2026-quadratic-lab/?demo）
//   不連伺服器、不需要登入，可以切換老師／學生視角，資料只存在瀏覽器（見 js/demo.js）
//   啟用後這個分頁會一直維持展示模式（記在 sessionStorage），關掉分頁就結束
// 一般網址不受影響：照常使用 Google／學號登入與 Supabase 後端
export const DEMO_MODE = (() => {
  try {
    if (new URLSearchParams(location.search).has('demo')) sessionStorage.setItem('qlab-demo', '1');
    return sessionStorage.getItem('qlab-demo') === '1';
  } catch (_) { return false; }
})();

// Desmos API key 依 Desmos 的設計本來就會出現在前端程式碼中（瀏覽器載入 calculator.js 時必須帶上），
// 這組 key 只用在這個網站。
export const DESMOS_API_KEY = '59c1f0d3b267415bb79a8d7e3f642af7';
export const DESMOS_VERSION = '1.11';

// Supabase：URL 與 publishable key 依設計可以公開（資料表全部鎖住，只能透過 RPC 函式存取）
export const SUPABASE_URL = 'https://exftsticfjnmmwjvjjor.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_5Sr1Z2WZauEkThdln8Qipg_LWUeDCsP';
