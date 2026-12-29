using System;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// The private WebView belongs to this login only. No access to system browser profiles.
internal static class Login {
    const string Core = "https://core.xjtlu.edu.cn";

    [STAThread]
    static int Main(string[] args) {
        if (args.Length != 1 || !Console.IsOutputRedirected) return 2;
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
        Application.EnableVisualStyles();
        var window = new Form { Text = "lmc | XJTLU 登录", Width = 1120, Height = 820,
            StartPosition = FormStartPosition.CenterScreen };
        var browser = new WebView2 { Dock = DockStyle.Fill,
            CreationProperties = new CoreWebView2CreationProperties {
                UserDataFolder = Path.Combine(args[0], "webview2"), IsInPrivateModeEnabled = true
            }
        };
        var confirm = new Button { Dock = DockStyle.Top, Height = 46, Enabled = false,
            Text = "请登录学校账号。返回 Learning Mall 后，点击这里让 lmc 验证登录" };
        window.Controls.Add(browser);
        window.Controls.Add(confirm);
        int result = 1;
        window.Shown += async delegate {
            try {
                await browser.EnsureCoreWebView2Async();
                browser.CoreWebView2.Settings.IsPasswordAutosaveEnabled = false;
                browser.CoreWebView2.Settings.IsGeneralAutofillEnabled = false;
                browser.CoreWebView2.SourceChanged += delegate {
                    var url = new Uri(browser.CoreWebView2.Source);
                    window.Text = "lmc | " + url.Host;
                    confirm.Enabled = url.GetLeftPart(UriPartial.Authority) == Core &&
                        !url.AbsolutePath.StartsWith("/login/") && !url.AbsolutePath.StartsWith("/auth/");
                };
                browser.CoreWebView2.Navigate(Core + "/login/index.php");
            } catch (WebView2RuntimeNotFoundException) {
                result = 4;
                window.Close();
            } catch (Exception) {
                result = 2;
                window.Close();
            }
        };
        confirm.Click += async delegate {
            confirm.Enabled = false;
            try {
                var jar = await browser.CoreWebView2.CookieManager.GetCookiesAsync(Core + "/my/");
                var cookies = jar.Where(c => c.Domain.TrimStart('.') == "core.xjtlu.edu.cn")
                    .Select(c => new { name = c.Name, value = c.Value }).ToArray();
                Console.Write(new JavaScriptSerializer().Serialize(cookies));
                result = 0;
            } catch (Exception) {
                result = 3;
            }
            window.Close();
        };
        Application.Run(window);
        return result;
    }
}
