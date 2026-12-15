var PaperLoopDOIBridge;
var PaperLoopReaderQuotes;
var PaperLoopLiteratureMentions;
var PaperLoopZoteroCompat;
var PaperLoopNotebook;
var PaperLoopWorkbench;
var PaperLoopWorkbenchStyle;
var PaperLoopWorkbenchIcons;
var PaperLoopWorkbenchInline;
var PaperLoopWorkbenchAPI;
var PaperLoopAgentURL;
var PaperLoopAgent;

function log(message) {
	Zotero.debug(`PaperLoop for Zotero: ${message}`);
}

async function startup({ id, version, rootURI }) {
	try {
		if (Zotero.initializationPromise) {
			await Zotero.initializationPromise;
		}
		Services.scriptloader.loadSubScript(rootURI + "zotero-compat.js");
		const compatibility = PaperLoopZoteroCompat.assertSupported();
		PaperLoopZoteroCompat.loadSubScript(rootURI + "paperloop.js");
		PaperLoopZoteroCompat.loadSubScript(rootURI + "notebook.js");
		PaperLoopZoteroCompat.loadSubScript(rootURI + "reader-quotes.js");
		PaperLoopZoteroCompat.loadSubScript(rootURI + "literature-mentions.js");
		PaperLoopZoteroCompat.loadSubScript(rootURI + "workbench-style.js");
		PaperLoopWorkbenchStyle = PaperLoopWorkbenchStyle.replaceAll("__PL_ROOT__",rootURI);
		PaperLoopZoteroCompat.loadSubScript(rootURI + "workbench-inline.js");
		PaperLoopZoteroCompat.loadSubScript(rootURI + "workbench.js");
		PaperLoopWorkbench.register();
		PaperLoopDOIBridge.register();
		PaperLoopNotebook.register();
		PaperLoopReaderQuotes.register(id);
		PaperLoopLiteratureMentions.register(id, rootURI);
		PaperLoopZoteroCompat.loadSubScript(rootURI + "workbench-api.js");
		try { await PaperLoopWorkbenchAPI.register(); }
		catch (error) { PaperLoopWorkbenchAPI.unregister(); Zotero.logError(error); }
		try {
			PaperLoopZoteroCompat.loadSubScript(rootURI + "paperloop-agent-url.js");
			PaperLoopZoteroCompat.loadSubScript(rootURI + "paperloop-agent.js");
			PaperLoopAgent.register();
		}
		catch (error) { PaperLoopAgent?.unregister(); Zotero.logError(error); }
		log(`started ${version} (${id}) on Zotero ${compatibility.hostVersion}`);
	}
	catch (error) {
		try {
			shutdown();
		}
		catch (cleanupError) {
			Zotero.logError(cleanupError);
		}
		Zotero.logError(error);
	}
}

function shutdown() {
	if (PaperLoopAgent) PaperLoopAgent.unregister();
	PaperLoopAgent = PaperLoopAgentURL = undefined;
	if (typeof PaperLoopWorkbenchAPI !== "undefined") { PaperLoopWorkbenchAPI.unregister(); PaperLoopWorkbenchAPI = undefined; }
	if (typeof PaperLoopWorkbench !== "undefined") { PaperLoopWorkbench.unregister(); PaperLoopWorkbench = undefined; }
	PaperLoopWorkbenchInline = undefined;
	PaperLoopWorkbenchStyle = undefined;
	if (typeof PaperLoopNotebook !== "undefined") {
		PaperLoopNotebook.unregister();
		PaperLoopNotebook = undefined;
	}
	if (typeof PaperLoopLiteratureMentions !== "undefined") {
		PaperLoopLiteratureMentions.unregister();
		PaperLoopLiteratureMentions = undefined;
	}
	if (typeof PaperLoopReaderQuotes !== "undefined") {
		PaperLoopReaderQuotes.unregister();
		PaperLoopReaderQuotes = undefined;
	}
	if (typeof PaperLoopDOIBridge !== "undefined") {
		PaperLoopDOIBridge.unregister();
		PaperLoopDOIBridge = undefined;
	}
	PaperLoopZoteroCompat = undefined;
	log("stopped");
}

function install() {}
function uninstall() {}
function onMainWindowLoad({window}) { PaperLoopWorkbench?.attach(window); PaperLoopAgent?.attach(window); }
function onMainWindowUnload({window}) { PaperLoopAgent?.detach(window); PaperLoopWorkbench?.detach(window); }
