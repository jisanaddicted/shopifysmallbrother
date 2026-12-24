// ---------------------------------------------------------------------------
// Mirror of client/src/utils/constants.js - the API and the browser have to
// agree on these values, so keep both files in sync when you change one.
// ---------------------------------------------------------------------------

export const ROLES = {
  CUSTOMER: 'customer',
  RIDER: 'rider',
  STORE: 'store',
  // Signs up to *work at* stores: an owner appoints them and they then run
  // the store's products and orders. They keep this role even after being
  // appointed; the store list in their session is what opens the dashboard.
  STORE_ADMIN: 'storeadmin',
  ADMIN: 'admin',
};

export const ROLE_VALUES = Object.values(ROLES);

// Roles somebody can pick on the public register form. Platform admins are
// only ever created by a seeder or an existing admin.
export const SELF_SIGNUP_ROLES = [
  ROLES.CUSTOMER,
  ROLES.RIDER,
  ROLES.STORE,
  ROLES.STORE_ADMIN,
];

// Roles that must have a unique username (it is how stores/admins find them).
export const ROLES_REQUIRING_USERNAME = [
  ROLES.RIDER,
  ROLES.STORE,
  ROLES.STORE_ADMIN,
];

// ---------------------------------------------------------------------------
// Store <-> rider binding.
//
// A store (or an admin) invites a rider by username; the rider then accepts or
// declines. Only "active" bindings may see that store's orders.
// ---------------------------------------------------------------------------
export const STORE_RIDER_STATUS = {
  PENDING: 'pending',
  ACTIVE: 'active',
  DECLINED: 'declined',
  REVOKED: 'revoked',
};

export const STORE_RIDER_STATUS_VALUES = Object.values(STORE_RIDER_STATUS);

// What a store membership can be: a delivery rider, or a store admin who
// helps run the storefront (orders, roster) without owning it. The
// StoreRider model's enum must stay in sync with these values.
export const STORE_MEMBER_ROLES = {
  RIDER: 'rider',
  ADMIN: 'admin',
};

export const STORE_MEMBER_ROLE_VALUES = Object.values(STORE_MEMBER_ROLES);

// ---------------------------------------------------------------------------
// Storefront themes.
//
// Two layouts, exactly one active at a time. See `Store.theme`.
//
//   THEME1 - the original: a strip of category cards, then one swipable section
//            per category. Groups products by their `category` string.
//   THEME2 - a category TREE: tap a category to open its subcategories, keep
//            going as deep as the merchant built, and products appear on the
//            node they are filed under. Groups by `categoryId`.
//
// A single enum, not a set of booleans, so "one is active" is true by
// construction. The Store model's enum and this list must stay in sync.
// ---------------------------------------------------------------------------
export const THEME1 = 'theme1';
export const THEME2 = 'theme2';
export const THEMES = [THEME1, THEME2];
export const THEME_VALUES = THEMES;

// ---------------------------------------------------------------------------
// Storefront logo size.
//
// How large the storefront header draws a store's logo, in PIXELS, set by the
// merchant with the slider/number control in the Theme tab.
//
// A plain number and not a step from a fixed set, because the question a
// merchant is actually answering is "how big do I want it" - and a menu of four
// named sizes can only offer four answers to that. The bounds are here instead
// of a closed list: below the minimum the logo stops being legible, above the
// maximum it stops being a header (and on a phone it would push the cart and
// account buttons off the screen), and a limit the API refuses with a message
// beats a logo a merchant cannot undo.
//
// The number is the DESKTOP size. Phones render it smaller - see the media
// query on `.store-header__logo` - so one setting looks right on both without
// the merchant having to think about two of them.
//
// The model's bounds and this file's must stay in sync; the client mirrors both
// (see client/src/utils/constants.js).
// ---------------------------------------------------------------------------
export const LOGO_SIZE_MIN = 48;
export const LOGO_SIZE_MAX = 200;
export const LOGO_SIZE_DEFAULT = 96;

/** How much one press of the slider's arrow keys moves the size. */
export const LOGO_SIZE_STEP = 4;

/**
 * The four named sizes this replaced, and the pixels they stood for.
 *
 * Only here to keep a store that saved one of them during the short life of the
 * step picker from losing its choice: `Store.logoSize`'s setter maps these
 * through, so the value becomes a real number instead of failing to save.
 */
export const LEGACY_LOGO_SIZES = { sm: 80, md: 96, lg: 120, xl: 144 };

