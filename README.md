# 墨鸾·七七 — 国风桌面 AI Agent v0.1

> 国风养成系桌面 AI Agent · Electron + React + TypeScript · 七七猫娘立绘样板间

## 🎨 v0.1 样板间功能

- ✅ **国风主题三套**:宣纸(default) / 樱粉(cherry) / 黛色(dark, 22:00-08:00 自动)
- ✅ **七七猫娘立绘**:SVG + CSS 动画(呼吸 / 眨眼 / 耳朵抖动 / 尾巴摇摆 / 视差跟随鼠标)
- ✅ **粒子溶解过渡**:Canvas 2D + GSAP,路由切换时触发
- ✅ **四个页面**:对谈 / 中医四诊 / 天衡术算卦 / 设置
- ✅ **卷轴容器 + 朱砂按钮 + 水墨消息气泡** 等国风组件
- ✅ **五行指示器**(木火土金水,语义层)
- ✅ **立绘场景切换**:水墨远山 / 桃花源 / 竹林清风 / 卷轴书斋

## 🚀 启动

### 开发模式(热更新)

```bash
cd app
npm install   # 若已安装可跳过
npm run dev   # 自动拉起 Electron + Vite Dev Server
```

### 生产构建

```bash
npm run build  # 产物在 out/
```

直接运行的入口是 `out/main/index.cjs`。

## ⚙️ Windows 平台提示

本样板间在 Windows + 鸿蒙设备开发机上验证通过。如果首次 `npm install` 出现 EBUSY 锁,
请确认 Windows Defender / Search Indexer 没有在扫描 `node_modules/electron/`。

## 📁 目录结构

```
app/
├ src/
│  ├ main/              Electron 主进程(无边框窗口 + IPC)
│  ├ preload/           预加载桥接(window.qiqi.*)
│  ├ renderer/          React 渲染层
│  │  ├ pages/          主页/中医/天衡术/设置
│  │  ├ components/     QiqiAvatar/ScrollContainer/InkButton/ParticleDissolve/InkMessage/WuxingIndicator
│  │  ├ stores/         Zustand 状态(useTheme/useQiqi/useChat)
│  │  ├ themes/         国风 CSS 变量(default/cherry/dark)
│  │  └ styles/         全局样式 + 宣纸纹理
│  └ shared/            主-渲染共享类型
├ out/                  构建产物
│  ├ main/index.cjs
│  ├ preload/index.cjs
│  └ renderer/
├ electron.vite.config.ts
├ tailwind.config.ts
├ postcss.config.cjs
├ tsconfig.{json,node.json,web.json}
└ package.json
```

## 🎯 后续路线

### 近期(2 周内可演示增强)
- [ ] 真实字体注册(霞鹜文楷 / 思源宋体 / 思源黑体)
- [ ] 粒子过渡与页面切换的视觉同步(目前两者叠加,可更统一)
- [ ] 主题切换时也触发粒子扩散

### 中期(2 个月)
- [ ] LLM 后端接入(OpenAI 兼容 / DeepSeek / 智谱 GLM / 硅基流动)
- [ ] Function Calling(联网搜索 / 计算器 / 时间 / 文件读取)
- [ ] 多模态(图片粘贴上传 / 语音输入 — MediaRecorder + Whisper)
- [ ] 七七情绪系统对接 LLM 输出(emotion 字段驱动立绘动作)

### 长期(3 个月 +)
- [ ] electron-builder 打包 Windows / macOS 安装包
- [ ] 自动更新(electron-updater)
- [ ] 山海经世界观生成器 / 诗词创作 等增量国风功能
- [ ] 与现有 Python OpenClaw 后端的桥接(MCP / stdio)

## 🪷 视觉签名

| 元素 | 设计语言 |
|---|---|
| 主色 | 朱砂 #C04851(火·情感)+ 玄墨 #1B1B1F(水·基底)+ 描金 #C8A165(金·约束) |
| 辅色 | 翠青 #5B8C5A(木·成长)· 月白 #E8E5DC(服饰)· 樱粉 #F8D7DA(亲密) |
| 字体 | LXGW WenKai 霞鹜文楷 / Noto Serif SC / Noto Sans SC |
| 材质 | 宣纸纹理 + 水墨晕染 + 朱砂印章 + 描金细线 + 卷轴开合 |
| 动效 | 五行动效语义(粒子溶解 = 土 / 卷轴 = 木 / 涟漪 = 水 / 朱砂脉冲 = 火 / 金箔进度 = 金) |

## ⚙️ 技术栈

- Electron 32 + electron-vite 2
- React 18 + TypeScript 5
- Tailwind CSS 3
- Zustand 4(状态)
- GSAP 3(粒子过渡)
- React Router 6(HashRouter)