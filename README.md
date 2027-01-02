# FAITH Debug Menu

An unofficial, fan-made debug menu for **FAITH: The Unholy Trinity**. It is not made, endorsed or supported by the game's developer or publisher.

You need your own legitimate copy of the game. This repository contains only the mod's source code and build scripts, with no game files.

## Features

- **God Mode:** turns on a debug invincibility setting that is already in the game's code.
- **Game Info:** shows the current room, player object, position and game speed.

God Mode is off each time the game starts. The mod has no code that writes saves or achievements.

> **Warning:** the mod does not isolate your saves or Steam achievements. The game keeps writing both as usual, including while God Mode is on. Back up your saves before you install it.

## Controls

| Keyboard | Controller | Action |
| --- | --- | --- |
| F1 | L3 + R3 (click both sticks) | Open or close the menu |
| W / S or Up / Down | D-pad or left stick up / down | Move the cross |
| D, Right, Enter or Space | A, or D-pad or left stick right | Select |
| A, Left, Escape or Backspace | B, or D-pad or left stick left | Go back, or close the main menu |

The menu hides the keyboard and controller from the game while it is open, but the game is not paused. After you close it, the game ignores the controller until you let go of its buttons.

Button names are for Xbox (XInput) controllers. Others use the same buttons as the game's own select and back, but have not been tested. If several controllers are connected, the menu uses the same one as the game.

## Requirements

- Windows and the Steam version of FAITH v1.7. The installer refuses any other `data.win`.
- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0)
- [UndertaleModTool 0.9.2.0](https://github.com/UnderminersTeam/UndertaleModTool/releases/tag/0.9.2.0), the `Windows-SingleFile` download, extracted to any folder

## Installation

1. Back up your saves, which are in `%LOCALAPPDATA%\FAITH`.
2. Download this repository, extract it and open PowerShell in its folder.
3. Close the game and run this, with your own two paths:

```powershell
powershell -ExecutionPolicy Bypass -File tools\mod\Install.ps1 -GameFolder "C:\Program Files (x86)\Steam\steamapps\common\FAITH" -ModTool "C:\Tools\UndertaleModTool\UndertaleModTool.exe"
```

To find the game folder in Steam, right-click FAITH and choose **Manage > Browse local files**.

The script builds the mod from your own `data.win` and keeps the original beside it. No other game file is changed.

## Uninstallation

```powershell
powershell -ExecutionPolicy Bypass -File tools\mod\Install.ps1 -GameFolder "C:\Program Files (x86)\Steam\steamapps\common\FAITH" -Uninstall
```

This puts the original `data.win` back. If the script reports a problem, use **Properties > Installed Files > Verify integrity of game files** in Steam, then run it again to delete its leftover files.

## Known limitations

- God Mode only works where the game checks its invincibility setting, so some deaths may still happen. Scenes that need the player to be caught may not continue until it is turned off.
- The menu cannot be opened while the game is paused or a note is open.
- Some skippable scenes may still react to Enter, or to the controller's back button, in the moment the menu opens or closes.
- A game update can remove the mod or make it incompatible.

## Licence and credits

The code in this repository is licensed under the [GNU General Public License v3.0](LICENSE). That does not cover FAITH itself, which belongs to its owners. Do not share a modified `data.win`, because it contains the game's own code and assets.

The installer uses these projects from your copy of UndertaleModTool. None of them are included here.

- [UndertaleModTool](https://github.com/UnderminersTeam/UndertaleModTool) and its UndertaleModLib library (GPL-3.0)
- [Underanalyzer](https://github.com/UnderminersTeam/Underanalyzer) (MPL-2.0)
- [Magick.NET](https://github.com/dlemstra/Magick.NET) (Apache-2.0), which includes [ImageMagick](https://imagemagick.org/license/)
- [SharpZipLib](https://github.com/icsharpcode/SharpZipLib) (MIT)
