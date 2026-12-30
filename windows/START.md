# XJTLU Learning Mall Core 命令行

请把 ZIP 完整解压到普通用户可写的短路径，例如 D:\lmc。从解压目录打开 PowerShell。
便携版已附带 Node.js 和运行依赖，无需管理员权限、npm、Python 或 SQLite。

1. 运行 `.\lmc.cmd doctor`，检查 Node.js 与 WebView2。若缺少运行时，从
   [微软官网下载 WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。
2. 运行 `.\lmc.cmd login`，在独立窗口手动完成学校登录。返回 Learning Mall 后务必点击顶部蓝色确认按钮。直接关闭等于取消。倒计时默认 60 分钟，可用 --timeout 指定秒数。
3. 运行 `.\lmc.cmd status --json`，确认 loggedIn 和 valid 均为 true。
4. 用 courses 查询课程号，再用 course 查询资料链接。只下载自己有权访问的文件。

~~~powershell
.\lmc.cmd courses
.\lmc.cmd course 课程号 --json
.\lmc.cmd page "课程文件夹链接" --links --json
.\lmc.cmd download "课程文件链接"
~~~

默认使用服务器文件名保存到当前目录。文件已存在时使用 -o 指定新路径。
过期后重新运行 login。退出并清除 CLI 本地会话使用 logout。
请勿复制或分享 %LOCALAPPDATA%\XJTLU-Core-CLI\windows-local 目录。
换电脑只需解压对应架构的干净 ZIP 并重新登录。

在 Windows 设置的“系统 → 系统信息”中查看系统类型。
Intel 和 AMD 的 64 位系统选 x64，ARM 设备选 arm64，32 位 Windows 选 x86。
需要支持桌面应用、.NET Framework 4.8 和微软 WebView2 的系统。
ARM64 原生托管程序建议使用支持 .NET Framework 4.8.1 的 Windows 11。
本程序为非官方工具，学校的登录策略和资料权限仍然适用。
