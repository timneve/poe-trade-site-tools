// ==UserScript==
// @name         PoE Trade Tools
// @namespace    http://tampermonkey.net/
// @version      2025-10-23
// @description  Group listings by account, show item count, and add seller overview menu with teleport buttons
// @author       Giapreys
// @match        https://www.pathofexile.com/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=pathofexile.com
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const TRADE_ROW_SELECTOR = '.row:not(.exchange)';
    const AUTO_LOAD_INTERVAL_MS = 1000;


    document.head.append(Object.assign(document.createElement("style"), {
        type: "text/css",
        textContent: `
        body {
            background: black;
        }
    `
    }));

    function isTradePage() {
        return location.pathname.startsWith('/trade') || !!document.getElementById('trade-item-template');
    }

    function getTradeListings() {
        return Array.from(document.querySelectorAll(TRADE_ROW_SELECTOR)).filter(listing => {
            return listing.querySelector('[data-field="price"]') && listing.querySelector('.btns');
        });
    }

    function getAccountName(listing) {
        const accountLink = listing.querySelector('.info .profile-link a, .character-name .profile-link a');
        const accountContainer = listing.querySelector('.info .profile-link, .character-name .profile-link');
        const source = accountLink || accountContainer;

        if (!source) {
            return '';
        }

        return source.textContent.replace(/\(\d+\s+items?\)/g, '').trim();
    }

    function findTravelButton(listing) {
        return Array.from(listing.querySelectorAll('.direct-btn')).find(button => {
            return button.textContent.includes('Travel');
        }) || null;
    }

    function getListingPriceData(listing) {
        const priceSpan = listing.querySelector('[data-field="price"]');

        if (!priceSpan) {
            return null;
        }

        const directChildSpans = Array.from(priceSpan.children).filter(element => {
            return element.tagName === 'SPAN';
        });
        const amountSpan = directChildSpans.find(element => {
            return !element.classList.contains('price-label') && !element.classList.contains('currency-text');
        });
        const currencyContainer = priceSpan.querySelector('.currency-text, .currency-image');
        const currencyImgElement = priceSpan.querySelector('.currency-image img');
        const currencyTextNode = currencyContainer ? Array.from(currencyContainer.childNodes).find(node => {
            return node.nodeType === Node.TEXT_NODE && node.textContent.trim();
        }) : null;
        const amount = amountSpan ? parseFloat(amountSpan.textContent.trim()) : NaN;
        const currency = currencyImgElement?.getAttribute('title') || currencyTextNode?.textContent.trim() || '';

        if (!Number.isFinite(amount) || !currency) {
            return null;
        }

        return {
            amount,
            amountText: amountSpan.textContent.trim(),
            currency,
            currencyImgElement
        };
    }

    function getListingAgeText(listing) {
        const indexedText = listing.querySelector('[data-field="indexed"] small');

        if (!indexedText) {
            return '';
        }

        return indexedText.textContent.trim();
    }

    function normalizeCurrencyForClipboard(currency) {
        return currency
            .trim()
            .toLowerCase()
            .replace(/\s+orb\b/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function getPriceClipboardText(listing) {
        const priceData = getListingPriceData(listing);

        if (!priceData) {
            return '';
        }

        const normalizedCurrency = normalizeCurrencyForClipboard(priceData.currency);
        if (!normalizedCurrency) {
            return '';
        }

        return `"${priceData.amountText} ${normalizedCurrency}"`;
    }

    async function copyTextToClipboard(text) {
        if (!text) {
            return false;
        }

        if (navigator.clipboard && window.isSecureContext) {
            await navigator.clipboard.writeText(text);
            return true;
        }

        const textArea = document.createElement('textarea');
        textArea.value = text;
        textArea.style.position = 'fixed';
        textArea.style.left = '-9999px';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();

        let copied = false;
        try {
            copied = document.execCommand('copy');
        } finally {
            document.body.removeChild(textArea);
        }

        return copied;
    }

    function getLoadMoreButton() {
        return Array.from(document.querySelectorAll('.load-more-btn')).find(button => {
            const text = button.textContent.trim();
            return text === 'Load More' || text === 'Loading...';
        }) || null;
    }

    function getLoadMoreButtonState() {
        const button = getLoadMoreButton();

        if (!button) {
            return {
                button: null,
                text: '',
                isLoading: false,
                canClick: false
            };
        }

        const text = button.textContent.trim();

        return {
            button,
            text,
            isLoading: text === 'Loading...',
            canClick: text === 'Load More' && !button.disabled
        };
    }

    let autoLoadMoreInterval = null;

    function stopAutoLoadMore(reason = 'Stopped') {
        if (autoLoadMoreInterval !== null) {
            clearInterval(autoLoadMoreInterval);
            autoLoadMoreInterval = null;
            console.debug('[VERIFY PoE Trade Tools] Auto Load More stopped', { reason });

            if (document.getElementById('poe-seller-menu')) {
                groupListingsAndShowMenu();
            }
        }
    }

    function isAutoLoadMoreRunning() {
        return autoLoadMoreInterval !== null;
    }

    function startAutoLoadMore() {
        if (isAutoLoadMoreRunning()) {
            return;
        }

        console.debug('[VERIFY PoE Trade Tools] Auto Load More started');

        autoLoadMoreInterval = setInterval(() => {
            const state = getLoadMoreButtonState();

            if (!state.button) {
                stopAutoLoadMore('No more Load More button');
                return;
            }

            if (state.isLoading) {
                return;
            }

            if (state.canClick) {
                state.button.click();
                console.debug('[VERIFY PoE Trade Tools] Auto Load More clicked button');
                return;
            }

            stopAutoLoadMore(`Unhandled button state: ${state.text || 'unknown'}`);
        }, AUTO_LOAD_INTERVAL_MS);
    }

    function toggleAutoLoadMore() {
        if (isAutoLoadMoreRunning()) {
            stopAutoLoadMore('Stopped by user');
            return;
        }

        startAutoLoadMore();
        if (document.getElementById('poe-seller-menu')) {
            groupListingsAndShowMenu();
        }
    }

    if (!isTradePage()) {
        console.debug('[VERIFY PoE Trade Tools] Skipping non-trade page', location.pathname);
        return;
    }

    // Inject custom CSS
    document.head.append(Object.assign(document.createElement("style"), {
        type: "text/css",
        textContent: `
        body {
            background: black;
        }

        body {
            background: black;
        }

        .btn.btn-xs.btn-default.direct-btn.active.disabled {
            color: red;
            opacity: 0.2;
        }

        .acc-count-badge {
            margin-left: 6px;
            color: #e9cf9f;
            font-weight: bold;
            font-size: 0.9em;
        }

        #poe-seller-menu {
            position: fixed;
            top: 70px;
            right: 20px;
            max-height: 80vh;
            overflow-y: auto;
            background: #1e1e1e;
            color: #e9cf9f;
            border: 1px solid #444;
            padding: 12px;
            z-index: 9999;
            font-size: 13px;
            font-family: sans-serif;
            transition: width 0.3s ease;
        }

        #poe-seller-menu.minimized {
            width: 40px;
            height: 40px;
            padding: 8px;
            overflow: hidden;
        }

        #poe-seller-menu .menu-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 4px;
        }

        #poe-seller-menu.minimized .menu-header {
            width: 20px;
            height: 20px;
        }

        #poe-seller-menu .toggle-btn {
            background: none;
            border: none;
            color: #e9cf9f;
            font-size: 16px;
            cursor: pointer;
            padding: 0;
            line-height: 1;
        }

        #poe-seller-menu .toggle-btn:hover {
            color: white;
        }

        #poe-seller-menu .menu-content {
            display: flex;
            flex-direction: column;
        }

        #poe-seller-menu.minimized .menu-content {
            display: none;
        }

        #poe-seller-menu.minimized .menu-title {
            display: none;
        }

        #poe-seller-menu .menu-title {
            font-weight: bold;
            margin-bottom: 4px;
            text-align: center;
        }

        #poe-seller-menu .menu-description {
            font-size: 11px;
            color: #999;
            margin-bottom: 8px;
        }

        #poe-seller-menu .bulk-threshold {
            display: flex;
            align-items: center;
            margin-bottom: 8px;
            font-size: 11px;
        }

        #poe-seller-menu .menu-toggle {
            display: flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 8px;
            font-size: 11px;
            color: #999;
        }

        #poe-seller-menu .menu-toggle input {
            margin: 0;
            accent-color: #a8782a;
        }

        #poe-seller-menu .bulk-threshold label {
            color: #999;
            margin-right: 6px;
        }

        #poe-seller-menu .bulk-threshold input {
            width: 40px;
            padding: 2px 4px;
            background: #333;
            color: #e9cf9f;
            border: 1px solid #555;
            border-radius: 2px;
            font-size: 11px;
            text-align: center;
        }

        #poe-seller-menu .seller-name {
            color: #e9cf9f;
            font-weight: bold;
            font-size: 11px;
            display: block;
            margin-top: 2px;
        }

        #poe-seller-menu .seller-listed {
            color: #999;
            font-size: 11px;
            display: block;
            margin-top: 2px;
        }

        #poe-seller-menu .item-count {
            color: white;
            font-weight: bold;
        }

        #poe-seller-menu .refresh-btn {
            margin: 0 auto;
            padding: 4px;
            background: #444;
            color: white;
            border: 1px solid #666;
            cursor: pointer;
            font-weight: bold;
        }

        #poe-seller-menu .refresh-btn:hover {
            background: #555;
        }

        #poe-seller-menu .auto-load-btn {
            margin: 0 auto 8px;
            padding: 4px 8px;
            background: #444;
            color: white;
            border: 1px solid #666;
            cursor: pointer;
            font-weight: bold;
        }

        #poe-seller-menu .auto-load-btn:hover {
            background: #555;
        }

        #poe-seller-menu .auto-load-btn.running {
            background: #6b4b1f;
            border-color: #a8782a;
            color: #f6d9a6;
        }

        #poe-seller-menu .auto-load-status {
            margin-bottom: 8px;
            font-size: 11px;
            color: #999;
            text-align: center;
        }

        #poe-seller-menu .seller-entry {
            margin-bottom: 6px;
            padding: 4px;
            cursor: pointer;
            border-radius: 3px;
            transition: background-color 0.2s;
        }

        #poe-seller-menu .seller-entry:hover {
            background: #333;
        }

        #poe-seller-menu .price-good {
            color: #4CAF50 !important;
            font-weight: bold;
        }

        #poe-seller-menu .price-bad {
            color: #F44336 !important;
        }

        #poe-seller-menu .seller-entry.teleported {
            opacity: 0.4;
            background-color: #2a2a2a;
        }

        #poe-seller-menu .seller-entry.teleported:hover {
            opacity: 0.6;
        }
    `
    }));

    // Cookie utility functions
    function setCookie(name, value, days = 30) {
        const expires = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toUTCString();
        document.cookie = `${name}=${value}; expires=${expires}; path=/`;
    }

    function getCookie(name) {
        const value = `; ${document.cookie}`;
        const parts = value.split(`; ${name}=`);
        if (parts.length === 2) return parts.pop().split(';').shift();
        return null;
    }

    // Track teleported sellers with their item counts
    let teleportedSellers = new Map();

    function getTeleportAttemptData(accName, listingCount) {
        const existingData = teleportedSellers.get(accName);

        if (!existingData || existingData.count !== listingCount) {
            return {
                count: listingCount,
                attemptCount: 0
            };
        }

        return existingData;
    }

    // Get bulk threshold from cookie or default to 2
    let bulkThreshold = parseInt(getCookie('poe-bulk-threshold')) || 2;
    let copyPriceOnTeleport = getCookie('poe-copy-price-on-teleport') !== 'false';

    console.debug('[VERIFY PoE Trade Tools] Initialized', {
        path: location.pathname,
        bulkThreshold,
        copyPriceOnTeleport
    });

    function createSellerMenu(accountMap) {
        const oldMenu = document.getElementById('poe-seller-menu');
        const wasMinimized = oldMenu ? oldMenu.classList.contains('minimized') : getCookie('poe-menu-minimized') === 'true';
        if (oldMenu) oldMenu.remove();

        const menu = document.createElement('div');
        menu.id = 'poe-seller-menu';
        if (wasMinimized) {
            menu.classList.add('minimized');
        }

        // Header with title and toggle button
        const header = document.createElement('div');
        header.className = 'menu-header';

        const title = document.createElement('div');
        title.className = 'menu-title';
        title.textContent = 'Bulk Sellers';

        const toggleBtn = document.createElement('button');
        toggleBtn.className = 'toggle-btn';
        toggleBtn.textContent = '📦';
        toggleBtn.onclick = () => {
            menu.classList.toggle('minimized');
            // Save state to cookie
            setCookie('poe-menu-minimized', menu.classList.contains('minimized'));
        };

        header.appendChild(title);
        header.appendChild(toggleBtn);
        menu.appendChild(header);

        // Menu content (everything except the header)
        const content = document.createElement('div');
        content.className = 'menu-content';

        const description = document.createElement('div');
        description.className = 'menu-description';
        description.textContent = 'Click on name to teleport';
        content.appendChild(description);

        // Add bulk threshold input
        const thresholdDiv = document.createElement('div');
        thresholdDiv.className = 'bulk-threshold';

        const thresholdLabel = document.createElement('label');
        thresholdLabel.textContent = 'Min items:';

        const thresholdInput = document.createElement('input');
        thresholdInput.type = 'number';
        thresholdInput.min = '1';
        thresholdInput.max = '10';
        thresholdInput.value = bulkThreshold;
        thresholdInput.onchange = () => {
            const newThreshold = parseInt(thresholdInput.value) || 2;
            if (newThreshold !== bulkThreshold) {
                bulkThreshold = newThreshold;
                setCookie('poe-bulk-threshold', bulkThreshold);
                groupListingsAndShowMenu(); // Refresh with new threshold
            }
        };

        thresholdDiv.appendChild(thresholdLabel);
        thresholdDiv.appendChild(thresholdInput);
        content.appendChild(thresholdDiv);

        const copyPriceToggleDiv = document.createElement('label');
        copyPriceToggleDiv.className = 'menu-toggle';

        const copyPriceToggle = document.createElement('input');
        copyPriceToggle.type = 'checkbox';
        copyPriceToggle.checked = copyPriceOnTeleport;
        copyPriceToggle.onchange = () => {
            copyPriceOnTeleport = copyPriceToggle.checked;
            setCookie('poe-copy-price-on-teleport', copyPriceOnTeleport);
            console.debug('[VERIFY PoE Trade Tools] Updated clipboard copy toggle', {
                copyPriceOnTeleport
            });
        };

        const copyPriceToggleText = document.createElement('span');
        copyPriceToggleText.textContent = 'Copy price on click';

        copyPriceToggleDiv.appendChild(copyPriceToggle);
        copyPriceToggleDiv.appendChild(copyPriceToggleText);
        content.appendChild(copyPriceToggleDiv);

        const autoLoadBtn = document.createElement('button');
        autoLoadBtn.className = 'auto-load-btn';
        autoLoadBtn.textContent = isAutoLoadMoreRunning() ? 'Stop Auto Load' : 'Auto Load More';
        if (isAutoLoadMoreRunning()) {
            autoLoadBtn.classList.add('running');
        }
        autoLoadBtn.onclick = () => {
            toggleAutoLoadMore();
        };
        content.appendChild(autoLoadBtn);

        const autoLoadStatus = document.createElement('div');
        autoLoadStatus.className = 'auto-load-status';
        autoLoadStatus.textContent = isAutoLoadMoreRunning()
            ? 'Auto-clicking Load More every 1s'
            : 'Click to auto-load more results';
        content.appendChild(autoLoadStatus);

        // First pass: collect all prices by currency
        const pricesByCurrency = new Map();
        accountMap.forEach((listings, accName) => {
            if (listings.length < bulkThreshold) return;

            const firstListing = listings[0];
            const priceData = getListingPriceData(firstListing);
            if (priceData) {
                if (!pricesByCurrency.has(priceData.currency)) {
                    pricesByCurrency.set(priceData.currency, []);
                }
                pricesByCurrency.get(priceData.currency).push({ amount: priceData.amount, accName });
            }
        });

        // Calculate price thresholds for each currency
        const priceThresholds = new Map();
        pricesByCurrency.forEach((prices, currency) => {
            if (prices.length < 2) return; // Need at least 2 sellers to compare

            const amounts = prices.map(p => p.amount).sort((a, b) => a - b);
            const minPrice = amounts[0];
            const maxPrice = amounts[amounts.length - 1];
            const priceRange = maxPrice - minPrice;

            // Good deal: bottom 30% of price range
            // Bad deal: top 30% of price range
            const goodThreshold = minPrice + (priceRange * 0.3);
            const badThreshold = maxPrice - (priceRange * 0.3);

            priceThresholds.set(currency, { good: goodThreshold, bad: badThreshold });
        });

        accountMap.forEach((listings, accName) => {
            if (listings.length < bulkThreshold) return;

            // Get the price from the first listing
            let priceText = '';
            let currencyImg = null;
            let priceClass = '';
            let listedText = '';
            const firstListing = listings[0];
            const priceData = getListingPriceData(firstListing);
            listedText = getListingAgeText(firstListing);
            if (priceData) {
                priceText = ` @ ${priceData.amountText} ${priceData.currency}`;

                // Determine price class based on thresholds
                const threshold = priceThresholds.get(priceData.currency);
                if (threshold) {
                    if (priceData.amount <= threshold.good) {
                        priceClass = 'price-good';
                    } else if (priceData.amount >= threshold.bad) {
                        priceClass = 'price-bad';
                    }
                }

                // Clone the currency image for display
                if (priceData.currencyImgElement) {
                    currencyImg = priceData.currencyImgElement.cloneNode(true);
                    currencyImg.style.cssText = 'width: 16px; height: 16px; margin-left: 4px; vertical-align: middle;';
                }
            }

            const entry = document.createElement('div');
            entry.className = 'seller-entry';

            // Check if this seller was previously teleported with same item count
            const teleportedData = teleportedSellers.get(accName);
            if (teleportedData && teleportedData.count === listings.length) {
                entry.classList.add('teleported');
            }

            entry.onclick = async () => {
                const attemptData = getTeleportAttemptData(accName, listings.length);
                const useReverseOrder = attemptData.attemptCount >= 1;
                const listingsToTry = useReverseOrder ? Array.from(listings).reverse() : listings;

                console.debug('[VERIFY PoE Trade Tools] Teleport attempt', {
                    seller: accName,
                    attemptCount: attemptData.attemptCount + 1,
                    order: useReverseOrder ? 'last-to-first' : 'first-to-last',
                    listingCount: listings.length
                });

                for (const listing of listingsToTry) {
                    const teleportBtn = findTravelButton(listing);
                    if (teleportBtn) {
                        if (copyPriceOnTeleport) {
                            const clipboardText = getPriceClipboardText(listing);
                            if (clipboardText) {
                                try {
                                    const copied = await copyTextToClipboard(clipboardText);
                                    console.debug('[VERIFY PoE Trade Tools] Copied listing price text to clipboard', {
                                        seller: accName,
                                        text: clipboardText,
                                        copied
                                    });
                                } catch (error) {
                                    console.debug('[VERIFY PoE Trade Tools] Failed to copy listing price text', {
                                        seller: accName,
                                        text: clipboardText,
                                        error: error instanceof Error ? error.message : String(error)
                                    });
                                }
                            } else {
                                console.debug('[VERIFY PoE Trade Tools] No price data available for clipboard copy', {
                                    seller: accName
                                });
                            }
                        } else {
                            console.debug('[VERIFY PoE Trade Tools] Clipboard copy skipped by toggle', {
                                seller: accName
                            });
                        }

                        teleportBtn.click();
                        // Mark as teleported with current item count
                        entry.classList.add('teleported');
                        teleportedSellers.set(accName, {
                            count: listings.length,
                            attemptCount: attemptData.attemptCount + 1
                        });
                        break;
                    }
                }
            };

            const infoSpan = document.createElement('span');
            infoSpan.innerHTML = `<span class="item-count">${listings.length}</span> items @ `;
            entry.appendChild(infoSpan);

            // Add price amount with color coding
            if (priceText) {
                const priceMatch = priceText.match(/ @ (\d+(?:\.\d+)?)\s*(.+)/);
                if (priceMatch) {
                    const priceAmount = document.createElement('span');
                    priceAmount.textContent = priceMatch[1];
                    if (priceClass) {
                        priceAmount.className = priceClass;
                    }
                    entry.appendChild(priceAmount);

                    const currencyText = document.createElement('span');
                    currencyText.textContent = ` ${priceMatch[2]}`;
                    entry.appendChild(currencyText);
                } else {
                    const fullPrice = document.createElement('span');
                    fullPrice.textContent = priceText;
                    entry.appendChild(fullPrice);
                }
            }

            // Add currency image if available
            if (currencyImg) {
                entry.appendChild(currencyImg);
            }

            // Add account name on new line
            const nameSpan = document.createElement('span');
            nameSpan.className = 'seller-name';
            nameSpan.textContent = accName;
            entry.appendChild(nameSpan);

            if (listedText) {
                const listedSpan = document.createElement('span');
                listedSpan.className = 'seller-listed';
                listedSpan.textContent = listedText;
                entry.appendChild(listedSpan);
            }

            content.appendChild(entry);
        });

        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'refresh-btn';
        refreshBtn.textContent = '🔄 Refresh Listings';
        refreshBtn.onclick = () => {
            teleportedSellers.clear(); // Clear teleported state on manual refresh
            console.debug('[VERIFY PoE Trade Tools] Cleared teleport attempt state');
            groupListingsAndShowMenu();
        };
        content.appendChild(refreshBtn);

        menu.appendChild(content);
        document.body.appendChild(menu);
    }

    function groupListingsAndShowMenu() {
        const listings = getTradeListings();
        const accountMap = new Map();

        listings.forEach(listing => {
            const accName = getAccountName(listing);

            if (!accName) return;

            if (!accountMap.has(accName)) {
                accountMap.set(accName, []);
            }
            accountMap.get(accName).push(listing);
        });

        console.debug('[VERIFY PoE Trade Tools] Rebuilt seller menu', {
            listingCount: listings.length,
            sellerCount: accountMap.size,
            bulkThreshold,
            sellersWithListedTime: Array.from(accountMap.values()).filter(listings => getListingAgeText(listings[0])).length
        });

        createSellerMenu(accountMap);
    }

    // Debounced observer to prevent Chrome crashes
    let debounceTimer;
    const observer = new MutationObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            if (getTradeListings().length > 0) {
                groupListingsAndShowMenu();
            }
        }, 1000); // Wait 1 second after last mutation
    });

    const app = document.getElementById('app');
    if (app) {
        observer.observe(app, { childList: true, subtree: true });
    }

    // Initial run
    setTimeout(groupListingsAndShowMenu, 2000);
})();
