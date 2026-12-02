import { $, $$, esc, toast, openModal, closeModal, confirmDialog } from './ui.js';
import { THEMES, currentTheme, applyTheme, bgSettings, applyBackground, readImageFile } from './appearance.js';

/**
 * 外观面板：主题 + 自定义背景图。
 * 所有改动即时生效并存本地，不碰项目数据。
 */
export function openAppearance() {
  let theme = currentTheme();
  let bg = bgSettings();
  let pendingImage = null; // 本次会话新选的图（未保存前用于预览）

  const groups = ['经典', '古风'];

  const swatchHtml = () => groups.map((g) => `
    <div class="tiny muted" style="margin:10px 0 6px">${g}</div>
    <div class="appearance-grid">
      ${THEMES.filter((t) => t.group === g).map((t) => `
        <button class="appearance-swatch ${t.id === theme ? 'on' : ''}" data-theme-pick="${t.id}" type="button">
          <div class="sw-bar">${t.swatch.map((c) => `<i style="background:${c}"></i>`).join('')}</div>
          <div class="sw-name">${esc(t.name)}</div>
          <div class="sw-desc">${esc(t.desc)}</div>
        </button>`).join('')}
    </div>`).join('');

  const bgPreview = () => {
    const img = pendingImage || bg.image;
    if (!img) return '<div class="tiny muted">还没有背景图。上传后会铺在页面底层，内容卡片保持可读。</div>';
    return `<div style="position:relative;border:1px solid var(--line);border-radius:10px;overflow:hidden;height:120px">
      <img src="${img}" alt="背景预览" style="width:100%;height:100%;object-fit:${bg.size === 'contain' ? 'contain' : 'cover'}" />
      ${bg.dim ? '<div style="position:absolute;inset:0;background:color-mix(in srgb,var(--paper) 45%,transparent)"></div>' : ''}
    </div>`;
  };

  const render = () => {
    openModal(`
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div>
          <h2>外观</h2>
          <div class="m-sub">换主题只改界面配色，不影响作品内容；背景图只存在本机浏览器。</div>
        </div>
      </div>
      ${swatchHtml()}
      <div class="hr"></div>
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div>
          <strong class="serif" style="font-size:14px">自定义背景图</strong>
          <div class="tiny muted">支持 JPG/PNG/WebP，自动压缩到 2400px 宽以适配浏览器存储。</div>
        </div>
        ${(pendingImage || bg.image) ? '<button class="btn tiny ghost" id="bg-clear" style="color:var(--bad)">移除背景</button>' : ''}
      </div>
      <div class="mt">${bgPreview()}</div>
      <div class="row wrap mt" style="gap:8px;align-items:center">
        <input type="file" id="bg-file" accept="image/*" hidden />
        <button class="btn sm" id="bg-upload">选择图片</button>
        <button class="btn sm ghost" id="bg-camera" title="用手机/相机拍一张">拍照</button>
        <label class="small" style="display:flex;gap:6px;align-items:center">
          <input type="checkbox" id="bg-dim" ${bg.dim ? 'checked' : ''} /> 加深蒙层（文字更清晰）
        </label>
        <label class="small" style="display:flex;gap:6px;align-items:center">
          <select class="select" id="bg-size" style="width:100px;padding:3px 8px">
            <option value="cover" ${bg.size === 'cover' ? 'selected' : ''}>铺满裁切</option>
            <option value="contain" ${bg.size === 'contain' ? 'selected' : ''}>完整显示</option>
          </select>
        </label>
      </div>
      <div class="tiny muted mt">建议选低对比、留白多的图片（山水、纸纹、旧书影），正文区域会自动加半透明底。</div>
      <div class="modal-foot">
        <button class="btn ghost" data-close>取消</button>
        <button class="btn primary" id="ap-apply">保存外观</button>
      </div>
    `, {
      wide: true,
      onMount(m) {
        $$('[data-theme-pick]', m).forEach((b) => b.addEventListener('click', () => {
          theme = b.dataset.themePick;
          applyTheme(theme);
          // 只重绘色卡选中态，避免整块弹窗闪烁
          $$('[data-theme-pick]', m).forEach((x) => x.classList.toggle('on', x.dataset.themePick === theme));
        }));

        $('#bg-upload', m)?.addEventListener('click', () => $('#bg-file', m)?.click());
        $('#bg-camera', m)?.addEventListener('click', () => {
          const input = $('#bg-file', m);
          if (!input) return;
          input.setAttribute('capture', 'environment');
          input.click();
        });
        $('#bg-file', m)?.addEventListener('change', async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            pendingImage = await readImageFile(file);
            bg = applyBackground({ image: pendingImage, dim: bg.dim, size: bg.size });
            $('#ap-bg-preview')?.remove();
            render();
            toast('已应用新背景，点「保存外观」保留到下次启动');
          } catch (err) { toast(err.message, 'err'); }
        });

        $('#bg-dim', m)?.addEventListener('change', (e) => {
          bg = applyBackground({ image: pendingImage || bg.image, dim: e.target.checked, size: bg.size });
        });
        $('#bg-size', m)?.addEventListener('change', (e) => {
          bg = applyBackground({ image: pendingImage || bg.image, dim: bg.dim, size: e.target.value });
        });
        $('#bg-clear', m)?.addEventListener('click', async () => {
          const ok = await confirmDialog('移除背景图？', '界面会回到当前主题的纯色底。', { okText: '移除' });
          if (!ok) return;
          pendingImage = '';
          bg = applyBackground({ image: '', dim: bg.dim, size: bg.size });
          render();
          toast('背景已移除');
        });

        $('#ap-apply', m)?.addEventListener('click', () => {
          applyTheme(theme);
          const finalImage = pendingImage !== null ? pendingImage : bg.image;
          applyBackground({ image: finalImage, dim: bg.dim, size: bg.size });
          closeModal();
          toast('外观已保存');
        });
      },
    });
  };

  render();
}
