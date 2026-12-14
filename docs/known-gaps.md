# 已知缺口与待决项（known gaps）

[简体中文](./known-gaps.md) | [English](./known-gaps.en.md)

> 本文件承接原 `ToCorrect.md` 的已知缺口清单（该文件在 2026-12-13 技术评审后删除），
> 并汇总 2026-12-13 评审中记录、尚未修复或仍待用户定义的事项。每一条都可以转成
> issue 单独跟踪。

## 优先级图例

- **P0**：影响正确性/安全/发布，或规范核心缺失；
- **P1**：重要但不阻断修复，需排期；
- **P2**：质量/一致性改进；
- **P3**：远期或细节。

---

## 1. 生成器（已移除）

生成 Vue / React / HTML 组件代码的能力已于 2026-12-13 随 v0.1 定位确认而废弃：
`src/generator.ts`、`tests/generator.test.js`、`examples/generated-*`、相关类型与
包元数据均已删除，`--framework` 一并移除。原 `ToCorrect.md` 中生成阶段的规范缺口
（保留标签清单、匿名 `()` 命名、入口文件、输出目录结构、父子相对路径）不再适用。

## 2. CLI `skill` 的边界（P1，部分待决策）

- `--path` 接受绝对路径（规范明示）；2026-12-13 起目标越出项目根（绝对路径或 `..`）
  会在 stderr 打印 warning，但仍按给定路径使用。
- `remove --all` 保持现状：对项目根一级目录按固定路径删除，不校验内容是否为随包副本，
  也没有 `--dry-run`；匹配到该固定路径即视为安装遗迹，由用户自行确认。
- `writeSkill` 写入时跟随符号链接：2026-12-13 决定**保持现状**，不额外拦截——在工程内
  自建 symlink 后主动运行 `lum skill install` 属于用户自担的行为。

## 3. 库 API（已确定：CLI-only）

本项目按 CLI 工具发布，不提供编程 API：`package.json` 无 `main` / `types`，根
`index.ts` / `index.d.ts` 已删除，`src/index.ts` 仅作 CLI 内部聚合。原 `scenes` /
`roots` 双模型已随"一次输入 = 一个页面"统一为 `page` + `unitLineNumbers`。
若未来要开放库 API，再补 `exports` / `types` 与文档。

## 4. 部署脚本鲁棒性（P1，待决策）

`scripts/deploy-gh-pages.js`：

- "工作区干净"检查使用 `git diff --quiet HEAD`，忽略未跟踪文件：2026-12-13 决定
  **保持现状**——是否 `git add` 由提交者负责，部署只认已提交内容。
- 用 `execSync` 拼接命令字符串调用 git：**已修复**（2026-12-13 改为 `execFileSync` 数组传参）。
- `git worktree remove --force`：2026-12-13 决定**保持现状**——临时工作树按设计随时
  可丢弃，不额外检查未提交改动。

## 5. 样式分界启发式（已解决）

v0.1.1 起不再使用裸名称启发式：样式块定义为 `:` `(样式 ";")+`，末尾 `;` 必填，缺 `;` 直接
报 error；`List [Item: bg #99f Item Item]` 这类漏写 `;` 的输入会得到「Style block must end
with ';'」，而不是静默吞并。

## 6. preview 临时文件生命周期（P2）

已改为 `mkdtempSync` 私有目录 + `mode: 0o600` 写入，且**不自动清理**（保留"打印路径
可再次打开"的语义）。如果希望退出即清理，需要接受路径失效。

## 7. playground 与 renderer 的双实现（P2）

`scripts/playground-template.html` 仍复制了 Fluent 常量（`LEVEL_COLORS`、
`DEFAULT_STYLES`）与渲染/置灰逻辑；2026-12-13 修复了样式分界扫描的括号规则，但没有
单一来源，也没有自动化 parity 测试。

## 8. 一致性检查与跨环境验证（P2）

仓库不依赖 GitHub Actions；一致性检查通过本地 `npm run verify` 执行：

- `typecheck` + `npm test`（含语义矩阵，并校验矩阵打印的用例数等于源码中的 `case1` 数）；
- `playground.html` 与 `examples/*.preview.html` 用当前 `dist` 重新生成后是否一致；
- CLI-only 包入口（`bin.lum`、无 `main`/`types`、无根 `index.ts`）；
- `docs/*.md` 均有对应英文版 `*.en.md`。

Node 18/20 兼容仍只能手动验证（`engines: >=18`，本机仅 Node 26 验证过）。

## 9. 历史与文档清理（P3）

- `docs/design-notes.md` 与 `ChatGPT-Luming_Lang_Design_Discuss.md` 未纳入本轮评审。
- 生成器删除后，`docs/design-notes.md` 与讨论文档中仍保留 Vue/React 的历史设计描述，
  属于历史记录，不再作为现行能力。
