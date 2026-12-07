# توليد أيقونات التطبيق وشاشة البداية من شعار مدرسة فافين (web/public/brand)
# الاستخدام: powershell -File mobile/scripts/generate-assets.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$root = Split-Path -Parent $PSScriptRoot
$brand = Join-Path (Split-Path -Parent $root) 'web\public\brand'
$res = Join-Path $root 'android\app\src\main\res'
$symbol = [Drawing.Image]::FromFile((Join-Path $brand 'symbol.png'))
$vertical = [Drawing.Image]::FromFile((Join-Path $brand 'logo-vertical.png'))
$green = [Drawing.Color]::FromArgb(255, 4, 132, 66)

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object Drawing.Bitmap $w, $h, ([Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'; $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  return @($bmp, $g)
}
function Draw-Centered($g, $img, [int]$cw, [int]$ch, [double]$scale) {
  $r = [Math]::Min($cw * $scale / $img.Width, $ch * $scale / $img.Height)
  $w = [int]($img.Width * $r); $h = [int]($img.Height * $r)
  $g.DrawImage($img, [int](($cw - $w) / 2), [int](($ch - $h) / 2), $w, $h)
}
function Save($bmp, $g, $path) {
  New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
  $bmp.Save($path, [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()
}

# سطران بالأبيض، من اليمين لليسار، متمركزان أفقياً بدءاً من top
$creditLine1 = -join ([char[]](0x062A,0x0645,0x062A,0x0020,0x0628,0x0631,0x0645,0x062C,0x0629,0x0020,0x0648,0x062A,0x0637,0x0648,0x064A,0x0631,0x0020,0x0627,0x0644,0x062A,0x0637,0x0628,0x064A,0x0642))
$creditLine2 = -join ([char[]](0x0645,0x0646,0x0020,0x0642,0x0628,0x0644,0x0020,0x0632,0x064A,0x0627,0x062F,0x0020,0x0637,0x062D,0x0627,0x0646))
function Draw-Credit($g, [int]$w, [int]$top, [double]$size) {
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $fmt = New-Object Drawing.StringFormat; $fmt.Alignment = 'Center'; $fmt.FormatFlags = 'DirectionRightToLeft'
  $f1 = New-Object Drawing.Font 'Segoe UI', ([float]$size), ([Drawing.FontStyle]::Regular), ([Drawing.GraphicsUnit]::Pixel)
  $f2 = New-Object Drawing.Font 'Segoe UI', ([float]($size * 1.12)), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
  $gold = New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(255, 253, 230, 138))
  $g.DrawString($creditLine1, $f1, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF 0, $top, $w, ($size * 1.8)), $fmt)
  $g.DrawString($creditLine2, $f2, $gold, (New-Object Drawing.RectangleF 0, ($top + $size * 1.6), $w, ($size * 2)), $fmt)
  $f1.Dispose(); $f2.Dispose(); $gold.Dispose()
}

$dens = @{ mdpi = 1.0; hdpi = 1.5; xhdpi = 2.0; xxhdpi = 3.0; xxxhdpi = 4.0 }
# أيقونات التشغيل أصبحت تُولَّد من brand-assets (npm run build هناك). لتوليدها القديم: -LegacyIcons
if ($args -contains '-LegacyIcons') { foreach ($d in $dens.Keys) {
  $f = $dens[$d]
  # أيقونة تقليدية (مربع بزوايا دائرية) ودائرية
  $s = [int](48 * $f)
  $c = New-Canvas $s $s; $bmp = $c[0]; $g = $c[1]
  $path = New-Object Drawing.Drawing2D.GraphicsPath; $rad = [int]($s * 0.22)
  $path.AddArc(0, 0, $rad, $rad, 180, 90); $path.AddArc($s - $rad - 1, 0, $rad, $rad, 270, 90)
  $path.AddArc($s - $rad - 1, $s - $rad - 1, $rad, $rad, 0, 90); $path.AddArc(0, $s - $rad - 1, $rad, $rad, 90, 90); $path.CloseFigure()
  $g.FillPath([Drawing.Brushes]::White, $path)
  Draw-Centered $g $symbol $s $s 0.86
  Save $bmp $g (Join-Path $res "mipmap-$d\ic_launcher.png")
  $c = New-Canvas $s $s; $bmp = $c[0]; $g = $c[1]
  $g.FillEllipse([Drawing.Brushes]::White, 0, 0, $s - 1, $s - 1)
  Draw-Centered $g $symbol $s $s 0.80
  Save $bmp $g (Join-Path $res "mipmap-$d\ic_launcher_round.png")
  # الطبقة الأمامية للأيقونة التكيفية (108dp، الشعار داخل المنطقة الآمنة)
  $fs = [int](108 * $f)
  $c = New-Canvas $fs $fs; $bmp = $c[0]; $g = $c[1]
  Draw-Centered $g $symbol $fs $fs 0.62
  Save $bmp $g (Join-Path $res "mipmap-$d\ic_launcher_foreground.png")
} }

# شاشة البداية: خلفية بلون الهوية وبطاقة بيضاء تحمل الشعار
$splash = @{ 'drawable' = @(480, 800); 'drawable-port-mdpi' = @(320, 480); 'drawable-port-hdpi' = @(480, 800); 'drawable-port-xhdpi' = @(720, 1280); 'drawable-port-xxhdpi' = @(960, 1600); 'drawable-port-xxxhdpi' = @(1280, 1920);
  'drawable-land-mdpi' = @(480, 320); 'drawable-land-hdpi' = @(800, 480); 'drawable-land-xhdpi' = @(1280, 720); 'drawable-land-xxhdpi' = @(1600, 960); 'drawable-land-xxxhdpi' = @(1920, 1280) }
foreach ($k in $splash.Keys) {
  $w = $splash[$k][0]; $h = $splash[$k][1]
  $c = New-Canvas $w $h; $bmp = $c[0]; $g = $c[1]
  $g.Clear($green)
  $card = [int]([Math]::Min($w, $h) * 0.46)
  $x = [int](($w - $card) / 2); $y = [int](($h - $card) / 2)
  $path = New-Object Drawing.Drawing2D.GraphicsPath; $rad = [int]($card * 0.18)
  $path.AddArc($x, $y, $rad, $rad, 180, 90); $path.AddArc($x + $card - $rad, $y, $rad, $rad, 270, 90)
  $path.AddArc($x + $card - $rad, $y + $card - $rad, $rad, $rad, 0, 90); $path.AddArc($x, $y + $card - $rad, $rad, $rad, 90, 90); $path.CloseFigure()
  $g.FillPath([Drawing.Brushes]::White, $path)
  $r = [Math]::Min($card * 0.86 / $vertical.Width, $card * 0.86 / $vertical.Height)
  $lw = [int]($vertical.Width * $r); $lh = [int]($vertical.Height * $r)
  $g.DrawImage($vertical, [int](($w - $lw) / 2), [int](($h - $lh) / 2), $lw, $lh)
  # اسم المطوّر تحت الشعار
  Draw-Credit $g $w ($y + $card + [int]([Math]::Min($w, $h) * 0.05)) ([Math]::Min($w, $h) * 0.034)
  Save $bmp $g (Join-Path $res "$k\splash.png")
}

# صورة "العلامة" في شاشة البداية لأندرويد 12+ (تظهر أسفل الشاشة، 200x80dp)
foreach ($d in $dens.Keys) {
  $f = $dens[$d]
  $bw = [int](200 * $f); $bh = [int](80 * $f)
  $c = New-Canvas $bw $bh; $bmp = $c[0]; $g = $c[1]
  Draw-Credit $g $bw ([int]($bh * 0.18)) (11 * $f)
  Save $bmp $g (Join-Path $res "drawable-$d\splash_branding.png")
}
$symbol.Dispose(); $vertical.Dispose()
Write-Output 'Icons and splash generated'
