Pins the player lot market and buy contracts.

- Lots: the cheapest lot is bought first; a player lot sells an item the shop never stocked; stacks sell several units per call; the API lists every lot of an item.
- Buy contracts: creation charges the buyer, a sale fills the contract, and a character buyer without inventory room falls back to the shelf; contracts create and cancel through the API with a refund.
- AI contracts: an advanced producer posts an order players can fill.
- Advanced agents: level 10+ marked advanced and wiped at the cap; they sell only real stock at double base price; API sale transfers money and depletes stock.

Fixtures: port-0 Fastify (shop+agent routes), :memory: DB, fs-loaded data.
