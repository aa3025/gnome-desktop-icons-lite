#!/usr/bin/env -S gjs -m

import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';
import system from 'system';

function loadDesktopFile(filePath) {
    const entry = {};
    const file = Gio.File.new_for_path(filePath);
    if (!file.query_exists(null)) return entry;

    try {
        const [, contents] = file.load_contents(null);
        const text = new TextDecoder('utf-8').decode(contents);
        const lines = text.split('\n');
        let inDesktopEntry = false;

        for (let line of lines) {
            line = line.trim();
            if (line === '[Desktop Entry]') {
                inDesktopEntry = true;
                continue;
            } else if (line.startsWith('[') && line.endsWith(']')) {
                inDesktopEntry = false;
                continue;
            }

            if (inDesktopEntry && line.includes('=')) {
                const eqIdx = line.indexOf('=');
                const key = line.slice(0, eqIdx).trim();
                const val = line.slice(eqIdx + 1).trim();
                entry[key] = val;
            }
        }
    } catch (e) {
        console.error(`Failed to load desktop file: ${e.message}`);
    }
    return entry;
}

function saveDesktopFile(targetPath, entry) {
    const priorityKeys = ['Version', 'Type', 'Name', 'GenericName', 'Comment', 'Exec', 'Icon', 'Path', 'Terminal'];
    const lines = ['[Desktop Entry]'];
    const written = new Set();

    for (const key of priorityKeys) {
        if (key in entry) {
            lines.push(`${key}=${entry[key]}`);
            written.add(key);
        }
    }

    for (const [key, val] of Object.entries(entry)) {
        if (!written.has(key)) {
            lines.push(`${key}=${val}`);
        }
    }
    lines.push('');

    const text = lines.join('\n');
    const file = Gio.File.new_for_path(targetPath);
    file.replace_contents(
        new TextEncoder().encode(text),
        null,
        false,
        Gio.FileCreateFlags.REPLACE_DESTINATION,
        null
    );

    // Make executable
    try {
        const info = new Gio.FileInfo();
        info.set_attribute_uint32(Gio.FILE_ATTRIBUTE_UNIX_MODE, 0o755);
        file.set_attributes_from_info(info, Gio.FileQueryInfoFlags.NONE, null);
    } catch (e) {
        // Ignore if unsupported filesystem
    }

    // Mark trusted metadata
    try {
        const trustInfo = new Gio.FileInfo();
        trustInfo.set_attribute_string('metadata::trusted', 'true');
        file.set_attributes_from_info(trustInfo, Gio.FileQueryInfoFlags.NONE, null);
    } catch (e) {
        // Ignore
    }
}

