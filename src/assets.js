// 一般網站從 assets/ 讀檔；單檔版把檔案內嵌在頁面裡。
const embedded = n => document.getElementById('asset:' + n);
const bytes = async n => {
  const el = typeof document !== 'undefined' && embedded(n);
  if (el) return Uint8Array.from(atob(el.textContent.trim()), c => c.charCodeAt(0)).buffer;
  const r = await fetch('assets/' + n);
  if (!r.ok) throw new Error(`讀不到 ${n}（${r.status}）`);
  return r.arrayBuffer();
};
export const asset = {
  bytes,
  url: async (n, type) => embedded(n) ? URL.createObjectURL(new Blob([await bytes(n)], { type })) : new URL('assets/' + n, location.href).href,
};
