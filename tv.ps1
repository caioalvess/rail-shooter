param([switch]$Check, [int]$RestoreAfter, [uint32]$Topology)
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Tv {
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint f, out uint p, out uint m);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint f, ref uint p, byte[] pa, ref uint m, byte[] ma, IntPtr t);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint f, ref uint p, byte[] pa, ref uint m, byte[] ma, out uint t);
  [DllImport("user32.dll")] static extern int SetDisplayConfig(uint a, IntPtr b, uint c, IntPtr d, uint f);
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct Mode {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; public short Spec, Driver, Size, Extra; public int Fields, X, Y, Orient, Fixed;
    public short Color, Duplex, YRes, TT, Collate; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Form; public short LogPixels;
    public int Bits, W, H, Flags, Hz, a, b, c, d, e, f, g, h; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string dev, int n, ref Mode m);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettings(ref Mode m, int flags);
  public static bool External() {
    uint p, m; if (GetDisplayConfigBufferSizes(1, out p, out m) != 0) return false;
    var pa = new byte[p * 72]; var ma = new byte[m * 64];
    if (QueryDisplayConfig(1, ref p, pa, ref m, ma, IntPtr.Zero) != 0) return false;
    for (int i = 0; i < p; i++) { uint tech = BitConverter.ToUInt32(pa, i * 72 + 36); bool here = BitConverter.ToInt32(pa, i * 72 + 60) != 0;
      if (here && tech != 0x80000000 && tech != 11 && tech != 6 && tech != 13) return true; }
    return false; }
  public static uint Topology() {
    uint p, m, t; GetDisplayConfigBufferSizes(4, out p, out m); var pa = new byte[p * 72]; var ma = new byte[m * 64];
    return QueryDisplayConfig(4, ref p, pa, ref m, ma, out t) == 0 ? t : 1; }
  public static int Set(uint topology) { return SetDisplayConfig(0, IntPtr.Zero, 0, IntPtr.Zero, topology | 0x80); }
  static Mode Blank() { var m = new Mode(); m.Size = (short)Marshal.SizeOf(typeof(Mode)); return m; }
  public static string Current() { var m = Blank(); EnumDisplaySettings(null, -1, ref m); return m.W + "x" + m.H + " " + m.Hz + " Hz"; }
  public static string Fastest(bool apply) {
    var best = Blank(); long score = -1;
    for (int i = 0; ; i++) { var m = Blank(); if (!EnumDisplaySettings(null, i, ref m)) break;
      if (m.Bits != 32 || m.W < 1280 || (m.Flags & 2) != 0 || Math.Abs(m.W * 9 - m.H * 16) > 160) continue;
      long s = Math.Min(m.Hz, 144) * 100000L - Math.Abs(m.H - 1080); if (s > score) { score = s; best = m; } }
    if (score < 0) return "none";
    best.Fields = 0x40000 | 0x80000 | 0x100000 | 0x400000;
    return best.W + "x" + best.H + " " + best.Hz + " Hz result " + (apply ? ChangeDisplaySettings(ref best, 0) : -99); }
}
'@
if ($RestoreAfter) { while (Get-Process -Id $RestoreAfter -EA SilentlyContinue) { Start-Sleep -Milliseconds 500 }; [void][Tv]::Set($Topology); exit }
$found = [Tv]::External(); $before = [Tv]::Topology()
if ($Check) { "external=$found topology=$before now=$([Tv]::Current()) fastest=$([Tv]::Fastest($false))"; exit }
if (-not $found) { Write-Host "`n  TV nao encontrada. Ligue o cabo HDMI e a TV, e abra de novo.`n"; exit 1 }
$p = (Get-NetTCPConnection -LocalPort 8090 -State Listen -EA SilentlyContinue).OwningProcess; if ($p) { Stop-Process -Id $p -Force; Start-Sleep 1 }
Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -RestoreAfter $PID -Topology $before"
if ($before -ne 8) { "tela: $([Tv]::Set(8))"; Start-Sleep 3 }
"modo: $([Tv]::Fastest($true))"; Start-Sleep 1; "agora: $([Tv]::Current())"
Set-Location $PSScriptRoot; node server.mjs --tv
