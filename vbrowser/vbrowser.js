module.exports = function(RED) {
    function vbrowser(config) {
        RED.nodes.createNode(this,config);
        var node = this;
        node.on('input', async function(msg, send, done) {
    const actions = Array.isArray(config.actions) ? config.actions : [];
    const hasGoto = actions.some(function (a) { return vbMethodName(a) === 'gotoURL'; });
    const url = msg.payload;
    const browserID = (msg && msg.browserID !== undefined && msg.browserID !== null) ? String(msg.browserID).trim() : '';

    // A non-empty msg.browserID continues the browser an earlier vbrowser
    // node started: msg.payload is not loaded, so it need not be a URL.
    if (!browserID && (typeof url !== 'string' || !/^https?:\/\//i.test(url)) && !hasGoto) {
        node.status({ fill: "red", shape: "ring", text: "payload is not a URL" });
        done("vbrowser: msg.payload must be an http(s) URL");
        return;
    }

    node.status({ fill: "blue", shape: "dot", text: "loading" });
    try {
        await vbRuntimeRun(node, config, msg, actions);
        send(msg);
        done();
    } catch (err) {
        const text = String((err && err.message) || err).split('\n')[0];
        node.status({ fill: "red", shape: "ring", text: text.slice(0, 60) });
        done("vbrowser: " + text);
    }
});

    }
    RED.nodes.registerType('vbrowser', vbrowser);
// ---------------------------------------------------------------------------
// Design-time preview API.
//
// This runs once, when Node-RED loads the node (modulecode is rendered after
// RED.nodes.registerType), not once per node instance -- which is what the
// editor's Preview tab needs: its endpoints must answer while a node is being
// edited, before anything is deployed.  One Chromium instance is shared by
// every open panel: launched on the first sample, kept alive while the panel
// is open, closed when the panel closes, and closed by a watchdog when
// sampling stops (editor tab closed, machine slept, ...).
// ---------------------------------------------------------------------------
const { chromium } = require('playwright');

const preview = RED.__vbrowserPreview || (RED.__vbrowserPreview = {
    browser: null,
    context: null,
    page: null,
    url: null,
    timer: null,
    pending: null,
    routes: false,
    headers: null,
    headersUrl: null,
    headersSeq: 0,
    extraHeaders: null,
    uaSession: null
});

const PREVIEW_HOME = 'https://virtuosoft.com/vbrowser';
const PREVIEW_IDLE_MS = 30000;

// --- vbrowser stealth (begin) ---
// Bot walls (Akamai on Adobe/Oracle, CNN's own client check) reject headless
// Chromium for two reasons we can fix without a display server: in headless
// mode Chromium sends Sec-Ch-Ua: "HeadlessChrome" (Playwright's userAgent
// option leaves that header alone -- only Emulation.setUserAgentOverride
// rewrites it) and the JS surface shows navigator.webdriver, no plugins and no
// window.chrome.
const STEALTH_ARGS = ['--disable-blink-features=AutomationControlled'];

function stealthIdentity(browser) {
    const v = (browser && browser.version) ? String(browser.version()) : '159.0.0.0';
    const major = v.split('.')[0];
    return {
        ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/' + major + '.0.0.0 Safari/537.36',
        metadata: {
            brands: [
                { brand: 'Google Chrome', version: major },
                { brand: 'Chromium', version: major },
                { brand: 'Not_A Brand', version: '8' }
            ],
            fullVersionList: [
                { brand: 'Google Chrome', version: v },
                { brand: 'Chromium', version: v },
                { brand: 'Not_A Brand', version: '8.0.0.0' }
            ],
            platform: 'Linux',
            platformVersion: '6.12.0',
            architecture: 'x86',
            model: '',
            mobile: false,
            bitness: '64',
            wow64: false
        }
    };
}

function stealthMask() {
    function def(o, k, v) {
        try { Object.defineProperty(o, k, { get: function () { return v; }, configurable: true }); } catch (e) {}
    }
    def(Navigator.prototype, 'webdriver', undefined);
    def(Navigator.prototype, 'languages', ['en-US', 'en']);
    def(Navigator.prototype, 'pdfViewerEnabled', true);
    def(Navigator.prototype, 'plugins', (function () {
        const names = ['PDF Viewer', 'Chrome PDF Viewer', 'Chromium PDF Viewer', 'Microsoft Edge PDF Viewer', 'WebKit built-in PDF'];
        const arr = [];
        Object.setPrototypeOf(arr, PluginArray.prototype);
        names.forEach(function (n, i) {
            arr[i] = { name: n, filename: 'internal-pdf-viewer', description: 'Portable Document Format', length: 1 };
        });
        arr.length = names.length;
        arr.item = function (i) { return arr[i]; };
        arr.namedItem = function (n) {
            return Array.prototype.filter.call(arr, function (p) { return p.name === n; })[0] || null;
        };
        return arr;
    })());
    def(Navigator.prototype, 'mimeTypes', (function () {
        const arr = [];
        Object.setPrototypeOf(arr, MimeTypeArray.prototype);
        arr.length = 2;
        arr.item = function (i) { return arr[i]; };
        arr.namedItem = function () { return null; };
        return arr;
    })());
    if (!window.chrome) { window.chrome = {}; }
    if (!window.chrome.runtime) { window.chrome.runtime = {}; }
    if (navigator.permissions && navigator.permissions.query) {
        const denied = { notifications: 1, geolocation: 1, camera: 1, microphone: 1, 'clipboard-read': 1 };
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = function (d) {
            if (d && denied[d.name]) { return Promise.resolve({ state: 'denied', onchange: null }); }
            return query(d);
        };
    }
    def(Notification, 'permission', 'denied');
    // window.outerWidth has an own accessor, so a prototype override is
    // shadowed; define on window itself to give the viewport a browser frame.
    try {
        Object.defineProperty(window, 'outerWidth', { get: function () { return window.innerWidth + 8; }, configurable: true });
        Object.defineProperty(window, 'outerHeight', { get: function () { return window.innerHeight + 85; }, configurable: true });
        Object.defineProperty(window, 'screenX', { get: function () { return 10; }, configurable: true });
        Object.defineProperty(window, 'screenY', { get: function () { return 10; }, configurable: true });
    } catch (e) {}
    if (navigator.connection) {
        def(navigator.connection, 'rtt', 100);
        def(navigator.connection, 'downlink', 1.3);
    }
}

async function stealthPrepare(context, page, browser) {
    const id = stealthIdentity(browser);
    const session = await context.newCDPSession(page);
    await session.send('Emulation.setUserAgentOverride', {
        userAgent: id.ua,
        acceptLanguage: 'en-US,en',
        platform: 'Linux x86_64',
        userAgentMetadata: id.metadata
    });
    return session;
}

// Akamai answers a denied client with a 403; a second attempt usually lands
// once the bot cookie has been handed out.
async function stealthGoto(page, url, options) {
    let response = await page.goto(url, options);
    if (response && response.status() === 403) {
        await page.waitForTimeout(1200).catch(function () {});
        response = await page.goto(url, options);
    }
    return response;
}
// Client-hint metadata for a custom userAgent string.  A CDP override with
// the UA string alone empties navigator.userAgentData and drops the Sec-Ch-Ua*
// headers, so Chrome version and platform are read back out of the string to
// keep the hints describing the same browser as the UA.
function identityForUserAgent(raw) {
    const s = String(raw || '');
    const chrome = s.match(/(?:Chrome|Chromium)\/(\d+(?:\.\d+)*)/);
    if (!chrome) { return null; }
    const full = chrome[1];
    const major = full.split('.')[0];
    const version = /\d+\.\d+\.\d+\.\d+/.test(full) ? full : (major + '.0.0.0');
    let platform = 'Linux', chPlatform = 'Linux x86_64', platformVersion = '', architecture = 'x86', bitness = '64', mobile = false;
    const win = s.match(/Windows NT (\d+)\.(\d+)/);
    const mac = s.match(/Mac OS X (\d+)[_.](\d+)(?:[_.](\d+))?/);
    const android = s.match(/Android (\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    const ios = s.match(/OS (\d+)[_.](\d+)(?:[_.](\d+))?/);
    if (win) {
        platform = 'Windows';
        chPlatform = 'Win32';
        platformVersion = { '10.0': '10.0.0', '6.3': '0.3.0', '6.2': '0.2.0', '6.1': '0.1.0' }[win[1] + '.' + win[2]] || '';
    } else if (mac) {
        platform = 'macOS';
        chPlatform = 'MacIntel';
        platformVersion = mac[1] + '.' + mac[2] + '.' + (mac[3] || '0');
        if (/arm64|aarch64/i.test(s)) { architecture = 'arm'; }
    } else if (android) {
        platform = 'Android';
        chPlatform = 'Linux armv8l';
        mobile = true;
        architecture = 'arm';
        bitness = '';
        platformVersion = android[1] + '.' + (android[2] || '0') + '.' + (android[3] || '0');
    } else if (/iPhone|iPad|iPod/.test(s) && ios) {
        platform = 'iOS';
        chPlatform = 'iPhone';
        mobile = true;
        architecture = 'arm';
        bitness = '';
        platformVersion = ios[1] + '.' + ios[2] + '.' + (ios[3] || '0');
    }
    return {
        ua: s,
        platform: chPlatform,
        metadata: {
            brands: [
                { brand: 'Google Chrome', version: major },
                { brand: 'Chromium', version: major },
                { brand: 'Not_A Brand', version: '8' }
            ],
            fullVersionList: [
                { brand: 'Google Chrome', version: version },
                { brand: 'Chromium', version: version },
                { brand: 'Not_A Brand', version: '8.0.0.0' }
            ],
            platform: platform,
            platformVersion: platformVersion,
            architecture: architecture,
            model: '',
            mobile: mobile,
            bitness: bitness,
            wow64: false
        }
    };
}

// --- vbrowser stealth (end) ---

RED.__vbrowserStealth = RED.__vbrowserStealth || {
    args: STEALTH_ARGS, mask: stealthMask, identity: stealthIdentity,
    prepare: stealthPrepare, goto: stealthGoto
};

// --- evalJavaScript --------------------------------------------------------
// Legacy nbrowser exposed removeTargetAttr() on every page (its preload
// defined it) so a script can stop anchors opening new windows. Keep the
// name and behaviour for flows ported from that node.
function legacyPageHelpers() {
    if (typeof window.removeTargetAttr !== 'function') {
        window.removeTargetAttr = function () {
            Array.prototype.forEach.call(document.getElementsByTagName('a'), function (a) {
                a.setAttribute('target', '');
            });
        };
    }
}

// What page.evaluate hands back has to survive JSON. Evaluate's normalizer
// turns DOM nodes, NodeLists, Sets/Maps and functions into readable values
// instead of Playwright's unserializable-node placeholder.
const EVAL_NORMALIZE = [
    'function __vbNorm(v) {',
    '    if (v === undefined || v === null) { return v; }',
    '    var t = typeof v;',
    '    if (t === "string") { return v.length > 100000 ? v.slice(0, 100000) + "…[truncated]" : v; }',
    '    if (t === "number" || t === "boolean") { return v; }',
    '    if (t === "bigint" || t === "symbol") { return String(v); }',
    '    if (t === "function") { return "[function " + (v.name || "anonymous") + "]"; }',
    '    if (v.nodeType === 1) { return "<" + String(v.tagName || "").toLowerCase() + (v.id ? "#" + v.id : "") + "> " + String(v.outerHTML || "").slice(0, 300); }',
    '    if (v.nodeType === 3) { return String(v.textContent || "").slice(0, 300); }',
    '    if (Array.isArray(v)) { return v.slice(0, 200).map(__vbNorm); }',
    '    if (typeof v.length === "number" && typeof v.item === "function") { return Array.prototype.slice.call(v, 0, 200).map(__vbNorm); }',
    '    if (typeof Set !== "undefined" && v instanceof Set) { return Array.from(v).slice(0, 200).map(__vbNorm); }',
    '    if (typeof Map !== "undefined" && v instanceof Map) { return Array.from(v.entries()).slice(0, 200).map(__vbNorm); }',
    '    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return String(v); }',
    '}'
].join('\n');

// Playwright prefixes errors with "page.evaluate:" and appends its own stack;
// the first line is the page's own error and the only part a toast can show.
function shortPageError(err) {
    const m = String((err && err.message) || err || 'evalJavaScript failed');
    return m.replace(/^page\.evaluate:\s*/, '').split('\n')[0];
}

async function previewEvalJavaScript(page, code) {
    const script = String(code == null ? '' : code);
    if (!script.trim()) { throw new Error('evalJavaScript needs a script'); }
    // Compiled here and injected through CDP, so a page CSP that forbids
    // eval() cannot block it. The direct eval inside keeps legacy nbrowser
    // behaviour: statements are allowed and the completion value of the last
    // expression is the result. Await a returned promise like Nightmare did.
    const body = 'return (async () => {\n' + EVAL_NORMALIZE + '\n' +
        'var v = eval(' + JSON.stringify(script) + ');\n' +
        'if (v && typeof v.then === "function") { v = await v; }\n' +
        'return __vbNorm(v);\n})()';
    const fn = new Function(body);
    let lastErr;
    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            return await page.evaluate(fn);
        } catch (err) {
            lastErr = err;
            const msg = String((err && err.message) || err || '');
            if (!/Execution context was destroyed|Cannot find context|Frame was detached/i.test(msg)) { throw err; }
            // A navigation started while evaluating; wait for the new document
            // and retry so the script runs against the page that replaced it.
            try { await page.waitForLoadState('domcontentloaded', { timeout: 15000 }); } catch (e) { }
            await new Promise(function (r) { setTimeout(r, 200); });
        }
    }
    throw lastErr;
}

function previewLog(text) {
    try { console.log('[vbrowser] ' + text); } catch (e) { /* ignore */ }
}

function intIn(value, min, max, dflt) {
    const n = parseInt(value, 10);
    if (!isFinite(n)) { return dflt; }
    return Math.min(max, Math.max(min, n));
}

// Typing helpers for the preview's insert/type methods.  The page-side
// editability check mirrors Playwright's fill(): input, textarea and
// contenteditable only (fill refuses <select> too), and disabled or readOnly
// elements are refused; a blank Selector needs a focused editable element.
// The page's focused element, for insert/type with a blank Selector.
async function focusedEditableError(page, method) {
    const ok = await page.evaluate(function () {
        var el = document.activeElement;
        if (!el) { return false; }
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'textarea') { return !el.disabled && !el.readOnly; }
        if (tag === 'input') {
            var t = (el.type || 'text').toLowerCase();
            if (['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden', 'image', 'range', 'color'].indexOf(t) !== -1) { return false; }
            return !el.disabled && !el.readOnly;
        }
        return !!el.isContentEditable;
    });
    if (!ok) {
        throw new Error(method + ' has no Selector and no editable element is focused; click an input in the preview or give a Selector');
    }
}

// A viewport point just outside the element's box, for real mouseOut and for
// re-entering an element the pointer is already over.  Top-left (1,1) is used
// unless the box covers it; then the box's column just below it, or above it
// when the box reaches the bottom edge.
// X and Y for the coordinate methods (mouseClick, mouseDoubleClick, moveTo):
// numbers from field1/field2, with the preview's usual refusal of runtime
// (msg/flow/global) values and of blanks or non-numbers.  names optionally
// replaces the X/Y field names used in the messages (viewport: Width/Height).
// Returns { X, Y } (or { <names> }) or { error } ready to hand back as the
// route's error.
function previewPoint(method, body, names) {
    const labels = (names && names.length === 2) ? names : ['X', 'Y'];
    const nums = {};
    const axes = [
        [labels[0], (body && body.field1 != null) ? String(body.field1) : '', String((body && body.field1Type) || 'str').trim()],
        [labels[1], (body && body.field2 != null) ? String(body.field2) : '', String((body && body.field2Type) || 'str').trim()]
    ];
    for (const axis of axes) {
        const name = axis[0], value = axis[1].trim(), type = axis[2];
        if (type === 'msg' || type === 'flow' || type === 'global') {
            return {
                error: method + ': ' + name + ' is taken from ' + type + '.' + (value || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a number here'
            };
        }
        if (value === '' || !isFinite(Number(value))) {
            return { error: method + ': ' + name + ' must be a number (got ' + (value === '' ? 'nothing' : '"' + value + '"') + ')' };
        }
        nums[name] = Number(value);
    }
    return nums;
}

async function pointerOffPoint(page, loc) {
    const vp = page.viewportSize() || { width: 1280, height: 900 };
    let tx = 1, ty = 1;
    const box = await loc.boundingBox();
    if (box && tx >= box.x && tx <= box.x + box.width && ty >= box.y && ty <= box.y + box.height) {
        tx = Math.round(Math.max(0, Math.min(vp.width - 1, box.x + box.width / 2)));
        const below = Math.round(box.y + box.height + 8);
        ty = (below < vp.height) ? below : Math.max(0, Math.round(box.y - 8));
    }
    return { x: tx, y: ty };
}

function armPreviewWatchdog() {
    if (preview.timer) { clearTimeout(preview.timer); }
    preview.timer = setTimeout(function () {
        if (!preview.pending) { closePreview('idle timeout'); }
    }, PREVIEW_IDLE_MS);
    if (preview.timer.unref) { preview.timer.unref(); }
}

function closePreview(reason) {
    if (preview.timer) { clearTimeout(preview.timer); preview.timer = null; }
    preview.pending = null;
    preview.url = null;
    preview.headers = null;
    preview.headersUrl = null;
    preview.headersSeq = 0;
    preview.extraHeaders = null;
    preview.uaSession = null;
    const browser = preview.browser;
    preview.browser = null;
    preview.context = null;
    preview.page = null;
    if (!browser) { return Promise.resolve(); }
    previewLog('closing preview browser (' + reason + ')');
    return browser.close().catch(function (err) {
        previewLog('failed to close preview browser: ' + err.message);
    });
}

// Open (or reuse) the shared preview browser and show opts.url.
function openPreview(opts) {
    if (preview.pending) { return preview.pending; }

    const width = intIn(opts && opts.width, 320, 3840, 1280);
    const height = intIn(opts && opts.height, 240, 2160, 900);
    const requested = (opts && typeof opts.url === 'string' && /^https?:\/\//i.test(opts.url)) ? opts.url : PREVIEW_HOME;

    const work = (async function () {
        if (!preview.browser || !preview.browser.isConnected()) {
            await closePreview('relaunch');
            previewLog('launching preview browser ' + width + 'x' + height);
            preview.browser = await chromium.launch({
                headless: true,
                args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-features=Translate'].concat(STEALTH_ARGS)
            });
            preview.browser.on('disconnected', function () {
                preview.browser = null;
                preview.page = null;
                preview.url = null;
            });
            preview.context = await preview.browser.newContext({
                viewport: { width: width, height: height },
                ignoreHTTPSErrors: true,
                deviceScaleFactor: 1
            });
            await preview.context.addInitScript(stealthMask);
            await preview.context.addInitScript(legacyPageHelpers);
            preview.extraHeaders = null;
            preview.page = await preview.context.newPage();
            await stealthPrepare(preview.context, preview.page, preview.browser);
            preview.page.on('crash', function () { closePreview('page crash'); });
            // Remember the main-frame navigation response so getHeaders can
            // answer with the headers the browser actually received for the
            // document on screen (allHeaders includes Set-Cookie).
            const pg = preview.page;
            let navSeq = 0;
            preview.headers = null;
            preview.headersUrl = null;
            preview.headersSeq = 0;
            pg.on('response', function (resp) {
                try {
                    if (!resp.request().isNavigationRequest() || resp.frame() !== pg.mainFrame()) { return; }
                    const seq = ++navSeq;
                    resp.allHeaders().then(function (all) {
                        if (seq < preview.headersSeq) { return; }
                        preview.headersSeq = seq;
                        preview.headers = all;
                        preview.headersUrl = resp.url();
                    }).catch(function () {});
                } catch (e) { /* ignore */ }
            });
        } else {
            const vp = preview.page.viewportSize() || {};
            if (vp.width !== width || vp.height !== height) {
                await preview.page.setViewportSize({ width: width, height: height });
            }
        }

        if (preview.url !== requested) {
            preview.url = requested;
            try {
                await stealthGoto(preview.page, requested, { waitUntil: 'domcontentloaded', timeout: 30000 });
            } catch (err) {
                // leave the browser on whatever Chrome shows (error page) so the
                // panel still samples something useful
                previewLog('goto ' + requested + ' failed: ' + err.message);
            }
        }
        return preview.page;
    })();

    preview.pending = work;
    return work.then(function (page) {
        preview.pending = null;
        return page;
    }, function (err) {
        preview.pending = null;
        throw err;
    });
}

// One sample: a viewport JPEG of what the browser is showing right now.
async function samplePreview() {
    armPreviewWatchdog();
    const page = preview.page;
    if (!page) { throw new Error('preview browser is not open'); }
    const buf = await page.screenshot({ type: 'jpeg', quality: 72, animations: 'disabled', caret: 'hide' });
    const vp = page.viewportSize() || {};
    return {
        shot: buf.toString('base64'),
        mime: 'image/jpeg',
        url: page.url(),
        title: await page.title().catch(function () { return ''; }),
        width: vp.width,
        height: vp.height,
        ts: Date.now()
    };
}

// Run one method from the panel's Preview tab against the preview page.
// gotoURL is the first one wired up; anything else is reported back as not
// implemented rather than quietly doing nothing.
async function runPreviewMethod(body) {
    const page = preview.page;
    if (!page) { throw new Error('preview browser is not open'); }

    const method = String((body && body.method) || '').trim();
    const field1 = (body && body.field1 != null) ? String(body.field1) : '';

    // goBack steps the shared browser's own history, the same as its back
    // button; page.goBack() answers null when there is nowhere to go.
    // goForward is the other history step, the browser's forward button.
    // evalJavaScript: run the Script field the way legacy nbrowser did
    // (eval in the page, completion value returned).
    if (method === 'evalJavaScript') {
        armPreviewWatchdog();
        try {
            const result = await previewEvalJavaScript(page, field1);
            return {
                url: page.url(),
                title: await page.title().catch(function () { return ''; }),
                result: result
            };
        } catch (err) {
            previewLog('evalJavaScript failed: ' + err.message);
            return { url: page.url(), error: shortPageError(err) };
        }
    }

    // check: set a checkbox or radio's checked state. Playwright's
    // setChecked(true/false) clicks only when a change is needed, waits for
    // the element to be actionable and fails loudly on a non-checkable one.
    // The Checked field is a typedInput: a bool literal ("true"/"false") or
    // msg/flow/global to take the value from at runtime. The preview has no
    // message or node context, so a runtime expression is refused with an
    // explanation instead of guessing. Older configs kept the state in combo1.
    if (method === 'check') {
        const selector = field1.trim();
        if (!selector) { throw new Error('check needs a selector'); }
        const stateType = String((body && body.field2Type) || 'bool').trim();
        const stateValue = String((body && body.field2 != null) ? body.field2 : '').trim();
        const legacy = (body && body.combo1 != null && body.combo1 !== '') ? String(body.combo1).trim() : '';
        if (stateType === 'msg' || stateType === 'flow' || stateType === 'global') {
            const name = stateValue || '(no property)';
            return {
                url: page.url(),
                error: 'check: Checked is taken from ' + stateType + '.' + name +
                    ' at runtime; the preview has no message or context, so use a true/false literal here'
            };
        }
        const lit = (stateValue || legacy || 'true').toLowerCase();
        if (lit !== 'true' && lit !== 'false') {
            return { url: page.url(), error: 'check: Checked must be true or false (got "' + (stateValue || legacy) + '")' };
        }
        const want = lit === 'true';
        armPreviewWatchdog();
        try {
            await page.locator(selector).first().setChecked(want, { timeout: 10000 });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('check failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // Cookie methods act on the shared browser's cookie jar, not
    // document.cookie, so httpOnly and secure cookies are included and the
    // page's own URL decides which cookies apply. A blank Name on clearCookie
    // clears every cookie in the preview (legacy cookies.clearAll); a blank
    // Name on getCookie answers the "a=1; b=2" line the page would send.
    if (method === 'getCookie') {
        armPreviewWatchdog();
        try {
            const name = field1.trim();
            const cookies = await page.context().cookies(page.url());
            if (!name) {
                return {
                    url: page.url(),
                    result: cookies.map(function (c) { return c.name + '=' + c.value; }).join('; ')
                };
            }
            const hit = cookies.filter(function (c) { return c.name === name; }).pop();
            return { url: page.url(), result: hit ? hit.value : '' };
        } catch (err) {
            previewLog('getCookie failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    if (method === 'setCookie') {
        const name = field1.trim();
        if (!name) { throw new Error('setCookie needs a cookie name'); }
        const valueType = String((body && body.field2Type) || 'str').trim();
        const value = (body && body.field2 != null) ? String(body.field2) : '';
        // The Value field may be typed as msg/flow/global to come from the
        // runtime; the preview has no message or context, so refuse instead
        // of writing the property path into the cookie jar as a literal.
        if (valueType === 'msg' || valueType === 'flow' || valueType === 'global') {
            return {
                url: page.url(),
                error: 'setCookie: Value is taken from ' + valueType + '.' + (value || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a plain value here'
            };
        }
        armPreviewWatchdog();
        try {
            // Session cookie on the page's own host, path '/', the same scope
            // as document.cookie = name + '=' + value + '; path=/'.
            await page.context().addCookies([{ name: name, value: value, url: page.url() }]);
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('setCookie failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    if (method === 'clearCookie') {
        armPreviewWatchdog();
        const name = field1.trim();
        try {
            const ctx = page.context();
            if (!name) {
                await ctx.clearCookies();
                return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
            }
            const cookies = (await ctx.cookies()).filter(function (c) { return c.name === name; });
            // Playwright has no single-cookie delete: expire each match in place
            // (same domain and path) so other cookies are untouched.
            const past = Math.floor(Date.now() / 1000) - 86400;
            for (const c of cookies) {
                await ctx.addCookies([{
                    name: c.name,
                    value: '',
                    domain: c.domain,
                    path: c.path,
                    expires: past
                }]);
            }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('clearCookie failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // getHeaders: the HTTP response headers of the document the preview is
    // showing, captured from the main-frame navigation response as the
    // browser saw them (allHeaders includes Set-Cookie). Returned as the
    // headers object so the panel's toast shows a serialized preview.
    if (method === 'getHeaders') {
        armPreviewWatchdog();
        const want = page.url().split('#')[0];
        const got = (preview.headersUrl || '').split('#')[0];
        if (!preview.headers || got !== want) {
            return { url: page.url(), error: 'getHeaders: no response headers captured for this page yet' };
        }
        return { url: page.url(), result: preview.headers };
    }

    // getHTML: inner HTML of the first element matching Selector, or the
    // whole document's outer HTML when Selector is blank (legacy nbrowser).
    // A locator is used instead of document.querySelector so selectors from
    // the Inspect tool that cross open shadow roots resolve, and so a late
    // element can be waited for.
    if (method === 'getHTML') {
        const selector = field1.trim();
        armPreviewWatchdog();
        try {
            if (!selector) {
                const html = await page.evaluate(function () { return document.documentElement.outerHTML; });
                return { url: page.url(), result: html };
            }
            const html = await page.locator(selector).first().innerHTML({ timeout: 5000 });
            return { url: page.url(), result: html };
        } catch (err) {
            previewLog('getHTML failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // getText: rendered inner text of the first element matching Selector,
    // or the whole document's outerText when Selector is blank (legacy
    // nbrowser). innerText collapses whitespace and hides display:none
    // content, which is what a person reads on the page; the locator form
    // also resolves selectors that cross open shadow roots.
    if (method === 'getText') {
        const selector = field1.trim();
        armPreviewWatchdog();
        try {
            if (!selector) {
                const text = await page.evaluate(function () { return document.documentElement.outerText; });
                return { url: page.url(), result: text };
            }
            const text = await page.locator(selector).first().innerText({ timeout: 5000 });
            return { url: page.url(), result: text };
        } catch (err) {
            previewLog('getText failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // getAttributes: an object of the matching element's attributes
    // ({href, title, ...}); an array of those objects when the selector
    // matches more than one element, null when nothing matches.
    if (method === 'getAttributes') {
        const selector = field1.trim();
        if (!selector) {
            return { url: page.url(), error: 'getAttributes needs a selector' };
        }
        armPreviewWatchdog();
        try {
            const list = await page.locator(selector).evaluateAll(function (els) {
                return els.map(function (el) {
                    const o = {};
                    for (let i = 0; i < el.attributes.length; i++) {
                        o[el.attributes[i].name] = el.attributes[i].value;
                    }
                    return o;
                });
            });
            return { url: page.url(), result: list };
        } catch (err) {
            previewLog('getAttributes failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // getReadability: Mozilla Readability's article object for the page on
    // screen ({title, byline, content, textContent, excerpt, ...}). The
    // libraries load on first use and are cached by Node; pages over 2 MB are
    // refused because parsing one in this shared process costs hundreds of MB.
    if (method === 'getReadability') {
        armPreviewWatchdog();
        try {
            const html = await page.content();
            if (html.length > 2 * 1024 * 1024) {
                return {
                    url: page.url(),
                    error: 'getReadability: page HTML is ' + (html.length / 1048576).toFixed(1) +
                        ' MB; the preview extractor accepts up to 2 MB'
                };
            }
            const { parseHTML } = require('linkedom');
            const { Readability } = require('@mozilla/readability');
            const article = new Readability(parseHTML(html).document).parse();
            if (!article) {
                return { url: page.url(), error: 'getReadability: no article content found on this page' };
            }
            return { url: page.url(), result: article };
        } catch (err) {
            previewLog('getReadability failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // getURL: the address the preview page is on right now.
    if (method === 'getURL') {
        armPreviewWatchdog();
        return { url: page.url(), result: page.url() };
    }

    // isPresent / isVisible: instant DOM checks (no auto-wait) on the first
    // element matching Selector; Playwright's locator engine resolves CSS
    // through open shadow roots. isVisible answers false for a missing
    // element; a bad or blank selector is an error for both.
    if (method === 'isPresent' || method === 'isVisible') {
        const selector = field1.trim();
        if (!selector) { throw new Error(method + ' needs a selector'); }
        armPreviewWatchdog();
        try {
            const result = (method === 'isPresent')
                ? (await page.locator(selector).count()) > 0
                : await page.locator(selector).first().isVisible();
            return { url: page.url(), result: result };
        } catch (err) {
            previewLog(method + ' failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // header: add a request-header override for every HTTP request the preview
    // browser makes from now on (Nightmare's header()). A blank Name resets
    // all overrides. Playwright's setExtraHTTPHeaders replaces the whole set,
    // so the map is kept in preview.extraHeaders and re-applied on each call.
    if (method === 'header') {
        const name = field1.trim();
        armPreviewWatchdog();
        try {
            const ctx = page.context();
            if (!name) {
                preview.extraHeaders = null;
                await ctx.setExtraHTTPHeaders({});
                return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
            }
            const valueType = String((body && body.field2Type) || 'str').trim();
            const value = (body && body.field2 != null) ? String(body.field2) : '';
            if (valueType === 'msg' || valueType === 'flow' || valueType === 'global') {
                return {
                    url: page.url(),
                    error: 'header: Value is taken from ' + valueType + '.' + (value || '(no property)') +
                        ' at runtime; the preview has no message or context, so use a plain value here'
                };
            }
            preview.extraHeaders = preview.extraHeaders || {};
            preview.extraHeaders[name] = value;
            await ctx.setExtraHTTPHeaders(preview.extraHeaders);
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('header failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // mouseClick / mouseDoubleClick: synthetic clicks at viewport pixels
    // (CSS pixels from the top-left of the visible page, i.e. the browser's
    // own 1280x900 window -- the preview image is the same viewport scaled to
    // fit the panel).  page.mouse.click/dblclick do no actionability checks
    // and never scroll, like legacy nbrowser's coordinate clicks.
    if (method === 'mouseClick' || method === 'mouseDoubleClick') {
        const pt = previewPoint(method, body);
        if (pt.error) { return { url: page.url(), error: pt.error }; }
        armPreviewWatchdog();
        try {
            if (method === 'mouseClick') {
                await page.mouse.click(pt.X, pt.Y);
            } else {
                await page.mouse.dblclick(pt.X, pt.Y);
            }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog(method + ' failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // moveTo: move the pointer to viewport pixels without pressing anything
    // (page.mouse.move).  It still fires real mousemove events and updates CSS
    // :hover, with mouseover/mouseenter and mouseout/mouseleave as the pointer
    // enters and leaves elements.  Like the legacy moveTo it takes a single
    // jump (Playwright's optional interpolated steps are not exposed here).
    if (method === 'moveTo') {
        const pt = previewPoint(method, body);
        if (pt.error) { return { url: page.url(), error: pt.error }; }
        armPreviewWatchdog();
        try {
            await page.mouse.move(pt.X, pt.Y);
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('moveTo failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // mouse: legacy selector + event pair via real pointer events.  click is
    // locator.click (scrolls into view, waits for actionability); mouseOver
    // is hover (real mouseover/mouseenter/mousemove); mouseDown/mouseUp hover
    // then press/release the left button (leaving it held until mouseUp);
    // mouseOut hovers first so the pointer is on the element, then moves it
    // just outside the element's box -- Playwright has no hover-out call and
    // dispatchEvent('mouseout') would be a synthetic single event with no
    // mouseleave and no pointer movement.
    if (method === 'mouse') {
        const selector = field1.trim();
        if (!selector) { throw new Error('mouse needs a selector'); }
        const wanted = String((body && body.combo1 != null) ? body.combo1 : '').trim() || 'click';
        const events = ['click', 'rightClick', 'mouseDown', 'mouseUp', 'mouseOut', 'mouseOver'];
        const event = events.filter(function (e) { return e.toLowerCase() === wanted.toLowerCase(); })[0];
        if (!event) {
            return {
                url: page.url(),
                error: 'mouse: unknown Event "' + wanted + '" (choose ' + events.join(', ') + ')'
            };
        }
        armPreviewWatchdog();
        try {
            const loc = page.locator(selector).first();
            if (event === 'click') {
                await loc.click({ timeout: 10000 });
            } else if (event === 'rightClick') {
                await loc.click({ button: 'right', timeout: 10000 });
            } else if (event === 'mouseOver') {
                // hover fires nothing when the pointer is already over the
                // element (e.g. right after mouseClick or a previous
                // mouseOver), so watch for the mouseover and, if none came,
                // step the pointer off the box and hover in again.
                await loc.evaluate(function (el) {
                    el.__vbOver = 0;
                    el.__vbOverHandler = function () { el.__vbOver = 1; };
                    el.addEventListener('mouseover', el.__vbOverHandler, true);
                });
                await loc.hover({ timeout: 10000 });
                const entered = await loc.evaluate(function (el) {
                    el.removeEventListener('mouseover', el.__vbOverHandler, true);
                    const v = el.__vbOver;
                    delete el.__vbOverHandler;
                    delete el.__vbOver;
                    return v;
                });
                if (!entered) {
                    const off = await pointerOffPoint(page, loc);
                    await page.mouse.move(off.x, off.y);
                    await loc.hover({ timeout: 10000 });
                }
            } else if (event === 'mouseDown' || event === 'mouseUp') {
                await loc.hover({ timeout: 10000 });
                if (event === 'mouseDown') { await page.mouse.down(); } else { await page.mouse.up(); }
            } else {
                // mouseOut: hover puts the pointer on the element, then step
                // just off its box so the page sees a real mouseout.
                await loc.hover({ timeout: 10000 });
                const off = await pointerOffPoint(page, loc);
                await page.mouse.move(off.x, off.y);
            }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('mouse failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // insert / type: text entry, matching legacy nbrowser's pair.  With a
    // Selector, insert fills the element in one go (Playwright fill: focus +
    // input event, no key events, replaces the value) and type sends real
    // keydown/keypress/keyup per character (pressSequentially, which appends
    // at the caret).  With a blank Selector both act on the focused element
    // instead: insertText at the caret for insert, keyboard typing for type --
    // handy right after clicking a field via the preview.  Playwright's
    // pressSequentially does not refuse a non-editable match (the keys land on
    // whatever was focused before), so the element is checked first.
    if (method === 'insert' || method === 'type') {
        const selector = field1.trim();
        const content = (body && body.field2 != null) ? String(body.field2) : '';
        const valueType = String((body && body.field2Type) || 'str').trim();
        const verb = (method === 'insert') ? 'Content' : 'Text';
        if (valueType === 'msg' || valueType === 'flow' || valueType === 'global') {
            return {
                url: page.url(),
                error: method + ': ' + verb + ' is taken from ' + valueType + '.' + (content || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a plain value here'
            };
        }
        armPreviewWatchdog();
        try {
            if (!selector) {
                await focusedEditableError(page, method);
                if (method === 'insert') {
                    await page.keyboard.insertText(content);
                } else {
                    const tokens = vbTypeTokens(content);
                    if (tokens.some(function (t) { return t.key; })) { await vbTypeTokensInto(page, tokens); }
                    else { await page.keyboard.type(content); }
                }
            } else {
                const loc = page.locator(selector).first();
                await loc.waitFor({ state: 'attached', timeout: 5000 });
                const editable = await loc.evaluate(function (el) {
                    var tag = (el.tagName || '').toLowerCase();
                    if (tag === 'textarea') { return !el.disabled && !el.readOnly; }
                    if (tag === 'input') {
                        var t = (el.type || 'text').toLowerCase();
                        if (['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden', 'image', 'range', 'color'].indexOf(t) !== -1) { return false; }
                        return !el.disabled && !el.readOnly;
                    }
                    return !!el.isContentEditable;
                });
                if (!editable) {
                    return {
                        url: page.url(),
                        error: method + ': ' + selector + ' is not an editable element (input, textarea or contenteditable)'
                    };
                }
                if (method === 'insert') {
                    await loc.fill(content, { timeout: 5000 });
                } else {
                    const tokens = vbTypeTokens(content);
                    if (tokens.some(function (t) { return t.key; })) {
                        await loc.focus();
                        await vbTypeTokensInto(page, tokens);
                    } else {
                        await loc.pressSequentially(content, { timeout: 5000 });
                    }
                }
            }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog(method + ' failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    if (method === 'goForward') {
        armPreviewWatchdog();
        try {
            const resp = await page.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 });
            preview.url = page.url();
            if (!resp) { return { url: page.url(), error: 'no page to go forward to' }; }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('goForward failed: ' + err.message);
            preview.url = page.url();
            return { url: page.url(), error: err.message };
        }
    }

    if (method === 'goBack') {
        armPreviewWatchdog();
        try {
            const resp = await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
            preview.url = page.url();
            if (!resp) { return { url: page.url(), error: 'no page to go back to' }; }
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('goBack failed: ' + err.message);
            preview.url = page.url();
            return { url: page.url(), error: err.message };
        }
    }

    if (method === 'gotoURL') {
        const url = field1.trim();
        if (!/^https?:\/\//i.test(url)) { throw new Error('gotoURL needs an http(s) URL'); }
        armPreviewWatchdog();
        try {
            await stealthGoto(page, url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (err) {
            // Chrome is sitting on its own error page; sample that and say why.
            previewLog('goto ' + url + ' failed: ' + err.message);
            preview.url = page.url();
            return { url: page.url(), error: err.message };
        }
        preview.url = page.url();
        return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
    }

    // wait: Selector waits for that element to become visible, up to Seconds
    // (returning as soon as it appears); a blank Selector sleeps Seconds. The
    // preview refuses msg/flow/global Seconds because it has no message/context.
    if (method === 'wait') {
        const selector = field1.trim();
        const rawSec = String((body && body.field2 != null) ? body.field2 : '').trim();
        const secType = String((body && body.field2Type) || 'num').trim();
        if (secType === 'msg' || secType === 'flow' || secType === 'global') {
            return { url: page.url(), error: 'wait: Seconds is taken from ' + secType + '.' + (rawSec || '(no property)') + ' at runtime; the preview has no message or context, so use a number here' };
        }
        let seconds = 10;
        if (rawSec !== '') {
            seconds = Number(rawSec);
            if (!isFinite(seconds)) {
                return { url: page.url(), error: 'wait: Seconds must be a number (got "' + rawSec + '")' };
            }
            if (seconds < 0 || seconds > 300) {
                return { url: page.url(), error: 'wait: Seconds must be between 0 and 300 (got ' + seconds + ')' };
            }
        }
        armPreviewWatchdog();
        if (!selector) {
            if (seconds > 0) {
                await new Promise(function (resolve) { setTimeout(resolve, Math.round(seconds * 1000)); });
            }
            preview.url = page.url();
            return { url: page.url() };
        }
        try {
            await page.locator(selector).first().waitFor({ state: 'visible', timeout: Math.max(1, Math.round(seconds * 1000)) });
        } catch (err) {
            preview.url = page.url();
            return { url: page.url(), error: 'wait: selector "' + selector + '" did not become visible within ' + seconds + 's' };
        }
        preview.url = page.url();
        return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
    }

    // refresh reloads the current page, the browser's reload button; it
    // takes no fields and acts on the page it is showing.
    if (method === 'refresh') {
        armPreviewWatchdog();
        try {
            await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
        } catch (err) {
            previewLog('refresh failed: ' + err.message);
            preview.url = page.url();
            return { url: page.url(), error: err.message };
        }
        preview.url = page.url();
        return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
    }

    // saveAs writes the page under ~/vbrowser, i.e. the account running
    // Node-RED's home folder (os.homedir(), /home/testuser/vbrowser here), not
    // its working directory or userDir -- keeping files out of the
    // web-served app folder.  The folder is created on demand.  An absolute
    // filename is taken as given.  png and
    // jpeg are viewport screenshots; pdf is a printable page.  The format's
    // extension is appended when the filename has none.
    if (method === 'saveAs') {
        const fs = require('node:fs');
        const path = require('node:path');
        const rawName = String(field1 == null ? '' : field1).trim();
        const nameType = String(body.field1Type || 'str').trim();
        if (nameType === 'msg' || nameType === 'flow' || nameType === 'global') {
            return { url: page.url(), error: 'saveAs: File is taken from ' + nameType + '.' + (rawName || '(no property)') + ' at runtime; the preview has no message or context, so use a filename here' };
        }
        if (rawName === '') {
            return { url: page.url(), error: 'saveAs: File must be a filename (got nothing)' };
        }
        const rawFormat = (String((body && body.combo1 != null) ? body.combo1 : '').trim().toLowerCase() || 'png (viewport)');
        let format = rawFormat;
        let fullPage = false;
        if (format === 'png (viewport)' || format === 'png') { format = 'png'; }
        else if (format === 'jpeg (viewport)' || format === 'jpeg' || format === 'jpg') { format = 'jpeg'; }
        else if (format === 'png (full page)') { format = 'png'; fullPage = true; }
        else if (format === 'jpeg (full page)' || format === 'jpg (full page)') { format = 'jpeg'; fullPage = true; }
        else if (format === 'pdf') { format = 'pdf'; }
        else {
            return { url: page.url(), error: 'saveAs: Format must be png (viewport), jpeg (viewport), png (full page), jpeg (full page) or pdf (got "' + rawFormat + '")' };
        }
        if (/[\/\\]$/.test(rawName)) {
            return { url: page.url(), error: 'saveAs: File must be a filename, not a folder' };
        }
        const ext = (format === 'jpeg') ? '.jpg' : '.' + format;
        const os = require('node:os');
        const baseDir = path.resolve(os.homedir(), 'vbrowser');
        const absolute = path.isAbsolute(rawName);
        let target = path.resolve(absolute ? rawName : path.join(baseDir, rawName));
        if (!absolute) {
            const rel = path.relative(baseDir, target);
            if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
                return { url: page.url(), error: 'saveAs: File must stay inside ' + baseDir + ' (use an absolute path for elsewhere)' };
            }
        }
        if (!path.extname(target)) { target += ext; }
        const dir = path.dirname(target);
        try {
            fs.mkdirSync(dir, { recursive: true });
        } catch (err) {
            return { url: page.url(), error: 'saveAs: cannot create ' + dir + ': ' + String(err.message).split('\n')[0] };
        }
        armPreviewWatchdog();
        try {
            if (format === 'pdf') {
                await page.pdf({ path: target, printBackground: true });
            } else {
                await page.screenshot({ path: target, type: (format === 'jpeg') ? 'jpeg' : 'png', fullPage: fullPage });
            }
        } catch (err) {
            previewLog('saveAs failed: ' + err.message);
            return { url: page.url(), error: 'saveAs: ' + String(err.message).split('\n')[0] };
        }
        preview.url = page.url();
        return { url: page.url(), result: target };
    }

    // saveToPNG / saveToJPEG: screenshot of the first element matching
    // Selector, saved using the same File rules as saveAs.
    if (method === 'saveToPNG' || method === 'saveToJPEG') {
        const fs = require('node:fs');
        const path = require('node:path');
        const os = require('node:os');
        const isJpeg = (method === 'saveToJPEG');
        const selector = field1.trim();
        if (!selector) {
            return { url: page.url(), error: method + ' needs a selector' };
        }
        const rawName = String((body && body.field2 != null) ? body.field2 : '').trim();
        const nameType = String((body && body.field2Type) || 'str').trim();
        if (nameType === 'msg' || nameType === 'flow' || nameType === 'global') {
            return { url: page.url(), error: method + ': File is taken from ' + nameType + '.' + (rawName || '(no property)') + ' at runtime; the preview has no message or context, so use a filename here' };
        }
        if (rawName === '') {
            return { url: page.url(), error: method + ': File must be a filename (got nothing)' };
        }
        if (/[\/\\]$/.test(rawName)) {
            return { url: page.url(), error: method + ': File must be a filename, not a folder' };
        }
        const ext = isJpeg ? '.jpg' : '.png';
        const baseDir = path.resolve(os.homedir(), 'vbrowser');
        const absolute = path.isAbsolute(rawName);
        let target = path.resolve(absolute ? rawName : path.join(baseDir, rawName));
        if (!absolute) {
            const rel = path.relative(baseDir, target);
            if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
                return { url: page.url(), error: method + ': File must stay inside ' + baseDir + ' (use an absolute path for elsewhere)' };
            }
        }
        if (!path.extname(target)) { target += ext; }
        try {
            fs.mkdirSync(path.dirname(target), { recursive: true });
        } catch (err) {
            return { url: page.url(), error: method + ': cannot create ' + path.dirname(target) + ': ' + String(err.message).split('\n')[0] };
        }
        armPreviewWatchdog();
        try {
            await page.locator(selector).first().screenshot({ path: target, type: isJpeg ? 'jpeg' : 'png', timeout: 15000 });
        } catch (err) {
            previewLog(method + ' failed: ' + err.message);
            return { url: page.url(), error: method + ': ' + String(err.message).split('\n')[0] };
        }
        preview.url = page.url();
        return { url: page.url(), result: target };
    }

    // keyPress: press a key or combination on the focused page or on the
    // first element matching Selector.
    if (method === 'keyPress') {
        const keys = ['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Insert', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Shift', 'Control', 'Alt', 'Meta', 'Shift+Tab', 'Control+A', 'Control+C', 'Control+V', 'Control+X', 'Meta+A'];
        const selector = field1.trim();
        const raw = (body && body.combo1 != null) ? String(body.combo1).trim() : '';
        const want = (raw === '' ? 'Enter' : raw);
        const key = keys.find(function (k) { return k.toLowerCase() === want.toLowerCase(); });
        if (!key) {
            return { url: page.url(), error: 'keyPress: Keys must be one of ' + keys.join(', ') + ' (got "' + raw + '")' };
        }
        armPreviewWatchdog();
        try {
            if (selector) {
                await page.locator(selector).first().press(key, { timeout: 5000 });
            } else {
                await page.keyboard.press(key);
            }
        } catch (err) {
            previewLog('keyPress failed: ' + err.message);
            return { url: page.url(), error: 'keyPress: ' + String((err && err.message) || err).split('\n')[0] };
        }
        preview.url = page.url();
        return { url: page.url() };
    }

    // scrollTo: scroll the document to absolute CSS pixels from its top-left
    // (legacy nbrowser's scrollTo top/left).  Playwright has no scrollTo call,
    // so window.scrollTo does it: behavior 'instant' (overrides a CSS
    // scroll-behavior:smooth), whole pixels only, and clamped by the browser
    // at the document edges.
    if (method === 'scrollTo') {
        const pt = previewPoint(method, body);
        if (pt.error) { return { url: page.url(), error: pt.error }; }
        if (!Number.isInteger(pt.X) || !Number.isInteger(pt.Y)) {
            return {
                url: page.url(),
                error: 'scrollTo: X and Y must be whole numbers (got ' + pt.X + ', ' + pt.Y + ')'
            };
        }
        armPreviewWatchdog();
        try {
            await page.evaluate(function (xy) {
                window.scrollTo({ left: xy.x, top: xy.y, behavior: 'instant' });
            }, { x: pt.X, y: pt.Y });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('scrollTo failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // scrollIntoView: scroll the first element matching Selector into view
    // (Playwright's scrollIntoViewIfNeeded: waits for the element to be
    // attached, then lets the browser scroll the nearest scroll container the
    // least distance needed to show it).
    if (method === 'scrollIntoView') {
        const selector = field1.trim();
        if (!selector) { return { url: page.url(), error: 'scrollIntoView needs a selector' }; }
        armPreviewWatchdog();
        try {
            const loc = page.locator(selector).first();
            await loc.waitFor({ state: 'attached', timeout: 5000 });
            await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('scrollIntoView failed: ' + err.message);
            const msg = String((err && err.message) || err).split('\n')[0];
            return {
                url: page.url(),
                error: /Timeout/i.test(msg) ? 'scrollIntoView: selector "' + selector + '" not found' : msg
            };
        }
    }

    // select: choose an option in a <select>.  Playwright's selectOption
    // matches the option's value attribute (legacy nbrowser's [value=option])
    // and falls back to its visible label, waits for the select to be
    // actionable, then fires input/change the way a user pick does.  Value is
    // a plain string here; msg/flow/global bindings belong to the runtime and
    // are refused in the preview, which has no message or context.
    if (method === 'select') {
        const selector = field1.trim();
        if (!selector) { return { url: page.url(), error: 'select needs a selector' }; }
        const valueType = String((body && body.field2Type) || 'str').trim();
        const value = (body && body.field2 !== undefined && body.field2 !== null) ? String(body.field2) : '';
        if (valueType === 'msg' || valueType === 'flow' || valueType === 'global') {
            return {
                url: page.url(),
                error: 'select: Value is taken from ' + valueType + '.' + (value || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a plain value here'
            };
        }
        if (value === '') {
            return { url: page.url(), error: 'select: Value is empty (enter the option value)' };
        }
        armPreviewWatchdog();
        try {
            await page.locator(selector).first().selectOption(value, { timeout: 10000 });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('select failed: ' + err.message);
            const msg = String((err && err.message) || err).split('\n')[0];
            return {
                url: page.url(),
                error: /Timeout|did not find/i.test(msg)
                    ? 'select: option "' + value + '" not found in ' + selector
                    : msg
            };
        }
    }

    // upload: set the files on an input[type=file] element (legacy nbrowser's
    // upload: selector + file path).  Playwright's setInputFiles puts the path
    // straight into the page's file input (no OS dialog), waits for the input
    // to be actionable, and fires input/change the way a user pick does.  The
    // path is read by the server, not the browser: a relative path is taken
    // from the Node-RED account's home folder (os.homedir(), /home/testuser
    // here -- so hello.txt is /home/testuser/hello.txt), an absolute path is
    // taken as given, the same rule saveAs uses for its base folder.
    if (method === 'upload') {
        const selector = field1.trim();
        if (!selector) { return { url: page.url(), error: 'upload needs a selector' }; }
        const fileType = String((body && body.field2Type) || 'str').trim();
        const rawFile = (body && body.field2 !== undefined && body.field2 !== null) ? String(body.field2).trim() : '';
        if (fileType === 'msg' || fileType === 'flow' || fileType === 'global') {
            return {
                url: page.url(),
                error: 'upload: File is taken from ' + fileType + '.' + (rawFile || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a path here'
            };
        }
        if (rawFile === '') {
            return { url: page.url(), error: 'upload: File is empty (enter the file path)' };
        }
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const baseDir = path.resolve(os.homedir());
        const target = path.resolve(path.isAbsolute(rawFile) ? rawFile : path.join(baseDir, rawFile));
        try {
            if (!fs.statSync(target).isFile()) {
                return { url: page.url(), error: 'upload: "' + target + '" is not a file' };
            }
        } catch (err) {
            return {
                url: page.url(),
                error: 'upload: file "' + target + '" does not exist on the Node-RED server' +
                    (path.isAbsolute(rawFile) ? '' : ' (relative paths are from ' + baseDir + ')')
            };
        }
        armPreviewWatchdog();
        const loc = page.locator(selector).first();
        try {
            await loc.waitFor({ state: 'attached', timeout: 5000 });
            const why = await loc.evaluate(function (el) {
                if (!el || String(el.tagName).toLowerCase() !== 'input') { return 'is not an <input> element'; }
                const t = String(el.getAttribute('type') || '').toLowerCase();
                if (t !== 'file') { return 'is an <input type="' + (t || 'text') + '">, not a file input'; }
                return '';
            });
            if (why) { return { url: page.url(), error: 'upload: ' + selector + ' ' + why }; }
            await loc.setInputFiles(target, { timeout: 10000 });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('upload failed: ' + err.message);
            const msg = String((err && err.message) || err).split('\n')[0];
            return {
                url: page.url(),
                error: /Timeout/i.test(msg)
                    ? 'upload: selector "' + selector + '" not found'
                    : msg
            };
        }
    }

    // userAgent: use a custom User-Agent on this preview page from now on
    // (later navigations and reloads keep it, as a flow's userAgent action
    // would).  Playwright has no page.setUserAgent, so it goes through CDP
    // Emulation.setUserAgentOverride on a CDP session kept on the preview:
    // closing a session would drop the override.  A UA containing Chrome/N
    // gets matching client-hint metadata from identityForUserAgent so
    // navigator.userAgent, navigator.userAgentData and Sec-Ch-Ua* agree;
    // anything else (curl, a Firefox UA) is sent with no hints.  A blank
    // value restores the identity the preview opened with -- stealthIdentity:
    // Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko)
    // Chrome/<major>.0.0.0 Safari/537.36 -- the same as a fresh preview.
    if (method === 'userAgent') {
        const uaType = String((body && body.field1Type) || 'str').trim();
        const raw = String(field1 == null ? '' : field1).trim();
        if (uaType === 'msg' || uaType === 'flow' || uaType === 'global') {
            return {
                url: page.url(),
                error: 'userAgent: User Agent is taken from ' + uaType + '.' + (raw || '(no property)') +
                    ' at runtime; the preview has no message or context, so use a literal here'
            };
        }
        let identity = stealthIdentity(preview.browser);
        if (raw !== '') {
            identity = identityForUserAgent(raw) || { ua: raw, platform: identity.platform, metadata: null };
        }
        armPreviewWatchdog();
        try {
            if (!preview.uaSession) {
                preview.uaSession = await page.context().newCDPSession(page);
            }
            const params = { userAgent: identity.ua, acceptLanguage: 'en-US,en', platform: identity.platform };
            if (identity.metadata) { params.userAgentMetadata = identity.metadata; }
            await preview.uaSession.send('Emulation.setUserAgentOverride', params);
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('userAgent failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // viewport: resize the preview page after it exists.  Playwright's
    // page.setViewportSize works on a live page -- layout, the resize event
    // and CSS media queries all follow immediately; deviceScaleFactor was
    // fixed when the context was made.  Width and Height are whole numbers
    // and clamp to a 300x200 minimum: the preview never gets smaller than
    // that.  A later preview start that passes its own width/height would set
    // the size again.
    if (method === 'viewport') {
        const dims = previewPoint(method, body, ['Width', 'Height']);
        if (dims.error) { return { url: page.url(), error: dims.error }; }
        if (!Number.isInteger(dims.Width) || !Number.isInteger(dims.Height)) {
            return {
                url: page.url(),
                error: 'viewport: Width and Height must be whole numbers (got ' + dims.Width + ', ' + dims.Height + ')'
            };
        }
        const width = Math.max(300, dims.Width);
        const height = Math.max(200, dims.Height);
        armPreviewWatchdog();
        try {
            await page.setViewportSize({ width: width, height: height });
            return { url: page.url(), title: await page.title().catch(function () { return ''; }) };
        } catch (err) {
            previewLog('viewport failed: ' + err.message);
            return { url: page.url(), error: String((err && err.message) || err).split('\n')[0] };
        }
    }

    // on* methods (onAlert, onAuthenticate, onConfirm, onConsole, onDownload,
    // onPrompt) are page event handlers the real browser node answers at
    // runtime.  The preview's Do button is disabled for them, so this only
    // catches a direct call to the route.
    if (/^on[A-Z]/.test(String(method || ''))) {
        return { url: page.url(), error: method + ' is an event handler; it does not run in the preview' };
    }

    throw new Error('method not implemented yet: ' + (method || '(none)'));
}

// ===========================================================================
// Runtime: the browser a flow runs.  Separate from the editor's preview
// browser: one Chromium per browser ID (an empty ID means the node's own id),
// shared by nodes that name the same ID, with a page kept between messages and
// closed after browserClose seconds idle (0 closes at once).  The Actions tab
// list runs in order after the payload URL loads; each method writes its
// result through its Output field (msg/flow/global).  Values typed as
// msg/flow/global are read at run time.
// ===========================================================================
const vbRtReg = RED.__vbrowserRuntime || (RED.__vbrowserRuntime = { instances: Object.create(null) });

function vbMethodName(a) {
    if (!a) { return ''; }
    const v = (a.browserAction !== undefined) ? a.browserAction
        : (a.action !== undefined) ? a.action
        : (a.method !== undefined) ? a.method : '';
    return String(v == null ? '' : v).trim();
}

function vbFieldRaw(a, name) {
    return (a && a[name] !== undefined && a[name] !== null) ? a[name] : '';
}

function vbFieldType(a, name) {
    return String((a && a[name + 'Type']) || '').trim();
}

// One typedInput field as the message/context gives it right now.
function vbField(a, name, msg, node, dflt) {
    const raw = vbFieldRaw(a, name);
    const type = vbFieldType(a, name) || 'str';
    if (type === 'msg' || type === 'flow' || type === 'global') {
        const prop = String(raw || '').trim();
        if (!prop) { return undefined; }
        try {
            if (type === 'msg') { return RED.util.getMessageProperty(msg, prop); }
            return node.context()[type].get(prop);
        } catch (e) { return undefined; }
    }
    if (type === 'bool') {
        if (raw === true) { return true; }
        if (raw === false) { return false; }
        const s = String(raw).trim().toLowerCase();
        if (s === 'true') { return true; }
        if (s === 'false') { return false; }
        if (s === '') { return dflt; }
        return s;
    }
    if (type === 'num') {
        if (raw === '') { return dflt; }
        const n = Number(raw);
        return isFinite(n) ? n : raw;
    }
    return String(raw);
}

function vbString(a, name, msg, node) {
    const v = vbField(a, name, msg, node);
    return (v === undefined || v === null) ? '' : String(v);
}

function vbNumber(a, name, msg, node, label) {
    let v = vbField(a, name, msg, node);
    if (typeof v === 'string' && v.trim() !== '') { v = Number(v); }
    if (typeof v !== 'number' || !isFinite(v)) {
        const raw = String(vbFieldRaw(a, name));
        throw new Error(label + ' must be a number (got ' + (raw === '' ? 'nothing' : '"' + raw + '"') + ')');
    }
    return v;
}

// Write a method's result into its Output field (an empty Output is msg.payload).
function vbSetOutput(a, name, msg, node, value) {
    const raw = String(vbFieldRaw(a, name) || '').trim();
    const type = vbFieldType(a, name) || 'msg';
    const prop = raw || 'payload';
    if (type === 'flow' || type === 'global') {
        try { node.context()[type].set(prop, value); } catch (e) { /* ignore */ }
        return;
    }
    try { RED.util.setMessageProperty(msg, prop, value, false); }
    catch (e) { msg[prop] = value; }
}

// type: split Text into literal runs and control-key presses.  Literal \n and
// \r press Enter (\r\n counts once), \t presses Tab, \x1b (or \u001b) presses
// Escape, and \\ types a backslash.  Any other backslash is kept literally so
// paths stay usable.
function vbTypeTokens(content) {
    const tokens = [];
    let text = '';
    function flush() { if (text !== '') { tokens.push({ text: text }); text = ''; } }
    function key(k) { flush(); tokens.push({ key: k }); }
    const s = String(content == null ? '' : content);
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch !== '\\') { text += ch; continue; }
        const next = s[i + 1];
        if (next === undefined) { text += '\\'; break; }
        if (next === '\\') { text += '\\'; i++; continue; }
        if (next === 'n') { key('Enter'); i++; continue; }
        if (next === 'r') { key('Enter'); i++; if (s[i + 1] === '\\' && s[i + 2] === 'n') { i += 2; } continue; }
        if (next === 't') { key('Tab'); i++; continue; }
        if (next === 'x' && s.slice(i + 2, i + 4).toLowerCase() === '1b') { key('Escape'); i += 3; continue; }
        if (next === 'u' && s.slice(i + 2, i + 6).toLowerCase() === '001b') { key('Escape'); i += 5; continue; }
        text += ch;
    }
    flush();
    return tokens;
}

async function vbTypeTokensInto(page, tokens) {
    for (const t of tokens) {
        if (t.text) { await page.keyboard.type(t.text); }
        else if (t.key) { await page.keyboard.press(t.key); }
    }
}

function vbRtClose(key) {
    const r = vbRtReg.instances[key];
    if (!r) { return; }
    delete vbRtReg.instances[key];
    if (r.timer) { clearTimeout(r.timer); r.timer = null; }
    if (r.browser) {
        r.browser.close().catch(function () { /* already gone */ });
    }
}

// (Re)arm the instance's inactivity timer with the timeout of the node that
// is using it now.  Every action carried out calls this, and so does the end
// of a run; a timer that comes due while the instance is busy is ignored and
// the next activity arms it again.
function vbRtTouch(r, idleMs) {
    if (r.timer) { clearTimeout(r.timer); r.timer = null; }
    if (!(idleMs > 0)) { return; }
    r.timer = setTimeout(function () {
        r.timer = null;
        if (r.active > 0) { return; }
        vbRtClose(r.key);
    }, idleMs);
    if (r.timer.unref) { r.timer.unref(); }
}

function vbRtTrack(r, p) {
    r.pending.push(Promise.resolve(p).catch(function (err) {
        if (r.node) { r.node.warn('vbrowser: ' + String((err && err.message) || err).split('\n')[0]); }
    }));
}

async function vbRtApplyHeaders(r) {
    const headers = Object.assign({}, r.extraHeaders || {});
    if (r.authHeader) { headers['Authorization'] = r.authHeader; }
    await r.context.setExtraHTTPHeaders(headers);
}

function vbRtDialog(r, dialog) {
    const cur = r.cur;
    const type = dialog.type();
    const a = cur ? r.dialogs[type] : null;
    if (!a) { dialog.dismiss().catch(function () { /* ignore */ }); return; }
    const msg = cur.msg;
    const node = cur.node;
    try {
        if (type === 'alert') {
            const message = dialog.message();
            vbRtTrack(r, dialog.accept().then(function () {
                vbSetOutput(a, 'field2', msg, node, message);
            }));
        } else if (type === 'confirm') {
            const message = dialog.message();
            const answer = String((a.combo1 !== undefined && a.combo1 !== null && String(a.combo1).trim() !== '') ? a.combo1 : 'OK').trim();
            const ok = !/^cancel/i.test(answer);
            vbRtTrack(r, (ok ? dialog.accept() : dialog.dismiss()).then(function () {
                vbSetOutput(a, 'field2', msg, node, { message: message, reply: ok ? 'OK' : 'Cancel' });
            }));
        } else if (type === 'prompt') {
            const message = dialog.message();
            const def = dialog.defaultValue();
            const answer = vbString(a, 'field1', msg, node);
            vbRtTrack(r, dialog.accept(answer).then(function () {
                vbSetOutput(a, 'field2', msg, node, { message: message, default: def, reply: answer });
            }));
        } else {
            dialog.dismiss().catch(function () { /* ignore */ });
        }
    } catch (e) {
        dialog.dismiss().catch(function () { /* ignore */ });
    }
}

function vbRtDownload(r, download) {
    const cur = r.cur;
    const a = cur ? r.download : null;
    if (!a) { download.cancel().catch(function () { /* ignore */ }); return; }
    const msg = cur.msg;
    const node = cur.node;
    vbRtTrack(r, (async function () {
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const raw = vbString(a, 'field1', msg, node).trim();
        const suggested = download.suggestedFilename() || 'download.bin';
        const baseDir = path.resolve(os.homedir(), 'vbrowser');
        let target;
        if (!raw) {
            target = path.join(baseDir, suggested);
        } else if (path.isAbsolute(raw)) {
            target = path.resolve(raw);
            try { if (fs.statSync(target).isDirectory()) { target = path.join(target, suggested); } } catch (e) { /* not there yet */ }
        } else {
            target = path.resolve(path.join(baseDir, raw));
            try { if (fs.statSync(target).isDirectory()) { target = path.join(target, suggested); } } catch (e) { /* not there yet */ }
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        await download.saveAs(target);
        vbSetOutput(a, 'field2', msg, node, { file: target, suggestedFilename: suggested, url: download.url() });
    })());
}

// Which browser instance a message runs against.  A non-empty
// msg.browserID means the message is continuing a browser an earlier vbrowser
// node started: use that instance and do not load msg.payload again.  Without
// one, the Options ID field decides (str, or msg/flow/global resolved now), and
// an empty ID gives the node its own instance.
function vbRuntimeKey(node, config, msg) {
    const incomingRaw = (msg && msg.browserID !== undefined && msg.browserID !== null) ? String(msg.browserID).trim() : '';
    if (incomingRaw) { return { key: incomingRaw, inherited: true }; }
    let cfg = '';
    try {
        const v = vbField({ browserID: config.browserID, browserIDType: config.browserIDType }, 'browserID', msg, node);
        cfg = (v === undefined || v === null) ? '' : String(v).trim();
    } catch (e) { cfg = ''; }
    return { key: cfg || ('node:' + node.id), inherited: false };
}

async function vbRtInstance(node, config, key) {
    key = key || ('node:' + node.id);
    let r = vbRtReg.instances[key];
    if (r && r.browser && r.browser.isConnected()) {
        r.node = node; r.config = config;
        return r;
    }
    if (r) { delete vbRtReg.instances[key]; }
    const width = intIn(config.browserWidth, 300, 3840, 1280);
    const height = intIn(config.browserHeight, 200, 2160, 900);
    const browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--disable-features=Translate'].concat(STEALTH_ARGS)
    });
    const context = await browser.newContext({
        viewport: { width: width, height: height },
        ignoreHTTPSErrors: !!config.ignoreSSL,
        deviceScaleFactor: 1
    });
    await context.addInitScript(stealthMask);
    await context.addInitScript(legacyPageHelpers);
    const page = await context.newPage();
    let uaSession = null;
    try { uaSession = await stealthPrepare(context, page, browser); } catch (e) { uaSession = null; }
    r = {
        key: key, node: node, config: config, browser: browser, context: context, page: page,
        uaSession: uaSession, extraHeaders: null, authHeader: null,
        headers: null, headersUrl: null, headersSeq: 0, lastStatus: null,
        dialogs: {}, console: null, consoleLines: [], download: null,
        pending: [], busy: Promise.resolve(), timer: null, cur: null, active: 0
    };
    let navSeq = 0;
    page.on('response', function (resp) {
        try {
            if (!resp.request().isNavigationRequest() || resp.frame() !== page.mainFrame()) { return; }
            const seq = ++navSeq;
            r.lastStatus = resp.status();
            resp.allHeaders().then(function (all) {
                if (seq < r.headersSeq) { return; }
                r.headersSeq = seq;
                r.headers = all;
                r.headersUrl = resp.url();
            }).catch(function () { /* ignore */ });
        } catch (e) { /* ignore */ }
    });
    page.on('dialog', function (dialog) { vbRtDialog(r, dialog); });
    page.on('console', function (m) {
        if (!r.console) { return; }
        try { r.consoleLines.push(m.text()); } catch (e) { /* ignore */ }
    });
    page.on('download', function (download) { vbRtDownload(r, download); });
    page.on('crash', function () { vbRtClose(key); });
    browser.on('disconnected', function () {
        if (vbRtReg.instances[key] === r) {
            delete vbRtReg.instances[key];
        }
    });
    vbRtReg.instances[key] = r;
    return r;
}

// Install the on* actions from the list before any navigation, so a dialog or
// download during the first page load is answered too.  They stay in place for
// the rest of this run.
async function vbRtHandlers(r, node, msg, actions) {
    for (const a of actions) {
        const m = vbMethodName(a);
        if (m === 'onAlert' || m === 'onConfirm' || m === 'onPrompt') {
            r.dialogs[m.slice(2).toLowerCase()] = a;
        } else if (m === 'onConsole') {
            r.console = a;
        } else if (m === 'onDownload') {
            r.download = a;
        } else if (m === 'onAuthenticate') {
            const username = vbString(a, 'field1', msg, node);
            const password = vbString(a, 'field2', msg, node);
            try {
                if (typeof r.context.setHTTPCredentials === 'function') {
                    await r.context.setHTTPCredentials({ username: username, password: password });
                } else {
                    r.authHeader = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
                    await vbRtApplyHeaders(r);
                }
            } catch (e) { /* ignore */ }
        }
    }
}

async function vbRtSettle(page) {
    // A click or key press can start a navigation after the action returns.
    // Let it get under way, then wait for the new document before the next
    // action runs (e.g. evalJavaScript reading the destination page's title).
    await new Promise(function (resolve) { setTimeout(resolve, 100); });
    try { await page.waitForLoadState('domcontentloaded', { timeout: 15000 }); } catch (err) { }
}

async function vbRtRunAction(r, a, node, msg) {
    const page = r.page;
    const m = vbMethodName(a);

    if (m === 'evalJavaScript') {
        const script = vbString(a, 'field1', msg, node);
        if (!script.trim()) { throw new Error('evalJavaScript needs a script'); }
        const result = await previewEvalJavaScript(page, script);
        vbSetOutput(a, 'field2', msg, node, result);
        return;
    }

    if (m === 'check') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('check needs a selector'); }
        let st = vbField(a, 'field2', msg, node, true);
        const legacy = (a.combo1 !== undefined && a.combo1 !== null && String(a.combo1).trim() !== '') ? String(a.combo1).trim() : '';
        if (legacy && (a.field2 === undefined || a.field2 === null || String(a.field2).trim() === '')) { st = legacy; }
        let want;
        if (st === true || st === false) { want = st; }
        else {
            const s = String(st).trim().toLowerCase();
            if (s === 'true') { want = true; } else if (s === 'false') { want = false; }
            else { throw new Error('check: Checked must be true or false (got "' + String(st) + '")'); }
        }
        await page.locator(selector).first().setChecked(want, { timeout: 10000 });
        return;
    }

    if (m === 'getCookie') {
        const name = vbString(a, 'field1', msg, node).trim();
        const cookies = await page.context().cookies(page.url());
        let result;
        if (!name) {
            result = cookies.map(function (c) { return c.name + '=' + c.value; }).join('; ');
        } else {
            const hit = cookies.filter(function (c) { return c.name === name; }).pop();
            result = hit ? hit.value : '';
        }
        vbSetOutput(a, 'field2', msg, node, result);
        return;
    }

    if (m === 'setCookie') {
        const name = vbString(a, 'field1', msg, node).trim();
        if (!name) { throw new Error('setCookie needs a cookie name'); }
        const value = vbString(a, 'field2', msg, node);
        if (!/^https?:\/\//i.test(page.url())) { throw new Error('setCookie needs a page on an http(s) URL'); }
        await page.context().addCookies([{ name: name, value: value, url: page.url() }]);
        return;
    }

    if (m === 'clearCookie') {
        const name = vbString(a, 'field1', msg, node).trim();
        const ctx = page.context();
        if (!name) { await ctx.clearCookies(); return; }
        const cookies = (await ctx.cookies()).filter(function (c) { return c.name === name; });
        const past = Math.floor(Date.now() / 1000) - 86400;
        for (const c of cookies) {
            await ctx.addCookies([{ name: c.name, value: '', domain: c.domain, path: c.path, expires: past }]);
        }
        return;
    }

    if (m === 'getHeaders') {
        const want = page.url().split('#')[0];
        const got = (r.headersUrl || '').split('#')[0];
        if (!r.headers || got !== want) { throw new Error('getHeaders: no response headers captured for this page yet'); }
        vbSetOutput(a, 'field2', msg, node, r.headers);
        return;
    }

    if (m === 'getHTML' || m === 'getText') {
        const selector = vbString(a, 'field1', msg, node).trim();
        let result;
        if (!selector) {
            result = await page.evaluate(function (getText) {
                return getText ? document.documentElement.outerText : document.documentElement.outerHTML;
            }, m === 'getText');
        } else if (m === 'getText') {
            result = await page.locator(selector).first().innerText({ timeout: 5000 });
        } else {
            result = await page.locator(selector).first().innerHTML({ timeout: 5000 });
        }
        vbSetOutput(a, 'field2', msg, node, result);
        return;
    }

    if (m === 'getAttributes') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('getAttributes needs a selector'); }
        const list = await page.locator(selector).evaluateAll(function (els) {
            return els.map(function (el) {
                const o = {};
                for (let i = 0; i < el.attributes.length; i++) {
                    o[el.attributes[i].name] = el.attributes[i].value;
                }
                return o;
            });
        });
        const result = list;
        vbSetOutput(a, 'field2', msg, node, result);
        return;
    }

    if (m === 'getReadability') {
        const html = await page.content();
        if (html.length > 2 * 1024 * 1024) { throw new Error('getReadability: page HTML is over 2 MB'); }
        const { parseHTML } = require('linkedom');
        const { Readability } = require('@mozilla/readability');
        const article = new Readability(parseHTML(html).document).parse();
        if (!article) { throw new Error('getReadability: no article content found on this page'); }
        vbSetOutput(a, 'field2', msg, node, article);
        return;
    }

    if (m === 'getURL') {
        vbSetOutput(a, 'field2', msg, node, page.url());
        return;
    }

    if (m === 'isPresent' || m === 'isVisible') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error(m + ' needs a selector'); }
        const result = (m === 'isPresent')
            ? (await page.locator(selector).count()) > 0
            : await page.locator(selector).first().isVisible();
        vbSetOutput(a, 'field2', msg, node, result);
        return;
    }

    if (m === 'header') {
        const name = vbString(a, 'field1', msg, node).trim();
        if (!name) {
            r.extraHeaders = null;
            await vbRtApplyHeaders(r);
            return;
        }
        const value = vbString(a, 'field2', msg, node);
        r.extraHeaders = r.extraHeaders || {};
        r.extraHeaders[name] = value;
        await vbRtApplyHeaders(r);
        return;
    }

    if (m === 'mouseClick' || m === 'mouseDoubleClick') {
        const x = vbNumber(a, 'field1', msg, node, 'X');
        const y = vbNumber(a, 'field2', msg, node, 'Y');
        if (m === 'mouseClick') { await page.mouse.click(x, y); } else { await page.mouse.dblclick(x, y); }
        return;
    }

    if (m === 'moveTo') {
        const x = vbNumber(a, 'field1', msg, node, 'X');
        const y = vbNumber(a, 'field2', msg, node, 'Y');
        await page.mouse.move(x, y);
        return;
    }

    if (m === 'mouse') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('mouse needs a selector'); }
        const wanted = String((a.combo1 !== undefined && a.combo1 !== null) ? a.combo1 : '').trim() || 'click';
        const events = ['click', 'rightClick', 'mouseDown', 'mouseUp', 'mouseOut', 'mouseOver'];
        const event = events.filter(function (e) { return e.toLowerCase() === wanted.toLowerCase(); })[0];
        if (!event) { throw new Error('mouse: unknown Event "' + wanted + '" (choose ' + events.join(', ') + ')'); }
        const loc = page.locator(selector).first();
        if (event === 'click') {
            await loc.click({ timeout: 10000 });
        } else if (event === 'rightClick') {
            await loc.click({ button: 'right', timeout: 10000 });
        } else if (event === 'mouseOver') {
            await loc.evaluate(function (el) {
                el.__vbOver = 0;
                el.__vbOverHandler = function () { el.__vbOver = 1; };
                el.addEventListener('mouseover', el.__vbOverHandler, true);
            });
            await loc.hover({ timeout: 10000 });
            const entered = await loc.evaluate(function (el) {
                el.removeEventListener('mouseover', el.__vbOverHandler, true);
                const v = el.__vbOver;
                delete el.__vbOverHandler;
                delete el.__vbOver;
                return v;
            });
            if (!entered) {
                const off = await pointerOffPoint(page, loc);
                await page.mouse.move(off.x, off.y);
                await loc.hover({ timeout: 10000 });
            }
        } else if (event === 'mouseDown' || event === 'mouseUp') {
            await loc.hover({ timeout: 10000 });
            if (event === 'mouseDown') { await page.mouse.down(); } else { await page.mouse.up(); }
        } else {
            await loc.hover({ timeout: 10000 });
            const off = await pointerOffPoint(page, loc);
            await page.mouse.move(off.x, off.y);
        }
        return;
    }

    if (m === 'insert' || m === 'type') {
        const selector = vbString(a, 'field1', msg, node).trim();
        const content = vbString(a, 'field2', msg, node);
        if (!selector) {
            await focusedEditableError(page, m);
            if (m === 'insert') {
                await page.keyboard.insertText(content);
            } else {
                const tokens = vbTypeTokens(content);
                if (tokens.some(function (t) { return t.key; })) { await vbTypeTokensInto(page, tokens); }
                else { await page.keyboard.type(content); }
            }
            return;
        }
        const loc = page.locator(selector).first();
        await loc.waitFor({ state: 'attached', timeout: 5000 });
        const editable = await loc.evaluate(function (el) {
            var tag = (el.tagName || '').toLowerCase();
            if (tag === 'textarea') { return !el.disabled && !el.readOnly; }
            if (tag === 'input') {
                var t = (el.type || 'text').toLowerCase();
                if (['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden', 'image', 'range', 'color'].indexOf(t) !== -1) { return false; }
                return !el.disabled && !el.readOnly;
            }
            return !!el.isContentEditable;
        });
        if (!editable) { throw new Error(m + ': ' + selector + ' is not an editable element (input, textarea or contenteditable)'); }
        if (m === 'insert') { await loc.fill(content, { timeout: 5000 }); }
        else {
            const tokens = vbTypeTokens(content);
            if (tokens.some(function (t) { return t.key; })) {
                await loc.focus();
                await vbTypeTokensInto(page, tokens);
            } else {
                await loc.pressSequentially(content, { timeout: 5000 });
            }
        }
        return;
    }

    if (m === 'keyPress') {
        const keys = ['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Insert', 'Space',
            'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
            'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
            'Shift', 'Control', 'Alt', 'Meta',
            'Shift+Tab', 'Control+A', 'Control+C', 'Control+V', 'Control+X', 'Meta+A'];
        const selector = vbString(a, 'field1', msg, node).trim();
        const raw = (a.combo1 !== undefined && a.combo1 !== null) ? String(a.combo1).trim() : '';
        const want = (raw === '' ? 'Enter' : raw);
        const key = keys.find(function (k) { return k.toLowerCase() === want.toLowerCase(); });
        if (!key) {
            throw new Error('keyPress: Keys must be one of ' + keys.join(', ') + ' (got "' + raw + '")');
        }
        if (selector) {
            const loc = page.locator(selector).first();
            await loc.waitFor({ state: 'attached', timeout: 5000 });
            await loc.press(key, { timeout: 5000 });
        } else {
            await page.keyboard.press(key);
        }
        return;
    }

    if (m === 'goForward') {
        const resp = await page.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 });
        if (!resp) { throw new Error('goForward: no page to go forward to'); }
        return;
    }

    if (m === 'goBack') {
        const resp = await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
        if (!resp) { throw new Error('goBack: no page to go back to'); }
        return;
    }

    if (m === 'gotoURL') {
        const url = vbString(a, 'field1', msg, node).trim();
        if (!/^https?:\/\//i.test(url)) { throw new Error('gotoURL needs an http(s) URL'); }
        await stealthGoto(page, url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        return;
    }

    if (m === 'wait') {
        const selector = vbString(a, 'field1', msg, node).trim();
        const sv = vbField(a, 'field2', msg, node);
        const rawSec = (sv === undefined || sv === null) ? '' : String(sv).trim();
        let seconds = 10;
        if (rawSec !== '') {
            seconds = Number(rawSec);
            if (!isFinite(seconds)) { throw new Error('wait: Seconds must be a number (got "' + rawSec + '")'); }
            if (seconds < 0 || seconds > 300) { throw new Error('wait: Seconds must be between 0 and 300 (got ' + seconds + ')'); }
        }
        if (!selector) {
            if (seconds > 0) { await new Promise(function (res) { setTimeout(res, Math.round(seconds * 1000)); }); }
            return;
        }
        try {
            await page.locator(selector).first().waitFor({ state: 'visible', timeout: Math.max(1, Math.round(seconds * 1000)) });
        } catch (e) {
            throw new Error('wait: selector "' + selector + '" did not become visible within ' + seconds + 's');
        }
        return;
    }

    if (m === 'refresh') {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
        return;
    }

    if (m === 'saveAs') {
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const rawName = vbString(a, 'field1', msg, node).trim();
        if (rawName === '') { throw new Error('saveAs: File must be a filename (got nothing)'); }
        const rawFormat = (String((a.combo1 !== undefined && a.combo1 !== null) ? a.combo1 : '').trim().toLowerCase() || 'png (viewport)');
        let format = rawFormat;
        let fullPage = false;
        if (format === 'png (viewport)' || format === 'png') { format = 'png'; }
        else if (format === 'jpeg (viewport)' || format === 'jpeg' || format === 'jpg') { format = 'jpeg'; }
        else if (format === 'png (full page)') { format = 'png'; fullPage = true; }
        else if (format === 'jpeg (full page)' || format === 'jpg (full page)') { format = 'jpeg'; fullPage = true; }
        else if (format === 'pdf') { format = 'pdf'; }
        else {
            throw new Error('saveAs: Format must be png (viewport), jpeg (viewport), png (full page), jpeg (full page) or pdf (got "' + rawFormat + '")');
        }
        if (/[\/\\]$/.test(rawName)) { throw new Error('saveAs: File must be a filename, not a folder'); }
        const ext = (format === 'jpeg') ? '.jpg' : '.' + format;
        const baseDir = path.resolve(os.homedir(), 'vbrowser');
        const absolute = path.isAbsolute(rawName);
        let target = path.resolve(absolute ? rawName : path.join(baseDir, rawName));
        if (!absolute) {
            const rel = path.relative(baseDir, target);
            if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
                throw new Error('saveAs: File must stay inside ' + baseDir + ' (use an absolute path for elsewhere)');
            }
        }
        if (!path.extname(target)) { target += ext; }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        if (format === 'pdf') {
            await page.pdf({ path: target, printBackground: true });
        } else {
            await page.screenshot({ path: target, type: (format === 'jpeg') ? 'jpeg' : 'png', fullPage: fullPage });
        }
        return;
    }

    if (m === 'saveToPNG' || m === 'saveToJPEG') {
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const isJpeg = (m === 'saveToJPEG');
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error(m + ' needs a selector'); }
        const rawName = vbString(a, 'field2', msg, node).trim();
        if (rawName === '') { throw new Error(m + ': File must be a filename (got nothing)'); }
        if (/[\/\\]$/.test(rawName)) { throw new Error(m + ': File must be a filename, not a folder'); }
        const ext = isJpeg ? '.jpg' : '.png';
        const baseDir = path.resolve(os.homedir(), 'vbrowser');
        const absolute = path.isAbsolute(rawName);
        let target = path.resolve(absolute ? rawName : path.join(baseDir, rawName));
        if (!absolute) {
            const rel = path.relative(baseDir, target);
            if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
                throw new Error(m + ': File must stay inside ' + baseDir + ' (use an absolute path for elsewhere)');
            }
        }
        if (!path.extname(target)) { target += ext; }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        await page.locator(selector).first().screenshot({ path: target, type: isJpeg ? 'jpeg' : 'png', timeout: 15000 });
        return;
    }

    if (m === 'scrollTo') {
        const x = vbNumber(a, 'field1', msg, node, 'X');
        const y = vbNumber(a, 'field2', msg, node, 'Y');
        if (!Number.isInteger(x) || !Number.isInteger(y)) {
            throw new Error('scrollTo: X and Y must be whole numbers (got ' + x + ', ' + y + ')');
        }
        await page.evaluate(function (xy) {
            window.scrollTo({ left: xy.x, top: xy.y, behavior: 'instant' });
        }, { x: x, y: y });
        return;
    }

    if (m === 'scrollIntoView') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('scrollIntoView needs a selector'); }
        const loc = page.locator(selector).first();
        try {
            await loc.waitFor({ state: 'attached', timeout: 5000 });
            await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
        } catch (err) {
            const text = String((err && err.message) || err).split('\n')[0];
            throw new Error(/Timeout/i.test(text) ? 'scrollIntoView: selector "' + selector + '" not found' : text);
        }
        return;
    }

    if (m === 'select') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('select needs a selector'); }
        const value = vbString(a, 'field2', msg, node);
        if (value === '') { throw new Error('select: Value is empty (enter the option value)'); }
        try {
            await page.locator(selector).first().selectOption(value, { timeout: 10000 });
        } catch (err) {
            const text = String((err && err.message) || err).split('\n')[0];
            throw new Error(/Timeout|did not find/i.test(text) ? 'select: option "' + value + '" not found in ' + selector : text);
        }
        return;
    }

    if (m === 'upload') {
        const selector = vbString(a, 'field1', msg, node).trim();
        if (!selector) { throw new Error('upload needs a selector'); }
        const rawFile = vbString(a, 'field2', msg, node).trim();
        if (rawFile === '') { throw new Error('upload: File is empty (enter the file path)'); }
        const fs = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const baseDir = path.resolve(os.homedir());
        const target = path.resolve(path.isAbsolute(rawFile) ? rawFile : path.join(baseDir, rawFile));
        try {
            if (!fs.statSync(target).isFile()) { throw new Error('upload: "' + target + '" is not a file'); }
        } catch (err) {
            if (/is not a file/.test(String(err.message))) { throw err; }
            throw new Error('upload: file "' + target + '" does not exist on the Node-RED server' +
                (path.isAbsolute(rawFile) ? '' : ' (relative paths are from ' + baseDir + ')'));
        }
        const loc = page.locator(selector).first();
        try {
            await loc.waitFor({ state: 'attached', timeout: 5000 });
            const why = await loc.evaluate(function (el) {
                if (!el || String(el.tagName).toLowerCase() !== 'input') { return 'is not an <input> element'; }
                const t = String(el.getAttribute('type') || '').toLowerCase();
                if (t !== 'file') { return 'is an <input type="' + (t || 'text') + '">, not a file input'; }
                return '';
            });
            if (why) { throw new Error('upload: ' + selector + ' ' + why); }
            await loc.setInputFiles(target, { timeout: 10000 });
        } catch (err) {
            const text = String((err && err.message) || err).split('\n')[0];
            if (/Timeout/i.test(text)) { throw new Error('upload: selector "' + selector + '" not found'); }
            throw err;
        }
        return;
    }

    if (m === 'userAgent') {
        const raw = vbString(a, 'field1', msg, node).trim();
        let identity = stealthIdentity(r.browser);
        if (raw !== '') { identity = identityForUserAgent(raw) || { ua: raw, platform: identity.platform, metadata: null }; }
        if (!r.uaSession) { r.uaSession = await page.context().newCDPSession(page); }
        const params = { userAgent: identity.ua, acceptLanguage: 'en-US,en', platform: identity.platform };
        if (identity.metadata) { params.userAgentMetadata = identity.metadata; }
        await r.uaSession.send('Emulation.setUserAgentOverride', params);
        return;
    }

    if (m === 'viewport') {
        const w = vbNumber(a, 'field1', msg, node, 'Width');
        const h = vbNumber(a, 'field2', msg, node, 'Height');
        if (!Number.isInteger(w) || !Number.isInteger(h)) {
            throw new Error('viewport: Width and Height must be whole numbers (got ' + w + ', ' + h + ')');
        }
        await page.setViewportSize({ width: Math.max(300, w), height: Math.max(200, h) });
        return;
    }

    throw new Error('method not implemented: ' + (m || '(none)'));
}

async function vbRtProcess(r, node, msg, actions, skipNav, idleMs, delayMs) {
    r.cur = { node: node, msg: msg };
    r.pending = [];
    r.dialogs = {};
    r.console = null;
    r.consoleLines = [];
    r.download = null;
    try {
        await vbRtHandlers(r, node, msg, actions);
        const originalPayload = msg.payload;
        if (!skipNav && typeof msg.payload === 'string' && /^https?:\/\//i.test(msg.payload)) {
            await stealthGoto(r.page, msg.payload, { waitUntil: 'load', timeout: 30000 });
            vbRtTouch(r, idleMs);
        }
        const navActions = { check: 1, click: 1, mouse: 1, mouseClick: 1, mouseDoubleClick: 1, type: 1, keyPress: 1, select: 1, upload: 1 };
        const runnable = actions.filter(function (a) {
            const m = vbMethodName(a);
            return m && !/^on[A-Z]/.test(m);
        });
        for (let i = 0; i < runnable.length; i++) {
            const a = runnable[i];
            const m = vbMethodName(a);
            await vbRtRunAction(r, a, node, msg);
            if (navActions[m]) { await vbRtSettle(r.page); }
            vbRtTouch(r, idleMs);
            if (i < runnable.length - 1 && delayMs > 0) {
                // Pacing between Actions methods. The instance stays active
                // and the Close after countdown restarts after the pause, so
                // this delay never eats into the inactivity timeout.
                await new Promise(function (resolve) { setTimeout(resolve, delayMs); });
                vbRtTouch(r, idleMs);
            }
        }
        if (r.pending.length) {
            await Promise.allSettled(r.pending);
            r.pending = [];
        }
        if (r.console && r.consoleLines.length) {
            vbSetOutput(r.console, 'field1', msg, node, r.consoleLines.join('\n'));
        }
        if (msg.payload === originalPayload) {
            msg.payload = await r.page.content();
        }
        msg.nbrowser = msg.nbrowser || {};
        msg.nbrowser.url = r.page.url();
        msg.nbrowser.title = await r.page.title().catch(function () { return ''; });
        msg.nbrowser.status = (r.lastStatus !== undefined ? r.lastStatus : null);
        msg.browserID = r.key;
        node.status({ fill: 'green', shape: 'dot', text: (msg.nbrowser.title || 'done') + ' (' + String(msg.payload).length + ' chars)' });
    } finally {
        r.cur = null;
        r.pending = [];
    }
}

async function vbRuntimeRun(node, config, msg, actions) {
    const which = vbRuntimeKey(node, config, msg);
    const r = await vbRtInstance(node, config, which.key);
    const idleMs = intIn(config.browserClose, 0, 86400, 15) * 1000;
    const actionsDelayMs = intIn(config.actionsDelay, 0, 3600000, 100);
    // Activity: the instance is in use and the previous node's countdown stops.
    // This node's Close after value is re-applied as every action completes and
    // when the run ends (a later run does the same, with its own value).
    r.active = (r.active || 0) + 1;
    if (r.timer) { clearTimeout(r.timer); r.timer = null; }
    const prev = r.busy;
    let release;
    r.busy = new Promise(function (res) { release = res; });
    await prev;
    let failed = null;
    try {
        await vbRtProcess(r, node, msg, actions, which.inherited, idleMs, actionsDelayMs);
    } catch (err) {
        failed = err;
    }
    if (r.timer) { clearTimeout(r.timer); r.timer = null; }
    r.active = Math.max(0, r.active - 1);
    release();
    if (r.active === 0) {
        if (idleMs > 0) { vbRtTouch(r, idleMs); } else { vbRtClose(r.key); }
    }
    if (failed) { throw failed; }
}

// --- Inspect: the element at a viewport point, and a unique CSS selector for
// it. Injected into the page by page.evaluate, so it must stay self-contained.
// elementFromPoint takes the viewport coordinates the panel mapped the shot
// back to; the walk up stops at the first selector that matches exactly one
// node. Open shadow roots are crossed to their host and joined with the outer
// path, which Playwright's CSS engine pierces (document.querySelectorAll does
// not, so a plain browser consumer needs the shadow-piercing form).
function pickElementAt(arg) {
    var x = arg ? arg.x : NaN;
    var y = arg ? arg.y : NaN;
    if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) {
        return { selector: null, tag: '', text: '' };
    }
    function esc(s) {
        return (window.CSS && CSS.escape) ? CSS.escape(s) : String(s).replace(/[^a-zA-Z0-9_-]/g, '\\$&');
    }
    function rootOf(el) {
        try { return el.getRootNode ? el.getRootNode() : document; } catch (e) { return document; }
    }
    function uniqueIn(root, sel, el) {
        try {
            var m = root.querySelectorAll(sel);
            return m.length === 1 && m[0] === el;
        } catch (e) { return false; }
    }
    function attr(el, name) {
        return (el.getAttribute && el.getAttribute(name)) || '';
    }
    function part(el) {
        var tag = String(el.tagName || '').toLowerCase();
        if (tag === 'html' || tag === 'body') { return tag; }
        var root = rootOf(el);
        var id = attr(el, 'id');
        if (id) {
            var s = '#' + esc(id);
            if (uniqueIn(root, s, el)) { return s; }
        }
        var attrs = ['data-testid', 'data-test', 'name', 'aria-label', 'title'];
        for (var i = 0; i < attrs.length; i++) {
            var v = attr(el, attrs[i]);
            if (v && v.length <= 80 && !/[\r\n]/.test(v)) {
                var a = tag + '[' + attrs[i] + '="' + v.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"]';
                if (uniqueIn(root, a, el)) { return a; }
            }
        }
        var cls = Array.prototype.filter.call(el.classList || [], function (c) {
            return c && !/\d{4,}|^css-|^sc-|^_|^[a-f0-9]{8,}$/.test(c);
        }).slice(0, 2);
        if (cls.length) {
            var csel = tag + '.' + cls.map(esc).join('.');
            if (uniqueIn(root, csel, el)) { return csel; }
        }
        var n = 1;
        var sib = el;
        while ((sib = sib.previousElementSibling)) {
            if (sib.tagName === el.tagName) { n++; }
        }
        return tag + ':nth-of-type(' + n + ')';
    }
    // A selector that is unique inside a shadow root still needs the chain
    // from the shadow root's top element: Playwright's piercing CSS resolves
    // host > child only through the element that actually contains the child,
    // so the join is 'host > ul > li', never 'host > li'.
    function pathIn(root, el, full) {
        var parts = [];
        var node = el;
        while (node && node.nodeType === 1) {
            parts.unshift(part(node));
            var sel = parts.join(' > ');
            if (!full && uniqueIn(root, sel, el)) { break; }
            node = node.parentElement;
        }
        return parts.join(' > ');
    }

    var el = document.elementFromPoint(x, y);
    var guard = 0;
    // elementFromPoint retargets shadow content to its host; step inside.
    while (el && el.shadowRoot && guard++ < 20) {
        var inner = el.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === el) { break; }
        el = inner;
    }
    if (!el) { return { selector: null, tag: '', text: '' }; }

    var segments = [];
    var node = el;
    while (node) {
        var root = rootOf(node);
        segments.unshift(pathIn(root, node, !!(root && root.host)));
        if (root && root.host) { node = root.host; } else { break; }
    }
    var raw = String(el.textContent || '').replace(/\s+/g, ' ').trim();
    return {
        selector: segments.join(' > '),
        tag: String(el.tagName || '').toLowerCase(),
        text: raw.slice(0, 80)
    };
}

async function elementAtPoint(body) {
    const page = preview.page;
    if (!page) { throw new Error('preview browser is not open'); }
    armPreviewWatchdog();
    const x = Number(body && body.x);
    const y = Number(body && body.y);
    if (!isFinite(x) || !isFinite(y)) { throw new Error('element lookup needs x and y'); }
    const found = await page.evaluate(pickElementAt, { x: Math.round(x), y: Math.round(y) });
    return found || { selector: null, tag: '', text: '' };
}

function jsonRoute(fn) {
    return function (req, res) {
        Promise.resolve()
            .then(function () { return fn(req); })
            .then(function (body) { res.json(Object.assign({ ok: true }, body || {})); })
            .catch(function (err) {
                previewLog('preview request failed: ' + (err && err.message));
                res.status(500).json({ ok: false, error: (err && err.message) || 'preview failed' });
            });
    };
}

if (!preview.routes) {
    preview.routes = true;

    const previewAuth = (RED.auth && RED.auth.needsPermission)
        ? RED.auth.needsPermission('vbrowser.write')
        : function (req, res, next) { next(); };

    RED.httpAdmin.post('/vbrowser/preview/start', previewAuth, jsonRoute(async function (req) {
        await openPreview(req.body || {});
        return samplePreview();
    }));

    RED.httpAdmin.get('/vbrowser/preview/shot', previewAuth, jsonRoute(function () {
        return samplePreview();
    }));

    RED.httpAdmin.post('/vbrowser/preview/stop', previewAuth, function (req, res) {
        closePreview('panel closed').then(function () {
            res.json({ ok: true });
        });
    });

    RED.httpAdmin.post('/vbrowser/preview/exec', previewAuth, jsonRoute(async function (req) {
        return runPreviewMethod(req.body || {});
    }));

    RED.httpAdmin.post('/vbrowser/preview/element', previewAuth, jsonRoute(async function (req) {
        return elementAtPoint(req.body || {});
    }));

    previewLog('preview routes registered');
}

}