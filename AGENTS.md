# AGENTS.md · 墨炉 Novel Forge

<!-- project-hub:start -->
## 项目记录（Project Hub）

每完成一块可交付工作，按顺序做四件事：

1. **git commit**（含真实 hash）
2. **git push 到远端**（备份，别只在本地提交）
3. **可发布项则发布**（Release / 商店 / 站点）
4. **调 `pm_finish_task` 写入，再调 `pm_verify_sync` 取回执**

一块工作没写进 Project Hub 就不算完成；**没拿到远端回执就不算备份成功**。

| 项 | 值 |
|---|---|
| project_id | `novel-forge` |
| 批次号 | `V<major>.<minor>`（如 V4.0） |
| 默认 kind | `feature` / `fix` / `decision` |

> 本目录暂无 git 仓库：写入时加 `"sync": { "git": { "repo": false } }` 豁免 commit 要求；
> 一旦 `git init` 并首次提交，去掉 `repo:false`，改为填真实 commit。

### 写入要点

- `one_liner` 10–80 字，只写结论；禁「顺利完成 / 基本上 / 详见代码 / 略」
- 必须有「实施步骤」段，每步给文件、命令或明确结果
- `status=done` 必须给 `verification[]`（含 `cwd`）；`partial`/`blocked` 必须给 `remaining[]`
- 约定 `draft` → `done/partial/blocked`：`pm_start_task` 先建草稿，`pm_finish_task` 提交终态
- 本项目的验证命令示例：`node scripts/smoke.mjs`（cwd: novel-forge）
- 设计与取舍写进「决策记录」段，别散落在对话里

### 备份回执

- `pm_verify_sync` 会 fetch 远端并逐条确认 commit 在远端，**本机 push 返回成功不算数**。
- 返回 `verified` 才表示这批活真有备份；`ahead` 说明还有没推的提交；`no-remote` 说明根本没配远端。
- 没配 remote 的项目 = 零备份，务必尽快 `git remote add origin <url>`。

<!-- project-hub:end -->

