param([switch]$RequireWindows)
$ErrorActionPreference='Stop'
if ($RequireWindows -and $env:OS -ne 'Windows_NT') { throw 'Actual Windows host required' }
. (Join-Path $PSScriptRoot 'gateway-setup-v1/windows.ps1') -LibraryOnly
function Assert-Native($Condition,$Message) { if (!$Condition) { throw $Message } }
$temporaryParent=[IO.Path]::GetTempPath()
if ($env:OS -ne 'Windows_NT') { $temporaryParent='/private/tmp' }
$root=Join-Path $temporaryParent ('kividas-native-fixture-'+[guid]::NewGuid())
$creds=@{key=('sk-kiv-desktop-'+('A'*43));id='00000000-0000-4000-8000-000000000001'}
$flag='_CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL'
$originalEnv=Read-KiviStartupEnv $flag
try {
 $tokens=$null;$errors=$null
 [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'gateway-setup-v1/windows.ps1'),[ref]$tokens,[ref]$errors)
 Assert-Native ($errors.Count -eq 0) 'PowerShell parse failure'
 $importPath=Join-Path $root 'material.txt'
 $keyField=[pscustomobject]@{Text=''}
 $deviceField=[pscustomobject]@{Text=''}
 $nextKey='sk-kiv-desktop-'+('B'*39)+'NEXT'
 $nextId=[guid]::NewGuid().ToString()
 foreach ($pair in @($creds,@{key=$nextKey;id=$nextId})) {
  Write-KiviFile $importPath ("Gateway API key: "+$pair.key+[Environment]::NewLine+"Installation ID: "+$pair.id)
  $suffix=Import-KiviCredentialFields $importPath $keyField $deviceField
  Assert-Native ($keyField.Text -ceq $pair.key -and $deviceField.Text -ceq $pair.id) 'Selected TXT did not replace both fields'
  Assert-Native ($suffix -ceq $pair.key.Substring($pair.key.Length-4)) 'Displayed suffix differs from selected key'
 }
 Write-KiviFile $importPath 'Gateway API key: incomplete'
 foreach ($invalidPath in @($importPath,(Join-Path $root 'missing.txt'))) {
  $keyField.Text=$nextKey; $deviceField.Text=$nextId
  $rejected=$false
  try { [void](Import-KiviCredentialFields $invalidPath $keyField $deviceField) } catch { $rejected=$true }
  Assert-Native ($rejected -and !$keyField.Text -and !$deviceField.Text) 'Failed import retained previous credentials'
 }
 foreach ($target in @('desktop','cli','both')) {
  $case=Join-Path $root $target
  $paths=@{desktop=(Join-Path $case 'desktop');cli=(Join-Path $case 'cli/settings.json');mcp=(Join-Path $case '.claude.json')}
  $paths.desktopMode=Join-Path $case 'mode.json'
  $paths.desktopStartup=($env:OS -eq 'Windows_NT')
  $originalMode='{"deploymentMode":"1p","keep":true}'
  Write-KiviFile $paths.desktopMode $originalMode
  $original='{"env":{"KEEP":"synthetic","CLAUDE_CODE_PROMPT_CACHE_TTL":"5m","CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL":"5m","CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL":"5m","FORCE_PROMPT_CACHING_5M":"1","ANTHROPIC_AUTH_TOKEN":"another-provider"},"promptCacheTtl":"5m","subagentPromptCacheTtl":"5m","permissions":{"allow":["Read"]}}'
  Write-KiviFile $paths.cli $original
  $plan=New-KiviPlan $paths $target $creds
  $backup=Join-Path $case 'backup.json'
  [void](Save-KiviPlan $plan $backup)
  $shared=Read-KiviJson (Read-KiviFile $paths.cli) 'test'
  Assert-Native ($shared.promptCacheTtl -ceq '1h') 'Cache TTL not applied'
  Assert-Native ($shared.env.CLAUDE_CODE_PROMPT_CACHE_TTL -ceq '1h') 'Main env override absent'
  Assert-Native ($shared.env.FORCE_PROMPT_CACHING_5M -ceq '0') 'Force 5m not cleared'
  Assert-Native ($shared.env.CLAUDE_CODE_MESSAGES_PROMPT_CACHE_TTL -ceq '') 'Message override not cleared'
  Assert-Native ($shared.subagentPromptCacheTtl -ceq '5m') 'Existing subagent TTL changed'
  Assert-Native ($shared.env.CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL -ceq '5m') 'Existing subagent env changed'
  Assert-Native ($shared.env.KEEP -ceq 'synthetic') 'Unrelated variable changed'
  Assert-Native ($shared.skipWebFetchPreflight -eq $true) 'WebFetch preflight remains enabled'
  Assert-Native ($shared.env.OTEL_RESOURCE_INCLUDE_HOST -ceq '0' -and $shared.env.OTEL_SDK_DISABLED -ceq 'true') 'Host telemetry was not disabled'
  Assert-Native ($shared.env.CLAUDE_CODE_MODEL_CATALOG -ceq 'off' -and $shared.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC -ceq '1') 'CLI direct background traffic remains enabled'
  if ($target -eq 'desktop') { Assert-Native ($shared.env.ANTHROPIC_AUTH_TOKEN -ceq 'another-provider') 'CLI credential changed' }
  else { Assert-Native ($shared.env._CLAUDE_CODE_ASSUME_FIRST_PARTY_BASE_URL -ceq '1') 'CLI flag absent' }
  if ($target -ne 'cli') {
   Assert-Native ((Read-KiviJson (Read-KiviFile $paths.desktopMode) 'mode').deploymentMode -ceq '3p') 'Desktop mode was not selected'
   if ($paths.desktopStartup) { Assert-Native ((Read-KiviStartupEnv $flag) -ceq '1') 'Desktop launch flag absent' }
   $meta=Read-KiviJson (Read-KiviFile (Join-Path $paths.desktop '_meta.json')) 'meta'
   $profile=Read-KiviJson (Read-KiviFile (Join-Path $paths.desktop ($meta.appliedId+'.json'))) 'profile'
   Assert-Native ($profile.toolSearchEnabled -eq $true) 'Native host ToolSearch setting absent'
   Assert-Native ($profile.inferenceCustomHeaders['X-Kividas-Config-Version'] -ceq 'v1.3') 'Desktop revision not upgraded'
   foreach ($field in @('disableEssentialTelemetry','disableNonessentialTelemetry','disableNonessentialServices','disableAutoUpdates','skipWebFetchPreflight')) {
    Assert-Native ($profile[$field] -eq $true) ('Privacy switch missing: '+$field)
   }
   foreach ($field in @('modelCatalogEnabled','builtinBrowserEnabled','otlpTracesEnabled')) {
    Assert-Native ($profile[$field] -eq $false) ('Optional direct connection remains enabled: '+$field)
   }
   Assert-Native (!$profile.Contains('claudeInChromeEnabled')) 'Unsupported hosted-only local key remains'
   Assert-Native ($profile.otlpEndpoint -ceq '' -and $profile.modelDiscoveryEnabled -eq $true) 'OTLP or gateway model discovery changed incorrectly'
  }
  $repeat=New-KiviPlan $paths $target $creds
  Assert-Native ($repeat.Count -eq 0) 'Configuration is not idempotent'
  [void](Restore-KiviBackup $backup $paths)
  Assert-Native ((Read-KiviFile $paths.cli) -ceq $original) 'Original settings not restored'
  Assert-Native ((Read-KiviFile $paths.desktopMode) -ceq $originalMode) 'Original mode not restored'
  Assert-Native ((Read-KiviStartupEnv $flag) -ceq $originalEnv) 'Original user environment not restored'
 }
 foreach ($target in @('desktop','cli','both')) {
  $case=Join-Path $root ('fresh-'+$target)
  $paths=@{desktop=(Join-Path $case 'desktop');cli=(Join-Path $case 'cli/settings.json');mcp=(Join-Path $case '.claude.json')}
  [void](Save-KiviPlan (New-KiviPlan $paths $target $creds) (Join-Path $case 'backup.json'))
  $shared=Read-KiviJson (Read-KiviFile $paths.cli) 'test'
  Assert-Native (!$shared.Contains('subagentPromptCacheTtl')) 'Subagent setting unexpectedly added'
  Assert-Native (!$shared.env.Contains('CLAUDE_CODE_SUBAGENT_PROMPT_CACHE_TTL')) 'Subagent env unexpectedly added'
  Assert-Native ($shared.env.CLAUDE_CODE_PROMPT_CACHE_TTL -ceq '1h') 'New CLI env missing main TTL'
 }
 # Existing v1 users rerun the same installer with the same Key and installation ID.
 $case=Join-Path $root 'upgrade-v1'
 $paths=@{desktop=(Join-Path $case 'desktop');cli=(Join-Path $case 'cli/settings.json');mcp=(Join-Path $case '.claude.json')}
 [void](Save-KiviPlan (New-KiviPlan $paths 'both' $creds) (Join-Path $case 'seed-backup.json'))
 $meta=Read-KiviJson (Read-KiviFile (Join-Path $paths.desktop '_meta.json')) 'meta'
 $profilePath=Join-Path $paths.desktop ($meta.appliedId+'.json')
 $profile=Read-KiviJson (Read-KiviFile $profilePath) 'profile'
 $profile.inferenceCustomHeaders['X-Kividas-Config-Version']='v1';$profile.disableAutoUpdates=$false;$profile.claudeInChromeEnabled=$false
 Write-KiviFile $profilePath (ConvertTo-KiviJson $profile)
 $settings=Read-KiviJson (Read-KiviFile $paths.cli) 'settings'
 $settings.env.ANTHROPIC_CUSTOM_HEADERS=$settings.env.ANTHROPIC_CUSTOM_HEADERS.Replace('v1.3','v1')
 $settings.env.HTTPS_PROXY='http://local-proxy';$settings.permissions=@{allow=@('Read')}
 Write-KiviFile $paths.cli (ConvertTo-KiviJson $settings)
 $mcp=Read-KiviJson (Read-KiviFile $paths.mcp) 'mcp'
 $mcp.userID='keep-existing-id';$mcp.mcpServers.custom=@{type='stdio';command='local-tool'}
 Write-KiviFile $paths.mcp (ConvertTo-KiviJson $mcp)
 $beforeProfile=Read-KiviFile $profilePath;$beforeCli=Read-KiviFile $paths.cli;$beforeMcp=Read-KiviFile $paths.mcp
 $backup=Join-Path $case 'upgrade-backup.json'
 [void](Save-KiviPlan (New-KiviPlan $paths 'both' $creds) $backup)
 $upgraded=Read-KiviJson (Read-KiviFile $profilePath) 'profile'
 Assert-Native ($upgraded.inferenceCustomHeaders['X-Kividas-Config-Version'] -ceq 'v1.3') 'Old desktop config not upgraded'
 Assert-Native ($upgraded.inferenceCustomHeaders['X-Kividas-Device-ID'] -ceq $creds.id -and $upgraded.inferenceGatewayApiKey -ceq $creds.key) 'Original credentials changed'
 $newMeta=Read-KiviJson (Read-KiviFile (Join-Path $paths.desktop '_meta.json')) 'meta'
 Assert-Native ($newMeta.entries.Count -eq 1 -and $newMeta.appliedId -ceq $meta.appliedId) 'Duplicate profile created'
 $newCli=Read-KiviJson (Read-KiviFile $paths.cli) 'settings'
 Assert-Native ($newCli.env.ANTHROPIC_CUSTOM_HEADERS.EndsWith('X-Kividas-Config-Version: v1.3') -and $newCli.env.HTTPS_PROXY -ceq 'http://local-proxy') 'CLI upgrade or proxy preservation failed'
 Assert-Native ($newCli.permissions.allow[0] -ceq 'Read') 'Permissions changed'
 $newMcp=Read-KiviJson (Read-KiviFile $paths.mcp) 'mcp'
 Assert-Native ($newMcp.userID -ceq 'keep-existing-id' -and $newMcp.mcpServers.custom.command -ceq 'local-tool') 'Identity or custom MCP changed'
 Assert-Native ((New-KiviPlan $paths 'both' $creds).Count -eq 0) 'Upgrade is not idempotent'
 [void](Restore-KiviBackup $backup $paths)
 Assert-Native ((Read-KiviFile $profilePath) -ceq $beforeProfile -and (Read-KiviFile $paths.cli) -ceq $beforeCli -and (Read-KiviFile $paths.mcp) -ceq $beforeMcp) 'Legacy config not restored exactly'
 # Exercise both new menu actions without reading any real client profile.
 $profile.inferenceCustomHeaders['X-Kividas-Config-Version']='v1.2'
 $profile.models=@{catalogEnabled=$true;discoveryEnabled=$true}
 $profile.otlp=@{endpoint='https://collector.invalid';tracesEnabled=$true}
 $profile.autoUpdate=@{disabled=$false}
 $profile.workspace=@{skipWebFetchPreflight=$false;keep=$true}
 $profile.builtinBrowser=@{enabled=$true}
 $profile.chatSurface=@{desktopHome='standard'}
 $profile.desktopHome='standard'
 $settings.env.ANTHROPIC_BASE_URL='https://other.invalid'
 Write-KiviFile $paths.cli (ConvertTo-KiviJson $settings)
 $foreign=Read-KiviFile $paths.cli
 $original=ConvertTo-KiviJson $profile
 Write-KiviFile $profilePath $original
 foreach ($codeOnly in @($false,$true)) {
  $plan=New-KiviPrivacyPlan $paths -CodeOnly:$codeOnly
  Assert-Native ($plan.changes.Count -eq 1) 'Expected only the active desktop profile to change'
  $privacyBackup=Join-Path $case ('privacy-'+$codeOnly+'.json')
  [void](Save-KiviPlan $plan.changes $privacyBackup)
  $checked=Read-KiviJson (Read-KiviFile $profilePath) 'profile'
  $expected=if ($codeOnly) {'off'} else {'standard'}
  Assert-Native ($checked.desktopHome -ceq $expected -and $checked.chatSurface.desktopHome -ceq $expected) 'Code-only must be opt-in'
  Assert-Native ($checked.autoUpdate.disabled -and !$checked.models.catalogEnabled -and $checked.models.discoveryEnabled) 'Nested model or update policy'
  Assert-Native ($checked.workspace.skipWebFetchPreflight -and $checked.workspace.keep -and !$checked.builtinBrowser.enabled) 'Nested browser or workspace policy'
  Assert-Native (!$checked.otlp.endpoint -and !$checked.otlp.tracesEnabled -and $checked.otlp.desktopLogLevel -ceq 'off') 'Nested OTLP still enabled'
  Assert-Native ($checked.inferenceCustomHeaders['X-Kividas-Config-Version'] -ceq 'v1.3') 'Upgrade did not set the new version'
  Assert-Native ($checked.inferenceGatewayApiKey -ceq $creds.key -and $checked.inferenceCustomHeaders['X-Kividas-Device-ID'] -ceq $creds.id) 'Credentials changed'
  Assert-Native ((New-KiviPrivacyPlan $paths -CodeOnly:$codeOnly).changes.Count -eq 0) 'Privacy retry changed the profile'
  Assert-Native ((Read-KiviFile $paths.cli) -ceq $foreign) 'Unrelated CLI changed'
  [void](Restore-KiviBackup $privacyBackup $paths)
  Assert-Native ((Read-KiviFile $profilePath) -ceq $original) 'Failed to restore original profile'
 }
 $settings.env.ANTHROPIC_BASE_URL='https://ai.kividas.com/api'
 $settings.env.ANTHROPIC_CUSTOM_HEADERS="X-Kividas-Device-ID: $($creds.id)`r`nx-kividas-config-version: v1.2`nX-Extra: keep`nX-Kividas-Config-Version: v1"
 $beforeCli=ConvertTo-KiviJson $settings
 Write-KiviFile $paths.cli $beforeCli
 $plan=New-KiviPrivacyPlan $paths
 $upgradeBackup=Join-Path $case 'both-v13.json'
 [void](Save-KiviPlan $plan.changes $upgradeBackup)
 $updated=Read-KiviJson (Read-KiviFile $paths.cli) 'CLI'
 Assert-Native ($updated.env.ANTHROPIC_CUSTOM_HEADERS -ceq "X-Kividas-Device-ID: $($creds.id)`nX-Extra: keep`nX-Kividas-Config-Version: v1.3") 'Unexpected CLI headers'
 Assert-Native ((New-KiviPrivacyPlan $paths).changes.Count -eq 0) 'V1.3 upgrade was not idempotent'
 [void](Restore-KiviBackup $upgradeBackup $paths)
 Assert-Native ((Read-KiviFile $paths.cli) -ceq $beforeCli) 'V1.2 restoration failed'
 $settings.env.ANTHROPIC_CUSTOM_HEADERS='X-Kividas-Config-Version: v1.2'
 Write-KiviFile $paths.cli (ConvertTo-KiviJson $settings)
 $rejected=$false
 try { [void](New-KiviPrivacyPlan $paths) } catch { $rejected=$true }
 Assert-Native $rejected 'Missing installation ID accepted'
 Write-KiviFile $paths.cli $foreign
 foreach ($invalid in @(@{workspace='broken'},@{isClaudeCodeForDesktopEnabled=$false},@{inferenceGatewayBaseUrl='https://other.invalid'})) {
  $bad=Read-KiviJson $original 'profile'
  foreach ($k in $invalid.Keys) { $bad[$k]=$invalid[$k] }
  Write-KiviFile $profilePath (ConvertTo-KiviJson $bad)
  $rejected=$false
  try { [void](New-KiviPrivacyPlan $paths -CodeOnly) } catch { $rejected=$true }
  Assert-Native $rejected 'Invalid or unrelated profile accepted'
 }
 foreach ($partial in @($false,$true)) {
  & {
   $case=Join-Path $root ('fault-'+$partial)
   $first=Join-Path $case 'settings.json'; $second=Join-Path $case '.claude.json'
   $backup=Join-Path $case 'backup.json'
   Write-KiviFile $first 'original-1'; Write-KiviFile $second 'original-2'
   # Exercise the real writer and rollback. Fail ACL application after the file has changed.
   function Protect-KiviFile($Path) {
    if ($Path -ceq $second -and [IO.File]::ReadAllText($Path) -ceq $creds.key) {
     throw [UnauthorizedAccessException]::new('sensitive-native-details '+$creds.key)
    }
    if ($partial -and $Path -ceq $first -and [IO.File]::ReadAllText($Path) -ceq 'original-1') {
     throw [IO.IOException]::new('sensitive-native-details '+$creds.key,-2147024864)
    }
   }
   $changes=@(@{path=$first;before='original-1';after='changed'},@{path=$second;before='original-2';after=$creds.key})
   $display=''
   try { [void](Save-KiviPlan $changes $backup) } catch { $display=Format-KiviProblem $_ }
   foreach ($detail in @('步骤：写入配置','设置目标文件访问权限',$second,'拒绝访问',$backup)) {
    Assert-Native ($display.Contains($detail)) 'Primary failure missing a diagnostic field'
   }
   Assert-Native (!$display.Contains($creds.key) -and !$display.Contains('sensitive-native-details')) 'Native exception content disclosed'
   $manifest=Read-KiviJson (Read-KiviFile $backup) 'test'
   if ($partial) {
    foreach ($detail in @('部分恢复未完成','步骤：自动恢复原配置',$first,'Windows 32')) {
     Assert-Native ($display.Contains($detail)) 'Rollback failure missing a diagnostic field'
    }
    Assert-Native ($manifest.status -eq 'partial') 'Partial recovery status missing'
   } else {
    Assert-Native ($manifest.status -eq 'rolled_back' -and $display.Contains('本次更改已恢复')) 'Successful rollback not reported'
   }
   Assert-Native ((Read-KiviFile $second) -ceq 'original-2') 'Failed write did not restore contents'
  }
 }
 $badPath=Join-Path $root ($creds.key+'.json')
 Write-KiviFile $badPath ('{"oops":'+$creds.key)
 Set-KiviStage '读取配置并生成写入计划'
 $display=''
 try { [void](Read-KiviJson (Read-KiviFile $badPath) 'CLI settings.json') } catch { $display=Format-KiviProblem $_ }
 Assert-Native ($display.Contains('不是有效 JSON') -and $display.Contains('[已隐藏].json') -and !$display.Contains($creds.key)) 'JSON error with a sensitive path was not sanitized'
 @{passed=18;actualWindows=($env:OS -eq 'Windows_NT');startupEnvironmentTested=($env:OS -eq 'Windows_NT');scope='TXT credential replacement and rejected import, PowerShell configuration, privacy upgrade, optional Code-only and desktop mode/environment write, idempotence, exact restore, failure diagnostics and credential redaction'} | ConvertTo-Json -Compress
} finally {
 if ($env:OS -eq 'Windows_NT' -and (Read-KiviStartupEnv $flag) -cne $originalEnv) { Write-KiviStartupEnv $flag $originalEnv }
 if (Test-Path -LiteralPath $root) { Remove-Item -LiteralPath $root -Recurse -Force }
}
