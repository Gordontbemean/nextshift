# nextshift

**[English version](README.md)**

**Claude Code 干到一半停了？** 在 Codex 或 Antigravity 里说「接手」。nextshift 会找到 Claude Code 保存在本机的聊天，把交接内容先给你看。你可以修改、删减，再决定要不要分享。「只改登录页」「不要 commit」这样的限制也会带过去。

## Windows

这一版只维护和测试 Windows。需要 [Node.js](https://nodejs.org) 20 或更高版本、本机保存的 Claude Code 聊天，以及 Codex 或 Antigravity 中的至少一个。无需安装 npm 依赖。

1. 解压源码 ZIP，在能看到 `package.json` 和 `bin` 的文件夹里打开 PowerShell。
2. 运行下面的命令，从这个文件夹安装中文版。

```powershell
node ./bin/nextshift.js install --language zh
```

3. 看到「安装完成」后，在 Codex 或 Antigravity 里开一个新对话，发送「接手」。要指定项目，就发「接手 my-project」。

如果「接手」已经用来启动别的工具，可以在新对话里只发 `nextshift`。

升级时想保留原来的语言，在新源码目录运行 `node ./bin/nextshift.js install` 即可。压缩包里的 `install.ps1` 也会优先使用同目录的源码。[GitHub 已发布的 Windows 版](https://github.com/Gordontbemean/nextshift/releases/latest)可能比你手里的源码旧。

### 检查安装

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" --version
node "$HOME/.nextshift/app/bin/nextshift.js" doctor
```

最后一行显示「正常」表示检查通过。如果 `doctor` 提示找不到 `codex` 或 `agy` 命令，可以先在对应项目里打开对话。只有启动新窗口时才需要这些命令。

安装程序会把应用复制到 `~/.nextshift`，给找到的每个工具添加一个 `nextshift` skill，并在相应的规则文件里加入带首尾标记的三行说明。

| 工具 | skill 目录 | 规则文件 |
| --- | --- | --- |
| Codex | `~/.agents/skills/nextshift` | `~/.codex/AGENTS.md` |
| Antigravity | `~/.gemini/config/skills/nextshift` | `~/.gemini/GEMINI.md` |

如果设置了 `CODEX_HOME`，程序会在那个目录找 Codex 规则。非空的 `AGENTS.override.md` 优先于 `AGENTS.md`。安装过程不会改动信任、sandbox 或审批设置。

## 接手过程

1. 浏览器会打开本机预览页。核对项目文件夹、接收方和文字，修改或删除不想分享的内容。接收方还会拿到项目路径，方便在里面工作。
2. 点「同意，交给 Codex」或「同意，交给 Antigravity」才会交出编辑后的内容。点「取消」就结束，这次什么也不交出去。30 分钟内没决定，页面会过期。
3. nextshift 会要求接收方先复述任务、进度和限制，等你确认再继续，每次 commit、push 或删除前都要另问。这些要求要靠接收方遵守。当前对话已经在目标项目里，就在这里继续。否则程序会尝试在目标项目打开新窗口。

浏览器允许标签页临时存储时，在原标签页刷新可以重新载入预览。**刷新会丢弃未提交的编辑，恢复最初的文字。** 请重新核对再分享。

### 如果 AI 无法运行命令

AI 可能先请求运行 `start`，预览时间较长时再请求运行 `wait`。每次允许一次即可。如果它不能运行，在项目文件夹里打开 PowerShell，自己执行下面的命令。

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" start --to codex
```

用 Antigravity 时把 `codex` 换成 `agy`。要选别的项目，可以加 `--project my-project` 或 `--project "C:/Projects/My Project"`。从 PowerShell 启动时，程序会在你确认后尝试打开新窗口。

### 预览设置

点同意时勾选「以后不再弹出这个页面」，之后的交接就会直接把内容交给 AI。这个设置对**所有项目和两个工具**都有效。自动遮盖可能漏掉密码。如果聊天里经常有敏感信息，建议保留预览。

如果程序拿不准是哪个项目、同一对话涉及多个项目、检测到疑似密码或密钥，或者你以前编辑过这个对话的交接内容，页面仍会弹出。每次编辑只对当次有效。想恢复预览，运行下面的命令。想关闭预览，把 `on` 改为 `off`，再在自己的终端里确认。

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" config preview on
```

要把页面和提示切换成英文，运行 `node "$HOME/.nextshift/app/bin/nextshift.js" config language en`。给接收方的固定规则仍用英文，规则要求 AI 用你在聊天中使用的语言回复。

### 卸载

请先备份想保留的交接内容和设置。卸载会删除这些数据、程序、skill 和加进去的规则段落。你在程序或 skill 目录里添加、修改过的文件会保留，命令会提示保留位置。接收方已经读过的内容仍会留在它的聊天记录中。

```powershell
node "$HOME/.nextshift/app/bin/nextshift.js" uninstall
```

## 它做不到什么

- **拦不住另一个 AI 去 commit。**「commit、push、删除前先问」只是给 AI 的指令。真正的限制，要靠你自己在 Codex 或 Antigravity 里设置。
- **不保证遮住所有密码，也可能误遮普通的字**，比如 `password: "never" log it` 里的 never。nextshift 发现像是密码或密钥的迹象时，页面会提醒你。规则会要求下一个 AI 把有遮盖的句子当作限制。点同意之前请自己看一遍。
- **浏览器扩展能读到这个页面**，如果你允许过它读取网页内容。
- **不能锁住 Claude 的文件夹。** 如果另一个 AI 的设置允许它读你所有的文件，它也能读 `~/.claude`。skill 里写明了不许读。
- **必须有保存的聊天。** `~/.claude` 没了，或者 Claude Code 已经删掉旧聊天，就没有东西可接。
- **Claude 较早的回答会省略**（从最新的回答往前算，合计最多带 3 万个字符），很长的单条回答只带最后 3,000 个字符，免得交接内容把下一个 AI 的额度用光。你自己的话全部带过去；太长时，较早的放在第二个文件里，AI 也会读。
- **还不能自动交还给 Claude。** 你可以重新打开 Claude Code，让它先看改了什么。
- Claude Code 随时可能改变聊天的保存格式。nextshift 分不清是谁说的话，会用英文标成「NOT SURE IF FROM THE USER」（不确定是不是你说的）。

哪些试过、哪些没试过，写在 [REVIEW.md](REVIEW.md)（英文）。

## 其他工具

[cli-continues](https://github.com/yigitkonur/cli-continues) 能在 16 种工具之间来回转移对话。如果你要的不只是从 Claude Code 到 Codex 或 Antigravity，用它更合适。按它 2026 年 12 月 22 日的 README，区别是：

| | nextshift | cli-continues |
|---|---|---|
| 工具 | 从 Claude Code 到 Codex 或 Antigravity | 16 种，任意互转 |
| 怎么开始 | 在下一个 AI 的对话里说一个词 | 在终端里运行命令 |
| 你说过的话 | 全部带过去 | 默认只带对话里最近 10 条消息，最多 50 条 |
| 交出去之前 | 先给你看，可以改，同意才交 | 需要时可以显示内容 |
| 你的限制 | 下一个 AI 必须先复述，再等你同意 | 没有提到 |

## 隐私

nextshift 自己不会上传任何东西，没有统计，也不用注册。你同意后，另一个 AI 会读这份内容，之后它就在 OpenAI 或 Google 那里，按你和它们的条款处理。详见[隐私说明](PRIVACY.zh-CN.md)。

## 开发

以下 Windows 测试都使用模拟聊天。如果希望测试窗口留在后台，先在 PowerShell 里设置 `$env:NEXTSHIFT_TEST_NO_WINDOW='1'`。

- `node --test` 运行测试套件。
- `node tools/takeover-check.js` 模拟中英文交接。
- `.\test\windows-check.ps1` 在临时用户目录验证安装、升级和卸载。

[MIT 许可](LICENSE)。本项目并非由 Anthropic、OpenAI 或 Google 制作，也没有得到它们的支持。
