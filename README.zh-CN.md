# nextshift

**中文版**：就是这一页。安装：[Windows](#windows) 或 [Mac](#mac)。

**[English version: the page, buttons and messages are in English](README.md)**

**Claude Code 干到一半停了？在 Codex 或 Antigravity 里说一句「接手」，它就接着做。**

Claude Code 额度用完了，或者服务出问题了，任务只做了一半，换一个 AI 又得从头讲起。nextshift 会读 Claude Code 本来就存在你电脑上的聊天，先让你看要交出去的内容，你同意后，另一个 AI 才接着做。你说过的话会原样带过去，包括限制，比如「不要 commit」「别动测试」「只改登录页」。

> 0.1 版。正式支持 Windows。也在一台 M1 芯片的 Mac 上试过：Codex 和 Antigravity 都接手了小的练习任务，在它们的 App 里和新的终端窗口里都试过。Linux 只跑过自动测试，还没有人用真的 Codex 或 Antigravity 试过。

## 过程

1. 在 Codex 或 Antigravity 里只发「接手」两个字。（「接手 my-project」可以指定项目。）
2. 浏览器会打开一个只在你电脑上的页面，显示要交出去的内容。像密码的地方已经遮住，里面的文字你可以随意修改或删除。项目文件夹的路径也会给另一个 AI，因为它要在那里工作。
3. 点「同意，交给 Codex」（或「同意，交给 Antigravity」），或者「取消」。在这之前，另一个 AI 从 nextshift 拿不到任何聊天内容。
4. 它先说出自己理解的任务、进度和你的限制，等你回一个「好」。
5. 开始干活。每次 commit、push、删除之前都会问你。

另一个 AI 可能会问你能不能运行 `nextshift.js` 的命令：先是 `start`；你在页面上看得久一点，还会问 `wait`。每次都选「只允许这一次」就行，不需要永久允许。

**它说自己不能运行这个命令？** 在有些设置下，Codex 会不问你就自己拒绝。测试时，Windows 上一个全新的 Codex 就是这样。那就自己在 PowerShell 或终端里启动：

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" start --to codex
```

用 Antigravity 的话，把 `codex` 换成 `agy`。如果终端不在你的项目文件夹里，再加上 `--project my-project`。页面会照常打开（除非你选过不再弹出）。你同意后，会有一个新窗口接着做。

**不想每次都看这个页面？** 点「同意」之前，在页面上勾选「**以后不再弹出这个页面**」。以后你在哪个 AI 里说「接手」，内容就直接交给它，你不会先看到。这对所有项目、对 Codex 和 Antigravity 都有效。像密码的地方仍会自动遮住，但不保证全部找到：没认出来的密码，可能在你没看到的时候一起交出去。如果你经常在对话里写密码，建议保留这个页面。你在页面上删掉的内容，只对那一次接手有效。所以有三种情况还会弹：nextshift 拿不准是哪个项目（你没说项目名，从文件夹也不能确定；或者同一个对话里也有在别的项目里发的消息）；遮住了像密码的内容，或者发现内容里有「密码」「API key」这类词（哪些字属于密码没法完全确定，所以要你看一眼）；或者同一个对话的文字你以前改过。想让页面回来，运行下面这一行（把 `on` 换成 `off`，效果和勾选一样）：

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" config preview on
```

如果当前对话已经在那个项目里，就直接接着做；不在，就在项目里开一个新窗口。这需要电脑上有 `codex` 或 `agy` 命令；没有的话，nextshift 会告诉你怎么手动做。

## 安装

需要 [Node.js](https://nodejs.org) 20 或更新的版本、Claude Code，以及 Codex 或 Antigravity（有一个就行）。下面的命令装的都是中文版。

### Windows

打开 PowerShell，粘贴这一行：

```powershell
$env:NEXTSHIFT_LANGUAGE='zh'; irm https://raw.githubusercontent.com/Gordontbemean/nextshift/v0.1.2/install.ps1 | iex
```

### Mac

打开「终端」，粘贴这一行。它装的是 0.1.1。0.1.2 修的是 Windows 上的问题，还没有人在 Mac 上试过。Linux 也用这一行，但在 Linux 上只跑过自动测试：

```sh
curl -fsSL https://raw.githubusercontent.com/Gordontbemean/nextshift/v0.1.1/install.sh | NEXTSHIFT_LANGUAGE=zh sh
```

不想直接运行网上的脚本，或者这一行下载不下来？在 GitHub 页面上点 Code，再点 Download ZIP，解压，看过以后在那个文件夹里运行 `node bin/nextshift.js install --language zh`。它不依赖任何别的包。

### 装好以后

在 Codex 或 Antigravity 里开一个新对话，发「接手」。

中文版的页面、按钮和 nextshift 的提示都是中文。另外有[英文版](README.md)，是同一个程序：运行英文版的安装命令，或者运行 `node "$HOME/.nextshift/app/bin/nextshift.js" config language en`，就能换过去。给下一个 AI 看的固定规则在两个版本里都是英文，规则要求 AI 用你在对话里用的语言回答。

**安装会改什么：** 把程序放到 `~/.nextshift`；给你有的每个 AI 加一个叫 `nextshift` 的 skill；在 `~/.codex/AGENTS.md` 和 `~/.gemini/GEMINI.md` 里加一段三行的说明（含首尾标记），让 AI 认得这几个词。skill 放在 `~/.agents/skills`（Codex）和 `~/.gemini/config/skills`（Antigravity）。如果你用了 `CODEX_HOME` 或 `AGENTS.override.md`，这段说明就加在那里，因为 Codex 读的是那一份。信任、sandbox、批准这些设置都不会动。

**检查**（这一行和下一行在 PowerShell 和 Mac 的终端里都能用）：

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" doctor
```

**卸载：**

```sh
node "$HOME/.nextshift/app/bin/nextshift.js" uninstall
```

程序、交接内容、skill 和加进去的那一段都会删掉。你放进程序或 skill 文件夹的文件，或者在那里改过的文件，会留下，并告诉你在哪里。交出去的内容和设置一定会删掉，你改过也一样；想保留就先复制出来。Codex 或 Antigravity 已经读过的内容，会留在它们自己的聊天记录里。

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

`node --test` 运行测试。测试只用临时文件夹里编造的聊天。在 Windows 上，测试会在一个最小化的窗口里启动一个小程序。`test/windows-check.ps1` 和 `sh test/mac-check.sh` 会在一个编造的用户文件夹里试安装和卸载，Mac 那个还会试页面和新窗口。`node tools/takeover-check.js` 会用两种语言把整个接手过程走一遍。

[MIT 许可](LICENSE)。本项目并非由 Anthropic、OpenAI 或 Google 制作，也没有得到它们的支持。
