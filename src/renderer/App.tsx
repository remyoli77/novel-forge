/**
 * App — Lumen v2 shell
 * Layout:
 *   - Backdrop (ambient mesh)
 *   - TitleBar (frameless drag + window controls)
 *   - TopBar (search ⌘K + tools)
 *   - Sidebar (sessions / agents) | main (conversation flow)
 */
import { HashRouter, Routes, Route } from 'react-router-dom';
import { Backdrop } from './components/Backdrop/Backdrop';
import { TopBar } from './components/TopBar/TopBar';
import { Sidebar } from './components/Sidebar/Sidebar';
import { HomePage } from './pages/Home/HomePage';
import { NotebookPage } from './pages/Notebook/NotebookPage';
import { ComingSoon } from './pages/_shared/ComingSoon';

export function App() {
  return (
    <HashRouter>
      <Shell />
    </HashRouter>
  );
}

function Shell() {
  return (
    <div
      className="w-screen h-screen flex flex-col overflow-hidden"
      style={{ position: 'relative' }}
    >
      <Backdrop />

      {/* z-stack: backdrop (0) -> content (1) */}
      <div className="relative z-10 flex flex-col h-full">
        <TopBar />

        <div className="flex-1 flex gap-3 px-3 pb-3 min-h-0">
          <Sidebar />
          <main className="flex-1 min-w-0">
            <div
              className="h-full overflow-hidden flex flex-col"
              style={{
                background: 'var(--glass-bg)',
                backdropFilter: 'var(--glass-blur)',
                WebkitBackdropFilter: 'var(--glass-blur)',
                border: '1px solid var(--glass-border)',
                borderRadius: 16,
                boxShadow: 'var(--glass-shadow-lg)'
              }}
            >
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/notebook" element={<NotebookPage />} />
                <Route
                  path="/tcm"
                  element={
                    <ComingSoon
                      title="中医四诊"
                      subtitle="望闻问切 — 一个安静的对话式体质评估体验"
                    />
                  }
                />
                <Route
                  path="/tianheng"
                  element={
                    <ComingSoon
                      title="天衡"
                      subtitle="周易占卜的现代化诠释 — 下一迭代见"
                    />
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ComingSoon
                      title="设置"
                      subtitle="模型 / 主题 / 偏好 — 即将上线"
                    />
                  }
                />
              </Routes>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
