# Battery Buddies for Windows

<img src="docs/icon.png" width="96" alt="">

A small character that lives on your taskbar and shows your battery. There are 56 to choose from.

![Eight of the characters, moving](docs/pictures/characters.gif)

This is an unofficial Windows version of [Battery Buddies](https://github.com/ruturajbayad/battery-buddies), a Mac app by ruturajbayad. The characters and the design are theirs.

It needs Windows 10 (version 2004) or 11, 64-bit.

## What it does

### On the taskbar

The character sits next to the clock. Click it to open the panel, drag it sideways to move it, or right-click it for a menu. If your taskbar hides itself, the character slides away and back with it.

In the panel you can pick a character, see how it looks charging or low, turn on Battery Saver, and keep the PC running with the lid closed.

<img src="docs/pictures/panel.png" width="640" alt="The panel, with the list of characters on the left and the settings on the right">

### At the top of the screen

A small black tab with eyes and a tail. Hover over it to see how long your battery will last.

![The open tab: You'll last until about 6:05, 72%](docs/pictures/notch-battery.png)

| | |
| --- | --- |
| ![A song with buttons to pause and skip](docs/pictures/notch-music.png) | ![The tail pulled down to 15 minutes](docs/pictures/notch-timer.png) |
| **Music.** Shows the song from any app that uses Windows' media controls. | **Timer.** Pull the tail down to set one. |
| ![Two files hanging from the tab](docs/pictures/notch-files.png) | ![Chrome is working hard, with a button to close it](docs/pictures/notch-busy-app.png) |
| **Files.** Drop files on it to hold them until you need them. | **Busy apps.** Tells you when an app is working hard, and can close it. |

You can change its eyes, colour and behaviour.

![The choices for the tab](docs/pictures/notch-customise.png)

### Also

- **Touchpad edges.** Slide one finger along the right edge for volume and the left edge for brightness. This is off until you turn it on, and needs a precision touchpad.
- **Keyboard cleaning.** Ignores the keys for up to a minute. Hold Esc for three seconds to stop early.

The pictures come from the real app, run on Linux with made-up battery and music data.

## Build it

You need [Node](https://nodejs.org) 22 or later and [Rust](https://rustup.rs). On Windows, also install the GNU build tools, then open a new terminal:

```
winget install BrechtSanders.WinLibs.POSIX.UCRT
```

In the `windows` folder:

```
rustup toolchain install stable-x86_64-pc-windows-gnu
rustup override set stable-x86_64-pc-windows-gnu
npm install
npm run build
```

The installer and a version that runs without installing end up in `windows/dist`. They are not signed, so Windows may show a warning the first time.

`npm test` runs the app with a stand-in for the Windows parts, so it also works on Linux.

- `windows/app/` is the app itself. `main.js` runs it, and each window has its own page.
- `windows/helper/` is the Rust program that talks to Windows: battery, power settings, media, touchpad and keyboard.
- `windows/tools/prepare.js` takes the characters from `designs/index.html`.

## Different from the Mac app

| Mac | Windows |
| --- | --- |
| Menu bar icon | A character over the taskbar, plus an icon by the clock |
| Around the camera notch | A smaller tab, which tucks away when a window is maximised and hides in full screen |
| Low Power Mode | Battery Saver, through the current power plan |
| Names the app using the most energy | Names the app using the most processor time |
| Hides Apple's battery icon | Opens Taskbar settings, where some versions of Windows let you hide it |
| Next meeting, trackpad clicks, automatic updates | Not included |

Battery Saver and the lid setting go back to how they were when you quit. If the PC loses power, they are put back the next time the app starts. The app doesn't use the network.

## Rights

The original project has no licence, so its author keeps all rights to the characters and the design. Ask them before you reuse or share this. The Nunito font has its own open licence, in `windows/app/buddy-font-license.txt`.
