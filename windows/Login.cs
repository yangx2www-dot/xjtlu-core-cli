using System;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Diagnostics;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// The private WebView belongs to this login only. No access to system browser profiles.
internal static class Login {
    const string Core = "https://core.xjtlu.edu.cn";

    [STAThread]
    static int Main(string[] args) {
        if (args.Length == 0 || !Console.IsOutputRedirected) return 2;
        Console.SetOut(new StreamWriter(Console.OpenStandardOutput(),
            new System.Text.UTF8Encoding(false)) { AutoFlush = true });
        if (args[0] == "--check") {
            try {
                Console.Write(CoreWebView2Environment.GetAvailableBrowserVersionString());
                return 0;
            } catch (WebView2RuntimeNotFoundException) {
                return 4;
            } catch (Exception) {
                return 2;
            }
        }
        int seconds;
        if (args.Length != 2 || !int.TryParse(args[1], out seconds) || seconds < 1 || seconds > 86400) return 2;
        Application.EnableVisualStyles();
        var window = new Form { Text = "lmc | XJTLU 登录", Width = 1120, Height = 820,
            MinimumSize = new Size(600, 420), AutoScaleMode = AutoScaleMode.Dpi,
            StartPosition = FormStartPosition.CenterScreen };
        var browser = new WebView2 { Dock = DockStyle.Fill,
            CreationProperties = new CoreWebView2CreationProperties {
                UserDataFolder = Path.Combine(args[0], "webview2"), IsInPrivateModeEnabled = true
            }
        };
        var step = new Label { Dock = DockStyle.Top, Height = 38, BackColor = Color.White,
            TextAlign = ContentAlignment.MiddleCenter, Font = new Font("Microsoft YaHei UI", 10) };
        var confirm = new Button { Dock = DockStyle.Top, Height = 54, Enabled = false,
            FlatStyle = FlatStyle.Flat, Font = new Font("Microsoft YaHei UI", 12, FontStyle.Bold),
            Text = "正在打开学校登录页", BackColor = Color.WhiteSmoke, ForeColor = Color.White };
        window.Controls.Add(browser);
        window.Controls.Add(confirm);
        window.Controls.Add(step);
        int result = 1;
        bool capturing = false;
        var elapsed = Stopwatch.StartNew();
        var timer = new Timer { Interval = 500 };
        Action refresh = delegate {
            int left = seconds - (int)elapsed.Elapsed.TotalSeconds;
            if (left <= 0) {
                result = 5;
                timer.Stop();
                window.Close();
                return;
            }
            step.Text = (confirm.Enabled ? "第 2 步  请点击下方蓝色按钮，完成 CLI 登录" :
                "第 1 步  登录学校账号，返回 Learning Mall 后还需确认") +
                String.Format("    剩余 {0:D2}:{1:D2}", left / 60, left % 60);
        };
        Action<bool> ready = delegate(bool allowed) {
            if (capturing || window.IsDisposed) return;
            confirm.Enabled = allowed;
            confirm.Text = allowed ? "确认登录并交给 lmc 验证" : "等待返回 Learning Mall";
            confirm.BackColor = allowed ? Color.FromArgb(22, 84, 191) : Color.WhiteSmoke;
            refresh();
        };
        timer.Tick += delegate { refresh(); };
        window.FormClosed += delegate { timer.Dispose(); };
        window.Shown += async delegate {
            refresh();
            timer.Start();
            try {
                await browser.EnsureCoreWebView2Async();
                if (window.IsDisposed) return;
                browser.CoreWebView2.Settings.IsPasswordAutosaveEnabled = false;
                browser.CoreWebView2.Settings.IsGeneralAutofillEnabled = false;
                browser.CoreWebView2.NavigationStarting += delegate { ready(false); };
                browser.CoreWebView2.SourceChanged += delegate {
                    var url = new Uri(browser.CoreWebView2.Source);
                    window.Text = "lmc | " + url.Host;
                };
                browser.CoreWebView2.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs e) {
                    var url = new Uri(browser.CoreWebView2.Source);
                    ready(e.IsSuccess && url.GetLeftPart(UriPartial.Authority) == Core &&
                        !url.AbsolutePath.StartsWith("/login/") && !url.AbsolutePath.StartsWith("/auth/"));
                };
                browser.CoreWebView2.Navigate(Core + "/login/index.php");
            } catch (WebView2RuntimeNotFoundException) {
                if (window.IsDisposed) return;
                result = 4;
                window.Close();
            } catch (Exception) {
                if (window.IsDisposed) return;
                result = 2;
                window.Close();
            }
        };
        confirm.Click += async delegate {
            capturing = true;
            confirm.Enabled = false;
            timer.Stop();
            step.Text = "窗口关闭后请回到终端查看验证结果";
            confirm.Text = "正在确认登录…";
            try {
                var jar = await browser.CoreWebView2.CookieManager.GetCookiesAsync(Core + "/my/");
                if (window.IsDisposed) return;
                var cookies = jar.Where(c => c.Domain.TrimStart('.') == "core.xjtlu.edu.cn")
                    .Select(c => new { name = c.Name, value = c.Value }).ToArray();
                if (!cookies.Any(c => c.name.StartsWith("MoodleSession", StringComparison.OrdinalIgnoreCase))) {
                    result = 3;
                    window.Close();
                    return;
                }
                Console.Write(new JavaScriptSerializer().Serialize(cookies));
                result = 0;
            } catch (Exception) {
                if (window.IsDisposed) return;
                result = 3;
            }
            window.Close();
        };
        Application.Run(window);
        return result;
    }
}
