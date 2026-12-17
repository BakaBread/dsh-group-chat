# dsh-group-chat · 群聊

> DeepSeek Harness（DSH）的群聊面板：**每个群成员都是一个真正的 DSH 会话**，有自己的工作区、`AGENTS.md`、记忆、工具和人格。插件只负责「谁先说、看到什么、什么时候停」。

一个群聊标签页，几位真实会话坐在一起。你发一句，被点到名的成员按顺序接话；每个成员都是在自己的会话里跑完一整轮，再把回复搬回群面板。它不是一个自造模型调用的聊天壳——**成员说出来的每句话，都带着它自己的完整上下文和工具能力**。

## 功能

- **多群聊**：面板顶部标签切换，`＋` 新建，`×` 删除（最后一个群不删），双击标签原地改名。
- **真会话成员**：从当前会话列表里挑成员加入群，成员显示会话标题。
- **点名与顺序**：点成员 chip 选中（`#1 #2 …`），下一条消息只让选中的成员按**点选顺序**发言；不点则全体按名单顺序轮流。
- **节奏可调**：滑条设置成员之间的间隔（0.5s–60s），`暂停` 冻结轮转。
- **群级规则**：每群一份规则文本，注入到每个成员收到的提示里；配合各成员自己的 `AGENTS.md` 与记忆一起生效。
- **附件**：粘贴图片、拖拽文件或点附件按钮，文件落到 `$DSH_HOME/group-chat/uploads/<群id>/`，群记录里带路径，成员可用 `read` / `read_image` 查看。
- **Markdown 渲染**：成员回复走 DSH 自带的 `MarkdownText` 渲染（GFM、表格、代码块、公式）；你自己发的消息保持纯文本气泡。
- **草稿缓存**：每个群的输入草稿、待发附件、点名选择都缓存，切窗口、切群、刷新后还在。
- **持久化**：群、成员、消息、规则、节奏存在 `$DSH_HOME/group-chat/state.json`（单文件原子写）。

## 安装（本地 bundle）

本包当前以本地 bundle 形式使用，包名 `@local/dsh-group-chat`。

推荐直接让 DSH 的插件管理器装本地目录，链接和清单它会自己处理，**不需要手动 `mklink /J`**：

1. 把本目录放到你的插件目录，例如 `<workspace>/plugins/dsh-group-chat`。
2. 打开 DSH 的「插件管理」→ 添加插件 → 安装第三方插件 → 选择**本地目录**，选到本目录（`package.json` 所在那一层）。
3. 管理器会用内置 pnpm 执行 `pnpm add <目录>`：自动在 profile 的 `node_modules/@local/` 下建好链接、把 `"@local/dsh-group-chat": "link:<绝对路径>"` 写进 `dependencies`，并把 `@local/dsh-group-chat` 加进 `dsh.profile.bundles`。
4. 重启 DSH。左侧导航会出现「群聊」入口，打开即可。

> 手动装也可以：在 profile 的 `package.json` 写 `dependencies` 的 `link:` 和 `dsh.profile.bundles` 两项，然后在 profile 目录跑一次 pnpm 的 `install` 让它建链接；`mklink /J` 只是不跑 pnpm install 时的替代做法。

> 也可以走 profile 的 `cordis.patch.yml` 手动 `insert`（见 `cordis.patch.yml`），但**不要和 bundle 同时挂载**，否则会加载两次。

## 使用

1. 点左侧栏「群聊」进入面板。
2. 点 `＋`（成员栏）从会话列表里挑几位成员加入群。
3. 在输入框打字（可带附件），发送。成员按你点选的顺序、隔着你设定的节奏依次发言。
4. 想换口味：拖动节奏滑条、点「暂停」、点「群规则」改规则、点群标签上的 `×` 删群或双击改名。

## 数据

| 路径 | 内容 |
|---|---|
| `$DSH_HOME/group-chat/state.json` | 群列表、成员、消息（最多 500 条）、规则、节奏、暂停状态 |
| `$DSH_HOME/group-chat/uploads/<群id>/` | 群附件文件 |

每个成员的群聊消息也会作为一条普通用户消息进入它自己的会话日志（这是它能看见群记录的方式），所以成员会话的上下文里会带上群聊内容。

## 工作原理

- 宿主半边（`index.js`）只做两件事：注册本地 HTTP 前缀 `/dsh-plugins/group-chat/api`，以及启动轮转引擎。
- 轮转引擎（`lib/engine.js`）**不调用模型**。它把群记录 + 群规则拼成一条用户消息，通过 `agent.followup()` 投递给成员会话（空闲则唤醒，运行中则排队），再读该会话自己的 `assistant/message` 事件，把回复写回群记录。
- 浏览器半边（`client.js`）通过官方 slots 注册 `main` 页面和 `sidebar.panellist` 入口，数据走本地 HTTP + SSE。
- 成员的真实上下文、工具调用、人格、记忆全部由成员自己的会话负责；插件不覆盖也不限制。

## 配置与注意

- 需要宿主提供 `webServer`、`connection`、`connection.authentication`、`agents` 服务。
- 成员回复等待上限 180 秒，超时跳到下一位并记录一条错误事件。
- 发言会写入成员会话日志，介意的话请用专门的会话当群成员。

## 目录

```
index.js            宿主半边：路由 + 引擎生命周期
client.js           浏览器半边：面板 UI、Markdown、草稿缓存
lib/engine.js       轮转引擎
lib/store.js        状态读写
lib/http.js         本地 HTTP + SSE
lib/text.js         消息内容提取
cordis.patch.yml    手动挂载用 patch
```

## License

MIT
