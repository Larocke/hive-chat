// Chrome can't load a module into a page directly, so this small script does it.
import(chrome.runtime.getURL('extension/page.js'))
