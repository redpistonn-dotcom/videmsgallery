# Videm's Gallery — Storefront (React)

Customer-facing website for Videm's Gallery, a furniture & interior shop.
React 19 + Vite + React Router, talking to the Express/PostgreSQL API in `../backend`
(catalogue, combos, delivery, cart quote, orders, customer accounts, wishlist, first-party analytics).

## Run

```bash
# 1. backend (embedded database, no Supabase needed)      -> http://localhost:4000
cd ../backend && npm install && npm run dev:local
# 2. storefront                                           -> http://localhost:5173
cd ../frontend && npm install && npm run dev
```

`vite dev` proxies `/api` and `/uploads` to `http://localhost:4000` (override with `VITE_DEV_API`), so the browser only ever talks to its
own origin: no CORS and no API address baked into the bundle.

| Script | What it does |
|---|---|
| `npm run dev` | dev server with the API proxy |
| `npm run build` | production build in `dist/` (account / checkout / order pages are code-split) |
| `npm test` | vitest unit tests (API client, auth/refresh, cart model + quote mapping, money, forms, analytics) |
| `npm run lint` | oxlint |

Production: serve `dist/` and the API under one origin (`/api`, `/uploads` reverse-proxied), or build with
`VITE_API_URL=https://api.example.com/api` and add the storefront origin to the backend `CORS_ORIGINS`.

## Where the data comes from

Nothing about products, prices, stock, delivery or totals is hard-coded any more (`src/data/catalog.js` is gone).

