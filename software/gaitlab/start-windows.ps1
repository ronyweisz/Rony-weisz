# Small local web server for GaitLab. Needs nothing installed. Only this computer can reach it.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8080
$url = "http://127.0.0.1:$port/"

function Open-GaitLab {
  if ($env:GAITLAB_NO_BROWSER) { return }
  foreach ($app in 'chrome.exe', 'msedge.exe') {
    try { Start-Process $app $url; return } catch { }
  }
  Start-Process $url
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
public class GaitServer {
  readonly string root;
  readonly TcpListener listener;
  static readonly Dictionary<string, string> types = new Dictionary<string, string> {
    {".html","text/html;charset=utf-8"},{".js","text/javascript;charset=utf-8"},{".css","text/css;charset=utf-8"},{".png","image/png"},
    {".webmanifest","application/manifest+json"},{".wasm","application/wasm"},{".task","application/octet-stream"},{".mp4","video/mp4"},{".bin","application/octet-stream"},{".md","text/markdown;charset=utf-8"},{".webp","image/webp"},{".txt","text/plain;charset=utf-8"}};
  public GaitServer(string folder, int port) {
    root = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
    listener = new TcpListener(IPAddress.Loopback, port);
    listener.ExclusiveAddressUse = true;
    listener.Start();
    Thread t = new Thread(Loop);
    t.IsBackground = true;
    t.Start();
  }
  void Loop() {
    while (true) {
      TcpClient c = listener.AcceptTcpClient();
      Thread t = new Thread(delegate() { Serve(c); });
      t.IsBackground = true;
      t.Start();
    }
  }
  void Serve(TcpClient c) {
    try {
      using (c) {
        c.ReceiveTimeout = 30000;
        NetworkStream s = c.GetStream();
        StreamReader r = new StreamReader(s, Encoding.ASCII);
        string first = r.ReadLine(), line;
        if (first == null) return;
        while ((line = r.ReadLine()) != null && line.Length > 0) { }
        string[] parts = first.Split(' ');
        string file = parts.Length > 1 ? Find(parts[1]) : null;
        if (file == null || (parts[0] != "GET" && parts[0] != "HEAD")) {
          Head(s, "404 Not Found", "text/plain", 0);
        } else using (FileStream f = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) {
          Head(s, "200 OK", types[Path.GetExtension(file).ToLowerInvariant()], f.Length);
          if (parts[0] == "GET") f.CopyTo(s);
        }
        s.Flush();
        c.Client.Shutdown(SocketShutdown.Send);
      }
    } catch (Exception) { }
  }
  string Find(string target) {
    string name = Uri.UnescapeDataString(target.Split('?')[0]).TrimStart('/');
    if (name == "" || name.EndsWith("/")) name += "index.html";
    string file = Path.GetFullPath(Path.Combine(root, name.Replace('/', Path.DirectorySeparatorChar)));
    if (!file.StartsWith(root, StringComparison.OrdinalIgnoreCase)) return null;
    return types.ContainsKey(Path.GetExtension(file).ToLowerInvariant()) && File.Exists(file) ? file : null;
  }
  static void Head(Stream s, string status, string type, long length) {
    byte[] b = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + "\r\nContent-Type: " + type + "\r\nContent-Length: " + length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n");
    s.Write(b, 0, b.Length);
  }
}
'@

try {
  $server = New-Object GaitServer($root, $port)
} catch {
  $running = $false
  try { $running = (New-Object Net.WebClient).DownloadString($url) -match 'GaitLab' } catch { }
  if ($running) { Write-Host 'GaitLab is already running. Opening it.'; Open-GaitLab; exit 0 }
  Write-Host "Port $port is used by another program. Close that program and try again."
  Write-Host $_.Exception.Message
  exit 1
}
Write-Host ''
Write-Host "  GaitLab is running: $url"
Write-Host '  Keep this window open while you work. Close it to stop.'
Write-Host ''
Open-GaitLab
while ($true) { Start-Sleep -Seconds 3600 }
