/**
 * @name AnimeMotionStandalone
 * @author barbatos_0378
 * @version 2.9.0
 * @description "There are two ways to write error-free programs; only the third one works." – Alan Perlis.
 * @invite (tùy chọn)
 */

module.exports = class AnimeMotionStandalone {
    // --------------- HẰNG SỐ ---------------
    static VERSION = "2.9.0";
    static DEFAULT_URL = "https://raw.githubusercontent.com/minhphucnguyen08022013-byte/ezgif.com-optimize.gif/main/ezgif.com-optimize.gif";
    static REMOTE_CSS_URL = "https://raw.githubusercontent.com/minhphucnguyen08022013-byte/ezgif.com-optimize.gif/main/amb-dynamic-css.json";
    static STORAGE_KEY_SELECTORS = "cachedSelectors_v2";
    static STORAGE_KEY_SELECTORS_VERSION = "cachedSelectorsVersion_v2";

    constructor() {
        this.name = "AnimeMotionStandalone";
        this.cssId = "AnimeMotionStandalone-Styles";
        this.aggresiveStyleId = "AnimeMotionStandalone-Aggressive";
        this.containerId = "amb-bg-container";
        this.defaultUrl = AnimeMotionStandalone.DEFAULT_URL;

        this.mediaElement = null;
        this.visibilityHandler = null;
        this.themeObserver = null;
        this._prevLowPerf = null;

        this.currentGuildId = null;
        this.serverBackgrounds = {};
        this.activeSettings = {};
        this.serverSectionElement = null;
        this.serverViewMode = "list";
        this.editingGuildId = null;

        this.visualKeys = [
            "gifUrl", "blurValue", "position", "useVideo",
            "overlayOpacity", "brightness", "contrast", "overlayColor",
            "glassEffect", "quality", "videoQuality", "fallbackImageUrl",
            "slideUrls", "slideInterval",
            "accentColor", "primaryBg", "fontFamily"
        ];

        this._historyPatched = false;
        this._popStateHandler = null;

        // Media cache: chỉ lưu URL đã tải thành công
        this._loadedUrls = new Set();
        this.maxCacheUrls = 10;
        this.fadingOut = false;
        this.slideIntervalTimer = null;
        this.contextMenuPatched = false;
        this.updateCheckerTimeout = null;

        this._dispatcher = null;
        this.onChannelSelect = null;
        this.bodyObserver = null;
        this.headObserver = null;
        this._aggressiveObserver = null;
        this._aggressiveUpdateTimer = null;

        this.safeMode = false;
        this._webpackCache = {};
        this._applyServerTimeout = null;
        this._repairDebounceTimers = {};
        this._autoMapInterval = null;
        this._cssUpdateInterval = null;
        this._generateCSSCache = null; // cache chuỗi CSS

        this._objectURLs = {};  // quản lý object URL từ file upload
        this._lastAppliedGuildId = null;
        this._themeCompatibilityEnabled = true;
        this._pendingSaveAllSettings = null;

        this.dynamicSelectors = null;
        this._remoteCssData = null;
        this._fadeTimeoutId = null;

        // Debug mode – mặc định tắt, bật trong settings nếu muốn log
        this.DEBUG = false;

        this.loadSettings();
        this.loadCachedSelectors();
    }

    // ============ HELPERS ============
    debugLog(...args) {
        if (this.DEBUG) console.log(`[${this.name}]`, ...args);
    }

    getModuleByProps(...props) {
        const key = props.join(',');
        if (this._webpackCache[key]) return this._webpackCache[key];
        try {
            const filter = m => props.every(p => p in m);
            let mod = BdApi.Webpack?.getModule?.(filter, { searchExports: true }) ??
                       BdApi.findModuleByProps?.(...props) ??
                       BdApi.Webpack?.getByKeys?.(...props);
            this._webpackCache[key] = mod;
            return mod;
        } catch (e) {
            if (this.DEBUG) console.warn(`[${this.name}] Không tìm thấy module với props:`, props, e);
            return null;
        }
    }

    _ce(tag, attrs = {}, ...children) {
        const el = document.createElement(tag);
        for (const key in attrs) {
            if (key === "style" && typeof attrs[key] === "string") el.style.cssText = attrs[key];
            else if (key === "style" && typeof attrs[key] === "object") Object.assign(el.style, attrs[key]);
            else if (key.startsWith("on") && typeof attrs[key] === "function") el[key.toLowerCase()] = attrs[key];
            else el[key] = attrs[key];
        }
        children.flat().forEach(child => {
            if (child != null) {
                if (child instanceof Node) el.appendChild(child);
                else el.appendChild(document.createTextNode(String(child)));
            }
        });
        return el;
    }

    showToast(message, type = "info") {
        try {
            if (typeof BdApi !== "undefined" && BdApi.showToast) BdApi.showToast(message, { type });
            else console.log(`[${this.name}] Toast [${type}]: ${message}`);
        } catch (e) {
            console.log(`[${this.name}] Toast fallback: ${message}`);
        }
    }

    // ============ SETTINGS ============
    loadSettings() {
        const load = (key, def) => {
            const val = BdApi.Data.load(this.name, key);
            return val !== undefined && val !== null ? val : def;
        };
        this.settings = {
            gifUrl: load("gifUrl", this.defaultUrl),
            useOriginal: load("useOriginal", false),
            blurValue: load("blurValue", 0),
            pauseWhenHidden: load("pauseWhenHidden", true),
            lowPerfMode: load("lowPerfMode", false),
            position: load("position", "center"),
            useVideo: load("useVideo", false),
            cachedFogColor: load("cachedFogColor", null),
            overlayOpacity: load("overlayOpacity", 0.12),
            brightness: load("brightness", 1.0),
            contrast: load("contrast", 1.0),
            overlayColor: load("overlayColor", "#000000"),
            glassEffect: load("glassEffect", true),
            quality: load("quality", "high"),
            videoQuality: load("videoQuality", "auto"),
            fallbackImageUrl: load("fallbackImageUrl", null),
            slideUrls: load("slideUrls", []),
            slideInterval: load("slideInterval", 30),
            accentColor: load("accentColor", "#7289da"),
            primaryBg: load("primaryBg", "#2b2d31"),
            fontFamily: load("fontFamily", ""),
            aggressiveMode: load("aggressiveMode", false),
            debug: load("debug", false)
        };
        this.DEBUG = this.settings.debug || false;
        this.serverBackgrounds = load("serverBackgrounds", {});
        this.fallbackColor = this.settings.cachedFogColor || "#111214";
        this.lastUpdateCheck = load("lastUpdateCheck", null);
    }

    saveSetting(key, value) {
        BdApi.Data.save(this.name, key, value);
        if (key === "debug") this.DEBUG = value;
    }

    saveAllSettingsSafe() {
        if (this._pendingSaveAllSettings) clearTimeout(this._pendingSaveAllSettings);
        this._pendingSaveAllSettings = setTimeout(() => {
            for (const [k, v] of Object.entries(this.settings)) {
                try { BdApi.Data.save(this.name, k, v); } catch(e) {}
            }
            try { BdApi.Data.save(this.name, "serverBackgrounds", this.serverBackgrounds); } catch(e) {}
            this._pendingSaveAllSettings = null;
        }, 100);
    }

    // ============ SELECTOR CACHE ============
    loadCachedSelectors() {
        try {
            const cached = BdApi.Data.load(this.name, AnimeMotionStandalone.STORAGE_KEY_SELECTORS);
            const version = BdApi.Data.load(this.name, AnimeMotionStandalone.STORAGE_KEY_SELECTORS_VERSION);
            if (cached && version === AnimeMotionStandalone.VERSION) {
                this.dynamicSelectors = cached;
                this.debugLog("Đã tải cached selectors.");
            }
        } catch (e) {}
    }

    saveCachedSelectors() {
        if (this.dynamicSelectors) {
            try {
                BdApi.Data.save(this.name, AnimeMotionStandalone.STORAGE_KEY_SELECTORS, this.dynamicSelectors);
                BdApi.Data.save(this.name, AnimeMotionStandalone.STORAGE_KEY_SELECTORS_VERSION, AnimeMotionStandalone.VERSION);
            } catch (e) {}
        }
    }

    resolveDynamicClasses() {
        try {
            const classes = {};
            const moduleApp = this.getModuleByProps('appMount', 'app', 'bg');
            if (moduleApp) {
                classes.appMount = moduleApp.appMount || moduleApp.app || moduleApp.bg || '';
                classes.base = moduleApp.base || '';
            }
            const moduleSidebar = this.getModuleByProps('sidebar', 'guilds', 'chat');
            if (moduleSidebar) {
                classes.sidebar = moduleSidebar.sidebar || '';
                classes.guilds = moduleSidebar.guilds || '';
                classes.chat = moduleSidebar.chat || '';
            }
            const moduleMembers = this.getModuleByProps('membersWrap', 'members');
            if (moduleMembers) classes.membersWrap = moduleMembers.membersWrap || '';
            const modulePeople = this.getModuleByProps('peopleColumn', 'nowPlayingColumn');
            if (modulePeople) {
                classes.peopleColumn = modulePeople.peopleColumn || '';
                classes.nowPlayingColumn = modulePeople.nowPlayingColumn || '';
            }
            const moduleStandard = this.getModuleByProps('standardSidebarView');
            if (moduleStandard) classes.standardSidebarView = moduleStandard.standardSidebarView || '';
            this.dynamicSelectors = classes;
            this.debugLog("Đã phân giải class động:", classes);
            this.saveCachedSelectors();
        } catch (e) {
            console.warn('Không thể phân giải class động, dùng fallback wildcard', e);
            this.dynamicSelectors = null;
        }
    }

    // ============ URL UTILS ============
    isValidUrl(str) {
        try { const u = new URL(str); return u.protocol === "http:" || u.protocol === "https:" || u.protocol === "data:"; } catch (_) { return false; }
    }

    sanitizeUrl(url) {
        if (url.startsWith("data:")) return url;
        const ghMatch = url.match(/^https?:\/\/raw\.githubusercontent\.com\/([^\/]+)\/([^\/]+)\/(?:refs\/heads\/)?([^\/]+)\/(.+)$/);
        if (ghMatch) return `https://cdn.jsdelivr.net/gh/${ghMatch[1]}/${ghMatch[2]}@${ghMatch[3]}/${ghMatch[4]}`;
        const imgurPage = url.match(/^https?:\/\/(?:www\.)?imgur\.com\/(?:gallery|a)\/([a-zA-Z0-9]+)$/);
        if (imgurPage) return `https://i.imgur.com/${imgurPage[1]}.png`;
        return url;
    }

    getRawUrl(url) {
        if (url.startsWith("data:")) return null;
        const match = url.match(/^https?:\/\/cdn\.jsdelivr\.net\/gh\/([^\/]+)\/([^\/]+)@([^\/]+)\/(.+)$/);
        if (match) return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}/${match[4]}`;
        return null;
    }

    isVideoUrl(url) { return /\.(mp4|webm|ogg)(\?.*)?$/i.test(url) || (url.startsWith("data:video/")); }
    isImageUrl(url) { return /\.(jpg|jpeg|png|gif|webp|bmp|svg)(\?.*)?$/i.test(url) || (url.startsWith("data:image/")); }

    hexToRgb(hex) {
        const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
        return result ? `${parseInt(result[1], 16)}, ${parseInt(result[2], 16)}, ${parseInt(result[3], 16)}` : '0,0,0';
    }

    // ============ GUILD DETECTION ============
    getCurrentGuildId() {
        const path = window.location.pathname;
        const match = path.match(/\/channels\/(\d+|@me)\/?/);
        if (match) return match[1] === "@me" ? "@me" : match[1];
        try {
            const GuildStore = this.getModuleByProps("getGuildId") || BdApi.Webpack.getModule(m => m?.getGuildId);
            const id = GuildStore?.getGuildId?.();
            if (id) return id;
        } catch (e) {}
        return null;
    }

    getGuildName(guildId) {
        if (guildId === "@me") return "Tin nhắn trực tiếp / Bạn bè";
        try {
            const GuildStore = this.getModuleByProps("getGuild") || BdApi.Webpack.getModule(m => m?.getGuild);
            const guild = GuildStore?.getGuild?.(guildId);
            return guild?.name || null;
        } catch (e) { return null; }
    }

    patchHistory() {
        if (this._historyPatched) return;
        const origPushState = history.pushState;
        const origReplaceState = history.replaceState;
        const self = this;
        history.pushState = function(...args) {
            origPushState.apply(this, args);
            self.onHistoryChange();
        };
        history.replaceState = function(...args) {
            origReplaceState.apply(this, args);
            self.onHistoryChange();
        };
        this._popStateHandler = () => self.onHistoryChange();
        window.addEventListener('popstate', this._popStateHandler);
        this._historyPatched = true;
    }

    unpatchHistory() {
        if (this._popStateHandler) {
            window.removeEventListener('popstate', this._popStateHandler);
            this._popStateHandler = null;
        }
        this._historyPatched = false;
    }

    onHistoryChange() {
        const newId = this.getCurrentGuildId();
        if (newId !== this.currentGuildId) {
            this.debugLog(`Chuyển guild: ${this.currentGuildId} -> ${newId}`);
            this.currentGuildId = newId;
            this.applyServerBackgroundDebounced(newId);
        }
    }

    applyServerBackgroundDebounced(guildId) {
        if (this._applyServerTimeout) clearTimeout(this._applyServerTimeout);
        this._applyServerTimeout = setTimeout(() => {
            if (this.currentGuildId === guildId) {
                this.applyServerBackground(guildId);
            }
            this._applyServerTimeout = null;
        }, 300);
    }

    // ============ CSS CỐT LÕI (GIỮ NGUYÊN HIỆU ỨNG) ============
    generateCSS() {
        const dyn = this.dynamicSelectors || {};
        // Hàm tạo selector an toàn: ưu tiên class cụ thể, fallback wildcard
        const sc = (dynClass, fallbackWildcard) => {
            if (dynClass) return `.${dynClass}`;
            if (fallbackWildcard) return `[class*="${fallbackWildcard}"]`;
            return null;
        };

        // Gom các khu vực cần làm trong suốt
        const transparentSelectors = [
            sc(dyn.appMount, 'appMount') || sc(null, 'appMount'),
            sc(dyn.app, 'app_'),
            sc(dyn.bg, 'bg_'),
            sc(dyn.sidebar, 'sidebar_'),
            sc(dyn.membersWrap, 'membersWrap_'),
            sc(dyn.members, 'members_'),
            sc(dyn.panels, 'panels_'),
            sc(dyn.guilds, 'guilds_'),
            sc(dyn.tree, 'tree_'),
            sc(dyn.unreadMentionsIndicator, 'unreadMentionsIndicator_'),
            sc(dyn.base, 'base_'),
            sc(dyn.chat, 'chat_'),
            sc(dyn.content, 'content_'),
            sc(dyn.chatContent, 'chatContent_'),
            sc(dyn.chatMain, 'chatMain_'),
            sc(dyn.chatContainer, 'chatContainer_'),
            sc(dyn.applicationStore, 'applicationStore_'),
            sc(dyn.title, 'title_'),
            sc(dyn.privateChannels, 'privateChannels_'),
            sc(dyn.searchBar, 'searchBar_'),
            sc(dyn.peopleColumn, 'peopleColumn_'),
            sc(dyn.peopleList, 'peopleList_'),
            sc(dyn.nowPlayingColumn, 'nowPlayingColumn_'),
            sc(dyn.layerContainer, 'layerContainer_'),
            sc(dyn.standardSidebarView, 'standardSidebarView_'),
            // wildcard chung nhưng giới hạn
            `[class*="container_"]:not([class*="profile"]):not([class*="popout"]):not([class*="banner"]):not([class*="embed"]):not([class*="invite"]):not([class*="message"]):not(.amb-protect)`,
            `[class*="wrapper_"]:not([class*="profile"]):not([class*="popout"]):not([class*="banner"]):not([class*="embed"]):not([class*="invite"]):not([class*="message"]):not(.amb-protect)`,
            `[class*="scroller_"]:not([class*="profile"]):not([class*="popout"]):not([class*="banner"]):not([class*="embed"]):not([class*="invite"]):not([class*="message"]):not(.amb-protect)`
        ].filter(Boolean);

        const glassPanels = [
            sc(dyn.guilds, 'guilds_'),
            sc(dyn.sidebar, 'sidebar_'),
            `main${sc(dyn.chat, 'chat_')}`,
            sc(dyn.membersWrap, 'membersWrap_'),
            sc(dyn.nowPlayingColumn, 'nowPlayingColumn_'),
            sc(dyn.peopleColumn, 'peopleColumn_')
        ].filter(Boolean);

        const quality = this.activeSettings.quality;
        const blurPx = quality === "low" ? "5px" : quality === "medium" ? "8px" : "12px";
        const imageRender = quality === "low" ? "pixelated; filter: blur(0.5px);" : "auto;";

        // Nếu có cache và activeSettings chưa đổi, dùng lại CSS cũ
        if (this._generateCSSCache && this._generateCSSCache.key === JSON.stringify(this.activeSettings)) {
            return this._generateCSSCache.css;
        }

        const css = `
            :root {
                --gif-background: url('${this.defaultUrl}');
                --unified-overlay: rgba(0, 0, 0, 0);
                --chat-blur: 0px;
                --main-font-size: 14px;
                --accent-color: #7289da;
                --fallback-color: #111214;
                --bg-position: center center;
                --amb-brightness: ${this.activeSettings.brightness};
                --amb-contrast: ${this.activeSettings.contrast};
                --amb-glass-bg: rgba(255,255,255,0.05);
                --amb-accent: ${this.activeSettings.accentColor};
                --amb-primary-bg: ${this.activeSettings.primaryBg};
            }

            html, body, #app-mount { background: none !important; background-color: transparent !important; font-size: var(--main-font-size) !important; }

            body:not(:has(#${this.containerId}))::before {
                content: "";
                position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: -2;
                background-image: var(--gif-background) !important;
                background-position: center !important; background-size: cover !important; background-repeat: no-repeat !important;
                pointer-events: none; animation: fadeIn 1.5s ease-in-out; will-change: backdrop-filter, transform; transform: translateZ(0);
            }

            @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
            body:has(#${this.containerId})::before { display: none !important; }

            .amb-protect { background: initial !important; background-color: initial !important; background-image: initial !important; backdrop-filter: none !important; }

            ${transparentSelectors.join(',\n')} {
                background: transparent !important; background-color: transparent !important; background-image: none !important;
                border: none !important; box-shadow: none !important;
                backdrop-filter: blur(var(--chat-blur)) brightness(1);
                -webkit-backdrop-filter: blur(var(--chat-blur)) brightness(1);
            }

            ${glassPanels.join(',\n')} {
                background: var(--unified-overlay) !important;
                backdrop-filter: blur(var(--chat-blur)) !important;
                -webkit-backdrop-filter: blur(var(--chat-blur)) !important;
            }

            body.amb-glass ${glassPanels.join(',\n')} {
                backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                -webkit-backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                border: 1px solid rgba(255,255,255,0.08) !important; box-shadow: 0 8px 32px rgba(0,0,0,0.15) !important;
                background: rgba(var(--amb-glass-rgb), ${this.activeSettings.overlayOpacity}) !important;
            }

            .amb-real-bg { image-rendering: ${imageRender} }

            [class*="channelTextArea_"] { background: transparent !important; }
            [class*="scrollableContainer_"] { background: rgba(0, 0, 0, 0.25) !important; border: 1px solid rgba(255, 255, 255, 0.08) !important; }
            [class*="inner_"] { background: transparent !important; }
            [class*="voiceChannelPreview_"], [class*="previewContainer_"], [class*="gradientContainer_"] { background: transparent !important; background-image: none !important; }
            [class*="grid_"], [class*="embedFull_"], [class*="invite_"], [class*="attachmentContainer_"], [class*="wrapperAudio_"] {
                background-color: var(--background-secondary, #2b2d31) !important; border-radius: 8px !important; box-shadow: var(--elevation-low) !important;
            }
            [class*="callContainer_"] * { background: transparent !important; background-color: transparent !important; background-image: none !important; box-shadow: none !important; }
            [class*="chat_"] [class*="container_"], [class*="chatLayerWrapper_"], [class*="channelChatWrapper_"], [class*="rightSidebar_"],
            [class*="threadSidebar_"], [class*="notScroller_"] { background: transparent !important; background-color: transparent !important; background-image: none !important; border: none !important; box-shadow: none !important; }
            [class*="tile_"], [class*="root_"]:not([class*="appMount"]) { background-color: rgba(0, 0, 0, 0) !important; border-radius: 8px !important; }

            [class*="messageContent_"], [class*="username_"]:not([class*="profile"]):not([class*="popout"]), [class*="title_"], [class*="name_"]:not([class*="profile"]):not([class*="popout"]) {
                text-shadow: 0 0 4px rgba(0, 0, 0, 1), 0 0 8px rgba(0, 0, 0, 0.8), 0 1px 2px rgba(0, 0, 0, 1) !important;
                -webkit-text-stroke: 0.3px rgba(0, 0, 0, 0.3) !important; font-weight: 600 !important;
            }
            [class*="username_"]:not([class*="profile"]):not([class*="popout"]) { font-weight: 700 !important; }

            #${this.containerId} {
                position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: -2; pointer-events: none; overflow: hidden;
                background-color: var(--fallback-color) !important; contain: layout style paint;
            }

            .amb-real-bg {
                position: absolute; top: 0; left: 0; width: 100%; height: 100%; object-fit: cover; object-position: var(--bg-position);
                opacity: 0 !important; transition: opacity 0.4s ease;
            }
            .amb-real-bg.loaded { opacity: 1 !important; }
            .amb-real-bg.fading-out { opacity: 0 !important; }

            nav[aria-label], div[role="navigation"], ul[role="list"], [data-list-id], aside[aria-label], section[aria-label] {
                background: transparent !important; background-color: transparent !important; background-image: none !important;
                border: none !important; box-shadow: none !important;
                backdrop-filter: blur(var(--chat-blur)) brightness(1);
                -webkit-backdrop-filter: blur(var(--chat-blur)) brightness(1);
            }
            body.amb-glass nav[aria-label], body.amb-glass div[role="navigation"], body.amb-glass ul[role="list"],
            body.amb-glass [data-list-id], body.amb-glass aside[aria-label], body.amb-glass section[aria-label] {
                backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                -webkit-backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                border: 1px solid rgba(255,255,255,0.08) !important; box-shadow: 0 8px 32px rgba(0,0,0,0.15) !important;
                background: rgba(var(--amb-glass-rgb), ${this.activeSettings.overlayOpacity}) !important;
            }

            body.amb-themed {
                --background-primary: var(--amb-primary-bg) !important;
                --background-secondary: rgba(0,0,0,0.4) !important;
                --background-tertiary: rgba(0,0,0,0.6) !important;
                --text-normal: #ffffff !important;
                --text-muted: #b9bbbe !important;
            }
            body.amb-themed .scroller-1Bvpku, body.amb-themed .container-1D34oG {
                background-color: var(--amb-primary-bg) !important;
            }
            body.amb-accent {
                --accent-color: var(--amb-accent) !important;
            }
            body.amb-accent [class*="button-"][class*="lookFilled-"]:not([class*="colorRed-"]),
            body.amb-accent [class*="bar-"] {
                background-color: var(--amb-accent) !important;
            }
            body.amb-accent [class*="selected-"] {
                background-color: var(--amb-accent) !important;
                color: #fff !important;
            }
            body.amb-font {
                font-family: var(--custom-font), Whitney, "Helvetica Neue", Helvetica, Arial, sans-serif !important;
            }
            body.amb-font * {
                font-family: inherit !important;
            }
        `;

        this._generateCSSCache = {
            key: JSON.stringify(this.activeSettings),
            css
        };
        return css;
    }

    injectFullCSS() {
        BdApi.DOM.removeStyle(this.cssId);
        BdApi.DOM.addStyle(this.cssId, this.generateCSS());
    }

    applyDynamicVars() {
        const positionMap = { center: "center center", top: "center top", bottom: "center bottom", left: "left center", right: "right center" };
        const isLight = document.body.classList.contains("theme-light") || document.querySelector("html")?.getAttribute("data-theme") === "light";
        const overlayColor = this.activeSettings.overlayColor || (isLight ? "#ffffff" : "#000000");
        const rgb = this.hexToRgb(overlayColor);
        const overlayWithAlpha = `rgba(${rgb}, ${this.activeSettings.overlayOpacity})`;
        const root = document.documentElement.style;
        root.setProperty("--fallback-color", this.fallbackColor);
        root.setProperty("--chat-blur", `${this.activeSettings.blurValue}px`);
        root.setProperty("--unified-overlay", overlayWithAlpha);
        root.setProperty("--bg-position", positionMap[this.activeSettings.position] || "center center");
        root.setProperty("--amb-brightness", this.activeSettings.brightness);
        root.setProperty("--amb-contrast", this.activeSettings.contrast);
        root.setProperty("--amb-glass-rgb", rgb);
        root.setProperty("--amb-accent", this.activeSettings.accentColor);
        root.setProperty("--amb-primary-bg", this.activeSettings.primaryBg);
        if (this.activeSettings.fontFamily) {
            root.setProperty("--custom-font", this.activeSettings.fontFamily);
        }
    }

    applyModeClasses() {
        const active = !this.activeSettings.lowPerfMode && !this.safeMode;
        const glass = this.activeSettings.glassEffect && active;
        document.body.classList.toggle("amb-active", active);
        document.body.classList.toggle("amb-lowperf", this.activeSettings.lowPerfMode || this.safeMode);
        document.body.classList.toggle("amb-glass", glass);
        document.documentElement.classList.toggle("amb-active", active);
        document.documentElement.classList.toggle("amb-lowperf", this.activeSettings.lowPerfMode || this.safeMode);
        document.documentElement.classList.toggle("amb-glass", glass);
    }

    applyThemeColors() {
        document.body.classList.toggle("amb-themed", true);
        document.body.classList.toggle("amb-accent", !!this.activeSettings.accentColor);
        document.documentElement.classList.toggle("amb-themed", true);
        document.documentElement.classList.toggle("amb-accent", !!this.activeSettings.accentColor);
    }

    applyFont() {
        const hasFont = !!this.activeSettings.fontFamily;
        document.body.classList.toggle("amb-font", hasFont);
        document.documentElement.classList.toggle("amb-font", hasFont);
    }

    // ============ AGGRESSIVE MODE (VIẾT LẠI SIÊU NHẸ) ============
    _updateAggressiveStylesheet() {
        // Tạo stylesheet động chỉ áp dụng khi amb-active & amb-glass
        const blurPx = this.activeSettings.quality === "low" ? "5px" : this.activeSettings.quality === "medium" ? "8px" : "12px";
        const rules = `
            body.amb-active.amb-glass nav[aria-label],
            body.amb-active.amb-glass div[role="navigation"],
            body.amb-active.amb-glass ul[role="list"],
            body.amb-active.amb-glass [data-list-id],
            body.amb-active.amb-glass aside[aria-label],
            body.amb-active.amb-glass section[aria-label] {
                backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                -webkit-backdrop-filter: blur(${blurPx}) brightness(var(--amb-brightness)) contrast(var(--amb-contrast)) !important;
                border: 1px solid rgba(255,255,255,0.08) !important;
                box-shadow: 0 8px 32px rgba(0,0,0,0.15) !important;
                background: rgba(var(--amb-glass-rgb), ${this.activeSettings.overlayOpacity}) !important;
            }
        `;
        BdApi.DOM.removeStyle(this.aggresiveStyleId);
        BdApi.DOM.addStyle(this.aggresiveStyleId, rules);
    }

    enableAggressiveMode() {
        if (this._aggressiveObserver) return;
        // Chỉ quan sát sự thay đổi class của body để cập nhật stylesheet
        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type === 'attributes' && m.attributeName === 'class') {
                    if (document.body.classList.contains('amb-glass') && document.body.classList.contains('amb-active')) {
                        this._updateAggressiveStylesheet();
                    } else {
                        BdApi.DOM.removeStyle(this.aggresiveStyleId);
                    }
                    break;
                }
            }
        });
        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        this._aggressiveObserver = observer;
        if (document.body.classList.contains('amb-glass') && document.body.classList.contains('amb-active')) {
            this._updateAggressiveStylesheet();
        }
        this.debugLog("Aggressive mode đã bật (phiên bản nhẹ).");
    }

    disableAggressiveMode() {
        if (this._aggressiveObserver) {
            this._aggressiveObserver.disconnect();
            this._aggressiveObserver = null;
        }
        BdApi.DOM.removeStyle(this.aggresiveStyleId);
    }

    // ============ MEDIA (TỐI ƯU CACHE) ============
    injectMediaContainer() {
        const existing = document.getElementById(this.containerId);
        if (existing) { this.updateMediaSource(); return; }
        const container = document.createElement("div"); container.id = this.containerId;
        document.body.appendChild(container);
        this.createMediaElement(container);
        this.loadMediaWithFallback();
    }

    createMediaElement(container) {
        if (this.isVideoUrl(this.activeSettings.gifUrl) || this.activeSettings.useVideo) {
            const video = document.createElement("video"); video.className = "amb-real-bg";
            video.autoplay = true; video.muted = true; video.loop = true; video.playsInline = true; video.preload = "metadata";
            video.setAttribute("aria-hidden", "true"); this.mediaElement = video;
        } else {
            const img = document.createElement("img"); img.className = "amb-real-bg"; img.alt = ""; img.setAttribute("aria-hidden", "true"); img.decoding = "async";
            if (this.activeSettings.quality === "low") { img.style.imageRendering = "pixelated"; img.style.filter = "blur(0.5px)"; }
            this.mediaElement = img;
        }
        container.appendChild(this.mediaElement);
    }

    updateMediaSource() {
        const container = document.getElementById(this.containerId);
        if (!container) return;
        const isNowVideo = this.isVideoUrl(this.activeSettings.gifUrl) || this.activeSettings.useVideo;
        const isCurrentlyVideo = this.mediaElement?.tagName === "VIDEO";
        if ((isNowVideo && !isCurrentlyVideo) || (!isNowVideo && isCurrentlyVideo)) {
            if (this.mediaElement) this.mediaElement.remove();
            this.createMediaElement(container);
        }
        this.loadMediaWithFallback();
    }

    loadMediaWithFallback() {
        if (!this.mediaElement) return;
        const media = this.mediaElement;
        const activeUrl = this.activeSettings.gifUrl;
        const tryLoad = (url, fallbackUrl = null) => {
            if (!this.isValidUrl(url)) return;
            media.src = url;
            if (media.tagName === "VIDEO") {
                media.load();
                const playPromise = media.play();
                if (playPromise !== undefined) {
                    playPromise.catch(e => {
                        if (e.name !== 'AbortError') console.warn(`[${this.name}] Phát video lỗi`, e);
                    });
                }
            }
            const onSuccess = () => {
                requestAnimationFrame(() => media.classList.add("loaded"));
                this._loadedUrls.add(url); // Đánh dấu URL đã tải thành công
                // Giới hạn cache
                if (this._loadedUrls.size > this.maxCacheUrls) {
                    const iter = this._loadedUrls.values();
                    this._loadedUrls.delete(iter.next().value);
                }
            };
            const onError = (e) => {
                console.error(`[${this.name}] Không tải được ${url}`, e);
                if (media.tagName === "VIDEO" && fallbackUrl && this.isImageUrl(fallbackUrl)) { this.switchToImage(fallbackUrl); return; }
                if (fallbackUrl) tryLoad(fallbackUrl);
                else if (url !== this.defaultUrl) tryLoad(this.defaultUrl);
                else { console.error(`[${this.name}] Tất cả nguồn đều thất bại.`); this.showToast("Không thể tải background.", "error"); }
            };
            if (media.tagName === "VIDEO") {
                media.oncanplay = onSuccess; media.onerror = onError;
            } else { media.onload = onSuccess; media.onerror = onError; }
        };
        const raw = this.getRawUrl(activeUrl);
        const imageFallback = this.activeSettings.fallbackImageUrl || null;
        if (raw && raw !== activeUrl) tryLoad(activeUrl, raw);
        else tryLoad(activeUrl, imageFallback);
    }

    switchToImage(imageUrl) {
        if (!this.mediaElement) return;
        const container = this.mediaElement.parentNode;
        if (!container) return;
        this.mediaElement.remove();
        const img = document.createElement("img"); img.className = "amb-real-bg"; img.alt = ""; img.decoding = "async";
        img.src = imageUrl;
        img.onload = () => requestAnimationFrame(() => img.classList.add("loaded"));
        img.onerror = () => { this.showToast("Không thể tải ảnh fallback.", "error"); };
        container.appendChild(img);
        this.mediaElement = img;
    }

    removeMediaContainer() {
        const container = document.getElementById(this.containerId);
        if (container) container.remove();
        this.mediaElement = null;
    }

    setupVisibilityHandler() {
        this.visibilityHandler = () => {
            if (this.activeSettings.lowPerfMode || this.safeMode || !this.activeSettings.pauseWhenHidden) return;
            if (!this.mediaElement) return;
            if (document.hidden) {
                if (this.mediaElement.tagName === "VIDEO") this.mediaElement.pause();
                else if (this.mediaElement.parentNode) this.mediaElement.remove();
            } else {
                if (this.mediaElement.tagName === "VIDEO") {
                    this.mediaElement.play().catch(e => { if (e.name !== 'AbortError') console.warn("Visibility play lỗi", e); });
                }
            }
        };
        document.addEventListener("visibilitychange", this.visibilityHandler);
    }

    removeVisibilityHandler() {
        if (this.visibilityHandler) { document.removeEventListener("visibilitychange", this.visibilityHandler); this.visibilityHandler = null; }
    }

    preloadMedia() {
        this.removePreloadLink();
        const link = document.createElement("link"); link.rel = "preload"; link.as = this.isVideoUrl(this.activeSettings.gifUrl) ? "video" : "image";
        link.href = this.activeSettings.gifUrl; link.id = "amb-preload-link"; document.head.appendChild(link);
    }

    removePreloadLink() {
        const existing = document.getElementById("amb-preload-link"); if (existing) existing.remove();
    }

    extractDominantColor() {
        const img = new Image(); img.crossOrigin = "Anonymous";
        img.onload = () => {
            try {
                const canvas = document.createElement("canvas"); canvas.width = 1; canvas.height = 1;
                const ctx = canvas.getContext("2d"); ctx.drawImage(img, 0, 0, 1, 1);
                const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
                const hex = "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
                if (hex !== this.fallbackColor && hex !== "#000000") {
                    this.fallbackColor = hex; this.activeSettings.cachedFogColor = hex; this.saveSetting("cachedFogColor", hex);
                    document.documentElement.style.setProperty("--fallback-color", hex);
                }
            } catch (e) { console.warn(`[${this.name}] Trích xuất màu thất bại.`, e); }
        };
        img.onerror = () => console.warn(`[${this.name}] Không thể tải ảnh để lấy màu.`);
        img.src = this.activeSettings.gifUrl;
    }

    // ============ SERVER BACKGROUND (GIỮ NGUYÊN FADE) ============
    applyServerBackground(guildId) {
        if (guildId && this.serverBackgrounds[guildId]) {
            const overrides = this.serverBackgrounds[guildId];
            const merged = Object.assign({}, this.settings);
            for (const key of this.visualKeys) {
                if (overrides.hasOwnProperty(key)) merged[key] = overrides[key];
            }
            this.activeSettings = merged;
        } else {
            this.activeSettings = Object.assign({}, this.settings);
        }

        if (this.activeSettings.slideUrls?.length > 0 && this.activeSettings.slideInterval > 0) {
            const randomIndex = Math.floor(Math.random() * this.activeSettings.slideUrls.length);
            this.activeSettings.gifUrl = this.activeSettings.slideUrls[randomIndex];
        }

        if (this._fadeTimeoutId) {
            clearTimeout(this._fadeTimeoutId);
            this._fadeTimeoutId = null;
        }

        const oldContainer = document.getElementById(this.containerId);
        if (oldContainer && this.mediaElement) {
            this.mediaElement.classList.add("fading-out");
            const onTransitionEnd = () => {
                this.removeMediaContainer();
                this.finishApplyingBackground();
                this._fadeTimeoutId = null;
            };
            this.mediaElement.addEventListener("transitionend", onTransitionEnd, { once: true });
            this._fadeTimeoutId = setTimeout(() => {
                if (document.getElementById(this.containerId)) {
                    this.removeMediaContainer();
                    this.finishApplyingBackground();
                }
            }, 500);
        } else {
            this.finishApplyingBackground();
        }
    }

    finishApplyingBackground() {
        this.removeMediaContainer();
        // Xóa cache CSS để tạo mới
        this._generateCSSCache = null;
        this.injectFullCSS();
        this.applyDynamicVars();
        this.applyModeClasses();
        this.applyThemeColors();
        this.applyFont();
        if (!this.activeSettings.lowPerfMode && !this.safeMode) {
            const url = this.activeSettings.gifUrl;
            // Nếu URL đã tải thành công trước đó, chỉ cần tạo element mới (tránh cache DOM)
            this.injectMediaContainer(); // Hàm này sẽ tạo element mới và load
            this.preloadMedia();
            if (!this.activeSettings.cachedFogColor) this.extractDominantColor();
        }
        this.clearSlideTimer();
        if (this.activeSettings.slideUrls?.length > 0 && this.activeSettings.slideInterval > 0) {
            this.startSlideTimer();
        }
        if (this.settings.aggressiveMode && !this.safeMode) {
            this.disableAggressiveMode();
            this.enableAggressiveMode();
        }
        this._lastAppliedGuildId = this.currentGuildId;
    }

    // ============ SLIDESHOW ============
    startSlideTimer() {
        this.clearSlideTimer();
        if (!this.activeSettings.slideUrls?.length) return;
        const interval = (this.activeSettings.slideInterval || 30) * 1000;
        this.slideIntervalTimer = setInterval(() => {
            let newUrl;
            if (this.activeSettings.slideUrls.length === 1) {
                newUrl = this.activeSettings.slideUrls[0];
            } else {
                do {
                    const idx = Math.floor(Math.random() * this.activeSettings.slideUrls.length);
                    newUrl = this.activeSettings.slideUrls[idx];
                } while (newUrl === this.activeSettings.gifUrl);
            }
            this.activeSettings.gifUrl = newUrl;
            this.applyServerBackground(this.currentGuildId);
        }, interval);
    }

    clearSlideTimer() {
        if (this.slideIntervalTimer) { clearInterval(this.slideIntervalTimer); this.slideIntervalTimer = null; }
    }

    // ============ OBJECT URL (QUẢN LÝ CHẶT) ============
    createObjectURL(file) {
        const url = URL.createObjectURL(file);
        this._objectURLs[url] = file; // lưu file để biết dung lượng nếu cần
        return url;
    }

    revokeObjectURL(url) {
        if (this._objectURLs[url]) {
            URL.revokeObjectURL(url);
            delete this._objectURLs[url];
        }
    }

    clearObjectURLs() {
        Object.keys(this._objectURLs).forEach(url => this.revokeObjectURL(url));
        this._objectURLs = {};
    }

    // ============ REPAIR OBSERVERS (TỐI ƯU) ============
    setupRepairObserver() {
        this.teardownRepairObserver();
        const debouncedRepairContainer = () => {
            if (this._repairDebounceTimers.container) clearTimeout(this._repairDebounceTimers.container);
            this._repairDebounceTimers.container = setTimeout(() => {
                if (!document.getElementById(this.containerId) && !this.activeSettings.lowPerfMode && !this.safeMode) {
                    this.debugLog("Container bị xóa, tự tạo lại...");
                    this.injectMediaContainer();
                    if (this.settings.aggressiveMode) this.enableAggressiveMode();
                }
                this._repairDebounceTimers.container = null;
            }, 500); // tăng debounce
        };
        const debouncedRepairCSS = () => {
            if (!document.getElementById(this.cssId)) {
                this.debugLog("Stylesheet bị xóa, tự tạo lại...");
                this.injectFullCSS();
            }
        };
        this.bodyObserver = new MutationObserver((mutations) => {
            if (mutations.some(m => Array.from(m.removedNodes).some(node => node.id === this.containerId))) debouncedRepairContainer();
        });
        this.bodyObserver.observe(document.body, { childList: true });
        this.headObserver = new MutationObserver((mutations) => {
            if (mutations.some(m => Array.from(m.removedNodes).some(node => node.id === this.cssId))) debouncedRepairCSS();
        });
        this.headObserver.observe(document.head, { childList: true });
    }

    teardownRepairObserver() {
        if (this.bodyObserver) { this.bodyObserver.disconnect(); this.bodyObserver = null; }
        if (this.headObserver) { this.headObserver.disconnect(); this.headObserver = null; }
        Object.values(this._repairDebounceTimers).forEach(t => clearTimeout(t));
        this._repairDebounceTimers = {};
    }

    // ============ FLUX NAVIGATION ============
    setupFluxNavigation() {
        this.onChannelSelect = (e) => {
            const newGuildId = e.guildId || "@me";
            if (newGuildId !== this.currentGuildId) {
                this.debugLog(`Flux chuyển guild: ${newGuildId}`);
                this.currentGuildId = newGuildId;
                this.applyServerBackgroundDebounced(newGuildId);
            }
        };
        try {
            const Dispatcher = this.getModuleByProps("dispatch", "subscribe") || BdApi.Webpack.getModule(m => m?.dispatch && m?.subscribe);
            if (Dispatcher) {
                Dispatcher.subscribe("CHANNEL_SELECT", this.onChannelSelect);
                this._dispatcher = Dispatcher;
            }
        } catch (e) { console.warn(`[${this.name}] Không thể đăng ký Flux.`); }
    }

    teardownFluxNavigation() {
        if (this._dispatcher && this.onChannelSelect) {
            this._dispatcher.unsubscribe("CHANNEL_SELECT", this.onChannelSelect);
            this._dispatcher = null;
            this.onChannelSelect = null;
        }
    }

    // ============ REMOTE CSS ============
    async fetchRemoteCSSData() {
        try {
            const res = await fetch(AnimeMotionStandalone.REMOTE_CSS_URL, { cache: "no-cache" });
            if (!res.ok) return null;
            return await res.json();
        } catch (e) { this.debugLog("Không fetch được remote CSS", e); return null; }
    }

    async applyRemoteCSSIfNewer() {
        const remote = await this.fetchRemoteCSSData();
        if (!remote) return;
        if (remote.version && remote.version !== this._remoteCssData?.version) {
            this.debugLog("Cập nhật remote CSS...");
            if (remote.selectors) {
                this.dynamicSelectors = remote.selectors;
                this._generateCSSCache = null;
                this.injectFullCSS();
            }
            this._remoteCssData = remote;
            BdApi.Data.save(this.name, "remoteCssVersion", remote.version);
        }
    }

    startRemoteCSSUpdater() {
        this.applyRemoteCSSIfNewer();
        this._cssUpdateInterval = setInterval(() => this.applyRemoteCSSIfNewer(), 6 * 60 * 60 * 1000);
    }

    stopRemoteCSSUpdater() {
        if (this._cssUpdateInterval) { clearInterval(this._cssUpdateInterval); this._cssUpdateInterval = null; }
    }

    // ============ AUTO MAPPING ============
    startAutoClassMapping() {
        this.stopAutoClassMapping();
        this._autoMapInterval = setInterval(() => { if (!this.safeMode) this.resolveDynamicClasses(); }, 3600000);
    }

    stopAutoClassMapping() {
        if (this._autoMapInterval) { clearInterval(this._autoMapInterval); this._autoMapInterval = null; }
    }

    // ============ THEME COMPAT ============
    applyThemeCompatibility() {
        if (!this._themeCompatibilityEnabled) return;
        try {
            const style = getComputedStyle(document.body);
            const origPrimary = style.getPropertyValue('--background-primary').trim();
            if (!document.body.classList.contains('amb-themed') && origPrimary) {
                document.documentElement.style.setProperty('--amb-orig-primary', origPrimary);
            }
        } catch(e) {}
    }

    setupThemeObserver() {
        this.teardownThemeObserver();
        this.themeObserver = new MutationObserver(() => {
            this.applyDynamicVars();
            this.applyThemeCompatibility();
        });
        this.themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }

    teardownThemeObserver() {
        if (this.themeObserver) { this.themeObserver.disconnect(); this.themeObserver = null; }
    }

    // ============ LIFECYCLE ============
    start() {
        try {
            this.debugLog(`Đang khởi động... v${AnimeMotionStandalone.VERSION}`);
            this.safeMode = false;
            if (!this.dynamicSelectors) this.resolveDynamicClasses();

            BdApi.DOM.addStyle(this.cssId + "-fast", `body { background-color: ${this.fallbackColor} !important; }`);

            this.patchHistory();
            this.currentGuildId = this.getCurrentGuildId();
            this.debugLog(`Guild hiện tại: ${this.currentGuildId}`);

            if (!this.isValidUrl(this.settings.gifUrl)) {
                this.settings.gifUrl = this.defaultUrl;
                this.saveSetting("gifUrl", this.defaultUrl);
            }
            if (!this.settings.useOriginal) {
                const sanitized = this.sanitizeUrl(this.settings.gifUrl);
                if (this.isValidUrl(sanitized)) {
                    this.settings.gifUrl = sanitized;
                    this.saveSetting("gifUrl", sanitized);
                }
            }

            this.applyServerBackground(this.currentGuildId);

            this.injectFullCSS();
            this.applyDynamicVars();
            this.applyModeClasses();
            this.applyThemeColors();
            this.applyFont();

            if (!this.activeSettings.lowPerfMode && !this.safeMode) {
                this.injectMediaContainer();
                this.setupVisibilityHandler();
                this.preloadMedia();
                if (!this.activeSettings.cachedFogColor) this.extractDominantColor();
            } else {
                this.removeMediaContainer();
            }

            this.setupThemeObserver();
            this._prevLowPerf = this.activeSettings.lowPerfMode;
            this.updatePauseState();

            this.injectContextMenu();
            this.startSlideTimer();
            this.checkForUpdates();

            this.setupFluxNavigation();
            this.setupRepairObserver();

            if (this.settings.aggressiveMode && !this.safeMode) this.enableAggressiveMode();

            this.startRemoteCSSUpdater();
            this.startAutoClassMapping();
            this.applyThemeCompatibility();
            this.installPauseStateListener();

            this.showToast("Plugin đã khởi động thành công!", "success");
            this.debugLog("Sẵn sàng.");
        } catch (err) {
            console.error(`[${this.name}] Lỗi khởi động:`, err);
            this.enterSafeMode(err);
            this.showToast("Không thể khởi động plugin, đã chuyển safe mode.", "error");
        }
    }

    stop() {
        try {
            this.debugLog("Đang dừng...");
            BdApi.DOM.removeStyle(this.cssId);
            BdApi.DOM.removeStyle(this.cssId + "-fast");
            BdApi.DOM.removeStyle(this.aggresiveStyleId);
            this.unpatchHistory();
            this.teardownThemeObserver();
            this.removeMediaContainer();
            this.removeVisibilityHandler();
            this.removePreloadLink();
            ["--fallback-color", "--chat-blur", "--unified-overlay", "--bg-position",
             "--amb-brightness", "--amb-contrast", "--amb-glass-bg",
             "--amb-accent", "--amb-primary-bg", "--custom-font"].forEach(v => document.documentElement.style.removeProperty(v));
            document.body.classList.remove("amb-active", "amb-lowperf", "amb-glass", "amb-themed", "amb-accent", "amb-font");
            document.documentElement.classList.remove("amb-active", "amb-lowperf", "amb-glass", "amb-themed", "amb-accent", "amb-font");

            this.removeContextMenu();
            this.clearSlideTimer();
            clearTimeout(this.updateCheckerTimeout);
            if (this._fadeTimeoutId) clearTimeout(this._fadeTimeoutId);

            this.teardownFluxNavigation();
            this.teardownRepairObserver();
            this.disableAggressiveMode();

            this.stopRemoteCSSUpdater();
            this.stopAutoClassMapping();
            this.removePauseStateListener();
            this.clearObjectURLs();

            if (this._applyServerTimeout) clearTimeout(this._applyServerTimeout);
            this._loadedUrls.clear();
            this._generateCSSCache = null;

            this.showToast("Plugin đã dừng.", "info");
            this.debugLog("Đã dừng.");
        } catch (err) {
            console.error(`[${this.name}] Lỗi dừng:`, err);
        }
    }

    fullReload() {
        this.stop();
        this.start();
    }

    updatePauseState() {
        if (document.hidden && this.activeSettings.pauseWhenHidden && !this.activeSettings.lowPerfMode && !this.safeMode && this.mediaElement) {
            if (this.mediaElement.tagName === "VIDEO") this.mediaElement.pause();
            else if (this.mediaElement.parentNode) this.mediaElement.remove();
        }
    }

    installPauseStateListener() {
        this.removePauseStateListener();
        this._pauseStateListener = () => this.updatePauseState();
        document.addEventListener('visibilitychange', this._pauseStateListener);
    }

    removePauseStateListener() {
        if (this._pauseStateListener) {
            document.removeEventListener('visibilitychange', this._pauseStateListener);
            this._pauseStateListener = null;
        }
    }

    // ============ CONTEXT MENU ============
    injectContextMenu() {
        if (this.contextMenuPatched) return;
        try {
            BdApi.ContextMenu.patch("guild-context", (ret, props) => {
                const guildId = props?.guild?.id;
                if (!guildId) return ret;
                let childrenArray;
                if (ret?.props?.children && Array.isArray(ret.props.children)) {
                    childrenArray = ret.props.children;
                } else {
                    const found = this._findMenuChildren(ret);
                    if (found) childrenArray = found;
                    else if (ret?.props) {
                        ret.props.children = [ret.props.children].filter(Boolean);
                        childrenArray = ret.props.children;
                    }
                }
                if (childrenArray) {
                    childrenArray.push(
                        BdApi.ContextMenu.buildItem({ type: "separator" }),
                        BdApi.ContextMenu.buildItem({
                            label: "Đặt background cho server",
                            action: () => {
                                this.editingGuildId = guildId;
                                this.serverViewMode = "edit";
                                if (typeof BdApi.Plugins !== 'undefined' && BdApi.Plugins.openSettings) {
                                    BdApi.Plugins.openSettings(this.name);
                                } else {
                                    this.showToast("Vui lòng mở cài đặt plugin thủ công.", "info");
                                }
                                setTimeout(() => this.renderServerSection(), 100);
                            }
                        })
                    );
                }
            });
            this.contextMenuPatched = true;
        } catch (e) { console.warn("[AnimeMotionStandalone] Không thể chèn context menu:", e); }
    }

    removeContextMenu() {
        if (this.contextMenuPatched) { BdApi.ContextMenu.unpatch("guild-context"); this.contextMenuPatched = false; }
    }

    _findMenuChildren(node) {
        if (!node || typeof node !== "object") return null;
        if (node.props && Array.isArray(node.props.children)) return node.props.children;
        if (Array.isArray(node)) { for (const item of node) { const res = this._findMenuChildren(item); if (res) return res; } }
        if (node.props && node.props.children) return this._findMenuChildren(node.props.children);
        return null;
    }

    // ============ SETTINGS PANEL (TỔ CHỨC LẠI THEO TAB) ============
    getSettingsPanel() {
        const { _ce, settings: s } = this;

        // --- Các hàm xây dựng control chung ---
        const createGroup = (label, desc, control) => _ce("div", { style: "margin-bottom:10px;" },
            label ? _ce("label", { style: "display:block;margin-bottom:2px;font-weight:600;font-size:13px;" }, label) : null,
            desc ? _ce("div", { style: "font-size:11px;color:var(--text-muted);margin-bottom:3px;" }, desc) : null,
            control
        );
        const buildSlider = (key, min, max, step, label) => {
            const inp = _ce("input", { type: "range", min, max, step, value: s[key], style: "width:100%;" });
            const disp = _ce("span", null, s[key]);
            inp.oninput = () => disp.innerText = inp.value;
            return { inp, disp, element: _ce("div", { style: "display:flex;align-items:center;gap:8px;" }, inp, disp) };
        };

        const panel = _ce("div", { style: "padding:12px;color:var(--text-normal);font-family:var(--font-primary);background:var(--background-secondary);border-radius:8px;max-width:550px;margin:0 auto;" });

        // ----- Tab điều hướng -----
        const tabs = ["General", "Appearance", "Server Backgrounds"];
        let currentTab = "General";
        const tabContainer = _ce("div", { style: "display:flex;gap:4px;margin-bottom:12px;border-bottom:1px solid var(--background-modifier-hover);" });
        const tabContent = _ce("div", { style: "min-height:300px;" });

        const switchTab = (tab) => {
            currentTab = tab;
            renderTab();
        };

        const renderTab = () => {
            tabContainer.innerHTML = "";
            tabs.forEach(tab => {
                const btn = _ce("button", {
                    className: "bd-button" + (tab === currentTab ? " bd-button-filled" : ""),
                    style: "flex:1;padding:6px;",
                    onclick: () => switchTab(tab)
                }, tab);
                tabContainer.appendChild(btn);
            });
            tabContent.innerHTML = "";
            if (currentTab === "General") renderGeneralTab();
            else if (currentTab === "Appearance") renderAppearanceTab();
            else renderServerTab();
        };

        // ---- Tab General (URL, Video, Performance, Slideshow) ----
        const renderGeneralTab = () => {
            const nodes = {};
            nodes.url = _ce("input", { type: "text", value: s.gifUrl, style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });
            nodes.orig = _ce("input", { type: "checkbox", checked: s.useOriginal });
            nodes.video = _ce("input", { type: "checkbox", checked: s.useVideo || this.isVideoUrl(s.gifUrl) });
            nodes.low = _ce("input", { type: "checkbox", checked: s.lowPerfMode });
            nodes.pause = _ce("input", { type: "checkbox", checked: s.pauseWhenHidden });
            nodes.aggressive = _ce("input", { type: "checkbox", checked: s.aggressiveMode });
            nodes.debugChk = _ce("input", { type: "checkbox", checked: s.debug });

            const fileInput = _ce("input", { type: "file", accept: "image/*,video/*", style: "display:none;", onchange: (e) => {
                const file = e.target.files[0];
                if (!file) return;
                if (file.size > 5 * 1024 * 1024) this.showToast("File quá lớn (>5MB).", "warning");
                nodes.url.value = this.createObjectURL(file);
                this.showToast("Đã tải file lên (Object URL).", "info");
            }});
            const fileBtn = _ce("button", { className: "bd-button", style: "margin-left:8px;", onclick: () => fileInput.click() }, "Chọn file...");

            const vQual = _ce("select", { style: "width:100%;padding:6px;border-radius:4px;background:var(--background-primary);color:var(--text-normal);" },
                ...["auto", "low", "medium", "high"].map(q => _ce("option", { value: q, selected: q === s.videoQuality }, q.charAt(0).toUpperCase() + q.slice(1)))
            );
            nodes.fallback = _ce("input", { type: "text", value: s.fallbackImageUrl || "", placeholder: "https://example.com/fallback.jpg", style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });

            nodes.slideUrls = _ce("textarea", { placeholder: "Nhập URL, mỗi dòng một ảnh/video", style: "width:100%;height:60px;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" }, (s.slideUrls || []).join("\n"));
            nodes.slideInterval = _ce("input", { type: "number", min: 5, value: s.slideInterval || 30, style: "width:80px;padding:4px;" });

            const updateDisabled = () => {
                const dis = nodes.low.checked;
                nodes.pause.disabled = dis;
                nodes.aggressive.disabled = dis;
            };
            nodes.low.onchange = updateDisabled;
            updateDisabled();

            const applyBtn = _ce("button", { className: "bd-button bd-button-filled", style: "margin-top:8px;", onclick: () => {
                try {
                    const newUrl = nodes.url.value.trim();
                    if (!newUrl) return;
                    const slideLines = nodes.slideUrls.value.split("\n").map(l => l.trim()).filter(l => l.length > 0);
                    const ns = Object.assign({}, s, {
                        gifUrl: newUrl,
                        useOriginal: nodes.orig.checked,
                        useVideo: nodes.video.checked,
                        lowPerfMode: nodes.low.checked,
                        pauseWhenHidden: nodes.pause.checked,
                        aggressiveMode: nodes.aggressive.checked,
                        debug: nodes.debugChk.checked,
                        videoQuality: vQual.value,
                        fallbackImageUrl: nodes.fallback.value.trim() || null,
                        slideUrls: slideLines,
                        slideInterval: parseInt(nodes.slideInterval.value) || 30
                    });
                    if (!ns.useOriginal) ns.gifUrl = this.sanitizeUrl(ns.gifUrl);
                    if (!this.isValidUrl(ns.gifUrl)) return this.showToast("URL không hợp lệ!", "error");
                    this.settings = ns;
                    this.saveAllSettingsSafe();
                    this.fullReload();
                    this.showToast("Đã áp dụng cài đặt!", "success");
                } catch (err) { this.showToast("Lỗi khi áp dụng cài đặt.", "error"); }
            }}, "Apply General");

            const resetBtn = _ce("button", { className: "bd-button", style: "margin-left:8px;", onclick: () => {
                ["gifUrl","useOriginal","useVideo","lowPerfMode","pauseWhenHidden","aggressiveMode","debug","videoQuality","fallbackImageUrl","slideUrls","slideInterval"].forEach(k => BdApi.Data.delete(this.name, k));
                this.loadSettings();
                this.fullReload();
                this.showToast("Đã reset General.", "info");
            }}, "Reset General");

            tabContent.appendChild(createGroup("Background URL (GIF/PNG/Video):", "", _ce("div", { style: "display:flex;align-items:center;" }, nodes.url, fileBtn)));
            tabContent.appendChild(createGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.orig, "Dùng URL gốc (bỏ qua jsDelivr)")));
            tabContent.appendChild(createGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.video, "Ép chế độ video")));
            tabContent.appendChild(createGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.low, "Chế độ hiệu suất thấp (tắt nền động)")));
            tabContent.appendChild(createGroup("", "Tạm dừng khi tab ẩn.", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.pause, "Tạm dừng khi ẩn")));
            tabContent.appendChild(createGroup("Chất lượng video:", "", vQual));
            tabContent.appendChild(createGroup("Ảnh dự phòng:", "", nodes.fallback));
            tabContent.appendChild(createGroup("", "Aggressive mode (tự động cập nhật hiệu ứng kính khi thay đổi giao diện).", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.aggressive, "Bật Aggressive Mode")));
            tabContent.appendChild(createGroup("Debug mode:", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.debugChk, "Hiện log chi tiết trong console")));

            tabContent.appendChild(_ce("hr"));
            tabContent.appendChild(_ce("div", { style: "font-weight:600;margin-bottom:4px;" }, "Slideshow"));
            tabContent.appendChild(createGroup("Danh sách URL:", "", nodes.slideUrls));
            tabContent.appendChild(createGroup("Thời gian đổi (giây):", "", _ce("div", { style: "display:flex;align-items:center;gap:8px;" }, nodes.slideInterval, _ce("span", null, "giây"))));
            tabContent.appendChild(_ce("div", { style: "display:flex;gap:8px;margin-top:8px;" }, applyBtn, resetBtn));
        };

        // ---- Tab Appearance (Blur, Glass, Colors, Font) ----
        const renderAppearanceTab = () => {
            const nodes = {};
            nodes.blur = buildSlider("blurValue", 0, 20, 1);
            nodes.pos = _ce("select", { style: "width:100%;padding:6px;border-radius:4px;background:var(--background-primary);color:var(--text-normal);" },
                ...["center", "top", "bottom", "left", "right"].map(p => _ce("option", { value: p, selected: p === s.position }, p.charAt(0).toUpperCase() + p.slice(1)))
            );
            nodes.glass = _ce("input", { type: "checkbox", checked: s.glassEffect });
            nodes.opacity = buildSlider("overlayOpacity", 0, 0.5, 0.01);
            nodes.brightness = buildSlider("brightness", 0.5, 1.5, 0.05);
            nodes.contrast = buildSlider("contrast", 0.5, 1.5, 0.05);
            nodes.color = _ce("input", { type: "color", value: s.overlayColor, style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
            nodes.qual = _ce("select", { style: "width:100%;padding:6px;border-radius:4px;background:var(--background-primary);color:var(--text-normal);" },
                ...["high", "medium", "low"].map(q => _ce("option", { value: q, selected: q === s.quality }, q.charAt(0).toUpperCase() + q.slice(1)))
            );
            nodes.accent = _ce("input", { type: "color", value: s.accentColor || "#7289da", style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
            nodes.primaryBg = _ce("input", { type: "color", value: s.primaryBg || "#2b2d31", style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
            nodes.fontFamily = _ce("input", { type: "text", value: s.fontFamily || "", placeholder: "Google Font name hoặc font stack", style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });
            const loadGoogleFont = () => {
                const fontName = nodes.fontFamily.value.trim();
                if (!fontName) return;
                const link = document.createElement("link");
                link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}&display=swap`;
                link.rel = "stylesheet";
                link.id = "amb-google-font";
                document.head.appendChild(link);
            };
            nodes.fontBtn = _ce("button", { className: "bd-button", style: "margin-left:8px;", onclick: loadGoogleFont }, "Load Font");

            const applyBtn = _ce("button", { className: "bd-button bd-button-filled", style: "margin-top:8px;", onclick: () => {
                const ns = Object.assign({}, s, {
                    blurValue: parseInt(nodes.blur.inp.value, 10),
                    position: nodes.pos.value,
                    glassEffect: nodes.glass.checked,
                    overlayOpacity: parseFloat(nodes.opacity.inp.value),
                    brightness: parseFloat(nodes.brightness.inp.value),
                    contrast: parseFloat(nodes.contrast.inp.value),
                    overlayColor: nodes.color.value,
                    quality: nodes.qual.value,
                    accentColor: nodes.accent.value,
                    primaryBg: nodes.primaryBg.value,
                    fontFamily: nodes.fontFamily.value.trim()
                });
                this.settings = ns;
                this.saveAllSettingsSafe();
                this.applyServerBackground(this.currentGuildId);
                this.showToast("Đã áp dụng Appearance!", "success");
            }}, "Apply Appearance");

            const resetBtn = _ce("button", { className: "bd-button", style: "margin-left:8px;", onclick: () => {
                ["blurValue","position","glassEffect","overlayOpacity","brightness","contrast","overlayColor","quality","accentColor","primaryBg","fontFamily"].forEach(k => BdApi.Data.delete(this.name, k));
                this.loadSettings();
                this.applyServerBackground(this.currentGuildId);
                this.showToast("Đã reset Appearance.", "info");
            }}, "Reset Appearance");

            tabContent.appendChild(createGroup("Blur (px):", "", nodes.blur.element));
            tabContent.appendChild(createGroup("Vị trí ảnh/video:", "", nodes.pos));
            tabContent.appendChild(createGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, nodes.glass, "Bật Glassmorphism")));
            tabContent.appendChild(createGroup("Độ mờ overlay:", "", nodes.opacity.element));
            tabContent.appendChild(createGroup("Độ sáng:", "", nodes.brightness.element));
            tabContent.appendChild(createGroup("Độ tương phản:", "", nodes.contrast.element));
            tabContent.appendChild(createGroup("Màu overlay:", "", nodes.color));
            tabContent.appendChild(createGroup("Chất lượng:", "", nodes.qual));
            tabContent.appendChild(createGroup("Màu nhấn (accent):", "", nodes.accent));
            tabContent.appendChild(createGroup("Màu nền chính:", "", nodes.primaryBg));
            tabContent.appendChild(createGroup("Font tùy chỉnh:", "Nhập tên Google Font và nhấn Load Font.", _ce("div", { style: "display:flex;align-items:center;" }, nodes.fontFamily, nodes.fontBtn)));
            tabContent.appendChild(_ce("div", { style: "display:flex;gap:8px;margin-top:8px;" }, applyBtn, resetBtn));
        };

        // ---- Tab Server Backgrounds ----
        this.serverSectionElement = _ce("div");
        const renderServerTab = () => {
            this.renderServerSection();
            // Nút import/export/upload chung
            const exportBtn = _ce("button", { className: "bd-button", style: "margin-right:8px;", onclick: () => {
                const data = { settings: this.settings, serverBackgrounds: this.serverBackgrounds, version: AnimeMotionStandalone.VERSION };
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "AnimeMotionStandalone_backup.json";
                a.click();
                URL.revokeObjectURL(url);
                this.showToast("Đã xuất file cài đặt.", "success");
            }}, "Xuất cài đặt");
            const importInput = _ce("input", { type: "file", accept: ".json", style: "display:none;", onchange: (e) => {
                const file = e.target.files[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = (ev) => {
                    try {
                        const data = JSON.parse(ev.target.result);
                        if (data.settings && data.serverBackgrounds) {
                            this.settings = Object.assign(this.settings, data.settings);
                            this.serverBackgrounds = data.serverBackgrounds;
                            this.saveAllSettingsSafe();
                            BdApi.Data.save(this.name, "serverBackgrounds", this.serverBackgrounds);
                            this.applyServerBackground(this.currentGuildId);
                            this.fullReload();
                            this.showToast("Đã nhập cài đặt và reload.", "success");
                        } else this.showToast("File không hợp lệ.", "error");
                    } catch (ex) { this.showToast("Lỗi đọc file JSON.", "error"); }
                };
                reader.readAsText(file);
            }});
            const importBtn = _ce("button", { className: "bd-button", onclick: () => importInput.click() }, "Nhập cài đặt");
            const webhookUrlInput = _ce("input", { type: "text", placeholder: "Discord Webhook URL", style: "width:100%;margin-top:4px;padding:4px;" });
            const uploadWebhookBtn = _ce("button", { className: "bd-button", style: "margin-top:4px;", onclick: () => {
                const webhookUrl = webhookUrlInput.value.trim();
                if (!webhookUrl.startsWith("https://discord.com/api/webhooks/")) { this.showToast("Webhook URL không hợp lệ.", "error"); return; }
                if (!confirm("Bạn có chắc muốn tải cài đặt lên webhook này không?")) return;
                const data = { settings: this.settings, serverBackgrounds: this.serverBackgrounds };
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
                const formData = new FormData();
                formData.append("file", blob, "AnimeMotionStandalone_backup.json");
                fetch(webhookUrl, { method: "POST", body: formData })
                    .then(res => { if (res.ok) this.showToast("Đã upload lên webhook.", "success"); else this.showToast("Upload thất bại.", "error"); })
                    .catch(() => this.showToast("Lỗi kết nối.", "error"));
            }}, "Upload lên Webhook");
            tabContent.appendChild(this.serverSectionElement);
            tabContent.appendChild(_ce("hr"));
            tabContent.appendChild(_ce("div", { style: "display:flex;align-items:center;gap:8px;margin-bottom:8px;" }, exportBtn, importBtn, importInput));
            tabContent.appendChild(_ce("div", {}, webhookUrlInput, uploadWebhookBtn));
            const clearCacheBtn = _ce("button", { className: "bd-button", style: "margin-top:8px;", onclick: () => { this.clearObjectURLs(); this._loadedUrls.clear(); this.showToast("Đã xóa cache media.", "success"); } }, "Xóa Cache");
            tabContent.appendChild(clearCacheBtn);
        };

        panel.appendChild(tabContainer);
        panel.appendChild(tabContent);
        switchTab("General"); // khởi tạo

        return panel;
    }

    renderServerSection() {
        if (!this.serverSectionElement) return;
        this.serverSectionElement.innerHTML = "";
        if (this.serverViewMode === "edit" && this.editingGuildId) this.buildServerEditor(this.editingGuildId);
        else this.buildServerList();
    }

    buildServerList() {
        const { _ce } = this;
        const container = this.serverSectionElement;
        const currentId = this.currentGuildId;
        const currentName = currentId ? (this.getGuildName(currentId) || currentId) : null;

        container.appendChild(_ce("div", {
            style: "background:var(--background-modifier-hover);border-radius:6px;padding:10px;margin-bottom:12px;display:flex;align-items:center;gap:10px;"
        },
            _ce("div", { style: "flex:1;" },
                _ce("div", { style: "font-weight:600;" }, currentId ? `Khu vực hiện tại: ${currentName}` : "Không ở trong server nào"),
                _ce("div", { style: "font-size:11px;color:var(--text-muted);" }, currentId ? `ID: ${currentId}` : "Vào một server hoặc DM để đặt background riêng")
            ),
            _ce("button", {
                className: "bd-button" + (currentId ? " bd-button-filled" : ""),
                disabled: !currentId,
                style: "white-space:nowrap;",
                onclick: () => {
                    if (!currentId) { this.showToast("Vui lòng vào một server/DM trước.", "warning"); return; }
                    this.editingGuildId = currentId; this.serverViewMode = "edit"; this.renderServerSection();
                }
            }, (currentId && this.serverBackgrounds[currentId]) ? "Chỉnh sửa" : "Đặt Background")
        ));

        const allKeys = Object.keys(this.serverBackgrounds);
        if (allKeys.length === 0) {
            container.appendChild(_ce("div", { style: "font-size:12px;color:var(--text-muted);padding:4px 0;" }, "Chưa có khu vực nào được đặt background riêng."));
            return;
        }

        container.appendChild(_ce("div", { style: "font-weight:600;margin-bottom:8px;margin-top:4px;" }, "Khu vực đã cấu hình:"));
        allKeys.forEach(id => {
            const name = this.getGuildName(id) || id;
            container.appendChild(_ce("div", {
                style: "display:flex;align-items:center;gap:8px;background:var(--background-modifier-hover);border-radius:6px;padding:8px 10px;margin-bottom:6px;"
            },
                _ce("div", { style: "flex:1;" },
                    _ce("span", { style: "font-weight:500;" }, name),
                    _ce("span", { style: "font-size:10px;color:var(--text-muted);margin-left:8px;" }, `(${id})`)
                ),
                _ce("button", { className: "bd-button", style: "padding:2px 8px;", onclick: () => { this.editingGuildId = id; this.serverViewMode = "edit"; this.renderServerSection(); } }, "Sửa"),
                _ce("button", { className: "bd-button", style: "padding:2px 8px;", onclick: () => {
                    delete this.serverBackgrounds[id];
                    BdApi.Data.save(this.name, "serverBackgrounds", this.serverBackgrounds);
                    if (this.currentGuildId === id) this.applyServerBackground(id);
                    this.renderServerSection();
                    this.showToast("Đã xóa background của khu vực.", "info");
                }}, "Xóa")
            ));
        });
    }

    buildServerEditor(guildId) {
        const { _ce } = this;
        const container = this.serverSectionElement;
        const saved = this.serverBackgrounds[guildId] || {};
        const getVal = (key) => saved.hasOwnProperty(key) ? saved[key] : this.settings[key];
        const addGroup = (label, desc, control) => _ce("div", { style: "margin-bottom:10px;" },
            label ? _ce("label", { style: "display:block;margin-bottom:2px;font-weight:600;font-size:12px;" }, label) : null,
            desc ? _ce("div", { style: "font-size:10px;color:var(--text-muted);margin-bottom:2px;" }, desc) : null,
            control
        );
        const buildSlider = (min, max, step, val) => {
            const inp = _ce("input", { type: "range", min, max, step, value: val, style: "width:100%;" });
            const disp = _ce("span", null, val);
            inp.oninput = () => disp.innerText = inp.value;
            return { inp, wrap: _ce("div", { style: "display:flex;align-items:center;gap:8px;" }, inp, disp) };
        };

        container.appendChild(_ce("div", { style: "font-weight:600;margin-bottom:12px;background:var(--background-modifier-hover);padding:8px;border-radius:6px;" },
            `Đang chỉnh sửa background cho: ${this.getGuildName(guildId) || guildId}`
        ));

        const sUrl = _ce("input", { type: "text", value: getVal("gifUrl"), style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });
        const fileInputSrv = _ce("input", { type: "file", accept: "image/*,video/*", style: "display:none;", onchange: (e) => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 5 * 1024 * 1024) this.showToast("File quá lớn (>5MB).", "warning");
            sUrl.value = this.createObjectURL(file);
        }});
        const fileBtnSrv = _ce("button", { className: "bd-button", style: "margin-left:4px;", onclick: () => fileInputSrv.click() }, "Chọn file");

        const sBlur = buildSlider(0, 20, 1, getVal("blurValue"));
        const sPos = _ce("select", { style: "width:100%;padding:6px;border-radius:4px;background:var(--background-primary);color:var(--text-normal);" },
            ...["center","top","bottom","left","right"].map(p => _ce("option", { value: p, selected: p === getVal("position") }, p.charAt(0).toUpperCase()+p.slice(1)))
        );
        const sVideo = _ce("input", { type: "checkbox", checked: getVal("useVideo") || this.isVideoUrl(getVal("gifUrl")) });
        const sQual = _ce("select", { style: "width:100%;padding:6px;border-radius:4px;background:var(--background-primary);color:var(--text-normal);" },
            ...["high","medium","low"].map(q => _ce("option", { value: q, selected: q === getVal("quality") }, q))
        );
        const sGlass = _ce("input", { type: "checkbox", checked: getVal("glassEffect") });
        const sOpac = buildSlider(0, 0.5, 0.01, getVal("overlayOpacity"));
        const sBright = buildSlider(0.5, 1.5, 0.05, getVal("brightness"));
        const sCont = buildSlider(0.5, 1.5, 0.05, getVal("contrast"));
        const sCol = _ce("input", { type: "color", value: getVal("overlayColor"), style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
        const sFall = _ce("input", { type: "text", value: getVal("fallbackImageUrl") || "", style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });
        const sSlideUrls = _ce("textarea", { placeholder: "Danh sách URL, mỗi dòng 1 ảnh", style: "width:100%;height:50px;padding:4px;" }, (getVal("slideUrls") || []).join("\n"));
        const sSlideInterval = _ce("input", { type: "number", min: 5, value: getVal("slideInterval") || 30, style: "width:80px;padding:4px;" });
        const sAccent = _ce("input", { type: "color", value: getVal("accentColor") || "#7289da", style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
        const sPrimaryBg = _ce("input", { type: "color", value: getVal("primaryBg") || "#2b2d31", style: "width:100%;padding:4px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);" });
        const sFont = _ce("input", { type: "text", value: getVal("fontFamily") || "", placeholder: "Google Font name", style: "width:100%;padding:6px;border-radius:4px;border:1px solid var(--background-tertiary);background:var(--background-primary);color:var(--text-normal);" });

        container.appendChild(addGroup("Background URL:", "", _ce("div", { style: "display:flex;align-items:center;" }, sUrl, fileBtnSrv)));
        container.appendChild(addGroup("Blur:", "", sBlur.wrap));
        container.appendChild(addGroup("Position:", "", sPos));
        container.appendChild(addGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, sVideo, "Force video mode")));
        container.appendChild(addGroup("Quality:", "", sQual));
        container.appendChild(addGroup("", "", _ce("label", { style: "display:flex;align-items:center;gap:8px;" }, sGlass, "Glassmorphism")));
        container.appendChild(addGroup("Overlay Opacity:", "", sOpac.wrap));
        container.appendChild(addGroup("Brightness:", "", sBright.wrap));
        container.appendChild(addGroup("Contrast:", "", sCont.wrap));
        container.appendChild(addGroup("Overlay Color:", "", sCol));
        container.appendChild(addGroup("Fallback Image URL:", "", sFall));
        container.appendChild(addGroup("Slideshow URLs:", "", sSlideUrls));
        container.appendChild(addGroup("Thời gian đổi (giây):", "", _ce("div", { style: "display:flex;align-items:center;gap:8px;" }, sSlideInterval, _ce("span", null, "giây"))));
        container.appendChild(addGroup("Accent Color:", "", sAccent));
        container.appendChild(addGroup("Primary Background:", "", sPrimaryBg));
        container.appendChild(addGroup("Font Family:", "", sFont));

        const saveBtn = _ce("button", { className: "bd-button bd-button-filled", onclick: () => {
            const slideLines = sSlideUrls.value.split("\n").map(l => l.trim()).filter(l => l.length > 0);
            const svrSets = {
                gifUrl: sUrl.value.trim(), blurValue: parseInt(sBlur.inp.value, 10), position: sPos.value, useVideo: sVideo.checked,
                quality: sQual.value, glassEffect: sGlass.checked, overlayOpacity: parseFloat(sOpac.inp.value),
                brightness: parseFloat(sBright.inp.value), contrast: parseFloat(sCont.inp.value), overlayColor: sCol.value,
                fallbackImageUrl: sFall.value.trim() || null, slideUrls: slideLines, slideInterval: parseInt(sSlideInterval.value) || 30,
                accentColor: sAccent.value, primaryBg: sPrimaryBg.value, fontFamily: sFont.value.trim()
            };
            if (!this.settings.useOriginal) svrSets.gifUrl = this.sanitizeUrl(svrSets.gifUrl);
            if (!this.isValidUrl(svrSets.gifUrl)) return this.showToast("URL không hợp lệ!", "error");
            const isSame = this.visualKeys.every(k => (svrSets[k] || null) === (this.settings[k] || null));
            if (isSame && this.serverBackgrounds[guildId]) {
                delete this.serverBackgrounds[guildId];
                this.showToast("Đã xóa background riêng (trùng với global).", "info");
            } else if (!isSame) {
                this.serverBackgrounds[guildId] = svrSets;
                this.showToast("Đã lưu background cho khu vực!", "success");
            }
            BdApi.Data.save(this.name, "serverBackgrounds", this.serverBackgrounds);
            this.serverViewMode = "list";
            this.renderServerSection();
            if (guildId === this.currentGuildId) this.applyServerBackground(guildId);
        }}, "Lưu");

        container.appendChild(_ce("div", { style: "display:flex;gap:8px;margin-top:12px;" },
            saveBtn,
            _ce("button", { className: "bd-button", onclick: () => { this.serverViewMode = "list"; this.renderServerSection(); } }, "Quay lại"),
            _ce("button", { className: "bd-button", onclick: () => {
                delete this.serverBackgrounds[guildId];
                BdApi.Data.save(this.name, "serverBackgrounds", this.serverBackgrounds);
                this.serverViewMode = "list";
                this.renderServerSection();
                if (guildId === this.currentGuildId) this.applyServerBackground(guildId);
                this.showToast("Đã xóa background khu vực.", "info");
            }}, "Xóa")
        ));
    }

    // ============ UPDATE CHECKER ============
    async checkForUpdates(force = false) {
        const now = Date.now();
        const oneDay = 86400000;
        if (!force && this.lastUpdateCheck && (now - this.lastUpdateCheck < oneDay)) return;
        try {
            const res = await fetch("https://api.github.com/repos/minhphucnguyen08022013-byte/ezgif.com-optimize.gif/releases/latest");
            if (!res.ok) { if (force) this.showToast("Không tìm thấy bản phát hành.", "info"); return; }
            const data = await res.json();
            const latest = data.tag_name.replace("v", "");
            this.lastUpdateCheck = now;
            this.saveSetting("lastUpdateCheck", now);
            if (latest !== AnimeMotionStandalone.VERSION) {
                if (force && confirm(`Phiên bản mới ${latest} đã sẵn sàng. Tải lại?`)) this.fullReload();
                else this.showToast(`Có phiên bản mới: ${latest} (hiện tại ${AnimeMotionStandalone.VERSION}).`, "info");
            } else if (force) this.showToast(`Bạn đang dùng phiên bản mới nhất.`, "success");
        } catch (e) { if (force) this.showToast("Không thể kiểm tra cập nhật.", "error"); }
    }

    // ============ SAFE MODE ============
    enterSafeMode(error) {
        console.error(`[${this.name}] Chuyển safe mode do lỗi:`, error);
        this.safeMode = true;
        this.activeSettings.lowPerfMode = true;
        this.applyModeClasses();
        this.removeMediaContainer();
        this.disableAggressiveMode();
        document.documentElement.style.setProperty('--fallback-color', '#111214');
        this.showToast('Plugin chuyển sang chế độ an toàn.', 'warning');
    }

    protectElement(selector) {
        document.querySelectorAll(selector).forEach(el => el.classList.add('amb-protect'));
    }
};