| Screen | API |
|---|---|
| Header nav, footer, home category tiles | `GET /categories` |
| Hero, "Shop the room", combo tabs | `GET /combos` (products, slots, default pieces) |
| Trending rails, deal card | `GET /products?tag=New`, `?tag=Bestseller`, `?sale=true&sort=off` |
| Shop | `GET /products` with `category, q, min, max, inStock, sale, sort, page` (all in the URL, server side) |
| Search suggestions | `GET /products?q=&limit=5` (debounced, previous request aborted) |
| Product | `GET /products/:slug` (finishes, specs, images, related, combos, `seo`) + `GET /delivery/check` |
| Combo | `GET /combos/:slug` + `POST /combos/:slug/quote` for every swap (original / replacement / final / saving are the server's numbers) |
| Cart (drawer, page, checkout summary) | `POST /cart/quote` (lines, coupon, delivery, total, stock problems) |
| Checkout | `GET /delivery/check`, `POST /orders`, `POST /payments/juspay/session` |
| Confirmation / tracking | `GET /orders/:orderNo?phone=` (guest) or `GET /me/orders/:orderNo` (signed in) |
| Account | `/auth/*`, `/me`, `/me/addresses`, `/me/wishlist`, `/me/orders`, `/me/cart` |
| Public settings (free-delivery threshold, radius) | `GET /settings/public` |

Static copy that has no API model lives in `src/content/home.js`: hero trust line, "why us" cards, reviews, services band,
budget chips and the **offer chips**. The API deliberately does not publish a coupon list, so those three chips (VIDEM10 / COMBO15 /
FIRST5) are static text; whether a code applies is always decided by the server when it is applied in the cart. Keep the list in step
with the coupons created in the admin. The old fake "deal ends in" countdown and the fake newsletter form were removed (no backing
data / endpoint); the deal card now shows the product with the biggest saving from the API.

Product photos: when a product has `images[]` the real photo is shown (with a graceful fallback), otherwise the brand SVG art by
`kind`/`tone`.

## Architecture

```
src/lib/api.js         fetch wrapper: base URL, JSON, { error: { code, message, details } } -> ApiError, timeout, AbortSignal,
                       retry ONLY for GET (network / 502-504 / 429 with Retry-After), bearer + one refresh-and-replay on 401
src/lib/auth.js        session store: access token in memory, HttpOnly refresh cookie, single-flight refresh
src/lib/cartModel.js   pure cart logic: line identity, merge, quote -> line mapping
src/lib/analytics.js   first-party events (see below)
src/hooks/useQuery.js  ~1 KB stale-while-revalidate cache hook (chosen over react-query to keep the bundle small)
src/context/           Auth, Cart, Wishlist providers
src/pages/, src/components/, src/content/
```

Every data screen has a loading skeleton, an empty state and an error state with a **Try again** button; if the API is down the header,
hero, footer and the saved cart stay on screen and each section explains what is wrong.

### Cart and prices
The cart holds only `{ type, productId | comboSlug, finish?, picks?, qty }` (+ a cosmetic name/art hint). **No price is stored or sent.**
Each change (debounced 300 ms) calls `POST /cart/quote`; every amount on the drawer, cart page and checkout summary is that response
(figures dim while a new quote loads). Coupons are applied by asking the server; its message is shown verbatim. Stock problems
(`stockProblems`) and unavailable lines (`problems`) are flagged on the line and **block checkout** until resolved.

Guests keep the cart in `localStorage`. Signed in, the cart is `PUT /cart/sync`ed (debounced) and `GET /me/cart` brings it to another
device. On login the guest cart is merged into the account cart keeping the **larger quantity** of a shared line (never the sum, so a cart
that was already synced from this device is not doubled). Afterwards the server copy wins when this device has no unsynced edits.

### Checkout and orders
`POST /orders` carries identity + address (or `addressId`) + cart lines + `visitorId`: never prices. Server validation (`details[].path`) is
mapped onto the matching fields; 409 stock conflicts, `CART_INVALID`, `COUPON_INVALID`, 429 and network errors each get a specific
message. A pincode that the server can map (`/delivery/check` -> `zoneSource: "pincode"`) decides the zone automatically; until the
client's pincode list is loaded (today) the in/out choice stays as a fallback, and "outside" shows delivery as *To be confirmed*.

**Payment is not connected.** After an order the UI tries `POST /payments/juspay/session`; today that answers `501`, so the order is shown
as **"Order placed · payment pending — no payment has been taken"**. If the endpoint ever returns an `https://` hosted-payment URL
(`paymentUrl | redirectUrl | url`) the page redirects to it. Nothing in the UI can mark an order paid; only the server's webhook does.

### Accounts
`/login` (email + password, and a WhatsApp-code tab), `/register`, `/forgot-password`, `/reset-password`, `/account`
(details, consent switches, change password, sign out / sign out everywhere), `/account/addresses` (CRUD, default),
`/account/orders` + detail (+ guest-order claim with phone verification), `/wishlist`. Protected routes redirect to `/login` and return
to the page that was asked for (only same-site paths are honoured). OTP and password-reset answer `501 NOT_CONFIGURED` until Twilio / a
mail provider exist: the UI detects it and shows "not available yet, use email" instead of an error. Codes are never displayed, logged or stored.

**Token storage and the XSS tradeoff.**
* The 15-minute *access token* lives in memory only.
* The 7-day, single-use, rotating *refresh token* is an HttpOnly `vg_rt` cookie; page scripts cannot read it. Refresh and logout use
  a CSRF header and allowed-origin check. The access token is renewed transparently after a 401 and never persisted. Rotation,
  server-side reuse detection and logout revocation are enforced by the API.
* Refresh is **single-flight**: one in-flight call per tab, serialised across tabs with the Web Locks API (the server treats a replayed token as
  theft, so two tabs must never refresh with the same token). A network failure never logs anyone out; only a 401 from `/auth/refresh` does.
* Tokens are never put in URLs and never logged. The reset-password link's one-time token is read once, kept in memory and stripped from the
  address bar immediately. Logout clears the refresh token, cart, wishlist, checkout draft and last-order memory, and the in-memory data cache.

### Analytics (first-party only)
`page_view, product_view, product_click, category_view, combo_view, search, add_to_cart, remove_from_cart, begin_checkout,
coupon_applied, wishlist_add` are batched (2 s / 10 events) to `POST /analytics/events` with `fetch(keepalive)` / `sendBeacon` on page hide;
failures are silent. `order_placed` is recorded by the server itself when `POST /orders` carries the `visitorId`, so the client does not
send it a second time. The anonymous `visitorId` is random, kept in `localStorage`, never derived from the person. Payloads hold slugs,
the pathname (no query string) and small numeric props only: **never name, phone, email or address**; search terms are sent only if they
are plain words. `PUT /cart/sync` (debounced) feeds abandoned-cart analytics.
*Consent:* there is no cookie banner (no cookies are used), so the storefront honours the browser's **Do Not Track / Global Privacy
Control** signal and a switch in *My account -> Messages & privacy*; when off nothing is sent, no visitorId is created and the cart is
not synced for analytics (a signed-in customer's own cart sync still works, with a per-page id that is never stored).

### SEO
Each page sets `document.title`, the meta description, `og:` tags, canonical (origin + path, query dropped except `?cat=` on categories) and
`robots` from the API `seo` fields with fallbacks; cart/checkout/account/search pages are `noindex`. `public/robots.txt` is included.
This is a client-rendered SPA: crawlers that do not run JavaScript see the empty shell. For real SEO choose **prerendering** the public
pages at build time (e.g. `vite-plugin-prerender` / a headless-Chrome snapshot of `/`, `/shop?cat=*`, `/product/*`, `/combo/*` from the API
catalogue, plus a generated `sitemap.xml`), or move to **SSR** (Vite SSR / React Router framework mode / Next.js) later. Not done now by design.

### Accessibility
Route changes move focus to the new `h1`; forms have real labels, `aria-invalid` + `aria-describedby` + `role="alert"` errors; async
results use `aria-live`; the cart drawer and quick view trap focus and restore it; 44 px touch targets; reduced motion respected; the
carousel pauses on focus and has a pause button; skeletons are `aria-hidden` inside a `role="status"` region.

## Placeholders still open

* Payment (Juspay) is not connected: see above. WhatsApp OTP and password-reset e-mail depend on Twilio / a mail provider.
* Delivery pincode -> zone list is not loaded in the backend yet, so the manual in/out choice stays at checkout.
* Hero art, room scenes and product art are SVG illustrations until real photos are uploaded (the UI already shows photos when the API has them).
* Showroom address block (`SHOWROOM` in `components/Footer.jsx`) is empty until real details are supplied; Help/legal footer links are placeholders.
* Logo files are in `public/brand/` (original artwork): do not recolour or redraw.
