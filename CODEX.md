# 用 Codex 安装西浦 Learning Mall Windows 内测版

学生维护的非官方工具，版本为 v0.2.0-beta.2。限本人在个人电脑上自愿测试有权访问的课程。需要能联网并运行本地命令的 Windows 版 Codex。便携包自带 Node.js，无需 Git、npm、管理员权限或 GitHub 账号。

## 复制这段给 Codex

> 请按 https://raw.githubusercontent.com/yangx2www-dot/xjtlu-core-cli/v0.2.0-beta.2/CODEX.md 在我的 Windows 上安装或升级 LMC beta.2 和 xjtlu-lmc-pilot。先校验 SHA-256，旧版只允许备份并升级未修改的 beta.1 技能。不要改权限、执行策略或 PATH，不用第三方代理。安装后只做离线诊断，把结果和实际安装路径告诉我，等我指定课程和文件再登录。

## 安装与升级

1. 在本人 Windows 桌面账户中操作。查看 [预发布附件](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/tag/v0.2.0-beta.2)，将 [Install-Lmc.ps1](https://github.com/yangx2www-dot/xjtlu-core-cli/releases/download/v0.2.0-beta.2/Install-Lmc.ps1) 保存到新的用户临时目录。用 `Get-FileHash -Algorithm SHA256 -LiteralPath $installer` 与下表核对，失败则停止。先检查脚本再从磁盘执行，不直接执行网络响应。源码目录的 windows/install.ps1 是没有填入校验值的打包模板。
2. 令 `$installer` 为已核验脚本的绝对路径，在允许本地脚本的 PowerShell 中运行 `& $installer`。只有用户要求升级时才加 `-Upgrade`。该参数只替换原版 beta.1 技能并在同目录保留 SKILL.beta1.bak，保留旧程序和本地状态。遇到自定义文件时停止并说明。
3. 默认位置为系统 LocalApplicationData 已知文件夹下的 XJTLU-LMC-Pilot，以及 `$HOME\.agents\skills\xjtlu-lmc-pilot`。工具沙箱可能重定向 LOCALAPPDATA 或 HOME。核实当前用户和实际目录，按需指定 `-InstallRoot` 和 `-SkillsRoot`，后者指向 skills 父目录。升级时沿用原安装根目录。目录不可写就改用该用户可写的本地私有目录，遇到沙箱限制说明需要的访问范围，不修改 ACL 或尝试其他账户。
4. 安装器识别系统架构，仅下载对应的 ZIP，校验后解压。直连 GitHub 最多尝试 5 次，支持从 downloads 中的 .part 文件续传。网络断开后用相同参数重试。没有 curl.exe 或连接仍不稳定时，可从本次 Release 另行取得对应 ZIP 并指定 `-ArchivePath`，同样会校验。不要禁用 TLS 证书校验。
5. 记录安装器返回的 launcher 和 skill 绝对路径。用实际路径运行 `& $launcher doctor --json`，检查 `$LASTEXITCODE` 后解析标准输出，报告 arch、node 和 webview（别名 webview2）。缺少运行时请告知用户并提供 [微软 WebView2 官网](https://developer.microsoft.com/microsoft-edge/webview2/)。只安装时到此为止。若技能未出现，可重启 Codex。

### 本版 SHA-256

~~~text
37ed11f7bcace97fcdc9b26b8e4276f55c3b7ce49d593d9843c654c1df3bea3b  lmc-windows-x64.zip
c65b97ec749a61e008d3ea3e8b8c26956d597d055ec470bad79769e18ffcbe33  lmc-windows-arm64.zip
1d060e115208b446b8e44a453d8751c25d0e0e3af8f96d9995926d8fe5a8820d  lmc-windows-x86.zip
0585837d2a562d68490fc3653dbfabf3c1d2521d302da3ddf15f90e71f9657e4  Install-Lmc.ps1
~~~

### 脚本被策略禁止时

保留系统策略。按操作系统架构选择 ZIP（Intel 或 AMD 64 位选 x64，Windows on ARM 选 arm64，32 位选 x86）。不确定架构时先确认。核对上表后完整解压到空的 `<安装根目录>\v0.2.0-beta.2`。运行其中的 lmc.cmd 做上述离线诊断。在空的技能目录 xjtlu-lmc-pilot 中只复制包内 codex/SKILL.md，再用 UTF-8 将安装根目录绝对路径写入同目录的 install-root.txt（不含版本子目录）。若已有同名技能，只有在用户同意升级且原 SKILL.md 的 SHA-256 为 `1da8c2359ac14b3c206541817cd4b15ba3f43bbfac2c7856de54229f4ee4886b` 时才可先备份再替换，不覆盖已有备份或路径记录。

## 试用一份课件

把课程代码和文件名换成自己的内容，再发送下面这句话。

> 使用 $xjtlu-lmc-pilot，只查我指定的课程「课程代码」，通过 CLI 把「课件名称」下载到本机新文件夹，并核对文件能否打开。我同意本次 CLI 在本机保存独立的 Core 会话。需要登录时打开学校登录窗口交给我，其他课程和资料不要展示。

在独立窗口里亲自完成学校认证，返回 Learning Mall 后**必须点击顶部蓝色确认按钮**。直接关窗表示取消。默认倒计时 60 分钟，宿主也要给登录进程留足时间。窗口关闭后用同一安装根目录和状态目录在新进程运行 `status --json`，确认 loggedIn 和 valid 均为 true。若失败，请记录 reason 字段，区分 login_timeout、login_cancelled、session_capture_failed、session_verification_failed。课程号不匹配时先核实。

内测技能仅用于只读操作，CLI 本身还包含其他命令。课程访问可能被学校记录。会话保存在安装根目录的 state 下，测试后可要求 Codex 用同一技能执行 logout。反馈请私发邀请人，只写架构、失败步骤、错误类型或课件能否打开。不要发送密码、验证码、会话文件、个人信息、完整日志或课件。
