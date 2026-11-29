#!/usr/bin/env python3
import sys
import os
import argparse
import configparser
import re
import gi

gi.require_version('Gtk', '4.0')
gi.require_version('Adw', '1')
from gi.repository import Gtk, Adw, Gio, GLib

class LauncherEditorWindow(Adw.PreferencesWindow):
    def __init__(self, app, filepath=None, create_mode=False):
        super().__init__(application=app)
        self.filepath = filepath
        self.create_mode = create_mode

        self.set_default_size(560, 480)
        self.set_title("New Launcher" if create_mode else "Edit Launcher")

        # Config data
        self.desktop_entry = {}
        if self.filepath and os.path.exists(self.filepath):
            self._load_file(self.filepath)

        self._build_ui()

    def _load_file(self, path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                current_section = None
                for line in f:
                    line = line.strip()
                    if line.startswith('[') and line.endswith(']'):
                        current_section = line[1:-1]
                        continue
                    if current_section == 'Desktop Entry' and '=' in line:
                        k, v = line.split('=', 1)
                        self.desktop_entry[k.strip()] = v.strip()
        except Exception as e:
            print(f"Error loading desktop file: {e}", file=sys.stderr)

    def _build_ui(self):
        page = Adw.PreferencesPage()
        self.add(page)

        # Primary Properties
        group_main = Adw.PreferencesGroup(title="Launcher Properties")
        page.add(group_main)

        # Name
        self.row_name = Adw.EntryRow(title="Name")
        self.row_name.set_text(self.desktop_entry.get('Name', ''))
        group_main.add(self.row_name)

        # Command / Exec
        self.row_exec = Adw.EntryRow(title="Command")
        self.row_exec.set_text(self.desktop_entry.get('Exec', ''))
        btn_browse_exec = Gtk.Button(
            icon_name="document-open-symbolic",
            tooltip_text="Browse for Executable / Script",
            valign=Gtk.Align.CENTER,
            css_classes=["flat"]
        )
        btn_browse_exec.connect("clicked", self._on_browse_exec)
        self.row_exec.add_suffix(btn_browse_exec)
        group_main.add(self.row_exec)

        # Icon
        self.row_icon = Adw.EntryRow(title="Icon (Name or Path)")
        self.row_icon.set_text(self.desktop_entry.get('Icon', 'application-x-executable'))

        self.img_icon_preview = Gtk.Image(pixel_size=32, valign=Gtk.Align.CENTER)
        self.row_icon.add_suffix(self.img_icon_preview)

        btn_browse_icon = Gtk.Button(
            icon_name="image-x-generic-symbolic",
            tooltip_text="Browse for Image Icon",
            valign=Gtk.Align.CENTER,
            css_classes=["flat"]
        )
        btn_browse_icon.connect("clicked", self._on_browse_icon)
        self.row_icon.add_suffix(btn_browse_icon)

        self.row_icon.connect("notify::text", lambda *_: self._update_icon_preview())
        group_main.add(self.row_icon)
        self._update_icon_preview()

        # Advanced / Optional
        group_adv = Adw.PreferencesGroup(title="Options")
        page.add(group_adv)

        # Comment
        self.row_comment = Adw.EntryRow(title="Comment (Tooltip)")
        self.row_comment.set_text(self.desktop_entry.get('Comment', ''))
        group_adv.add(self.row_comment)

        # Working Directory
        self.row_path = Adw.EntryRow(title="Working Directory")
        self.row_path.set_text(self.desktop_entry.get('Path', ''))
        btn_browse_dir = Gtk.Button(
            icon_name="folder-open-symbolic",
            tooltip_text="Browse Working Directory",
            valign=Gtk.Align.CENTER,
            css_classes=["flat"]
        )
        btn_browse_dir.connect("clicked", self._on_browse_dir)
        self.row_path.add_suffix(btn_browse_dir)
        group_adv.add(self.row_path)

        # Terminal
        self.row_term = Adw.SwitchRow(title="Run in Terminal")
        is_term = self.desktop_entry.get('Terminal', 'false').lower() == 'true'
        self.row_term.set_active(is_term)
        group_adv.add(self.row_term)

        # Action Buttons in Header
        btn_cancel = Gtk.Button(label="Cancel")
        btn_cancel.connect("clicked", lambda *_: self.close())

        save_label = "Create" if self.create_mode else "Save"
        btn_save = Gtk.Button(label=save_label, css_classes=["suggested-action"])
        btn_save.connect("clicked", self._on_save)

        # Find header bar in PreferencesWindow
        # We can add buttons to the header bar using an Adw.HeaderBar if needed,
        # or add an action row at the bottom:
        group_actions = Adw.PreferencesGroup()
        page.add(group_actions)

        box_btns = Gtk.Box(orientation=Gtk.Orientation.HORIZONTAL, spacing=12, halign=Gtk.Align.END)
        box_btns.append(btn_cancel)
        box_btns.append(btn_save)
        box_btns.set_margin_top(16)
        box_btns.set_margin_bottom(16)
        group_actions.add(box_btns)

    def _update_icon_preview(self):
        icon_val = self.row_icon.get_text().strip()
        if not icon_val:
            icon_val = "application-x-executable"

        if os.path.isabs(icon_val) and os.path.exists(icon_val):
            self.img_icon_preview.set_from_file(icon_val)
        else:
            self.img_icon_preview.set_from_icon_name(icon_val)

    def _on_browse_exec(self, _btn):
        dialog = Gtk.FileDialog(title="Select Executable or Script")
        dialog.open(self, None, self._browse_exec_finish)

    def _browse_exec_finish(self, dialog, result):
        try:
            file = dialog.open_finish(result)
            if file:
                self.row_exec.set_text(file.get_path())
        except Exception:
            pass

    def _on_browse_icon(self, _btn):
        dialog = Gtk.FileDialog(title="Select Icon Image")
        filter_images = Gtk.FileFilter()
        filter_images.set_name("Image files (*.png, *.svg, *.ico, *.jpg)")
        filter_images.add_pattern("*.png")
        filter_images.add_pattern("*.svg")
        filter_images.add_pattern("*.ico")
        filter_images.add_pattern("*.jpg")
        filter_images.add_pattern("*.jpeg")

        filters = Gio.ListStore.new(Gtk.FileFilter)
        filters.append(filter_images)
        dialog.set_filters(filters)

        dialog.open(self, None, self._browse_icon_finish)

    def _browse_icon_finish(self, dialog, result):
        try:
            file = dialog.open_finish(result)
            if file:
                self.row_icon.set_text(file.get_path())
                self._update_icon_preview()
        except Exception:
            pass

    def _on_browse_dir(self, _btn):
        dialog = Gtk.FileDialog(title="Select Working Directory")
        dialog.select_folder(self, None, self._browse_dir_finish)

    def _browse_dir_finish(self, dialog, result):
        try:
            folder = dialog.select_folder_finish(result)
            if folder:
                self.row_path.set_text(folder.get_path())
        except Exception:
            pass

    def _on_save(self, _btn):
        name = self.row_name.get_text().strip()
        command = self.row_exec.get_text().strip()
        icon = self.row_icon.get_text().strip()
        comment = self.row_comment.get_text().strip()
        workdir = self.row_path.get_text().strip()
        terminal = self.row_term.get_active()

        if not name:
            self.row_name.grab_focus()
            return
        if not command:
            self.row_exec.grab_focus()
            return

        desktop_dir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) or \
                      os.path.expanduser("~/Desktop")

        if self.create_mode or not self.filepath:
            # Generate safe filename
            base_slug = re.sub(r'[^a-zA-Z0-9_\-]+', '-', name.lower()).strip('-')
            if not base_slug:
                base_slug = "custom-launcher"
            filename = f"{base_slug}.desktop"
            target_path = os.path.join(desktop_dir, filename)
            counter = 1
            while os.path.exists(target_path):
                target_path = os.path.join(desktop_dir, f"{base_slug}-{counter}.desktop")
                counter += 1
            self.filepath = target_path

        entry = dict(self.desktop_entry)
        entry['Type'] = entry.get('Type', 'Application')
        entry['Name'] = name
        entry['Exec'] = command
        if icon:
            entry['Icon'] = icon
        elif 'Icon' in entry:
            del entry['Icon']

        if comment:
            entry['Comment'] = comment
        elif 'Comment' in entry:
            del entry['Comment']

        if workdir:
            entry['Path'] = workdir
        elif 'Path' in entry:
            del entry['Path']

        entry['Terminal'] = 'true' if terminal else 'false'

        content = ["[Desktop Entry]"]
        # Write common fields first in predictable order
        priority_keys = ['Version', 'Type', 'Name', 'GenericName', 'Comment', 'Exec', 'Icon', 'Path', 'Terminal']
        written = set()
        for k in priority_keys:
            if k in entry:
                content.append(f"{k}={entry[k]}")
                written.add(k)
        for k, v in entry.items():
            if k not in written:
                content.append(f"{k}={v}")
        content.append("")

        try:
            with open(self.filepath, 'w', encoding='utf-8') as f:
                f.write('\n'.join(content))

            # Make executable
            os.chmod(self.filepath, 0o755)

            # Mark trusted
            try:
                gfile = Gio.File.new_for_path(self.filepath)
                info = Gio.FileInfo()
                info.set_attribute_string("metadata::trusted", "true")
                gfile.set_attributes_from_info(info, Gio.FileQueryInfoFlags.NONE, None)
            except Exception:
                pass

            self.close()
        except Exception as e:
            print(f"Error saving launcher: {e}", file=sys.stderr)


class LauncherEditorApp(Adw.Application):
    def __init__(self, filepath=None, create_mode=False):
        super().__init__(
            application_id="org.gnome.DesktopIconsLite.LauncherEditor",
            flags=Gio.ApplicationFlags.NON_UNIQUE
        )
        self.filepath = filepath
        self.create_mode = create_mode

    def do_activate(self):
        win = LauncherEditorWindow(self, self.filepath, self.create_mode)
        win.present()


def main():
    parser = argparse.ArgumentParser(description="Desktop Launcher Editor")
    parser.add_argument("--create", action="store_true", help="Create a new launcher")
    parser.add_argument("--edit", type=str, help="Edit an existing .desktop file")
    args = parser.parse_args()

    filepath = args.edit if args.edit else None
    create_mode = args.create or (filepath is None)

    app = LauncherEditorApp(filepath=filepath, create_mode=create_mode)
    app.run(None)


if __name__ == "__main__":
    main()
