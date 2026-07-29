# poe-trade-tools

Tampermonkey script for a better trading experience on the official Path of Exile trade site.

## Features

- Bulk seller side menu that groups listings by account.
- Item count per seller, with a configurable minimum bulk threshold.
- Seller price overview with simple good/bad price highlighting per currency.
- Seller listed-time shown in the menu using the trade row's listed age.
- One-click teleport from the seller menu.
- Optional toggle: copy a price filter token to clipboard when clicking a bulk seller entry (example: `"57 chaos"`).
- Repeat-click teleport fallback:
	- First click tries the seller's first listing.
	- Second and later clicks try from the seller's last listing backward.
- Auto Load More button in the menu:
	- Polls once per second.
	- Clicks `Load More` automatically.
	- Waits while the page shows `Loading...`.
	- Stops when there is no more `Load More` button.
- Remembers menu minimized state and bulk threshold with cookies.

## Notes

- The script is intended for the official trade site under `pathofexile.com/trade`.
- The seller menu is built from the currently loaded listings on the page.
- Manual `Refresh Listings` clears the stored teleport attempt state.
