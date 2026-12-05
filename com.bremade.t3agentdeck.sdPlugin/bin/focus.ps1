# Brings the T3 Code window to the front. Started once by plugin.js, then focuses once per line on stdin,
# because compiling the Windows calls takes too long to do on every key press. The line "new" also starts a new chat.
Add-Type -Namespace T3AgentDeck -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
'@

function Show-T3 {
  # the window can be missing for a moment while T3 starts or returns from the tray
  for ($try = 0; $try -lt 20; $try++) {
    $t3 = Get-Process -Name 'T3 Code*' -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
    if ($t3) { break }
    Start-Sleep -Milliseconds 150
  }
  if (-not $t3) { return 'focus failed: no T3 Code window' }
  $h = $t3.MainWindowHandle
  # no Alt tap when T3 is already in front: it would go to T3 and could open its menu
  if ([T3AgentDeck.Win]::GetForegroundWindow() -eq $h) { return 'focus ok' }
  # only restore a minimised window: restoring a maximised one would shrink it
  if ([T3AgentDeck.Win]::IsIconic($h)) { [void][T3AgentDeck.Win]::ShowWindow($h, 9) }
  # Windows keeps background processes from taking the foreground unless they just produced input; an Alt tap counts
  [T3AgentDeck.Win]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [T3AgentDeck.Win]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][T3AgentDeck.Win]::SetForegroundWindow($h)
  if ([T3AgentDeck.Win]::GetForegroundWindow() -ne $h) {
    # minimising and restoring is always allowed to come to the front
    [void][T3AgentDeck.Win]::ShowWindow($h, 6)
    [void][T3AgentDeck.Win]::ShowWindow($h, 9)
  }
  Start-Sleep -Milliseconds 50
  if ([T3AgentDeck.Win]::GetForegroundWindow() -eq $h) { return 'focus ok' }
  return 'focus failed: Windows kept another window in front'
}

# Ctrl+Shift+O is T3's default shortcut for a new chat
function Send-NewChat {
  foreach ($vk in 0x11, 0x10, 0x4F) { [T3AgentDeck.Win]::keybd_event($vk, 0, 0, [UIntPtr]::Zero) }
  foreach ($vk in 0x4F, 0x10, 0x11) { [T3AgentDeck.Win]::keybd_event($vk, 0, 2, [UIntPtr]::Zero) }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $result = Show-T3
  # keys go to whatever is in front, so only send them once that is certainly T3
  if ($line -eq 'new' -and $result -eq 'focus ok') {
    Start-Sleep -Milliseconds 100
    Send-NewChat
    $result = 'new chat: shortcut sent'
  }
  [Console]::Out.WriteLine($result)
}
