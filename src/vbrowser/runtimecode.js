node.on('input', async function(msg, send, done) {
    const actions = Array.isArray(config.actions) ? config.actions : [];
    const hasGoto = actions.some(function (a) { return vbMethodName(a) === 'gotoURL'; });
    const url = msg.payload;
    const browserID = (msg && msg.browserID !== undefined && msg.browserID !== null) ? String(msg.browserID).trim() : '';

    // A non-empty msg.browserID continues the browser an earlier vbrowser
    // node started: msg.payload is not loaded, so it need not be a URL.
    if (!browserID && (typeof url !== 'string' || !/^https?:\/\//i.test(url)) && !hasGoto) {
        node.status({ fill: "red", shape: "ring", text: "payload is not a URL" });
        done("{{node_name}}: msg.payload must be an http(s) URL");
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
        done("{{node_name}}: " + text);
    }
});
