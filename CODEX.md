# 用 Codex 安装西浦 Learning Mall Windows 内测版

这是学生维护的非官方工具，版本为 v0.2.0-beta.1。仅供有权访问自己课程的同学自愿测试。需要能联网并在本机运行命令的 Windows 版 Codex。无需 Git、npm、管理员权限或 GitHub 账号。

## 复制这段给 Codex

> 请按 https://raw.githubusercontent.com/yangx2www-dot/xjtlu-core-cli/v0.2.0-beta.1/CODEX.md 给我的 Windows 安装 LMC 便携版和 xjtlu-lmc-pilot 技能。识别系统架构，下载对应的 GitHub Release 文件，校验 SHA-256 后解压。不要覆盖已有文件，不改全局设置。先做离线诊断，告诉我结果，再等我指定要测试的课程和文件。不要读取浏览器会话或索取密码。

## 安装范围和验收

1. 确认是 Windows 桌面系统。优先读取操作系统架构，注意 ARM64 系统上可能正在运行 x64 进程。Intel 或 AMD 64 位选 x64，Windows on ARM 选 arm64，32 位 Windows 选 x86。无法确定时询问用户。
2. 从[本次预发布](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/tag/v0.2.0-beta.1)下载下表中的一个 ZIP 至新的临时目录。只下载所选架构的便携包。不要用默认分支或 GitHub 自动生成的 Source code 压缩包代替。
3. 用 PowerShell 的 Get-FileHash 核对下表中的 SHA-256。校验失败则停止。完整解压到 `%LOCALAPPDATA%\XJTLU-LMC-Pilot\v0.2.0-beta.1`。该目录内应直接包含 lmc.cmd、runtime、dist 和 codex。如目录已存在，请先核对，不能覆盖旧文件。
4. 查看解压后的 `codex/SKILL.md`，核对它与[本版只读技能](https://github.com/yangx2www-dot/xjtlu-core-cli/blob/v0.2.0-beta.1/codex/SKILL.md)一致。只将这一份复制到 `$HOME\.agents\skills\xjtlu-lmc-pilot\SKILL.md`。若同名技能已存在且内容不同，停止并说明。不要安装通用的 skill/SKILL.md。可参考 [Codex 技能目录说明](https://developers.openai.com/codex/skills/)。
5. 用安装目录下的 lmc.cmd 运行 `doctor --json`，报告架构、Node 和 WebView2 版本。若缺少 WebView2，先告知用户。不要关闭系统防护、改变 PowerShell 策略或修改 PATH。只安装时到此为止，不登录或访问学校账号。若技能未出现，可重启 Codex。

| Windows | 便携包 | SHA-256 |
|---|---|---|
| x64 | [lmc-windows-x64.zip](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/download/v0.2.0-beta.1/lmc-windows-x64.zip) | `226c7d1405d38e3993b38a0ba1b2269f024331f32d08735935fa88e841f380b5` |
| ARM64 | [lmc-windows-arm64.zip](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/download/v0.2.0-beta.1/lmc-windows-arm64.zip) | `f81939972184e2abd51286db521339d0c61b875e22b93cec8b36200c9af6a942` |
| x86 | [lmc-windows-x86.zip](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/download/v0.2.0-beta.1/lmc-windows-x86.zip) | `50d8c8c3669e2f42ee4882e7c8e0be7661270d4d93392fe0a67e2a31c3881468` |

## 试用一份课件

把课程代码和文件名换成你自己的内容，再发送下面这句话。

> 使用 $xjtlu-lmc-pilot，只查我指定的课程「课程代码」，把「课件名称」下载到本机新文件夹，并核对文件能否打开。我同意本次 CLI 在本机保存独立的 Core 会话。需要登录时打开学校登录窗口交给我，其他课程和资料不要展示。

在独立窗口里自己完成学校认证，回到 Learning Mall 后点上方的中文确认按钮。此内测技能仅用于只读操作，CLI 本身还包含其他命令。课程访问可能被学校记录。会话数据保存在本机 `%LOCALAPPDATA%\XJTLU-LMC-Pilot\state`，属于敏感信息。请在个人电脑使用。测试后可要求 Codex 使用同一技能执行 logout，清除该测试会话。

反馈请私发邀请人，只写系统架构、哪一步成功或失败、课件能否打开。不要发送密码、验证码、会话文件、个人信息、完整日志或课件。ARM64 暂未在原生设备上验证。
