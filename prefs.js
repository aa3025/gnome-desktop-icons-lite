import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const DEBUG = false;
function logDebug(msg) {
    if (DEBUG) {
        console.debug(msg);
    }
}

export default class DesktopIconsLitePreferences extends ExtensionPreferences {
    _getCustomSettings() {
        const schemaId = (this.metadata && this.metadata['settings-schema']) ||
                         'org.gnome.shell.extensions.desktop-icons-lite';

        try {
            const schemaDir = this.dir ? this.dir.get_child('schemas') : null;
            if (schemaDir && schemaDir.query_exists(null)) {
                const schemaSource = Gio.SettingsSchemaSource.new_from_directory(
                    schemaDir.get_path(),
                    Gio.SettingsSchemaSource.get_default(),
                    false
                );
                const schema = schemaSource.lookup(schemaId, false);
                if (schema) {
                    return new Gio.Settings({settings_schema: schema});
                }
            }
        } catch (e) {
            // fallback to getSettings
        }

        try {
            return this.getSettings(schemaId);
        } catch (e) {
            logDebug(`[DesktopIconsLite] Could not load schema ${schemaId}: ${e.message}`);
            return null;
        }
    }

    fillPreferencesWindow(window) {
        window.set_default_size(580, 560);

        const settings = this._getCustomSettings();

        const page = new Adw.PreferencesPage({
            title: 'Preferences',
            icon_name: 'dialog-information-symbolic',
        });
        window.add(page);

        // Group 1: Overview & Links
        const overviewGroup = new Adw.PreferencesGroup({
            title: 'Desktop Icons Lite',
            description: 'Native in-shell desktop icon manager for GNOME',
        });
        page.add(overviewGroup);

        const versionRow = new Adw.ActionRow({
            title: 'Version',
            subtitle: `${(this.metadata && this.metadata['version-name']) || '1.0.0'} (Release ${(this.metadata && this.metadata.version) || 1})`,
        });
        overviewGroup.add(versionRow);

        const repoUrl = (this.metadata && this.metadata.url) || 'https://github.com/aa3025/gnome-desktop-icons-lite';
        const websiteRow = new Adw.ActionRow({
            title: 'Website &amp; Source Code',
            subtitle: repoUrl,
        });
        const openWebBtn = new Gtk.Button({
            icon_name: 'web-browser-symbolic',
            tooltip_text: 'Open Repository in Browser',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        openWebBtn.connect('clicked', () => {
            try {
                Gio.AppInfo.launch_default_for_uri(repoUrl, null);
            } catch (err) {
                logDebug(err.message);
            }
        });
        websiteRow.add_suffix(openWebBtn);
        overviewGroup.add(websiteRow);

        // Group 2: Behavior
        const behaviorGroup = new Adw.PreferencesGroup({
            title: 'Behavior &amp; Launching',
        });
        page.add(behaviorGroup);

        const doubleClickRow = new Adw.SwitchRow({
            title: 'Double-click to launch',
            subtitle: 'Require double-clicking desktop icons to open them (single click selects)',
        });
        if (settings) {
            settings.bind('double-click', doubleClickRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        }
        behaviorGroup.add(doubleClickRow);

        // Group 3: Features & Directories
        const locationsGroup = new Adw.PreferencesGroup({
            title: 'Configuration &amp; Quick Actions',
        });
        page.add(locationsGroup);

        const desktopDir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ||
                           GLib.build_filenamev([GLib.get_home_dir(), 'Desktop']);

        const desktopRow = new Adw.ActionRow({
            title: 'Desktop Directory',
            subtitle: desktopDir,
        });
        const openDesktopBtn = new Gtk.Button({
            icon_name: 'folder-open-symbolic',
            tooltip_text: 'Open Desktop in Files',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        openDesktopBtn.connect('clicked', () => {
            try {
                const file = Gio.File.new_for_path(desktopDir);
                Gio.AppInfo.launch_default_for_uri(file.get_uri(), null);
            } catch (err) {
                logDebug(err.message);
            }
        });
        desktopRow.add_suffix(openDesktopBtn);
        locationsGroup.add(desktopRow);

        const extPath = this.dir ? this.dir.get_path() : (this.path || '');
        const extDirRow = new Adw.ActionRow({
            title: 'Extension Directory',
            subtitle: extPath,
        });
        const openExtBtn = new Gtk.Button({
            icon_name: 'folder-open-symbolic',
            tooltip_text: 'Open Extension Folder',
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        openExtBtn.connect('clicked', () => {
            try {
                const file = Gio.File.new_for_path(extPath);
                Gio.AppInfo.launch_default_for_uri(file.get_uri(), null);
            } catch (err) {
                logDebug(err.message);
            }
        });
        extDirRow.add_suffix(openExtBtn);
        locationsGroup.add(extDirRow);

        // Group 4: Capabilities
        const capsGroup = new Adw.PreferencesGroup({
            title: 'Supported Items',
        });
        page.add(capsGroup);

        const appsRow = new Adw.ActionRow({
            title: 'Application Shortcuts (.desktop)',
            subtitle: 'Parses app name, real icon paths, and launches through Gio.DesktopAppInfo',
        });
        capsGroup.add(appsRow);

        const foldersRow = new Adw.ActionRow({
            title: 'Folders &amp; Files',
            subtitle: 'Resolves MIME-type icons and opens with default system applications',
        });
        capsGroup.add(foldersRow);

        const liveReloadRow = new Adw.ActionRow({
            title: 'Live Directory Monitoring',
            subtitle: 'Automatically refreshes when files are added, deleted, or renamed',
        });
        capsGroup.add(liveReloadRow);
    }
}