/** Is this a size the API will accept? */
export const isLogoSize = (value) =>
  Number.isFinite(value) && value >= LOGO_SIZE_MIN && value <= LOGO_SIZE_MAX;

/**
 * How deep a Theme 2 category tree may be built.
 *
 * "As many levels as the merchant wants" is the intent, and this does not get
 * in the way of that - five is far more than any real shop needs. It exists
 * because a tree with no ceiling is one accidental click away from being
 * unusable: a category 40 levels down is a shopper holding Back 40 times to
 * escape it, and the breadcrumb becomes unreadable. Better to refuse the
 * creation than to accept a store nobody can navigate out of.
 */
export const MAX_CATEGORY_DEPTH = 5;

// ---------------------------------------------------------------------------
// Store <-> customer binding.
//
// A shopper who signs up from a store's public page (/s/<slug>) creates their
// account *at that store*, and this is what records the relationship. It is
// also created when they sign in from a store page or order from one, so an
// account can be a customer of several stores.
//
// Mirror of client/src/utils/constants.js - keep the two in sync.
// ---------------------------------------------------------------------------
export const STORE_CUSTOMER_STATUS = {
  ACTIVE: 'active',
  // A store can stop a customer from ordering again. A later login does not
  // lift this - only the store (or an admin) can.
  BLOCKED: 'blocked',
};

export const STORE_CUSTOMER_STATUS_VALUES = Object.values(STORE_CUSTOMER_STATUS);

// How the customer first joined the store. Stored once, never overwritten.
export const STORE_CUSTOMER_SOURCE = {
  SIGNUP: 'signup',
  LOGIN: 'login',
  ORDER: 'order',
};

export const STORE_CUSTOMER_SOURCE_VALUES = Object.values(STORE_CUSTOMER_SOURCE);

// ---------------------------------------------------------------------------
// Product publishing status.
//
// ACTIVE is what every product has always been - the only value that existed
// before this one did - so it is the default, which is what keeps every
// existing product visible and buyable with no migration and no data change.
//
// DRAFT is a work in progress: editable by the merchant, hidden from the
// storefront, and refused at checkout.
// ARCHIVED is finished with: hidden from the storefront, refused at checkout,
// and kept only so the orders that already point at it still resolve. That is
// the difference from deleting it, which would leave those order lines orphaned.
// ---------------------------------------------------------------------------
export const PRODUCT_STATUS = {
  ACTIVE: 'active',
  DRAFT: 'draft',
  ARCHIVED: 'archived',
};

export const PRODUCT_STATUS_VALUES = Object.values(PRODUCT_STATUS);

export const ORDER_STATUS = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  PREPARING: 'preparing',
  READY_FOR_PICKUP: 'ready_for_pickup',
  PICKED_UP: 'picked_up',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  // The rider has handed the parcel over. Not the end of the story: the order is
  // only really finished once the CUSTOMER says it turned up.
  DELIVERED: 'delivered',
  // The customer confirmed receipt. This is the step a review hangs off, so it
  // is deliberately a separate status rather than a rename of `delivered` -
  // "the rider dropped it" and "the customer got it" are two different claims.
  RECEIVED: 'received',
  CANCELLED: 'cancelled',
  REJECTED: 'rejected',
  // A delivery attempt that did not land: gate refused, nobody home, COD
  // rejected. Deliberately NOT `cancelled` - the shopper still wants the
  // basket and the rider still holds the cash, so this is a queue someone has
  // to work, not a closed sale.
  DELIVERY_FAILED: 'delivery_failed',
};

export const ORDER_STATUS_VALUES = Object.values(ORDER_STATUS);

// Statuses that mean the order will never be fulfilled. Named as a list rather
// than left as `status === CANCELLED` at each use site because "does this order
// still count as revenue?" is a question more than one screen asks, and a new
// terminal status should have to be added here to be counted correctly
// everywhere.
export const CANCELLED_STATUSES = [ORDER_STATUS.CANCELLED, ORDER_STATUS.REJECTED];

// The happy path in order - used to validate rider status transitions.
//
// `received` is NOT in here on purpose: this table is what a RIDER may walk an
// order along, and the last thing a rider does is drop the parcel off. Closing
// the loop is the customer's move, through PATCH /orders/:id/receive. Leave it
// out and a rider can neither reach nor skip to it.
export const ORDER_STATUS_FLOW = [
  ORDER_STATUS.PENDING,
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY_FOR_PICKUP,
  ORDER_STATUS.PICKED_UP,
  ORDER_STATUS.OUT_FOR_DELIVERY,
  ORDER_STATUS.DELIVERED,
];

