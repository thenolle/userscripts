// ==UserScript==
// @name        FRAnime Companion
// @namespace   https://github.com/thenolle/userscripts
// @version     0.1.0
// @description Filler badges, best-player recommendations, skip buttons and cancellable auto-next for franime.fr, backed by a community database on GitHub.
// @author      Nolly
// @license     PolyForm-Strict-1.0.0
// @homepageURL https://github.com/thenolle/userscripts/tree/master/franime
// @supportURL  https://github.com/thenolle/userscripts/issues
// @updateURL   https://raw.githubusercontent.com/thenolle/userscripts/dist/franime/franime.meta.js
// @downloadURL https://raw.githubusercontent.com/thenolle/userscripts/dist/franime/franime.user.js
// @icon        https://www.google.com/s2/favicons?sz=64&domain=franime.fr
// @match       https://franime.fr/*
// @match       https://*/*
// @run-at      document-idle
// @connect     raw.githubusercontent.com
// @connect     api.github.com
// @grant       GM_getValue
// @grant       GM_setValue
// @grant       GM_deleteValue
// @grant       GM_registerMenuCommand
// @grant       GM_unregisterMenuCommand
// @grant       GM_xmlhttpRequest
// @grant       unsafeWindow
// ==/UserScript==
