# Luming CLI 使用指南

`lum` 是 路明 的命令行工具：把 `.luming` 文本编译为 HTML。

> 本文件是 CLI 速览；**权威定义以 `README.zh-CN.md` 为准**，实现级语义见
> `docs/parse-rule.md`。

> npm 包名是 **`luming-say`**，安装后的命令名是 **`lum`**（`bin` 只有这一个入口，
> 所以 `npx luming-say ...` 等价于执行 `lum ...`）。

## 设计原则：命令行为固定

同一个命令、同样的输入，永远得到同样的结果。`lum` **不探测**当前工程安装了哪个
AI 工具，也不根据环境改变安装路径或输出格式。需要其它位置时由参数显式指定。

输入输出同样固定：

- 不指定输入文件时，从 **stdin** 读取；
- 不指定输出文件时，写入 **stdout**；
- 因此 `lum g` 可以直接作为管道过滤器，嵌入其它程序或 Markdown 构建流程。

---

## 命令总览

| 命令 | 说明 |
| --- | --- |
| `lum preview <input.luming>` | 编译为完整 HTML，写入临时文件并调用系统默认浏览器打开 |
| `lum g -i <input> [-o <output>] [--pure] [--html]` | 编译为 HTML；默认片段输出到 stdout |
| `lum generate ...` | 与 `lum g` 完全相同（长写法） |
| `lum skill install [--path <tool-root>] [--force]` | 安装 luming skill |
| `lum skill remove [--path <tool-root>] [--all]` | 移除 luming skill |
| `lum --version` / `lum -V` | 打印版本 |
| `lum --help` / `lum -h` | 打印帮助 |

---

## `lum g`（编译为 HTML）

```bash
lum g -i page.luming -o page.html          # 文件进、文件出
cat page.luming | lum g                     # stdin 进、stdout 出
lum g --html -i page.luming -o page.html    # 完整 HTML 文档
```

**参数：**

| 参数 | 说明 |
| --- | --- |
| `-i, --input <path>` | 输入文件。不依赖扩展名，只要能按 UTF-8 读到文本就尝试解析；省略时读 stdin |
| `-o, --output <path>` | 输出文件。省略时写 stdout |
| `--pure` | 纯净模式。默认是视觉模式 |
| `--html` | 把片段包成完整 HTML 文档（`<!doctype html>`、`<head>`、`<body>`），可直接用浏览器打开 |
| `--framework` | **已取消**。不再生成 Vue / React 组件代码 |

### 视觉模式（默认）

为每个主体补上路明的默认外观：层级色边框、8px 圆角、Fluent 分层阴影、Segoe UI
字体、标签文字，以及 `+` 水平组子项的等分宽度。**显式写的样式覆盖这些默认值。**
适合快速查看版式、嵌入 Markdown 预览。

### 纯净模式（`--pure`）

只输出你明确写下的样式，不添加边框、颜色、阴影、内边距、标签等任何装饰。仅保留
布局必需的 flex 属性（`display: flex`、`flex-direction`），否则结构无法成立。
适合接入自动化工具链、由外层项目决定最终外观。

### 输出形态

- 默认输出一个片段：`<div class="luming-page">...</div>`，CSS 全部内联；
- `--html` 输出完整单文件文档（HTML / CSS 内联，无外部依赖）；
- 诊断信息写入 **stderr**，不会混进 stdout 的 HTML。

---

## `lum preview`（浏览器预览）

```bash
lum preview page.luming
cat page.luming | lum preview
```

固定行为，没有可调参数：

1. 以视觉模式编译为完整 HTML 文档；
2. 写入系统临时目录；
3. 调用系统默认浏览器打开；
4. 在 stdout 打印临时文件路径（便于再次打开或排查）。

诊断信息写入 stderr，并同时附在 HTML 文档末尾。

---

## `lum skill`（安装 / 移除 luming skill）

skill 的权威副本是仓库内的 `skill/SKILL.md`。安装位置**完全由参数决定**，不做
工具探测：

| 用法 | 目标文件 |
| --- | --- |
| `lum skill install` | `<项目根>/.agents/skills/luming/SKILL.md` |
| `lum skill install --path .dsh` | `<项目根>/.dsh/skills/luming/SKILL.md` |
| `lum skill remove` | 删除 `<项目根>/.agents/skills/luming/SKILL.md` |
| `lum skill remove --path .dsh` | 删除 `<项目根>/.dsh/skills/luming/SKILL.md` |
| `lum skill remove --all` | 遍历项目根下所有一级子目录，删除每个 `<dir>/skills/luming/SKILL.md` |

**项目根**：最近一个包含 `.git` 的祖先目录；没有则用当前目录。

**行为：**

- `install` 幂等：内容一致时输出 `Up to date`；
- 内容不同时默认报错、不覆盖，需显式加 `--force`；
- `remove` 只删除 `skills/luming/SKILL.md`，并顺手清掉删空的 `luming/`、`skills/`；
  目录里还有其它文件时保留目录；
- `--all` 只匹配 `*/skills/luming/SKILL.md` 这一固定形态，不会递归、不会删除其它
  skill 或普通文件；匹配到的都视为 luming-say 的安装遗迹；
- `remove` 幂等：没有安装时输出 `Not installed`，退出码 `0`。

---

## 退出码

| 退出码 | 含义 |
| --- | --- |
| `0` | 成功；或只有 `warning` 级诊断 |
| `1` | 存在 `error` 级诊断（输出仍会写出，便于排查）；或参数、输入、skill 冲突等运行错误 |

无法解析的结构行记为 `error`（该行被跳过），无法识别的样式 token 记为 `warning`
（该 token 被丢弃）。

---

## 快速开始

```bash
# 本地构建
npm install
npm run build

# 全局安装
npm install -g luming-say
lum g -i examples/quickstart.luming -o quickstart.html --html
lum preview examples/quickstart.luming

# 不安装直接运行
npx luming-say g -i examples/quickstart.luming --html
```

查看 `examples/` 目录下的 `.luming` 源码。

---

## 已支持的 v0.1 语法

| 语法项 | 示例 | 说明 |
| --- | --- | --- |
| 主体声明 | `Header` | 定义主体 / 模板 |
| 垂直排列 | `A / B` | 上下布局 |
| 水平排列 | `A + B` | 左右布局 |
| 容器包含 | `A[B C]` | A 包含 B、C |
| 优先级分组 | `(A / B)` | 强制布局运算优先级 |
| 行内样式 | `Main: bg #fda; 70;` | 背景色 + 宽度 |
| 隐式水平排列 | `List[Item Item Item]` | 空格即 `+`（仅 `[]` 内） |
| 跨行覆盖 | 多行同名主体 | 后行覆盖前行（行内并行） |
| 循环引用截断 | `A[B]` + `B[A]` | 自动停止递归并标记终止节点 |
