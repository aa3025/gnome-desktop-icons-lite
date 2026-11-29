import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GioUnix from 'gi://GioUnix';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import * as BoxPointer from 'resource:///org/gnome/shell/ui/boxpointer.js';

const ICON_SIZE = 48;
const ITEM_WIDTH = 96;
const ITEM_HEIGHT = 96;

const DEBUG = false;
function logDebug(msg) {
    if (DEBUG) {
        console.debug(msg);
    }
}

export default class DesktopIconsLite extends Extension {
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
            // fallback
        }

        try {
            return this.getSettings(schemaId);
        } catch (e) {
            logDebug(`[DesktopIconsLite] Could not load schema ${schemaId}: ${e.message}`);
            return null;
        }
    }

    enable() {
        logDebug('[DesktopIconsLite] Enabling extension...');
        this._signals = [];
        this._hookedBgMenus = [];
        this._activeMenu = null;
        this._selectedButton = null;

        // Settings
        this._settings = this._getCustomSettings();
        if (this._settings) {
            const settingsId = this._settings.connect('changed::double-click', () => {
                this._doubleClick = this._settings.get_boolean('double-click');
            });
            this._signals.push([this._settings, settingsId]);
            this._doubleClick = this._settings.get_boolean('double-click');
        } else {
            this._doubleClick = false;
        }

        this._desktopDir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DESKTOP) ||
                           GLib.build_filenamev([GLib.get_home_dir(), 'Desktop']);

        this._createContainer();
        this._loadDesktopFiles();
        this._setupMonitor();
        this._hookBackgroundMenus();

        // Reposition and re-hook on monitor/panel layout changes
        const layoutId = Main.layoutManager.connect('monitors-changed', () => {
            this._updatePosition();
            this._hookBackgroundMenus();
        });
        this._signals.push([Main.layoutManager, layoutId]);

        // Hide when entering overview, restore when returning to desktop
        if (Main.overview) {
            const showId = Main.overview.connect('showing', () => {
                if (this._container) this._container.hide();
            });
            const hideId = Main.overview.connect('hidden', () => {
                if (this._container) {
                    this._container.show();
                    this._updatePosition();
                }
            });
            this._signals.push([Main.overview, showId]);
            this._signals.push([Main.overview, hideId]);
        }

        // Ensure visible on workspace switch
        if (global.workspace_manager) {
            const wsId = global.workspace_manager.connect('active-workspace-changed', () => {
                if (this._container) {
                    this._container.show();
                    this._updatePosition();
                }
            });
            this._signals.push([global.workspace_manager, wsId]);
        }

        if (this._container) {
            this._container.show();
        }
        logDebug('[DesktopIconsLite] Enabled successfully.');
    }

    disable() {
        logDebug('[DesktopIconsLite] Disabling extension...');
        for (const [obj, id] of this._signals) {
            try {
                obj.disconnect(id);
            } catch (e) {
                // Ignore
            }
        }
        this._signals = [];

        this._unhookBackgroundMenus();

        if (this._activeMenu) {
            this._activeMenu.destroy();
            this._activeMenu = null;
        }

        if (this._selectedButton) {
            this._selectedButton.remove_style_class_name('selected');
            this._selectedButton = null;
        }

        if (this._fileMonitor) {
            this._fileMonitor.cancel();
            this._fileMonitor = null;
        }

        if (this._reloadTimeoutId) {
            GLib.source_remove(this._reloadTimeoutId);
            this._reloadTimeoutId = 0;
        }

        if (this._container) {
            this._container.destroy();
            this._container = null;
        }

        this._settings = null;
        this._desktopDir = null;
        logDebug('[DesktopIconsLite] Disabled successfully.');
    }

    _selectIconButton(button) {
        if (this._selectedButton && this._selectedButton !== button) {
            this._selectedButton.remove_style_class_name('selected');
        }
        this._selectedButton = button;
        if (button) {
            button.add_style_class_name('selected');
        }
    }

    _createContainer() {
        this._container = new St.BoxLayout({
            name: 'desktop-icons-lite-container',
            style_class: 'desktop-icons-container',
            vertical: false,
            reactive: false,
            can_focus: false,
            track_hover: false,
        });

        // Add directly into Main.layoutManager._backgroundGroup so it is
        // strictly part of the desktop wallpaper layer beneath ALL windows.
        if (Main.layoutManager._backgroundGroup) {
            Main.layoutManager._backgroundGroup.add_child(this._container);
        } else {
            // Safe fallback: at the very bottom of the window group below all normal windows
            global.window_group.add_child(this._container);
            global.window_group.set_child_below_sibling(this._container, null);
        }

        this._updatePosition();
    }

    _updatePosition() {
        if (!this._container) return;

        const monitor = Main.layoutManager.primaryMonitor || Main.layoutManager.monitors[0];
        if (!monitor) return;

        const workArea = Main.layoutManager.getWorkAreaForMonitor ?
            Main.layoutManager.getWorkAreaForMonitor(monitor.index) : null;

        const startX = (workArea ? workArea.x : monitor.x) + 20;
        const startY = (workArea ? workArea.y : monitor.y) + 20;

        this._container.set_position(startX, startY);
    }

    _setupMonitor() {
        const file = Gio.File.new_for_path(this._desktopDir);
        try {
            this._fileMonitor = file.monitor_directory(Gio.FileMonitorFlags.NONE, null);
            const monitorId = this._fileMonitor.connect('changed', (mon, f, of, eventType) => {
                if (this._reloadTimeoutId) {
                    GLib.source_remove(this._reloadTimeoutId);
                }
                this._reloadTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
                    this._reloadTimeoutId = 0;
                    this._loadDesktopFiles();
                    return GLib.SOURCE_REMOVE;
                });
            });
            this._signals.push([this._fileMonitor, monitorId]);
        } catch (e) {
            logDebug(`[DesktopIconsLite] Error setting up directory monitor: ${e.message}`);
        }
    }

    _loadDesktopFiles() {
        if (!this._container) return;

        logDebug(`[DesktopIconsLite] Scanning: ${this._desktopDir}`);
        const dir = Gio.File.new_for_path(this._desktopDir);
        if (!dir.query_exists(null)) {
            logDebug(`[DesktopIconsLite] Directory does not exist: ${this._desktopDir}`);
            return;
        }

        let fileList = [];
        try {
            const enumerator = dir.enumerate_children(
                'standard::name,standard::display-name,standard::type,standard::icon',
                Gio.FileQueryInfoFlags.NONE,
                null
            );

            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                const name = info.get_name();
                if (name.startsWith('.')) continue; // ignore hidden files

                const filePath = GLib.build_filenamev([this._desktopDir, name]);
                fileList.push({
                    name,
                    filePath,
                    info,
                });
            }
            enumerator.close(null);
            logDebug(`[DesktopIconsLite] Found ${fileList.length} files.`);
        } catch (e) {
            logDebug(`[DesktopIconsLite] Error enumerating desktop files: ${e.message}\n${e.stack}`);
            return;
        }

        fileList.sort((a, b) => a.name.localeCompare(b.name));
        this._renderIcons(fileList);
    }

    _renderIcons(fileList) {
        if (!this._container) return;

        this._container.destroy_all_children();
        this._selectedButton = null;

        const monitor = Main.layoutManager.primaryMonitor || Main.layoutManager.monitors[0];
        const workArea = monitor && Main.layoutManager.getWorkAreaForMonitor ?
            Main.layoutManager.getWorkAreaForMonitor(monitor.index) : null;
        const availableHeight = workArea ? workArea.height : (monitor ? monitor.height : 800);
        const maxRows = Math.max(1, Math.floor((availableHeight - 40) / (ITEM_HEIGHT + 16)));

        let currentColumn = null;
        let count = 0;

        for (const item of fileList) {
            if (count % maxRows === 0) {
                currentColumn = new St.BoxLayout({
                    vertical: true,
                    style: 'spacing: 12px; margin-right: 16px;',
                    reactive: false,
                    can_focus: false,
                    track_hover: false,
                });
                this._container.add_child(currentColumn);
            }

            try {
                const button = this._createIconButton(item);
                if (button) {
                    currentColumn.add_child(button);
                    count++;
                }
            } catch (err) {
                logDebug(`[DesktopIconsLite] Failed to create icon for ${item.name}: ${err.message}`);
            }
        }
        logDebug(`[DesktopIconsLite] Successfully rendered ${count} icons.`);
    }

    _createIconButton(item) {
        const {name, filePath, info} = item;
        const isDesktopFile = name.endsWith('.desktop');
        const isDirectory = info.get_file_type() === Gio.FileType.DIRECTORY;

        let displayName = name;
        let icon = null;
        let launchAction = null;

        if (isDesktopFile) {
            try {
                const appInfo = GioUnix.DesktopAppInfo.new_from_filename(filePath);
                if (appInfo) {
                    displayName = appInfo.get_name() || name.replace(/\.desktop$/, '');
                    icon = appInfo.get_icon();
                    launchAction = () => {
                        try {
                            appInfo.launch([], null);
                        } catch (err) {
                            logDebug(`[DesktopIconsLite] Launch failed for ${filePath}: ${err.message}`);
                        }
                    };
                }
            } catch (e) {
                logDebug(`[DesktopIconsLite] DesktopAppInfo error on ${filePath}: ${e.message}`);
            }
        }

        if (!icon) {
            if (isDirectory) {
                icon = new Gio.ThemedIcon({name: 'folder'});
            } else {
                icon = info.get_icon() || new Gio.ThemedIcon({name: 'text-x-generic'});
            }
        }

        if (!launchAction) {
            launchAction = () => {
                try {
                    const file = Gio.File.new_for_path(filePath);
                    Gio.AppInfo.launch_default_for_uri(file.get_uri(), null);
                } catch (err) {
                    logDebug(`[DesktopIconsLite] Open failed for ${filePath}: ${err.message}`);
                }
            };
        }

        // St.Button
        const button = new St.Button({
            style_class: 'desktop-icon-button',
            reactive: true,
            can_focus: true,
            track_hover: true,
            width: ITEM_WIDTH,
            height: ITEM_HEIGHT,
        });

        const box = new St.BoxLayout({
            vertical: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.CENTER,
            width: ITEM_WIDTH,
        });

        // St.Icon
        let stIcon;
        if (icon instanceof Gio.Icon) {
            stIcon = new St.Icon({
                gicon: icon,
                icon_size: ICON_SIZE,
                style: 'margin-bottom: 4px;',
            });
        } else if (typeof icon === 'string' && icon.startsWith('/')) {
            const fileIcon = Gio.FileIcon.new(Gio.File.new_for_path(icon));
            stIcon = new St.Icon({
                gicon: fileIcon,
                icon_size: ICON_SIZE,
                style: 'margin-bottom: 4px;',
            });
        } else {
            stIcon = new St.Icon({
                icon_name: typeof icon === 'string' ? icon : 'text-x-generic',
                icon_size: ICON_SIZE,
                style: 'margin-bottom: 4px;',
            });
        }

        // Label
        const label = new St.Label({
            text: displayName,
            style_class: 'desktop-icon-label',
        });
        label.clutter_text.set_line_wrap(true);
        label.clutter_text.set_ellipsize(3); // Pango.EllipsizeMode.END

        box.add_child(stIcon);
        box.add_child(label);
        button.set_child(box);

        // Click handling (Single-click or Double-click configurable)
        let lastClickTime = 0;

        button.connect('button-press-event', (actor, event) => {
            const btn = event.get_button();
            if (btn === Clutter.BUTTON_PRIMARY) {
                const now = Date.now();
                const clickCount = event.get_click_count ? event.get_click_count() : 1;
                const isDouble = clickCount >= 2 || (now - lastClickTime < 400);
                lastClickTime = now;

                if (this._doubleClick) {
                    if (isDouble) {
                        lastClickTime = 0;
                        this._selectIconButton(null);
                        launchAction();
                    } else {
                        this._selectIconButton(button);
                    }
                } else {
                    this._selectIconButton(null);
                    launchAction();
                }
                return Clutter.EVENT_STOP;
            } else if (btn === Clutter.BUTTON_SECONDARY) {
                this._selectIconButton(button);
                this._openIconContextMenu(button, item, launchAction);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });

        return button;
    }

    _openIconContextMenu(button, item, launchAction) {
        if (this._activeMenu) {
            this._activeMenu.destroy();
            this._activeMenu = null;
        }

        const {name, filePath} = item;
        const isDesktopFile = name.endsWith('.desktop');

        const menu = new PopupMenu.PopupMenu(button, 0.5, St.Side.TOP);
        this._activeMenu = menu;
        const menuManager = new PopupMenu.PopupMenuManager(this);
        menuManager.addMenu(menu);

        // 1. Open
        const openItem = new PopupMenu.PopupMenuItem(_('Open'));
        openItem.connect('activate', () => {
            this._selectIconButton(null);
            launchAction();
        });
        menu.addMenuItem(openItem);

        // 2. Edit Launcher (for .desktop files)
        if (isDesktopFile) {
            const editItem = new PopupMenu.PopupMenuItem(_('Edit Launcher…'));
            editItem.connect('activate', () => {
                this._launchEditor('--edit', filePath);
            });
            menu.addMenuItem(editItem);
        }

        // 3. Show in Files
        const showFilesItem = new PopupMenu.PopupMenuItem(_('Show in Files'));
        showFilesItem.connect('activate', () => {
            try {
                const proc = new Gio.Subprocess({
                    argv: ['nautilus', '--select', filePath],
                    flags: Gio.SubprocessFlags.NONE,
                });
                proc.init(null);
            } catch (e) {
                const file = Gio.File.new_for_path(filePath);
                Gio.AppInfo.launch_default_for_uri(file.get_parent().get_uri(), null);
            }
        });
        menu.addMenuItem(showFilesItem);

        // 4. Move to Trash
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        const trashItem = new PopupMenu.PopupMenuItem(_('Move to Trash'));
        trashItem.connect('activate', () => {
            try {
                const file = Gio.File.new_for_path(filePath);
                file.trash_async(GLib.PRIORITY_DEFAULT, null, null);
            } catch (e) {
                logDebug(`[DesktopIconsLite] Trash error: ${e.message}`);
            }
        });
        menu.addMenuItem(trashItem);

        menu.connect('destroy', () => {
            if (this._activeMenu === menu) {
                this._activeMenu = null;
            }
        });

        Main.uiGroup.add_child(menu.actor);
        menu.open(BoxPointer.PopupAnimation.FULL);
    }

    _hookBackgroundMenus() {
        const bgManagers = Main.layoutManager._bgManagers || [];
        for (const bgManager of bgManagers) {
            if (!bgManager || !bgManager.backgroundActor) continue;
            this._hookSingleBackgroundMenu(bgManager.backgroundActor);
        }
    }

    _hookSingleBackgroundMenu(actor) {
        if (!actor || !actor._backgroundMenu) return;
        const menu = actor._backgroundMenu;

        if (menu._desktopIconsLiteHooked) return;
        menu._desktopIconsLiteHooked = true;

        const newLauncherItem = new PopupMenu.PopupMenuItem(_('New Launcher…'));
        newLauncherItem.connect('activate', () => {
            this._launchEditor('--create');
        });

        const separator = new PopupMenu.PopupSeparatorMenuItem();

        // Insert at the beginning of the background menu
        menu.addMenuItem(newLauncherItem, 0);
        menu.addMenuItem(separator, 1);

        const openId = menu.connect('open-state-changed', (m, isOpen) => {
            if (isOpen) {
                this._selectIconButton(null);
            }
        });

        this._hookedBgMenus.push({
            menu,
            items: [newLauncherItem, separator],
            signals: [openId],
        });
    }

    _unhookBackgroundMenus() {
        for (const record of this._hookedBgMenus) {
            try {
                if (record.menu) {
                    record.menu._desktopIconsLiteHooked = false;
                    if (record.signals) {
                        for (const id of record.signals) {
                            try { record.menu.disconnect(id); } catch (_) {}
                        }
                    }
                }
                if (record.items) {
                    for (const item of record.items) {
                        try {
                            if (item && !item._isDestroyed) {
                                item.destroy();
                            }
                        } catch (_) {}
                    }
                }
            } catch (e) {
                // Ignore
            }
        }
        this._hookedBgMenus = [];
    }

    _launchEditor(mode, path = null) {
        try {
            const extDir = this.path || (this.dir ? this.dir.get_path() : null) ||
                           GLib.build_filenamev([GLib.get_home_dir(), '.local', 'share', 'gnome-shell', 'extensions', this.uuid]);
            if (path) {
                Gio.Subprocess.new(
                    ['gjs', '-m', `${extDir}/launcher-editor.js`, `${mode}`, `${path}`],
                    Gio.SubprocessFlags.NONE
                );
            } else {
                Gio.Subprocess.new(
                    ['gjs', '-m', `${extDir}/launcher-editor.js`, `${mode}`],
                    Gio.SubprocessFlags.NONE
                );
            }
        } catch (err) {
            logDebug(`[DesktopIconsLite] Failed to launch editor: ${err.message}`);
        }
    }
}