// What the tracker draws, and the only place `received` appears in a sequence.
// The rider's progress bar stops at "delivered" (that is as far as they can
// take it); the customer's bar has one more stop, which only lights up once they
// have pressed the button. Mirror of TRACKER_FLOW in client/src/utils/constants.js.
export const TRACKER_FLOW = [...ORDER_STATUS_FLOW, ORDER_STATUS.RECEIVED];

// A status nothing more will happen to. Anything counting "live" orders, or
// deciding whether a rider still owns a job, must use this list rather than
// comparing against `delivered` alone - otherwise a received order looks like
// unfinished work forever.
export const CLOSED_STATUSES = [
  ORDER_STATUS.DELIVERED,
  ORDER_STATUS.RECEIVED,
  ORDER_STATUS.CANCELLED,
  ORDER_STATUS.REJECTED,
  ORDER_STATUS.DELIVERY_FAILED,
];

// The statuses a customer may confirm receipt FROM. Only once the rider has
// actually delivered - confirming a parcel that is still on the road (or
// cancelling one that has not left) would be a lie the review then inherits.
export const RECEIVABLE_STATUSES = [ORDER_STATUS.DELIVERED];

// A customer may cancel while the parcel is still with the store.
export const CANCELLABLE_STATUSES = [
  ORDER_STATUS.PENDING,
  ORDER_STATUS.CONFIRMED,
  ORDER_STATUS.PREPARING,
  ORDER_STATUS.READY_FOR_PICKUP,
];

// The ONLY status moves a platform admin may make: what the kitchen is doing
// with an order before a rider collects it. Each key is the status the order has
// to be sitting at for the move to be allowed, and each value is the single
// status it may become.
//
// Deliberately just these two steps. Everything else about a delivery belongs to
// somebody else - the rider drives it out and marks it delivered, the customer
// may cancel - so the admin panel can neither skip ahead, rewind the kitchen,
// nor hand an order over as finished. `PATCH /orders/:id/status` enforces this
// server-side; the button in the admin order page reads the same table.
//
// Mirror of ADMIN_STATUS_STEPS in client/src/utils/constants.js.
export const ADMIN_STATUS_STEPS = {
  [ORDER_STATUS.CONFIRMED]: ORDER_STATUS.PREPARING,
  [ORDER_STATUS.PREPARING]: ORDER_STATUS.READY_FOR_PICKUP,
};

// Why a delivery attempt failed. Hyper-local delivery fails in ways a courier
// app in a bigger city does not model: a gated community is the single most
// common one, because the gate is the only place a rider physically cannot pass
// without being buzzed in. Named rather than a free-text note so the dispatch
// board can group them and a store can see which one is eating its evening.
export const DELIVERY_FAILED_REASONS = {
  GATE_ACCESS_DENIED: 'gate_access_denied',
  CUSTOMER_UNREACHABLE: 'customer_unreachable',
  COD_REFUSED: 'cod_refused',
  ADDRESS_ISSUE: 'address_issue',
};

export const DELIVERY_FAILED_REASONS_VALUES = Object.values(DELIVERY_FAILED_REASONS);

// How many failed attempts a parcel may have before it has to be escalated.
// Bounded on purpose: an unlimited retry on a gate nobody will open just burns
// a rider's evening.
export const DELIVERY_MAX_RETRIES = 2;

// How the buyer intends to pay. `cod` needs no gateway; the rest are online
// channels, chosen from the custom radio list on the checkout form.
//
// NOTE: these are CHANNELS, not gateways. bKash/Nagad/Rocket are mobile
// financial services; SSLCommerz surfaces them under its mobile-banking option
// rather than as card brands. They are stored faithfully on the order either
// way, so the store can see what people actually choose.
export const PAYMENT_METHODS = [
  'cod',
  'card',
  'bkash',
  'nagad',
  'rocket',
];

/**
 * The channels a store may upload a BRAND MARK for: every online channel, and
 * deliberately not `cod`.
 *
 * DERIVED rather than written out, so it cannot drift from `PAYMENT_METHODS`.
 * This list is the contract for three things that must agree - the model's
 * `paymentLogos` key set, the API's validation, and the Theme tab's upload
 * slots - and a second hand-written copy of "which channels exist" is exactly
 * how a new channel ends up with no logo slot, or a logo slot for a channel the
 * checkout never offers.
 *
 * `cod` is excluded because cash is not a brand: there is no bKash-style mark to
 * upload, and the checkout draws it as a banknote glyph instead. Excluding it
 * also means the map can never grow a meaningless `cod` entry.
 */
