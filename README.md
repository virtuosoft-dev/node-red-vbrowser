# node-red-vbrowser
A virtual web browser (a.k.a. "headless browser") for automation in Node-RED.

The **vbrowser** node provides a full browser appearing as a node in your palette. Send an http(s) URL in `msg.payload` and the node loads the page; the page HTML source is output in `msg.payload` with `msg.nbrowser.url`, `msg.nbrowser.title` and `msg.nbrowser.status` filled in, along with `msg.browserID` naming the browser instance used.

The node's edit panel provides the ability to easily navigate and automate most web browser operations as well as display a live interactive preview for easy debugging. A later **vbrowser** node that receives a message with a non-empty `msg.browserID` attaches to that existing browser and its page instead of starting its own, so you can spread a session across several nodes in your flow. When used with the **[node-red-contrib-string](https://github.com/steveorevo/node-red-contrib-string)** node and the **switch** node, vbrowser enables an unprecedented level of versatility and functionality to the already powerful Node-RED set of capabilities.

This might be useful for:

* Reading and aggregating your favorite articles
* Writing your own Instapaper clone
* Testing your web sites

Please don't use this for:

* Taking over a country politically and/or socially
* Stealing other peoples' intellectual property
* Making crappy spam sites
* Being a jerk

## A re-write from the ground up
This node is a re-write from the ground up of the original [steveorevo/node-red-contrib-nbrowser](https://github.com/steveorevo/node-red-contrib-nbrowser) node. The original was built on Electron and NightmareJS, which are effectively unmaintained today (the last NightmareJS release was 3.0.2 in 2019, and node-red-contrib-nbrowser was last published in 2018). Its Electron/Chromium stack has also fallen far behind the web, so modern sites break on it, and it cannot be kept current.

vbrowser replaces that foundation with [Playwright](https://playwright.dev), Microsoft's actively maintained browser automation library. Playwright ships and manages its own Chromium builds (headless or headed), supports modern pages, works with downloads, dialogs and console events, and is updated alongside every Chromium release. The method names and semantics follow the original where practical so existing nbrowser flows translate naturally, while the node, its property panel and its runtime were rebuilt from scratch - including a live Preview tab that renders a sample of the page and lets you try methods and pick elements straight from the screenshot.

## How to Use vbrowser
1) Drag a **vbrowser** node onto your flow and open its property sheet.
2) On the **Actions** tab, add the methods you want to run, in order. Each method shows only the parameter fields it needs.
3) On the **Options** tab set the browser instance ID, viewport size and how long the browser stays open between messages.
4) Wire it up: send an http(s) URL in `msg.payload`, or use the `gotoURL` method. The resulting page HTML source is output in `msg.payload`.
5) Optionally open the **Preview** tab to start a live sample browser; try a method, hover the screenshot to pick a selector or click point, and watch the result immediately.

The **Preview** tab is a design-time convenience. It has no message or context, so typed `msg`/`flow`/`global` values cannot be resolved there; use literal values while previewing. The `on*` methods are page events answered by the real node and are disabled in the preview.

