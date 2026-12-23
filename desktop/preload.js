// Desktop-only UI: "Display" menu (fullscreen + resolution) and "Quit", injected into the game's menus.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('IFDesktop', { quit: () => ipcRenderer.send('quit') });

const RES = ['1280x720', '1366x768', '1600x900', '1920x1080', '2560x1440', '3840x2160'];
const TXT = {
  ro: { disp: '🖥 Ecran', full: 'Ecran complet', win: 'Fereastră', res: 'Rezoluție', ui: 'Mărime interfață', auto: 'Automată (ecranul tău)', close: 'Închide', quit: '⏻ Ieșire', hint: 'F11 sau Alt+Enter = ecran complet · Click dreapta = deselectează · Click dreapta ținut = rotește camera · Rotița = zoom · WASD / click mijloc = deplasare' },
  en: { disp: '🖥 Display', full: 'Fullscreen', win: 'Windowed', res: 'Resolution', ui: 'Interface size', auto: 'Automatic (your screen)', close: 'Close', quit: '⏻ Quit', hint: 'F11 or Alt+Enter = fullscreen · Right click = deselect · Hold right click = rotate camera · Wheel = zoom · WASD / middle click = move' },
  ru: { disp: '🖥 Экран', full: 'Полный экран', win: 'В окне', res: 'Разрешение', ui: 'Размер интерфейса', auto: 'Авто (ваш экран)', close: 'Закрыть', quit: '⏻ Выход', hint: 'F11 или Alt+Enter = полный экран · Правая кнопка = снять выделение · Удерживать правую = поворот камеры · Колесо = зум · WASD / средняя кнопка = движение' }
};
const lang = () => { try { return TXT[localStorage.getItem('ironfall.lang')] ? localStorage.getItem('ironfall.lang') : 'ro'; } catch (e) { return 'ro'; } };
const t = k => TXT[lang()][k];

let state = { fullscreen: true, res: '', ui: 3 }, scr = { w: 1920, h: 1080 };
function applyRes() {
  try { if (state.res) localStorage.setItem('ironfall.res', state.res); else localStorage.removeItem('ironfall.res'); } catch (e) {}
  setTimeout(() => { if (window.ifResize) window.ifResize(); }, 150);
}
async function setDisplay(c) { state = await ipcRenderer.invoke('setDisplay', c); applyRes(); render(); }

let box;
function render() {
  if (!box) return;
  const list = [''].concat(RES.filter(r => +r.split('x')[0] <= Math.max(scr.w, 1280)));
  box.innerHTML = `<div class="mbox"><div class="mh">${t('disp')}</div><div class="col">
    <div class="row"><button data-fs="1" class="${state.fullscreen ? 'on ok' : ''}">${t('full')}</button><button data-fs="0" class="${state.fullscreen ? '' : 'on ok'}">${t('win')}</button></div>
    <div class="tiny">${t('res')}</div>
    <select id="dRes" style="font-size:16px;padding:8px;border-radius:8px">${list.map(r => `<option value="${r}" ${r === state.res ? 'selected' : ''}>${r ? r.replace('x', ' × ') : t('auto')}</option>`).join('')}</select>
    <div class="tiny">${t('ui')}</div>
    <select id="dUi" style="font-size:16px;padding:8px;border-radius:8px">${[1, 1.5, 2, 2.5, 3, 3.5, 4].map(v => `<option value="${v}" ${v === +state.ui ? 'selected' : ''}>${Math.round(v * 100)}%</option>`).join('')}</select>
    <div class="tiny">${t('hint')}</div>
    <button data-x="1">${t('close')}</button></div></div>`;
  box.querySelector('#dRes').addEventListener('change', e => setDisplay({ ...state, res: e.target.value }));
  box.querySelector('#dUi').addEventListener('change', e => setDisplay({ ...state, ui: +e.target.value }));
}
function openDisplay() {
  if (!box) { box = document.createElement('div'); box.id = 'dispBox'; box.className = 'modal';
    box.addEventListener('click', e => { const b = e.target.closest('button'); if (e.target === box || (b && b.dataset.x)) { box.classList.add('hidden'); return; }
      if (b && b.dataset.fs) setDisplay({ ...state, fullscreen: b.dataset.fs === '1' }); });
    document.body.appendChild(box); }
  box.classList.remove('hidden'); render();
}
function btn(id, txt, fn) { const b = document.createElement('button'); b.id = id; b.textContent = txt; b.addEventListener('click', fn); return b; }

window.addEventListener('DOMContentLoaded', async () => {
  try { const d = await ipcRenderer.invoke('getDisplay'); state = d.cfg; scr = d.screen; } catch (e) {}
  applyRes();
  const st = document.createElement('style'); st.textContent = '#bBox{display:none!important} #panel{width:min(360px,36vw)!important;max-height:calc(100vh - 110px)!important} #panel .grid{grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:3px!important} #panel .grid button{font-size:9px!important;padding:2px 1px!important} #panel .grid button img.ui{width:24px!important;height:24px!important;margin:-2px 0 -2px!important} #panel .grid button svg.ui{width:20px!important;height:20px!important} #panel .grid button small{font-size:8.5px!important;padding:0 3px!important} #panel .chips{flex-wrap:wrap!important;overflow:visible!important} #designer .dopts{min-width:0!important;flex:1 1 0!important;overflow:hidden} #designer .dmods{grid-template-columns:repeat(7,minmax(0,1fr))!important} #designer .dmods{gap:3px!important} #designer .dcard{padding:2px 2px 3px!important} #designer .dcard .ric{width:32px!important;height:32px!important} #designer .dcard .rm{font-size:9px!important} #designer .lbl{margin:2px 0!important} #designer .mh{font-size:14px!important;margin:0!important} #designer .mbox{padding:6px 10px!important} #designer .mbox.wide{width:min(940px,98vw)!important} #designer .dcard{min-width:0!important} #designer .dcard .rm{font-size:min(9px,12cqi)!important;overflow-wrap:anywhere} #designer .dcard{container-type:inline-size} #designer .dcard .rn{font-size:min(11.5px,10.6cqi)!important;text-overflow:clip!important} #designer .mbox{max-height:100vh!important;overflow:hidden!important} .st{grid-template-columns:84px 1fr 64px!important}'; document.head.appendChild(st);   // desktop: left drag selects, no button needed
  const pc = document.querySelector('#pause .col'), restart = document.getElementById('pRestart');
  if (pc) { pc.insertBefore(btn('pDisp', t('disp'), openDisplay), restart); pc.appendChild(btn('pQuit', t('quit'), () => ipcRenderer.send('quit'))); }
  const help = document.getElementById('bHelp');
  if (help && help.parentNode) { help.parentNode.insertBefore(btn('bDisp', t('disp'), openDisplay), help.nextSibling); help.parentNode.appendChild(btn('bQuit', t('quit'), () => ipcRenderer.send('quit'))); }
});
ipcRenderer.on('display', (e, c) => { state = c; applyRes(); render(); });