function createEditorWindow(app, filePath, createMode) {
    const desktopEntry = filePath ? loadDesktopFile(filePath) : {};

    const win = new Adw.PreferencesWindow({
        application: app,
        default_width: 560,
        default_height: 480,
        title: createMode ? 'New Launcher' : 'Edit Launcher',
    });

    const page = new Adw.PreferencesPage();
    win.add(page);

    // Group: Properties
    const groupMain = new Adw.PreferencesGroup({
        title: 'Launcher Properties',
    });
    page.add(groupMain);

    // Name
    const rowName = new Adw.EntryRow({title: 'Name'});
    rowName.set_text(desktopEntry['Name'] || '');
    groupMain.add(rowName);

    // Command
    const rowExec = new Adw.EntryRow({title: 'Command'});
    rowExec.set_text(desktopEntry['Exec'] || '');
    const btnBrowseExec = new Gtk.Button({
        icon_name: 'document-open-symbolic',
        tooltip_text: 'Browse for Executable or Script',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    btnBrowseExec.connect('clicked', () => {
        const dialog = new Gtk.FileDialog({title: 'Select Executable or Script'});
        dialog.open(win, null, (dlg, res) => {
            try {
                const f = dlg.open_finish(res);
                if (f) rowExec.set_text(f.get_path());
            } catch (err) {}
        });
    });
    rowExec.add_suffix(btnBrowseExec);
    groupMain.add(rowExec);

    // Icon
    const rowIcon = new Adw.EntryRow({title: 'Icon (Name or Path)'});
    rowIcon.set_text(desktopEntry['Icon'] || 'application-x-executable');

    const imgPreview = new Gtk.Image({pixel_size: 32, valign: Gtk.Align.CENTER});
    rowIcon.add_suffix(imgPreview);

    const updatePreview = () => {
        const val = rowIcon.get_text().trim() || 'application-x-executable';
        if (val.startsWith('/') && GLib.file_test(val, GLib.FileTest.EXISTS)) {
            imgPreview.set_from_file(val);
        } else {
            imgPreview.set_from_icon_name(val);
        }
    };
    rowIcon.connect('notify::text', updatePreview);

    const btnBrowseIcon = new Gtk.Button({
        icon_name: 'image-x-generic-symbolic',
        tooltip_text: 'Browse for Image Icon',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    btnBrowseIcon.connect('clicked', () => {
        const dialog = new Gtk.FileDialog({title: 'Select Icon Image'});
        const filter = new Gtk.FileFilter({name: 'Images (*.png, *.svg, *.ico, *.jpg)'});
        filter.add_pattern('*.png');
        filter.add_pattern('*.svg');
        filter.add_pattern('*.ico');
        filter.add_pattern('*.jpg');
        filter.add_pattern('*.jpeg');

        const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
        filters.append(filter);
        dialog.set_filters(filters);

        dialog.open(win, null, (dlg, res) => {
            try {
                const f = dlg.open_finish(res);
                if (f) {
                    rowIcon.set_text(f.get_path());
                    updatePreview();
                }
            } catch (err) {}
        });
    });
    rowIcon.add_suffix(btnBrowseIcon);
    groupMain.add(rowIcon);
    updatePreview();

    // Group: Options
    const groupAdv = new Adw.PreferencesGroup({
        title: 'Options',
    });
    page.add(groupAdv);

    // Comment
    const rowComment = new Adw.EntryRow({title: 'Comment (Tooltip)'});
    rowComment.set_text(desktopEntry['Comment'] || '');
    groupAdv.add(rowComment);

    // Working directory
    const rowPath = new Adw.EntryRow({title: 'Working Directory'});
    rowPath.set_text(desktopEntry['Path'] || '');
    const btnBrowseDir = new Gtk.Button({
        icon_name: 'folder-open-symbolic',
        tooltip_text: 'Browse Working Directory',
        valign: Gtk.Align.CENTER,
        css_classes: ['flat'],
    });
    btnBrowseDir.connect('clicked', () => {
        const dialog = new Gtk.FileDialog({title: 'Select Working Directory'});
        dialog.select_folder(win, null, (dlg, res) => {
            try {
                const f = dlg.select_folder_finish(res);
                if (f) rowPath.set_text(f.get_path());
            } catch (err) {}
        });
    });
    rowPath.add_suffix(btnBrowseDir);
    groupAdv.add(rowPath);

    // Terminal
    const rowTerm = new Adw.SwitchRow({title: 'Run in Terminal'});
    rowTerm.set_active((desktopEntry['Terminal'] || '').toLowerCase() === 'true');
    groupAdv.add(rowTerm);

    // Action buttons
    const groupActions = new Adw.PreferencesGroup();
    page.add(groupActions);

    const boxBtns = new Gtk.Box({
        orientation: Gtk.Orientation.HORIZONTAL,
        spacing: 12,
        halign: Gtk.Align.END,
        margin_top: 16,
        margin_bottom: 16,
    });

    const btnCancel = new Gtk.Button({label: 'Cancel'});
    btnCancel.connect('clicked', () => win.close());

    const btnSave = new Gtk.Button({
        label: createMode ? 'Create' : 'Save',
        css_classes: ['suggested-action'],
    });
    btnSave.connect('clicked', () => {
        const name = rowName.get_text().trim();
        const exec = rowExec.get_text().trim();
        const icon = rowIcon.get_text().trim();
        const comment = rowComment.get_text().trim();
        const workdir = rowPath.get_text().trim();
        const terminal = rowTerm.get_active();

        if (!name) {
            rowName.grab_focus();
            return;
        }
        if (!exec) {
            rowExec.grab_focus();
            return;
        }

        const desktopDir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ||
                           GLib.build_filenamev([GLib.get_home_dir(), 'Desktop']);

        let target = filePath;
        if (createMode || !target) {
            let baseSlug = name.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-|-$/g, '');
            if (!baseSlug) baseSlug = 'custom-launcher';
            target = GLib.build_filenamev([desktopDir, `${baseSlug}.desktop`]);
            let counter = 1;
            while (GLib.file_test(target, GLib.FileTest.EXISTS)) {
                target = GLib.build_filenamev([desktopDir, `${baseSlug}-${counter}.desktop`]);
                counter++;
            }
        }

        const updated = Object.assign({}, desktopEntry, {
            Type: desktopEntry['Type'] || 'Application',
            Name: name,
            Exec: exec,
            Terminal: terminal ? 'true' : 'false',
        });
        if (icon) updated['Icon'] = icon; else delete updated['Icon'];
        if (comment) updated['Comment'] = comment; else delete updated['Comment'];
        if (workdir) updated['Path'] = workdir; else delete updated['Path'];

        try {
            saveDesktopFile(target, updated);
            win.close();
        } catch (e) {
            console.error(`Failed to save: ${e.message}`);
        }
    });

    boxBtns.append(btnCancel);
    boxBtns.append(btnSave);
    groupActions.add(boxBtns);

    return win;
}

function main() {
    const args = system.programArgs || [];
    let createMode = false;
    let filePath = null;

    for (let i = 0; i < args.length; i++) {
        if (args[i] === '--create') {
            createMode = true;
        } else if (args[i] === '--edit' && i + 1 < args.length) {
            filePath = args[i + 1];
            i++;
        } else if (!args[i].startsWith('-') && !filePath) {
            filePath = args[i];
        }
    }
    if (!filePath) createMode = true;

    const app = new Adw.Application({
        application_id: 'org.gnome.DesktopIconsLite.LauncherEditor',
        flags: Gio.ApplicationFlags.NON_UNIQUE,
    });

    app.connect('activate', () => {
        const win = createEditorWindow(app, filePath, createMode);
        win.present();
    });

    return app.run([system.programInvocationName]);
}

main();
