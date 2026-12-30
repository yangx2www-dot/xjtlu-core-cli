# Run the published Install-Lmc.ps1. windows/package.cjs pins the ZIP hashes at build time.
[CmdletBinding()]
param(
    [string]$InstallRoot,
    [string]$SkillsRoot = (Join-Path $HOME '.agents\skills'),
    [string]$ArchivePath,
    [switch]$Upgrade
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$PSNativeCommandUseErrorActionPreference = $false
$tag = 'v0.2.0-beta.2'
$pins = @{
    # RELEASE_HASHES
}
if ($pins.Count -ne 3) { throw 'Use the installer from GitHub Releases, not the source template.' }
if (!$InstallRoot) {
    $local = [Environment]::GetFolderPath('LocalApplicationData')
    if (!$local) { throw 'Cannot locate local application data. Specify -InstallRoot.' }
    $InstallRoot = Join-Path $local 'XJTLU-LMC-Pilot'
}
$arch = switch ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()) {
    'X64'   { 'x64' }
    'X86'   { 'x86' }
    'Arm64' { 'arm64' }
    default { throw 'Unsupported Windows architecture.' }
}
$name = "lmc-windows-$arch.zip"
$expected = $pins[$name]
function Confirm-LmcDirectory([string]$Directory) {
    if ($Directory -notmatch '^[A-Za-z]:[\\/]') { throw 'Specify an absolute path on a local drive.' }
    try {
        $dir = [IO.Directory]::CreateDirectory($Directory)
        $probe = Join-Path $dir.FullName ([IO.Path]::GetRandomFileName())
        $stream = [IO.File]::Open($probe, 'CreateNew', 'Write', 'None')
        $stream.Dispose()
        [IO.File]::Delete($probe)
        return $dir.FullName
    } catch {
        throw "Cannot write to $Directory. Use a writable -InstallRoot or -SkillsRoot under your Windows account. Do not change ACLs."
    }
}

$base = Confirm-LmcDirectory $InstallRoot
$skills = Confirm-LmcDirectory $SkillsRoot
$skill = Join-Path $skills 'xjtlu-lmc-pilot'
$doc = Join-Path $skill 'SKILL.md'
$pointer = Join-Path $skill 'install-root.txt'
$target = Join-Path $base $tag
$previous = '1da8c2359ac14b3c206541817cd4b15ba3f43bbfac2c7856de54229f4ee4886b'
if (Test-Path -LiteralPath $skill) {
    if (!(Test-Path -LiteralPath $doc -PathType Leaf)) { throw 'The skill directory is occupied. No changes made.' }
    if (Test-Path -LiteralPath $pointer) {
        if ((Get-Content -LiteralPath $pointer -Raw -Encoding UTF8).Trim() -ne $base) {
            throw 'The installed skill points elsewhere. Reuse its original -InstallRoot.'
        }
    } elseif (!$Upgrade -or (Get-FileHash -LiteralPath $doc).Hash -ne $previous) {
        throw 'Existing skill protected. Use -Upgrade only for an unmodified beta.1 skill.'
    }
}
if ($ArchivePath) {
    $archive = (Get-Item -LiteralPath $ArchivePath).FullName
} else {
    $cache = Confirm-LmcDirectory (Join-Path $base 'downloads')
    $archive = Join-Path $cache "$tag-$name"
    $part = "$archive.part"
    $url = "https://github.com/yangx2www-dot/xjtlu-core-cli/releases/download/$tag/$name"
    if (!(Test-Path -LiteralPath $archive)) {
        $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
        if (!(Test-Path -LiteralPath $curl)) { throw 'curl.exe missing. Supply the release ZIP with -ArchivePath.' }
        for ($attempt=1; $attempt -le 5; $attempt++) {
            if (Test-Path -LiteralPath $part) {
                if ((Get-FileHash -LiteralPath $part).Hash -eq $expected) { break }
                Write-Verbose "Resuming from $((Get-Item -LiteralPath $part).Length) bytes."
            }
            & $curl -q -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 25 --max-time 1200 --speed-limit 1024 --speed-time 60 -C - -o $part $url
            $rc = $LASTEXITCODE
            if ($rc -eq 0 -and (Test-Path -LiteralPath $part) -and (Get-FileHash -LiteralPath $part).Hash -eq $expected) { break }
            if ($rc -in 0,33,36 -and (Test-Path -LiteralPath $part)) {
                # Keep rejected bytes separate; never extract them or replace user files.
                [IO.File]::Move($part, "$part.rejected-$([guid]::NewGuid().ToString('N'))")
            }
            if ($attempt -lt 5) { Start-Sleep -Seconds $attempt }
        }
        if (!(Test-Path -LiteralPath $part) -or (Get-FileHash -LiteralPath $part).Hash -ne $expected) {
            throw 'Download incomplete or corrupt. Retry to resume or use -ArchivePath with the release ZIP.'
        }
        [IO.File]::Move($part, $archive)
    }
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) { throw 'ZIP checksum mismatch. Nothing extracted. Check architecture and version.' }

$staging = Join-Path $base ('.install-' + [guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $archive -DestinationPath $staging
$source = Join-Path $staging 'codex\SKILL.md'
$upgradeOld = (Test-Path -LiteralPath $doc) -and ((Get-FileHash -LiteralPath $doc).Hash -ne (Get-FileHash -LiteralPath $source).Hash)
if ($upgradeOld -and (!$Upgrade -or (Get-FileHash -LiteralPath $doc).Hash -ne $previous)) {
    throw 'Existing skill was customized. Not overwriting.'
}
$doctor = & (Join-Path $staging 'lmc.cmd') doctor --json | Out-String | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or !$doctor.webview) {
    throw "Offline check failed: $($doctor.message)"
}
if (Test-Path -LiteralPath $target) {
    # A previous interrupted install may have completed extraction. Reuse only a byte-identical tree.
    $files = @(Get-ChildItem -LiteralPath $staging -Force -Recurse -File)
    if (@(Get-ChildItem -LiteralPath $target -Force -Recurse -File).Count -ne $files.Count) { throw 'Install directory not clean. Not overwriting.' }
    foreach ($file in $files) {
        $old = Join-Path $target $file.FullName.Substring($staging.Length + 1)
        if (!(Test-Path -LiteralPath $old -PathType Leaf) -or (Get-FileHash -LiteralPath $old).Hash -ne (Get-FileHash -LiteralPath $file.FullName).Hash) {
            throw 'Existing installation differs. Not overwriting.'
        }
    }
    if ((Resolve-Path -LiteralPath $staging).Path -ne $staging -or (Split-Path $staging) -ne $base) { throw 'Unexpected staging path.' }
    Remove-Item -LiteralPath $staging -Recurse -Force
} else {
    [IO.Directory]::Move($staging, $target)
}
$null = Confirm-LmcDirectory $skill
if ($upgradeOld) {
    [IO.File]::Copy($doc, (Join-Path $skill 'SKILL.beta1.bak'))
}
if (!$upgradeOld -and !(Test-Path -LiteralPath $doc)) {
    [IO.File]::Copy((Join-Path $target 'codex\SKILL.md'), $doc)
} elseif ($upgradeOld) {
    [IO.File]::Copy((Join-Path $target 'codex\SKILL.md'), $doc, $true)
}
if (!(Test-Path -LiteralPath $pointer)) { [IO.File]::WriteAllText($pointer, $base, [Text.Encoding]::UTF8) }
[pscustomobject]@{ version=$tag; arch=$arch; webview=$doctor.webview; launcher=(Join-Path $target 'lmc.cmd'); skill=$doc } | ConvertTo-Json