export const PAYMENT_LOGO_CHANNELS = PAYMENT_METHODS.filter(
  (method) => method !== 'cod',
);

/**
 * Which `multi_card_name` to send for each channel.
 *
 * `multi_card_name` is SSLCommerz's CARD-BRAND filter, and its documented
 * values are things like `visa-mastercard`, `visa`, `master`, `amex`. Verified
 * against the sandbox: sending `bkash` / `nagad` / `rocket` is ACCEPTED without
 * an error, but it is not a card brand and it does not reliably deep-link to
 * that MFS's number-entry screen - the gateway still renders its own channel
 * list.
 *
 * So the mapping is honest rather than hopeful: the card channel gets a real,
 * valid value that genuinely filters, and the mobile channels are passed
 * through as themselves (accepted, recorded, and the right thing to send if a
 * store later enables them as mobile-banking options) rather than pretending
 * `visa-mastercard` means bKash.
 */
export const PAYMENT_CHANNEL_MULTI_CARD = {
  card: 'visa-mastercard',
  bkash: 'bkash',
  nagad: 'nagad',
  rocket: 'rocket',
};

// ---------------------------------------------------------------------------
// Payments (SSLCommerz sandbox + cash on delivery)
// ---------------------------------------------------------------------------

// How a payment attempt ended. Capitalised exactly as the spec asked for, and
// deliberately a DIFFERENT axis from ORDER_STATUS: an order is "delivered" or
// not, a payment is "Paid" or not. They are tracked independently, because
// cash-on-delivery orders are only ever marked paid when the rider hands over
// the money, whereas an online payment is settled long before the parcel moves.
export const PAYMENT_STATUS = {
  PENDING: 'Pending',
  PAID: 'Paid',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
};

export const PAYMENT_STATUS_VALUES = Object.values(PAYMENT_STATUS);

// Who processed it. `cod` is not a gateway - it is the deliberate absence of one.
export const PAYMENT_PROVIDER = {
  COD: 'cod',
  SSLCOMMERZ: 'sslc',
};

// Short prefixes for the transaction id. `txn_` for anything a customer placed,
// so a demo database is readable at a glance.
export const TRANSACTION_PREFIX = {
  GUEST: 'txn_guest_',
  CUSTOMER: 'txn_',
};

// Pricing rules - must match client/src/utils/constants.js + CartContext.
export const DELIVERY_FEE = 2.5;
export const FREE_DELIVERY_OVER = 50;

// ---------------------------------------------------------------------------
// Socket.io event names. These MUST match client/src/utils/constants.js
// (SOCKET_EVENTS) - a typo here means live updates silently stop working.
// ---------------------------------------------------------------------------
export const SOCKET_EVENTS = {
  JOIN_ORDER: 'order:join',
  LEAVE_ORDER: 'order:leave',
  RIDER_LOCATION: 'rider:location',
  RIDER_LOCATION_UPDATED: 'rider:location:updated',
  ORDER_STATUS_UPDATED: 'order:status:updated',
  // Fired the moment an order lands: riders bound to that store hear it live.
  ORDER_NEW: 'order:new',
  // Store owners and staff use this for claims and status changes.
  ORDER_STORE_UPDATED: 'order:store:updated',
  SERVER_ERROR: 'server:error',
};

export default {
  ROLES,
  ROLE_VALUES,
  SELF_SIGNUP_ROLES,
  PRODUCT_STATUS,
  PRODUCT_STATUS_VALUES,
  ORDER_STATUS,
  ORDER_STATUS_VALUES,
  ORDER_STATUS_FLOW,
  TRACKER_FLOW,
  CLOSED_STATUSES,
  RECEIVABLE_STATUSES,
  ADMIN_STATUS_STEPS,
  DELIVERY_FAILED_REASONS,
  DELIVERY_FAILED_REASONS_VALUES,
  DELIVERY_MAX_RETRIES,
  CANCELLABLE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_CHANNEL_MULTI_CARD,
  PAYMENT_STATUS,
  PAYMENT_STATUS_VALUES,
  PAYMENT_PROVIDER,
  TRANSACTION_PREFIX,
  DELIVERY_FEE,
  FREE_DELIVERY_OVER,
  SOCKET_EVENTS,
};
