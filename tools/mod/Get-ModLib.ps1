<#
Extracts the libraries needed to build the mod from UndertaleModTool.
Tested with the Windows SingleFile download of version 0.9.2.0.
#>
param(
    [Parameter(Mandatory)][string]$ModTool,
    [Parameter(Mandatory)][string]$Destination
)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System; using System.IO;
public static class SingleFileProgram {
    // Extract just the libraries we need from the .NET bundle.
    public static int Extract(string path, string folder, string[] wanted) {
        byte[] b = File.ReadAllBytes(path);
        // .NET stores the bundle header offset just before this fixed marker.
        byte[] marker = { 0x8b,0x12,0x02,0xb9,0x6a,0x61,0x20,0x38,0x72,0x7b,0x93,0x02,0x14,0xd7,0xa0,0x32,
                          0x13,0xf5,0xb9,0xe6,0xef,0xae,0x33,0x18,0xee,0x3b,0x2d,0xce,0x24,0xb3,0x6a,0xae };
        int at = -1;
        for (int i = 8; i < b.Length - 32 && at < 0; i++) {
            int k = 0;
            while (k < 32 && b[i + k] == marker[k]) k++;
            if (k == 32) at = i;
        }
        if (at < 0) throw new InvalidDataException("Not a .NET single-file program");
        int found = 0;
        using (var r = new BinaryReader(new MemoryStream(b))) {
            r.BaseStream.Position = BitConverter.ToInt64(b, at - 8);   // Zero means there is no embedded bundle
            if (r.BaseStream.Position == 0) throw new InvalidDataException("Not a .NET single-file program");
            uint major = r.ReadUInt32(); r.ReadUInt32(); int files = r.ReadInt32(); r.ReadString();
            if (major != 6) throw new InvalidDataException("Unsupported bundle version " + major);
            r.BaseStream.Position += 40;
            for (int i = 0; i < files; i++) {
                long start = r.ReadInt64(), size = r.ReadInt64(), packed = r.ReadInt64(); r.ReadByte();
                string name = r.ReadString();
                if (Array.IndexOf(wanted, name) < 0) continue;
                if (packed != 0) throw new InvalidDataException("Compressed bundles are not supported");
                byte[] data = new byte[size]; Array.Copy(b, start, data, 0, size);
                File.WriteAllBytes(Path.Combine(folder, name), data); found++;
            }
        }
        return found;
    }
}
'@

$wanted = 'UndertaleModLib.dll', 'Underanalyzer.dll', 'Magick.NET-Q8-AnyCPU.dll', 'Magick.NET.Core.dll', 'Magick.Native-Q8-x64.dll', 'ICSharpCode.SharpZipLib.dll'
New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$help = 'Use UndertaleModTool.exe from the Windows-SingleFile download of version 0.9.2.0.'
try { $found = [SingleFileProgram]::Extract($ModTool, $Destination, $wanted) } catch { throw "The libraries could not be read from $ModTool. $help" }
if ($found -ne $wanted.Count) { throw "$ModTool does not contain every expected library. $help" }
