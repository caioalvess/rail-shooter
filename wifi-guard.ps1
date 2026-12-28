param([int]$Parent, [string]$Log)
Add-Type -TypeDefinition @'
using System; using System.IO; using System.Runtime.InteropServices;
public static class WifiGuard {
  delegate void Callback(IntPtr data, IntPtr ctx);
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint n, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanSetInterface(IntPtr h, ref Guid g, int op, int size, ref int data, IntPtr r);
  [DllImport("wlanapi.dll")] static extern int WlanRegisterNotification(IntPtr h, int src, bool dup, Callback cb, IntPtr c, IntPtr r, out int prev);
  static Callback keep; static string log;
  static void Write(string s) { try { File.AppendAllText(log, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + " " + s + "\n"); } catch { } }
  static void On(IntPtr d, IntPtr c) { int code = Marshal.ReadInt32(d, 4); if (code == 7) Write("scan done"); else if (code == 26) Write("networks refreshed"); }
  public static void Start(string path) {
    log = path; uint n; IntPtr h, l; int prev;
    if (WlanOpenHandle(2, IntPtr.Zero, out n, out h) != 0) { Write("no wifi service"); return; }
    keep = On; WlanRegisterNotification(h, 8, false, keep, IntPtr.Zero, IntPtr.Zero, out prev);
    if (WlanEnumInterfaces(h, IntPtr.Zero, out l) != 0) return;
    for (int i = 0; i < Marshal.ReadInt32(l); i++) {
      IntPtr p = new IntPtr(l.ToInt64() + 8 + 532 * i);
      if (Marshal.ReadInt32(p, 528) != 1) continue;
      Guid g = (Guid)Marshal.PtrToStructure(p, typeof(Guid)); int on = 1, off = 0;
      Write("streaming " + WlanSetInterface(h, ref g, 3, 4, ref on, IntPtr.Zero) + " background scan off " + WlanSetInterface(h, ref g, 2, 4, ref off, IntPtr.Zero));
    }
  }
}
'@
[WifiGuard]::Start($Log)
while (Get-Process -Id $Parent -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 1 }
