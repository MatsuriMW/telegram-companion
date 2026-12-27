const Module = require("node:module");
const originalLoad = Module._load;
globalThis.window ??= { setTimeout, clearTimeout };
const obsidian = {
    parseYaml: require("yaml").parse,
    moment: Module.createRequire(require.resolve("obsidian/package.json"))("moment"),
    normalizePath: (path) => path.replace(/^\/+|\/+$/g, "") || "/",
    Platform: { isDesktopApp: true, isMobileApp: false },
    requestUrl: async () => ({}),
    Notice: class {},
    Component: class {},
    Plugin: class {},
    Setting: class {},
    PluginSettingTab: class {},
    App: class {},
    TFile: class {},
    TFolder: class {},
    Vault: { recurseChildren: (dir, visit) => dir.children.forEach(visit) },
    debounce(fn, ms) {
        let timer;
        const run = () => {
            clearTimeout(timer);
            timer = setTimeout(fn, ms);
            timer.unref?.();
        };
        run.cancel = () => {
            clearTimeout(timer);
            return run;
        };
        return run;
    },
};

Module._load = function (request, _parent, _isMain) {
    if (request === "obsidian") return obsidian;
    return originalLoad.apply(this, arguments);
};
