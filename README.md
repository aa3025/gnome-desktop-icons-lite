# Desktop Icons Lite

A lightweight, responsive, and non-blocking desktop icons extension for GNOME Shell (GNOME 45 – 50+).

Unlike heavy alternatives that run external GTK subprocesses and transparent full-screen Wayland overlay windows, **Desktop Icons Lite** renders directly into the desktop wallpaper scene layer (`Clutter` / `St`) inside GNOME Shell. It guarantees zero input freezing, proper window stacking, and minimal resource usage.

---

## ✨ Features

- **Native Scene Layer:** Attached directly to GNOME's background scene graph beneath all windows. Windows always sit on top and never lose mouse or keyboard focus.
- **Zero Input Lockups:** No external Wayland overlay windows intercepting pointer clicks.
- **Application Shortcuts (`.desktop`):** Extracts application names, icons (including custom SVG/PNG file paths), and launches them reliably.
- **Folders & Files:** Shows folder and MIME-type generic icons, opening them in your default file manager / viewer.
- **Right-Click Context Menu:**
  - **Open:** Launches the app or opens the file.
  - **Edit Launcher…:** Opens a native Libadwaita dialog to edit the command, icon, name, tooltip, and terminal flags for `.desktop` files.
  - **Show in Files:** Highlights the file in Nautilus.
  - **Move to Trash:** Sends the file to the system trash.
- **Desktop "New Launcher…" Action:** Right-clicking anywhere on the empty desktop background presents a **New Launcher…** menu item to create custom desktop launchers with a graphical editor.
- **Live File Monitoring:** Instant auto-refresh when files are added, renamed, or deleted in `~/Desktop` using `GFileMonitor`.
- **Fullscreen & Overview Aware:** Automatically hides when applications go fullscreen or when entering the GNOME Overview.
- **Dynamic Layout:** Automatically calculates work areas around Dash to Panel or top bar panels.

---

## 🚀 Installation

### Option 1: Automatic Installer (One-liner)

Download and install the extension directly in one command:

```bash
curl -sSL https://raw.githubusercontent.com/aa3025/gnome-desktop-icons-lite/main/install.sh | bash
```

### Option 2: Using the Installation Script

Clone the repository and run the installer:

```bash
git clone https://github.com/aa3025/gnome-desktop-icons-lite.git
cd gnome-desktop-icons-lite
./install.sh
```

You can also pass a local zip file or custom URL:
```bash
./install.sh desktop-icons-lite@aa3025.shell-extension.zip
```

### Option 3: Manual Installation from Source

1. Clone this repository into your GNOME Shell extensions directory:
   ```bash
   git clone https://github.com/aa3025/gnome-desktop-icons-lite.git ~/.local/share/gnome-shell/extensions/desktop-icons-lite@aa3025
   ```

2. Compile GSettings schemas:
   ```bash
   glib-compile-schemas ~/.local/share/gnome-shell/extensions/desktop-icons-lite@aa3025/schemas
   ```

3. Enable the extension:
   ```bash
   gnome-extensions enable desktop-icons-lite@aa3025
   ```

4. If running Wayland, log out and log back in (or on X11, press `Alt+F2`, type `r`, and press `Enter`).

---

## 🛠️ Building & Packaging

To generate a `.shell-extension.zip` bundle for publishing to [extensions.gnome.org](https://extensions.gnome.org/):

```bash
gnome-extensions pack --extra-source=launcher-editor.js --force
```

Or using standard zip:
```bash
zip -r desktop-icons-lite@aa3025.shell-extension.zip metadata.json extension.js prefs.js stylesheet.css launcher-editor.js schemas/org.gnome.shell.extensions.desktop-icons-lite.gschema.xml
```

You can verify the package passes official GNOME review standards using `shexli`:
```bash
shexli desktop-icons-lite@aa3025.shell-extension.zip
```

---

## 📄 License

This project is licensed under the GNU General Public License v3.0 - see the [LICENSE](LICENSE) file for details.
