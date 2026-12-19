// ---------------------------------------------------------------
// designtime: per-method appearance for the actions rgroup
// ---------------------------------------------------------------
(function () {
    var RG = 'actions';

    var FIELDS = ['field1', 'field2', 'combo1'];
    var WIDTHS = 'col-25 col-33 col-50 col-66 col-75 col-100';

    // A field whose label is one of these is always a plain number.
    var LABEL_TYPES = {
        X: ['num'],
        Y: ['num'],
        Width: ['num'],
        Height: ['num']
    };

    // Used for any method that has no entry in RULES.
    var DEFAULT_RULE = {
        field1: { show: true },
        field2: { show: true },
        combo1: { show: true }
    };

    // Per method, per field: show, label, types, default.
    //   show    - false hides the column (default true)
    //   label   - replaces the node-maker label; also picks the type via
    //             LABEL_TYPES (X, Y, Width, Height, Seconds become num)
    //   types   - explicit typedInput type list, overrides the label lookup
    //   default - value the field gets when the method changes (default '')
    //   min     - smallest number the field keeps; a smaller number (or a
    //             blank) snaps up to it when the field loses focus
    //   items   - for combo1: the option list it offers (strings or {value,label})
    //
    // Column widths are recalculated from how many of field1/field2/combo1 are
    // visible, so the Method column plus the visible fields fill the row. The
    // Method column never takes more than a third; whatever is left over is
    // shared by the visible fields (one field -> two thirds).
    //
    // A rule may also carry labelTypes, e.g.
    //   labelTypes: { Seconds: ['num', 'msg'] }
    // which is merged over the global LABEL_TYPES for that method only.
    var RULES = {
        check: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Checked', types: ['bool', 'msg', 'flow', 'global'], default: true},
            combo1: { show: false }
            //combo1: { show: true, label: 'Checked', items: [true, false], default: true }
        },
        clearCookie: {
            field1: { show: true, label: 'Name' },
            field2: { show: false },
            combo1: { show: false }
        },
        evalJavaScript: {
            field1: { show: true, label: 'Script' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'], default: 'payload' },
            combo1: { show: false }
        },
        setCookie: {
            field1: { show: true, label: 'Name' },
            field2: { show: true, label: 'Value' },
            combo1: { show: false }
        },
        getCookie: {
            field1: { show: true, label: 'Name' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getHeaders: {
            field1: { show: false },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getHTML: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getText: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getAttributes: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getReadability: {
            field1: { show: false },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        getURL: {
            field1: { show: false },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        goBack: {
            field1: { show: false },
            field2: { show: false },
            combo1: { show: false }
        },
        goForward: {
            field1: { show: false },
            field2: { show: false },
            combo1: { show: false }
        },
        gotoURL: {
            field1: { show: true, label: 'URL' },
            field2: { show: false },
            combo1: { show: false }
        },
        header: {
            field1: { show: true, label: 'Name' },
            field2: { show: true, label: 'Value' },
            combo1: { show: false }
        },
        injectJavaScript: {
            field1: { show: true, label: 'Script' },
            field2: { show: false },
            combo1: { show: false }
        },
        insert: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Content' },
            combo1: { show: false }
        },
        isVisible: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        isPresent: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        keyPress: {
            field1: { show: true, label: 'Selector' },
            field2: { show: false },
            combo1: { show: true, label: 'Keys', items: ['Enter', 'Escape', 'Tab', 'Backspace', 'Delete', 'Insert', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12', 'Shift', 'Control', 'Alt', 'Meta', 'Shift+Tab', 'Control+A', 'Control+C', 'Control+V', 'Control+X', 'Meta+A'], default: 'Enter' }
        },
        mouseClick: {
            field1: { show: true, label: 'X', default: '0' },
            field2: { show: true, label: 'Y', default: '0' },
            combo1: { show: false }
        },
        mouseDoubleClick: {
            field1: { show: true, label: 'X', default: '0' },
            field2: { show: true, label: 'Y', default: '0' },
            combo1: { show: false }
        },
        mouse: {
            field1: { show: true, label: 'Selector' },
            field2: { show: false },
            combo1: { show: true, label: 'Event', items: ['click', 'rightClick', 'mouseDown', 'mouseUp', 'mouseOut', 'mouseOver'], default: 'click' }
        },
        moveTo: {
            field1: { show: true, label: 'X', default: '0' },
            field2: { show: true, label: 'Y', default: '0' },
            combo1: { show: false }
        },
        onAuthenticate: {
            field1: { show: true, label: 'Username' },
            field2: { show: true, label: 'Password' },
            combo1: { show: false }
        },
        onAlert: {
            field1: { show: false },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        onConfirm: {
            field1: { show: false },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: true, label: 'Answer', items: ['OK', 'Cancel'], default: 'OK' }
        },
        onConsole: {
            field1: { show: true, label: 'Output', types: ['msg', 'flow', 'global'], default: 'payload' },
            field2: { show: false },
            combo1: { show: false }
        },
        onDownload: {
            field1: { show: true, label: 'File' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        onPrompt: {
            field1: { show: true, label: 'Answer' },
            field2: { show: true, label: 'Output', types: ['msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        refresh: {
            field1: { show: false },
            field2: { show: false },
            combo1: { show: false }
        },
        saveAs: {
            field1: { show: true, label: 'File' },
            field2: { show: false },
            combo1: { show: true, label: 'Format', items: ['png (viewport)', 'jpeg (viewport)', 'png (full page)', 'jpeg (full page)', 'pdf'], default: 'png (viewport)' }
        },
        saveToPNG: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'File' },
            combo1: { show: false }
        },
        saveToJPEG: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'File' },
            combo1: { show: false }
        },
        scrollTo: {
            field1: { show: true, label: 'X', default: '0' },
            field2: { show: true, label: 'Y', default: '0' },
            combo1: { show: false }
        },
        scrollIntoView: {
            field1: { show: true, label: 'Selector' },
            field2: { show: false },
            combo1: { show: false }
        },
        select: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Value', types: ['str', 'num', 'msg', 'flow', 'global'] },
            combo1: { show: false }
        },
        type: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Text' },
            combo1: { show: false }
        },
        upload: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'File' },
            combo1: { show: false }
        },
        userAgent: {
            field1: { show: true, label: 'User Agent', default: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36' },
            field2: { show: false },
            combo1: { show: false }
        },
        viewport: {
            field1: { show: true, label: 'Width', default: '1280', min: 300 },
            field2: { show: true, label: 'Height', default: '900', min: 200 },
            combo1: { show: false }
        },
        wait: {
            field1: { show: true, label: 'Selector' },
            field2: { show: true, label: 'Seconds', types: ['num', 'msg', 'flow', 'global'], default: '10' },
            combo1: { show: false }
        }
    };

    // on* methods (onAlert, onAuthenticate, onConfirm, onConsole, onDownload,
    // onPrompt) are page events the real browser node answers at runtime; the
    // preview has nothing to run for them, so Do Method is disabled (no
    // request, no toast).  Kept in this closure because applyGroup calls it.
    function isEventHandler(method) {
        return /^on[A-Z]/.test(String(method || ''));
    }

    function updateDo() {
        var $b = $('#btn_doMethod');
        if (!$b.length) { return; }
        var m = $('#node-input-previewAction').val();
        var off = isEventHandler(m);
        $b.prop('disabled', !!$b.data('vbDoing') || off);
        $b.attr('title', off ? 'on* methods are answered by the real browser node, not the preview' : '');
    }

    // The preview tab's Do handler lives in another closure; it reaches the
    // refresh through the button's data rather than a second definition.
    $('#btn_doMethod').data('vbDoRefresh', updateDo);

    function setLabel($lab, text) {
        if (!$lab.length) { return; }
        // replace only the text, so any <i class="fa ..."> stays put
        $lab.contents().last().replaceWith(document.createTextNode(text));
    }

    function setValue($in, v) {
        v = (v === undefined || v === null) ? '' : String(v);
        if ($in.data('nodered-typedInput')) {
            $in.typedInput('value', v);
        } else {
            $in.val(v);
        }
    }

    // A typedInput set to msg/flow/global with an empty value makes
    // Node-RED mark the whole node invalid when the edit dialog is saved
    // (validateNodeProperty runs the typedInput validator on every field in
    // the dialog, even hidden ones). Give empty context fields a valid
    // default so saving the dialog never leaves the node flagged.
    function fixContextValue($in) {
        if (!$in || !$in.length || !$in.data('nodered-typedInput')) { return; }
        var t = $in.typedInput('type');
        if ((t === 'msg' || t === 'flow' || t === 'global') &&
            String($in.val() === undefined || $in.val() === null ? '' : $in.val()) === '') {
            $in.typedInput('value', 'payload');
        }
    }

    function typeKey(types) {
        return types.map(function (t) { return (t && t.value) ? t.value : t; }).join(',');
    }

    // The type list node-maker built for this field, captured the first time
    // we see it so a narrowed field can be widened again later.
    function declaredTypes($r, $in, name) {
        var d = $r.data('nrDeclared') || {};
        if (!d[name]) {
            var inst = $in.data('nodered-typedInput');
            if (inst && inst.typeList && inst.typeList.length) {
                d[name] = inst.typeList.slice();
            }
        }
        $r.data('nrDeclared', d);
        return d[name];
    }

    // Apply a type list once per row/field, and say whether the type that was
    // selected got dropped (the caller then has to put a fresh value in).
    function applyTypes($r, $in, name, types) {
        if (!types || !types.length) { return false; }
        if (!$in.data('nodered-typedInput')) { return false; }
        var state = $r.data('nrTypeState') || {};
        var key = typeKey(types);
        if (state[name] === key) { return false; }

        var current = $in.typedInput('type');
        $in.typedInput('types', types);
        state[name] = key;
        $r.data('nrTypeState', state);
        var droppedType = key.split(',').indexOf(current) === -1;
        if (droppedType && types.length) {
            var firstType = (types[0] && types[0].value) ? types[0].value : types[0];
            $in.typedInput('type', firstType);
        }
        return droppedType;
    }

    function optionKey(opts) {
        return opts.map(function (o) { return o.value; }).join(',');
    }

    function normItems(items) {
        if (!items) { return null; }
        if (typeof items === 'string') { items = items.split(','); }
        if (!items.length) { return null; }
        return items.map(function (it) {
            if (it && typeof it === 'object') {
                return { value: String(it.value), label: String(it.label === undefined ? it.value : it.label) };
            }
            return { value: String(it), label: String(it) };
        });
    }

    // The option list node-maker built for a select-style field (combo1),
    // captured the first time we see it so it can be restored later.
    function declaredOptions($r, $in, name) {
        var inst = $in.data('nodered-typedInput');
        if (!inst || !inst.typeList || inst.typeList.length !== 1) { return null; }
        var base = inst.typeList[0];
        if (!base.options || !base.options.length) { return null; }
        var d = $r.data('nrDeclaredOpts') || {};
        if (!d[name]) {
            d[name] = { type: base.value, multiple: !!base.multiple, options: base.options.slice() };
            $r.data('nrDeclaredOpts', d);
            var state = $r.data('nrOptState') || {};
            state[name] = optionKey(d[name].options);
            $r.data('nrOptState', state);
        }
        return d[name];
    }

    // Swap the item list of a select-style field. Reports whether the list
    // changed and whether the current value fell outside it.
    function applyOptions($r, $in, name, decl, items) {
        var out = { changed: false, invalid: false, fallback: undefined };
        if (!decl || !items || !items.length) { return out; }
        if (!$in.data('nodered-typedInput')) { return out; }

        var state = $r.data('nrOptState') || {};
        var key = optionKey(items);
        if (state[name] !== key) {
            $in.typedInput('types', [{ value: decl.type, multiple: decl.multiple, options: items }]);
            state[name] = key;
            $r.data('nrOptState', state);
            out.changed = true;
        }
        out.fallback = items[0].value;
        var cur = String($in.val() === undefined ? '' : $in.val());
        out.invalid = !items.some(function (o) { return o.value === cur; });
        return out;
    }

    function labelOf($root, $in) {
        return $root.find('label[for="' + $in.attr('id') + '"]');
    }

    // Apply a method's rule to one group of controls. A group is either an
    // editableList row (Actions tab) or a fixed set of inputs (Preview tab),
    // so the controls are handed in rather than derived from a naming scheme.
    function applyGroup($root, $m, $fields, emptyValues) {
        if (!$root.length || !$m.length || $root.data('nrBusy')) { return; }
        var method = $m.val();
        var rule = RULES[method] || DEFAULT_RULE;

        // rule.labelTypes overrides the global LABEL_TYPES for this method only
        var lt = LABEL_TYPES;
        if (rule.labelTypes) {
            lt = {};
            Object.keys(LABEL_TYPES).forEach(function (k) { lt[k] = LABEL_TYPES[k]; });
            Object.keys(rule.labelTypes).forEach(function (k) { lt[k] = rule.labelTypes[k]; });
        }

        $root.data('nrBusy', true);
        try {
            // Capture the labels node-maker generated, once per group, so they
            // can be restored for a method that does not override them.
            if (!$root.data('nrLabels')) {
                var seen = {};
                FIELDS.forEach(function (name) {
                    var $in = $fields[name];
                    if ($in && $in.length) { seen[name] = labelOf($root, $in).text().trim(); }
                });
                $root.data('nrLabels', seen);
            }
            var labels = $root.data('nrLabels');

            FIELDS.forEach(function (name) {
                var $in = $fields[name];
                if (!$in || !$in.length) { return; }
                var cfg = rule[name] || {};
                var show = (cfg.show === undefined) ? true : cfg.show;

                $in.closest('.col').toggle(show);
                setLabel(labelOf($root, $in), cfg.label || labels[name] || '');

                // explicit types win, then the rule's label types, then the
                // global label types, then whatever node-maker built
                var declared = declaredTypes($root, $in, name);
                var types = cfg.types || lt[cfg.label || labels[name]] || declared;
                var dropped = applyTypes($root, $in, name, types);

                // option list: the rule's items, else node-maker's own
                var decl = declaredOptions($root, $in, name);
                var opts = normItems(cfg.items) || (decl ? decl.options : null);
                var opt = applyOptions($root, $in, name, decl, opts);

                if (emptyValues || dropped || opt.invalid) {
                    var dflt = cfg.default;
                    if (dflt === undefined && opt.fallback !== undefined) { dflt = opt.fallback; }
                    // A method change puts the field back on its default type
                    // (first allowed type), e.g. wait Seconds defaults to num 10
                    // while still allowing msg/flow/global.
                    if (dflt !== undefined && types && types.length && $in.data('nodered-typedInput')) {
                        var firstType = (types[0] && types[0].value) ? types[0].value : types[0];
                        $in.typedInput('type', firstType);
                    }
                    setValue($in, dflt === undefined ? '' : dflt);
                }

                // Minimum: a field with rule.min snaps up to it on focusout
                // (viewport: Width/Height never smaller than 300x200). The
                // typedInput keeps its visible input separate from the hidden
                // one, so read that, and rebind per apply so a method change
                // drops the previous method's limit.
                var $col = $in.closest('.col');
                if (!$col.length) { $col = $in.closest('.form-row'); }
                $col.off('focusout.nrMin');
                if (cfg.min !== undefined) {
                    (function (minValue) {
                        $col.on('focusout.nrMin', 'input', function () {
                            var inst = $in.data('nodered-typedInput');
                            var raw = inst ? $col.find('.red-ui-typedInput-input').val() : $in.val();
                            raw = String(raw === undefined || raw === null ? '' : raw).trim();
                            var n = Number(raw);
                            if (raw === '' || !isFinite(n) || n < minValue) {
                                setValue($in, String(minValue));
                            }
                        });
                    })(Number(cfg.min));
                }
                fixContextValue($in);
            });

            // Widths: Method + the visible fields share the row, minus the
            // gutters, so the last visible column ends flush with the row.
            var cols = [];
            [$m.closest('.col')[0]].concat(FIELDS.map(function (name) {
                var $in = $fields[name];
                var $col = ($in && $in.length) ? $in.closest('.col') : $();
                return ($col.length && $col[0].style.display !== 'none') ? $col[0] : null;
            })).forEach(function (el) { if (el) { cols.push(el); } });

            if (cols.length > 1) {
                var nCols = cols.length;
                var gutter = 5;

                // Method is capped at a third, the visible fields share the rest.
                var methodPct = Math.min(100 / nCols, 100 / 3);
                var fieldPct = (100 - methodPct) / (nCols - 1);

                var sub = ((gutter * (nCols - 1)) / nCols + 0.5).toFixed(2);
                cols.forEach(function (el, i) {
                    var pct = (i === 0 ? methodPct : fieldPct).toFixed(4);
                    $(el).removeClass(WIDTHS)
                         .css('width', 'calc(' + pct + '% - ' + sub + 'px)')
                         .css('margin-right', (i === nCols - 1) ? '0px' : gutter + 'px');
                });
            }
        } finally {
            $root.removeData('nrBusy');
        }
        $root.data('nrMethod', method);
        // on* methods have nothing to run in the preview: keep Do Method off.
        if ($m.is('#node-input-previewAction')) { updateDo(); }
    }

    // ---------------------------------------------------------------
    // Actions tab: one repeating row, method column is browserAction
    // ---------------------------------------------------------------
    // The controls of one Actions row, or null if the row is not built yet.
    function rowParts(li) {
        var $r = $(li);
        var $m = $r.find('input[id^="node-input-' + RG + 'browserAction"]').first();
        if (!$m.length) { return null; }
        var n = String($m.attr('id')).slice(-3);
        if (n.length !== 3) { return null; }
        var fields = {};
        FIELDS.forEach(function (name) {
            fields[name] = $('#node-input-' + RG + name + n);
        });
        return { root: $r, m: $m, fields: fields };
    }

    function applyRow(li, emptyValues) {
        var p = rowParts(li);
        if (p) { applyGroup(p.root, p.m, p.fields, emptyValues); }
    }

    // Called after any change in a row. Values are only emptied when the
    // method itself changed, so typing in field1 does not wipe the row.
    // Read the saved item data an editableList row was built from. Node-maker's
    // generated addItem restores typedInputs before their field type lists
    // allow the saved type, so the value can be lost; restore it here after
    // the method rule has widened the list.
    function restoreRow(li) {
        var $li = $(li);
        var $content = $li.children('.red-ui-editableList-item-content');
        if (!$content.length) { $content = $li.find('.red-ui-editableList-item-content').first(); }
        var data = $content.length ? $content.data('data') : null;
        if (!data || typeof data !== 'object') { return; }
        var p = rowParts(li);
        if (!p) { return; }
        FIELDS.forEach(function (name) {
            if (!Object.prototype.hasOwnProperty.call(data, name)) { return; }
            var $in = p.fields[name];
            if (!$in || !$in.length || !$in.data('nodered-typedInput')) { return; }
            var t = data[name + 'Type'];
            if (t) {
                var inst = $in.data('nodered-typedInput');
                var have = (inst.typeList || []).map(function (x) { return x.value || x; });
                if (have.indexOf(t) > -1) { $in.typedInput('type', t); }
            }
            setValue($in, data[name] === undefined || data[name] === null ? '' : data[name]);
            fixContextValue($in);
        });
    }

    function refresh(li) {
        var p = rowParts(li);
        if (!p) { return; }
        var prev = p.root.data('nrMethod');
        applyGroup(p.root, p.m, p.fields, (prev !== undefined) && (prev !== String(p.m.val())));
    }

    var $c = $('#node-input-actions-container');
    if ($c.length) {

        $c.on('change', 'input', function () {
            var li = $(this).closest('li')[0];
            if (!li) { return; }
            // addItem builds a row field by field and the method's typedInput
            // fires change before field1/field2/combo1 exist, so defer.
            setTimeout(function () { refresh(li); }, 0);
        });

        // Rows added with the + button.
        if (window.MutationObserver) {
            new MutationObserver(function (muts) {
                muts.forEach(function (m) {
                    $(m.addedNodes).filter('li').each(function () {
                        var li = this;
                        setTimeout(function () { applyRow(li, false); restoreRow(li); }, 0);
                    });
                });
            }).observe($c[0], { childList: true });
        }

        // Rows restored from the deployed flow: apply the rule but keep values.
        $c.find('li').each(function () { applyRow(this, false); restoreRow(this); });

        // Make sure the Actions tab is the one on show.
        if ($('#func-tab-tabActions').length && !$('#func-tab-tabActions').is(':visible')) {
            $('#func-tabs').find('a').first().trigger('click');
        }
    }

    // ---------------------------------------------------------------
    // Preview tab: the same three fields, driven by previewAction
    // ---------------------------------------------------------------
    // The Preview tab's copy of the three fields.
    function previewFields() {
        return {
            field1: $('#node-input-pfield1'),
            field2: $('#node-input-pfield2'),
            combo1: $('#node-input-pcombo1')
        };
    }

    function bindGroup($m, $root, fields) {
        if (!$m.length) { return; }
        if (!$root || !$root.length) { $root = $m.closest('.form-row'); }
        if (!$root.length) { return; }

        applyGroup($root, $m, fields, false);

        $m.on('change', function () {
            var prev = $root.data('nrMethod');
            var changed = (prev !== undefined) && (prev !== String($m.val()));
            setTimeout(function () { applyGroup($root, $m, fields, changed); }, 0);
        });
    }

    bindGroup($('#node-input-previewAction'), null, previewFields());
    FIELDS.forEach(function (name) {
        var $in = previewFields()[name];
        if ($in && $in.length) {
            $in.on('change', function () { setTimeout(function () { fixContextValue($in); }, 0); });
        }
    });
    var $bid = $('#node-input-browserID');
    if ($bid.length) {
        $bid.on('change', function () { setTimeout(function () { fixContextValue($bid); }, 0); });
        fixContextValue($bid);
    }

    // ---------------------------------------------------------------
    // "Add to Actions": copy the preview controls into a new list row
    // ---------------------------------------------------------------
    (function () {
        var $btn = $('#btn_addToActions');
        var $list = $('#node-input-actions-container');
        if (!$btn.length || !$list.length) { return; }

        function snap(id) {
            var $i = $('#' + id);
            if (!$i.length) { return { value: '', type: null }; }
            var inst = $i.data('nodered-typedInput');
            return {
                value: ($i.val() === undefined || $i.val() === null) ? '' : String($i.val()),
                type: inst ? $i.typedInput('type') : null
            };
        }

        $btn.on('click', function (e) {
            e.preventDefault();

            var method = snap('node-input-previewAction');
            var copy = {
                field1: snap('node-input-pfield1'),
                field2: snap('node-input-pfield2'),
                combo1: snap('node-input-pcombo1')
            };

            // The row's method column uses the row's own type name, not
            // previewAction's, even though both offer the same methods.
            $list.editableList('addItem', {
                browserAction: method.value,
                browserActionType: 'browserAction'
            });

            var li = $list.find('li').last()[0];
            if (!li) { return; }
            var p = rowParts(li);
            if (!p) { return; }

            // Give the row its method's fields and defaults first, so the
            // copied values land on inputs with the right types and options.
            applyGroup(p.root, p.m, p.fields, true);

            FIELDS.forEach(function (name) {
                var $in = p.fields[name];
                var src = copy[name];
                if (!$in || !$in.length || !src) { return; }
                if ($in.closest('.col').css('display') === 'none') { return; }
                var inst = $in.data('nodered-typedInput');
                if (inst && src.type) {
                    var have = (inst.typeList || []).map(function (t) { return t.value || t; });
                    if (have.indexOf(src.type) > -1) { $in.typedInput('type', src.type); }
                }
                setValue($in, src.value);
            });

            // The preview controls have been consumed: fade them out, reset
            // them to the method's defaults, then fade them back in.
            var $pm = $('#node-input-previewAction');
            if ($pm.length) {
                var $prow = $pm.closest('.form-row');
                $prow.fadeOut(800, function () {
                    setValue($pm, 'getURL');
                    applyGroup($prow, $pm, previewFields(), true);
                    $prow.fadeIn(150);
                });
            }

            // A new row lands at the bottom of a fixed-height list.
            $list.scrollTop($list[0].scrollHeight);
            $(li).css('background', 'rgba(255, 205, 60, 0.25)');
            setTimeout(function () { $(li).css('background', ''); }, 900);
            // RED.notify(msg, type, fixed, timeout) -- a third argument here
            // means "fixed", so pass the options object instead.
            if (RED.notify) { RED.notify('Added to Actions', { type: 'success', timeout: 3000 }); }
        });
    })();
})();

// ---------------------------------------------------------------
// designtime: sampled live preview on the Preview tab
// ---------------------------------------------------------------
(function () {
    var PANE_ID = 'func-tab-tabPreview';
    var $pane = $('#' + PANE_ID);
    if (!$pane.length) { return; }

    var INTERVAL = 1000;                 // sample once a second
    var IDLE_NOTE = 'Open this tab to start the preview browser';

    // Relative on purpose: Node-RED's editor only attaches its auth token
    // (and prefixes apiRootUrl) for ajax URLs that do not start with a slash,
    // http(s): or a dot -- an absolute /vbrowser/... path goes out
    // unauthenticated and the runtime answers 401.
    function api(path) { return 'vbrowser/preview/' + path; }

    // --- panel markup (kept in one container so a redraw never duplicates it).
    // The panel owns the rest of the tab (whatever controls the author wired
    // in), so the preview is prepended to sit above them.
    var $root = $pane.find('.vb-preview').first();
    if (!$root.length) {
        $root = $('<div class="vb-preview">');
    }
    $root.empty().prependTo($pane);

    var $wrap = $('<div>').css({
        position: 'relative',
        height: '200px',
        width: '100%',
        marginBottom: '10px',
        background: '#1e1e1e',
        border: '1px solid #4a4a4a',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden'
    });
    // No src until the first sample arrives; an empty <img> draws the
    // browser's broken-image icon next to the starting note.
    var $img = $('<img alt="browser preview">').css({
        display: 'none',
        maxWidth: '100%',
        maxHeight: '100%'
    });
    var $note = $('<div>').css({
        position: 'absolute',
        left: '0', right: '0', top: '0', bottom: '0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.35)',
        color: '#ddd',
        fontSize: '12px',
        pointerEvents: 'none',
        textAlign: 'center',
        padding: '0 10px'
    });
    // Title and URL share one line: title left, URL right-justified, each
    // half the width, long text clipped with an ellipsis.
    var $info = $('<div>').css({
        display: 'flex',
        marginTop: '4px',
        fontSize: '11px',
        color: '#999'
    });
    var $title = $('<div>').css({
        flex: '1 1 50%',
        minWidth: '0',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis'
    });
    var $url = $('<div>').css({
        flex: '1 1 50%',
        minWidth: '0',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        color: '#888',
        textAlign: 'right'
    });
    $info.append($title, $url);

    $wrap.append($img, $note);
    $root.append($wrap, $info);

    function setNote(text) {
        if (text) {
            $note.text(text).show();
        } else {
            $note.text('').hide();
        }
    }
    setNote(IDLE_NOTE);

    // --- panel sizing: the shot keeps its own aspect ratio, boxed to the pane.
    // The pane is sized by its own content, so measure the free space in the
    // tray's scroll area instead of asking the pane how tall it is.  The box is
    // then narrowed to the shot's own aspect ratio so no dead letterbox space
    // is left above and below it.
    var shot = { w: 1280, h: 900 };

    function paneSpace() {
        var h = 0;
        var $body = $('#red-ui-tray-body');
        if ($body.length) {
            var top = $pane.offset().top - $body.offset().top + $body.scrollTop();
            h = $body.height() - top - 28;
        }
        if (!h || h < 120) {
            h = Math.max(200, $(window).height() - 320);
        }
        return h;
    }

    // Height of the controls the panel appears below the preview.
    function otherContentHeight() {
        var h = 0;
        $pane.children().not($root).each(function () {
            h += ($(this).outerHeight(true) || 0);
        });
        return h;
    }

    function fit() {
        var cap = Math.max(240, $(window).height() - 200);
        // share the pane with the property controls: they stay on screen when
        // they fit, and the preview never shrinks below something usable
        var avail = Math.min(cap, Math.max(160, paneSpace() - otherContentHeight()));
        var width = $pane.width() || 560;
        var ratio = (shot.w > 0 && shot.h > 0) ? (shot.h / shot.w) : (9 / 16);
        $wrap.css('height', Math.max(120, Math.min(avail, width * ratio)) + 'px');
    }

    function readSize() {
        function num(v, d) {
            var n = parseInt(v, 10);
            return (isFinite(n) && n > 0) ? n : d;
        }
        return {
            width: num($('#node-input-browserWidth').val(), 1280),
            height: num($('#node-input-browserHeight').val(), 900)
        };
    }

    // The first gotoURL action, if the node has one, is what the preview visits.
    function startURL() {
        var url = '';
        $('#node-input-actions-container li').each(function () {
            var $r = $(this);
            var method = String($r.find('input[id^="node-input-actionsbrowserAction"]').val() || '');
            var value = String($r.find('input[id^="node-input-actionsfield1"]').val() || '');
            if (!url && method === 'gotoURL' && /^https?:\/\//i.test(value)) {
                url = value;
            }
        });
        return url;
    }

    // --- sampling session
    // One 1s loop drives everything: sample while the preview browser is up,
    // (re)start it when it is not.  A failed sample marks the session closed so
    // the next tick relaunches (runtime restarted, page crashed...).
    var session = { open: false, busy: false, timer: null };

    function draw(payload) {
        if (!payload || !payload.shot) { return; }
        if (payload.width > 0 && payload.height > 0) {
            shot.w = payload.width;
            shot.h = payload.height;
        }
        $img.css('display', 'block').attr('src', 'data:' + (payload.mime || 'image/jpeg') + ';base64,' + payload.shot);
        $title.text(payload.title || '');
        $url.text(payload.url || '');
        setNote('');
    }

    function fail(xhr, what) {
        var detail = (xhr && xhr.responseJSON && xhr.responseJSON.error) ||
                     (xhr && xhr.status ? 'HTTP ' + xhr.status : '') || 'request failed';
        if (xhr && xhr.status === 401) {
            detail += ' - not authorized, reload the editor';
        }
        setNote(what + ': ' + detail);
        return detail;
    }

    function begin() {
        session.busy = true;
        setNote('starting browser...');
        $title.text('');
        $url.text('');
        var body = readSize();
        var url = startURL();
        if (url) { body.url = url; }

        $.ajax({
            url: api('start'),
            type: 'POST',
            data: JSON.stringify(body),
            contentType: 'application/json',
            dataType: 'json'
        }).done(function (r) {
            session.open = true;
            draw(r);
            fit();
        }).fail(function (xhr) {
            session.open = false;
            fail(xhr, 'start failed');
        }).always(function () { session.busy = false; });
    }

    function tick() {
        session.busy = true;
        $.ajax({ url: api('shot'), type: 'GET', dataType: 'json', cache: false })
            .done(function (r) { draw(r); fit(); })
            .fail(function (xhr) {
                var detail = fail(xhr, 'sample failed');
                if (/not open|crash|closed|Target/i.test(detail)) {
                    session.open = false;
                }
            })
            .always(function () { session.busy = false; });
    }

    function loop() {
        if (session.busy) { return; }
        if (session.open) { tick(); } else { begin(); }
    }

    function play() {
        if (session.timer) { return; }
        session.timer = setInterval(loop, INTERVAL);
        loop();
    }

    function pause() {
        if (session.timer) {
            clearInterval(session.timer);
            session.timer = null;
        }
    }

    function end() {
        pause();
        if (!session.open) { return; }
        session.open = false;
        $.ajax({ url: api('stop'), type: 'POST', contentType: 'application/json', data: '{}' });
    }

    // --- lifecycle: tab shown/hidden, panel closed, editor tab closed
    $('#func-tabs').on('click', 'a', function () {
        setTimeout(function () {
            if ($pane.is(':visible')) {
                fit();
                play();
            } else {
                pause();
            }
        }, 0);
    });

    $(window).on('resize', function () {
        if ($pane.is(':visible')) { fit(); }
    });

    // The tray does not tell the node when it closes, so watch the panel itself.
    var host = $('#node-props')[0];
    var watcher = setInterval(function () {
        if (!host || !document.body.contains(host)) {
            clearInterval(watcher);
            end();
        }
    }, 750);

    $(window).on('beforeunload', function () {
        try {
            navigator.sendBeacon(api('stop'), new Blob(['{}'], { type: 'application/json' }));
        } catch (e) { /* ignore */ }
    });

    // Opening straight onto the Preview tab (last used tab) starts right away.
    if ($pane.is(':visible')) {
        fit();
        play();
    }

    // --- Inspect toggle: ring the button and the preview in red, and switch
    // the preview to a crosshair so a hover reads as "pick an element".
    var INSPECT_BORDER = '2px solid #e02020';
    var $inspect = $('#btn_inspect');
    var inspectOn = false;

    function setInspect(on) {
        inspectOn = !!on;
        $inspect.css('border', inspectOn ? INSPECT_BORDER : '');
        $wrap.css({
            border: inspectOn ? INSPECT_BORDER : '1px solid #4a4a4a',
            cursor: inspectOn ? 'crosshair' : ''
        });
    }

    if ($inspect.length) {
        $inspect.on('click', function (e) {
            e.preventDefault();
            setInspect(!inspectOn);
        });
        setInspect(false);
    }

    // --- Picking: while inspect is on, the pointer's position on the shot is
    // translated back to browser-viewport pixels and dropped into the fields
    // that are currently labelled X and Y. Clicking keeps the values and
    // leaves inspect mode.
    var $px = $('#node-input-pfield1');
    var $py = $('#node-input-pfield2');

    function fieldLabel($in) {
        if (!$in.length) { return ''; }
        return $('label[for="' + $in.attr('id') + '"]').text().trim();
    }

    function putNumber($in, value) {
        if (!$in.length) { return; }
        var v = String(value);
        if ($in.val() === v) { return; }
        if ($in.data('nodered-typedInput')) {
            $in.typedInput('value', v);
        } else {
            $in.val(v);
        }
    }

    // The shot is the browser's viewport, scaled to fit the panel, so map the
    // pointer through the image's own pixel size to recover viewport coords.
    function shotPoint(ev) {
        var el = $img[0];
        if (!el || !el.naturalWidth || !el.naturalHeight) { return null; }
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) { return null; }
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
            return null;
        }
        return {
            x: Math.round((ev.clientX - r.left) / r.width * el.naturalWidth),
            y: Math.round((ev.clientY - r.top) / r.height * el.naturalHeight)
        };
    }

    $wrap.on('mousemove', function (ev) {
        if (!inspectOn) { return; }
        var p = shotPoint(ev);
        if (!p) { return; }
        var lx = fieldLabel($px);
        var ly = fieldLabel($py);
        if (lx === 'X') { putNumber($px, p.x); }
        if (ly === 'Y') { putNumber($py, p.y); }
        if (isSelectorLabel(lx)) { requestSelector(p); }
    });

    // --- Selector: when the first field is labelled Selector (or
    // "Seconds / Selector"), hovering the shot asks the runtime what is at
    // that viewport point, switches the field to String and puts the unique
    // CSS selector it derives into the field. One request is in flight at a
    // time and only the newest point waits behind it, so a fast mouse cannot
    // queue up work faster than the page can answer.
    var selPoint = null;
    var selBusy = false;
    var selTimer = null;

    // A field counts as the selector target when its label is Selector or
    // ends in "/ Selector" (wait's Seconds / Selector).
    function isSelectorLabel(text) {
        return /(^|\/\s*)Selector$/.test(String(text || '').trim());
    }

    // A picked selector is always a String: switch the field's typedInput to
    // str before filling it, so the CSS text is not read as msg/num/flow.
    function putSelector($in, value) {
        if (!$in.length) { return; }
        var v = String(value);
        if ($in.data('nodered-typedInput')) {
            var inst = $in.data('nodered-typedInput');
            var hasStr = false;
            if (inst && inst.typeList) {
                hasStr = inst.typeList.some(function (t) {
                    return ((t && t.value) ? t.value : t) === 'str';
                });
            }
            if (hasStr && $in.typedInput('type') !== 'str') { $in.typedInput('type', 'str'); }
            if ($in.val() !== v) { $in.typedInput('value', v); }
        } else if ($in.val() !== v) {
            $in.val(v);
        }
    }

    function requestSelector(p) {
        selPoint = p;
        if (selBusy || selTimer) { return; }
        selTimer = setTimeout(sendSelector, 50);
    }

    function sendSelector() {
        selTimer = null;
        if (!selPoint || !isSelectorLabel(fieldLabel($px))) { return; }
        var p = selPoint;
        selPoint = null;
        selBusy = true;
        $.ajax({
            url: api('element'),
            type: 'POST',
            data: JSON.stringify({ x: p.x, y: p.y }),
            contentType: 'application/json',
            dataType: 'json'
        }).done(function (r) {
            if (r && r.selector && isSelectorLabel(fieldLabel($px))) { putSelector($px, r.selector); }
        }).fail(function () {
            // The next hover retries; a toast here would fire on every move.
        }).always(function () {
            selBusy = false;
            if (selPoint) { requestSelector(selPoint); }
        });
    }

    $wrap.on('click', function (ev) {
        if (!inspectOn) { return; }
        ev.preventDefault();
        setInspect(false);
    });

    // --- Do Method: run the preview row's method in the live browser. The
    // runtime answers with the page it ended up on (or why it could not get
    // there); the next sample then shows the result.
    var $do = $('#btn_doMethod');
    var doing = false;

    // The rule code lives in the first closure; it stores its Do refresh on
    // the button so busy state and on* methods are decided in one place.
    function refreshDo() {
        var f = $do.data('vbDoRefresh');
        if (f) { f(); }
    }

    if ($do.length) {
        $do.on('click', function (e) {
            e.preventDefault();
            if (doing) { return; }

            var body = { method: String($('#node-input-previewAction').val() || '') };
            ['field1', 'field2', 'combo1'].forEach(function (name) {
                var $in = $('#node-input-p' + name);
                body[name] = $in.length ? String($in.val() || '') : '';
                // The typedInput's type (msg/flow/global) is part of the value;
                // the runtime needs it to know where the result goes.
                var $t = $('#node-input-p' + name + 'Type');
                if ($t.length) { body[name + 'Type'] = String($t.val() || ''); }
            });

            doing = true;
            $do.data('vbDoing', true);
            refreshDo();
            setNote('running ' + body.method + '...');

            $.ajax({
                url: api('exec'),
                type: 'POST',
                data: JSON.stringify(body),
                contentType: 'application/json',
                dataType: 'json'
            }).done(function (r) {
                // The sampler clears the overlay note on the next shot, so a
                // failure message goes to a toast instead of the note.
                if (r && r.error && RED.notify) {
                    RED.notify('Do Method: ' + r.error, { type: 'warning', timeout: 4000 });
                } else if (r && r.result !== undefined && RED.notify) {
                    // evalJavaScript answers with the page's value; show it
                    // (truncated) since the shot only shows side effects.
                    var shown = (typeof r.result === 'string') ? r.result : JSON.stringify(r.result);
                    if (shown !== undefined) {
                        // At most 256 characters, ellipsized when clipped; an
                        // empty value still gets a toast so "nothing" is visible.
                        var text = String(shown);
                        if (text.length > 256) { text = text.slice(0, 255) + '\u2026'; }
                        if (text === '') { text = '(empty)'; }
                        // RED.notify renders HTML: escape the value so markup
                        // (getHTML results) shows as text, not as elements.
                        text = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                        RED.notify(body.method + ' -> ' + text, { type: 'success', timeout: 4000 });
                    }
                }
                if (typeof tick === 'function') { setTimeout(tick, 100); }
            }).fail(function (xhr) {
                var detail = fail(xhr, 'Do Method failed');
                if (RED.notify) {
                    RED.notify('Do Method failed: ' + detail, { type: 'error', timeout: 4000 });
                }
                if (/not open|crash|closed|Target/i.test(detail)) { session.open = false; }
            }).always(function () {
                doing = false;
                $do.data('vbDoing', false);
                refreshDo();
            });
        });

        refreshDo();
    }
})();