## Options
***ID***
The browser instance ID to use when `msg.browserID` is absent or empty (default: the node's own id). It can be a literal string or typed as msg/flow/global to take the ID at run time. The instance ID actually used is written to the output message as `msg.browserID`.

***Actions delay***
Milliseconds to wait between each method in the Actions list (default: 100). This pause is not counted against the Close after inactivity timeout.

***Close after***
Seconds of inactivity after which the browser instance is closed (default: 15). Any action restarts the countdown, and a vbrowser node that picks up an existing instance restarts it using that node's own Close after value.

***Viewport Width / Height***
The initial browser window size in pixels (default: 1280 x 900).

***Ignore SSL certificate errors***
Continue when a site's certificate is untrusted, e.g. self-signed certificates used during development.

## Methods
The following methods can be used to navigate or analyze a given web page. Many methods require a valid CSS selector; unlike NightmareJS or PhantomJS, vbrowser waits for the given CSS selector to appear, eliminating the need to insert extra wait methods. Selector parameters take a CSS selector, and with the Preview tab open the screenshot's eyedropper can pick an element's selector or a click point into the field. Selectors that fail to appear generate a catchable timeout error.

Parameters may also accept a flow output or context property to store an existing value. When a method returns a value, an **Output** field selects where the value goes: a `msg`/`flow`/`global` context property, or a flow output which delivers it in `msg.payload`. The full reference is in the node's help tab; the methods are:

* **check** - Check or uncheck a checkbox.
* **clearCookie** - Clear a named cookie, or every cookie when the name is blank.
* **evalJavaScript** - Evaluate JavaScript in the page and return the result (a returned promise is awaited). The legacy `removeTargetAttr()` helper is available in the page.
* **setCookie** - Set the value of a cookie.
* **getCookie** - Retrieve the value of a named cookie.
* **getHeaders** - Retrieve the response headers for the current page.
* **getHTML** - Get the inner HTML of the given selector, or the entire page source.
* **getText** - Get the inner text of the given selector, or the entire page text.
* **getAttributes** - Collect the attributes of the selected element(s).
* **getReadability** - Extract the readable article content (title and text) with Mozilla Readability.
* **getURL** - Get the URL of the current page.
* **goBack** / **goForward** - Navigate back / forward in the browser history.
* **gotoURL** - Navigate to the given URL.
* **header** - Add or reset an HTTP header override for all requests.
* **insert** - Set the value of an input element without typing.
* **isVisible** / **isPresent** - Return whether an element is visible / present.
* **keyPress** - Press a key (or key combination) on the page.
* **mouseClick** / **mouseDoubleClick** - Click or double-click the matched element.
* **mouse** - Simulate a mouse event (up, down, over, out) on the selected element.
* **moveTo** - Move the mouse to a position.
* **onAuthenticate** - Answer basic HTTP authentication.
* **onAlert** / **onConfirm** / **onPrompt** - Capture or answer alert, confirm and prompt dialogs.
* **onConsole** - Capture console messages from the page.
* **onDownload** - Save a downloaded item to a file.
* **refresh** - Refresh the current page.
* **saveAs** - Save the current page as a screenshot image, HTML (with its resources) or PDF.
* **saveToPNG** / **saveToJPEG** - Save the page or an element as an image.
* **scrollTo** / **scrollIntoView** - Scroll the page to a position, or scroll an element into view.
* **select** - Set a dropdown to the option with the matching value.
* **type** - Type text into an element, emitting keyboard events.
* **upload** - Set the file(s) on an `input[type="file"]` element.
* **userAgent** - Set the user agent sent to web servers.
* **viewport** - Set the viewport size at runtime.
* **wait** - Wait a number of seconds, or wait for a selector to appear.

## How to Install
You can install vbrowser via [Node-RED's built in palette manager](https://nodered.org/docs/user-guide/editor/palette/manager) and searching for `node-red-vbrowser`

or

Run the following command in your Node-RED user directory (typically ~/.node-red):

    npm install node-red-vbrowser

The **vbrowser** node will appear in the palette under the network group.

Playwright is a dependency of this node and its npm package downloads the Chromium build it needs during install. If your environment skips postinstall scripts (for example a global npm config with `ignore-scripts`), install the browser once by hand:

    npx playwright install chromium

Node.js 20 or newer is required (Playwright's minimum).

## Building
The vbrowser node was built using the same author's [Node-Maker](https://github.com/steveorevo/node-maker) project. Included in this repo is the flows.json file containing the flow needed to build vbrowser. Simply import this flow into Node-RED and click the associated inject button. The current version of node-red-vbrowser folder will appear in your Node-RED's node_modules folder.

Unlike a plain generated package, this repository also keeps the builder flow itself (flows.json) and its [flow2src](https://github.com/steveorevo/node-red-flow2src) mirror (src/) under version control, so the node can be maintained from inside Node-RED:

1) Include the flow2src node on the project's flow (it is already in flows.json).
2) Enable [Node-RED's project mode](https://nodered.org/docs/user-guide/projects/) to manage the files within Node-RED itself.
3) Edit the templates and functions in src/ (or in the editor), then use the flow2src "Src-to-Flow" button to merge changes back into flows.json.
4) Click the build inject button to regenerate the node into node_modules/node-red-vbrowser, and copy the resulting vbrowser/ folder, README.md, LICENSE and package.json to the repo root.

The files in src/ are the source code for every Node-Maker subflow and template; the built node is the vbrowser/ folder. The published npm package contains only the built node (the `files` field in package.json limits it to vbrowser/), so the builder flow and src/ stay out of npm installs.

## Support the Creator
You can help Steveorevo's open source development endeavors by donating any amount. Your donation, no matter how large or small helps pay for his time and resources to create MIT and GPL licensed projects that you and the world can benefit from. Click the link below to donate today :)
<div>
         

[<kbd> <br> Donate to this Project <br> </kbd>][KBD]


</div>


<!---------------------------------------------------------------------------->

[KBD]: https://steveorevo.com/donate

https://steveorevo.com/donate
