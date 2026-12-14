# AGENTS.md

面向在本仓库中工作的 AI 编码代理的指引。这里只写「怎么在本仓库干活」；语言、CLI 与集成用法都在规范文档里，见下表。

## 核心准则

**`README.zh-CN.md` 是本项目的规范源（canonical specification）。**

- 它是唯一事实来源：`README.md`（英文）是它的翻译，代码、`docs/`、`examples/`、`skill/` 是它的**实现**。
- 其他内容与它冲突时，改其他内容去符合规范，绝不为迁就实现而改写规范。
- 只有规范源**自身内部**的章节冲突才需要用户仲裁：先问用户，不要擅自决定。
- 改行为时顺序固定：`README.zh-CN.md` → `README.md` → `docs/parse-rule.md` → `skill/SKILL.md` → 实现与测试。

## 文档地图

| 路径 | 职责 |
| --- | --- |
| `README.zh-CN.md` | **规范源**：语法 v0.1、样式、高阶用法、CLI、集成路线、最佳实践 |
| `README.md` | 上文的英文翻译，必须同步 |
| `docs/parse-rule.md` | 解析 / 合并 / 展开 / 输出的实现级语义（v0.1 定稿） |
| `docs/rule-explains.md` | 同行并行、跨行覆盖的扩展解释 |
| `docs/style.md` | 样式缩写 `bg`/`rd` 与预置类 `tab`/`card`/`label` |
| `docs/design-notes.md` | 设计裁决轨迹与已废弃方案（防止回潮） |
| `docs/known-gaps.md` | 已知缺口与待决项 |
| `skill/SKILL.md` | 写给 agent 的领域知识（速查、调试），`lum skill install` 安装的就是它 |
| `changes.log` | 变动记录：`[语法]` / `[工具]` 两类，最新在上 |
| `examples/` | `.luming` 输入与视觉模式预览产物 |
| `img/` | README 配图（SVG） |
| `tests/` | `*.test.js` 与 `semantics-matrix.js`（`npm test`） |
| `scripts/build-playground.js` | 由模板 + `dist` 生成 `playground.html`（单文件可交互预览页） |
| `scripts/playground-template.html` | playground 的模板（构建时内联 `dist` 模块） |
| `scripts/verify.js` | 本地一致性检查（`npm run verify`） |
| `scripts/deploy-gh-pages.js` | 将 `playground.html` 同步到 gh-pages 并推送 |
| `playground.html` | 单文件交互预览页（构建产物，已入库） |
| `package.json` / `LICENSE` | npm 包清单与许可证 |
| `ChatGPT-Luming_Lang_Design_Discuss.md` | 最初的需求与头脑风暴存档，历史资料、不维护 |

`docs/` 下每份文档都有对应的 `*.en.md` 英文版：内容与中文版同步，以中文版为准。

处理流水线（各阶段都是基于 `src/types.ts` 类型的纯函数）：

```
src/parser.ts  文本 -> AST -> src/compile.ts  AST -> 实例树 -> src/renderer.ts  HTML 片段 / 完整文档
src/style.ts 样式 token；src/skill.ts skill 安装/移除；cli.ts 命令行；src/index.ts 为内部聚合
```

写或改 `.luming` 时查：`skill/SKILL.md`（速查）→ `README.zh-CN.md` § 语法 v0.1（规范）→ `docs/parse-rule.md`（实现语义）。

**写作约定：**

- **不要自行新建独立文档，新的内容按如下归类追加或到现有文档中。** 确有必要新增文档，需要明确征询用户。
- 决策或修正结论必须回到旧结论所在的位置改写或删除，changes.log 除外；禁止只在新文档或新章节声明旧结论作废，禁止为记录新结论而新建文档。
- 命令一律写**工程内可复现的形式**。
- **事实按主题归位**：`AGENTS.md` 只放原则/文档地图；具体事实进对应专题文档。
- 不允许将同一内容写在多处，发现已经写在多处的要删改。

## 常用命令

```bash
npm run build       # tsc -p tsconfig.json -> dist/
npm run typecheck   # tsc --noEmit
npm run clean       # 删除 dist/
npm run preview     # node dist/cli.js preview
npm run generate    # node dist/cli.js generate
npm run playground  # 由模板 + dist 重新生成 playground.html
npm run verify      # 本地一致性检查：typecheck、测试、矩阵计数、playground/示例可重生成、包入口、文档英文版
npm run deploy      # 校验工作区干净 -> 重建 -> 同步 playground.html 到 gh-pages 并推送
npm test            # 先构建，再跑 tests/*.test.js 全部测试与 tests/semantics-matrix.js（当前 19 项）
```

CLI 用法、参数与退出码：见 `README.zh-CN.md` § 使用。

## 改动、提交与部署

- 每次语法或功能改动，在 `changes.log` **顶部**追加一条（注明日期，最新在上）：
  `[语法]` 影响 `.luming` 的合法写法与语义；`[工具]` 编译器、CLI、playground、文档、部署等。
- `[语法]` 变动先同步 `README.zh-CN.md` 与 `docs/parse-rule.md`，再同步 `README.md`、`skill/SKILL.md`、实现与用例。
- 代码改动后必须运行 `npm test`（类型错误或用例失败都会以非零码退出）；只改类型可先 `npm run typecheck`。
- 提交或部署前运行 `npm run verify`（本地执行，不依赖 GitHub Actions）；它会检查
  playground/示例产物是否可重生成与包入口形态（CLI-only）。
- `gh-pages` 分支就是站点，根目录只有一个 `index.html`（`playground.html` 的副本）：<https://kaikaiiiiiii.github.io/luming/>。
- 语法更新或实质性改进后：`npm run build && npm test && npm run playground` → 在 `changes.log` 记录并提交 master（含重建产物）→ `npm run deploy`。
  部署脚本要求工作区干净、重建无差异；报「rebuild changed files that are not committed」时先提交产物。

## 代码与测试约定

- TypeScript strict，target ES2020，CommonJS；4 空格缩进、双引号、分号、显式返回类型。
- 源码经 `src/index.ts` 内部聚合；npm 包只暴露 CLI 入口（`bin`），不提供 `main`/`types`。
- 沿用现有 parser/compiler 风格：单一职责的小工具函数，围绕 `src/types.ts` 的类型工作。
- 诊断收集为 `Diagnostic[]`（挂在 `ParsedDocument` / `CompileResult` 上）；对可恢复的用户输入问题不要抛异常。
- 测试布局：`parser`（词法/文法/声明/诊断）、`style`（样式 token）、`compile`（语义与页面根）、`render`（HTML 与默认样式）、`cli`（端到端）、`skill`（安装/移除）对应 `tests/*.test.js`；
  `tests/semantics-matrix.js` 是可独立运行的语义验收矩阵（当前 19 项）。测试跑在 `dist/` 上（pretest 自动构建）。
- 新语法、新行为、修 bug 必须补用例：语义类进 `semantics-matrix.js`，单元/集成类进对应 `*.test.js`；修 bug 先写复现用例。
