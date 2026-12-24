import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DeliveryMap from '../../components/maps/DeliveryMap';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { useSocket } from '../../context/SocketContext';
import orderService from '../../services/orderService';
import storeService from '../../services/storeService';
import {
  CLOSED_STATUSES,
  ORDER_STATUS,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_TONE,
} from '../../utils/constants';
import { formatCurrency, formatDateTime, formatStatus } from '../../utils/formatters';
import { ANY_DATE, DATE_OPTIONS, dateWindow } from '../../utils/dateWindow';
import { findVariant } from '../../utils/variants';

// Never send a GPS ping more often than this (milliseconds).
const PING_INTERVAL_MS = 4000;

// --- List filters ----------------------------------------------------------
// The console already holds every order this rider has been given (the server
// sends them all, newest first, with no limit), so the filters run here rather
// than as another round trip. The values below are what "no filter" looks like.
const ALL_STATUSES = 'all';
const ACTIVE_ONLY = 'active';

const STATUS_OPTIONS = [
  { value: ALL_STATUSES, label: 'All statuses' },
  { value: ACTIVE_ONLY, label: 'In progress' },
  ...ORDER_STATUS_FLOW.map((status) => ({ value: status, label: formatStatus(status) })),
  { value: ORDER_STATUS.CANCELLED, label: formatStatus(ORDER_STATUS.CANCELLED) },
];

// DATE_OPTIONS, parseDay, startOfDay/endOfDay and dateWindow used to live here.
// They now come from utils/dateWindow.js, shared with the store's rider
// analytics, so "today" and "last 7 days" cannot mean one thing to a rider and
// another to the store owner looking at the same deliveries.

// What the console OPENS on: today, and confirmed.
//
// This used to be "All statuses / Any date", which is the widest possible net
// and the least useful one - a rider's list is every order they have ever been
// given, so they landed on a wall of months-old deliveries with the one job
// they actually needed to collect buried in the middle. "Confirmed, today" is
// the queue: what came in today and is waiting to be picked up.
//
// Both are still one dropdown away from everything else, and the "Clear
// filters" button returns here rather than to "everything", because that is
// what "clear" means to somebody who arrived on this screen.
const DEFAULT_STATUS_FILTER = ORDER_STATUS.CONFIRMED;
const DEFAULT_DATE_FILTER = 'today';

/** A status the rider is done with - "in progress" means none of these. That
 *  includes `received`: once the customer has confirmed the parcel, the job is
 *  over even though the rider never set that status themselves. */
const isClosed = (status) => CLOSED_STATUSES.includes(status);

/** The order lines riders need when collecting a delivery. */
function OrderPickList({ order }) {
  const rows = (order?.items || [])
    .map((item) => ({
      ...item,
      quantity: Number(item.quantity) || 0,
      variantTitle: item.variantTitle || '',
      rack: String(item.product?.rack || '').trim(),
      shelf: String(item.product?.shelf || '').trim(),
      category: item.product?.category || '',
      image: findVariant(item.product, item.variant)?.image || item.product?.image || '',
      known: Boolean(item.product),
    }))
    .sort((a, b) => {
      if (!a.rack && b.rack) return 1;
      if (a.rack && !b.rack) return -1;
      const rackOrder = a.rack.localeCompare(b.rack, undefined, { numeric: true });
      if (rackOrder) return rackOrder;
      const shelfOrder = a.shelf.localeCompare(b.shelf, undefined, { numeric: true });
      return shelfOrder || String(a.name).localeCompare(String(b.name));
    });
  const totalUnits = rows.reduce((sum, row) => sum + row.quantity, 0);

  return (
    <section className="panel picklist">
      <div className="panel__header picklist__head">
        <div>
          <h2 className="panel__title">Pick list</h2>
          <p className="muted small picklist__sub">Items in this order</p>
        </div>
        <div className="picklist__counts">
          <span className="chip">{rows.length} line{rows.length === 1 ? '' : 's'}</span>
          <span className="chip">{totalUnits} item{totalUnits === 1 ? '' : 's'}</span>
        </div>
      </div>

      {rows.length ? (
        <ul className="picklist__rows">
          {rows.map((row, index) => (
            <li className="pickrow" key={`${row.name}-${index}`}>
              <span className="pickrow__step" aria-hidden="true">{index + 1}</span>
              {row.image ? (
                <img className="pickrow__thumb" src={row.image} alt="" loading="lazy" width="48" height="48" />
              ) : (
                <span className="pickrow__thumb pickrow__thumb--empty" aria-hidden="true">🛍️</span>
              )}
              <div className="pickrow__body">
                <div className="pickrow__main">
                  <h3 className="pickrow__name">{row.name}</h3>
                  {row.variantTitle || row.category ? (
                    <p className="pickrow__sub">{[row.variantTitle, row.category].filter(Boolean).join(' · ')}</p>
                  ) : null}
                </div>
                <div className="pickrow__side">
                  <span className="pickrow__qty" title={`${row.quantity} ordered`}>
                    <strong>{row.quantity}</strong><span>ordered</span>
                  </span>
                  <div className="pickrow__tags">
                    {!row.known ? (
                      <span className="tag tag--danger">Removed from catalogue</span>
                    ) : row.rack || row.shelf ? (
                      <>
                        {row.rack ? <span className="tag tag--rack">Rack {row.rack}</span> : null}
                        {row.shelf ? <span className="tag tag--shelf">Shelf {row.shelf}</span> : null}
                      </>
                    ) : <span className="tag tag--warn">No location</span>}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="muted">This order has no items to collect.</p>}
    </section>
  );
}

/** "In progress" is a group of statuses, not one, so it is matched by hand. */
const matchesStatus = (status, statusFilter) => {
  if (statusFilter === ALL_STATUSES) return true;
  if (statusFilter === ACTIVE_ONLY) return !isClosed(status);
  return status === statusFilter;
};

export default function RiderConsole() {
  const {
    broadcastLocation,
    joinOrder,
    leaveOrder,
    connected,
    newOrders,
    storeUpdates,
    statusUpdates,
    clearNewOrder,
  } = useSocket();

  const [orders, setOrders] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claimWarning, setClaimWarning] = useState('');
  const [busy, setBusy] = useState(false);

  // Store features: invitations, the unclaimed pool, my stores.
  const [requests, setRequests] = useState([]);
  const [pool, setPool] = useState([]);
  const [poolPreviewId, setPoolPreviewId] = useState(null);
  const [myStores, setMyStores] = useState([]);
  const [poolBusy, setPoolBusy] = useState(false);

  const [broadcasting, setBroadcasting] = useState(false);
  const [myPosition, setMyPosition] = useState(null);
  const [locationError, setLocationError] = useState('');

  // --- List filters ---------------------------------------------------------
  // Status and date picking for the assigned-deliveries list. The server hands
  // over every order this rider has, so this is a local pass - no round trip,
  // and the list never flickers while filters change.
  const [statusFilter, setStatusFilter] = useState(DEFAULT_STATUS_FILTER);
  const [dateFilter, setDateFilter] = useState(DEFAULT_DATE_FILTER);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const watchIdRef = useRef(null);
  const lastPingRef = useRef(0);

  // The current filters, readable from loadOrders below WITHOUT making that
  // callback depend on them - depending on them would refetch the whole list
  // every time a dropdown changed, which the local-filter design exists to
  // avoid. Synced by an effect declared before the loading one, so the values
  // are already up to date on mount.
  const filtersRef = useRef({
    status: DEFAULT_STATUS_FILTER,
    date: DEFAULT_DATE_FILTER,
    from: '',
    to: '',
  });

  useEffect(() => {
    filtersRef.current = {
      status: statusFilter,
      date: dateFilter,
      from: fromDate,
      to: toDate,
    };
  }, [statusFilter, dateFilter, fromDate, toDate]);

  const activeOrder =
    orders.find((order) => (order._id || order.id) === activeId) || null;
  const activeDelivery = orders.find((order) => {
    const id = order._id || order.id;
    return !isClosed(statusUpdates[id]?.status || order.status);
  }) || null;
  const poolPreview =
    pool.find((order) => (order._id || order.id) === poolPreviewId) || null;

  // The list as the filters leave it. A date filter only ever *hides* orders -
  // the selection and the detail pane are left alone, so narrowing the list
  // mid-delivery never yanks the job out from under the rider.
  const visibleOrders = useMemo(() => {
    const range = dateWindow(dateFilter, fromDate, toDate);

    return orders.filter((order) => {
      if (!matchesStatus(order.status, statusFilter)) return false;
      if (!range) return true;

      const at = new Date(order.createdAt);
      if (Number.isNaN(at.getTime())) return true; // undated: keep it visible
      return at >= range.from && at <= range.to;
    });
  }, [orders, statusFilter, dateFilter, fromDate, toDate]);

  // "Has the rider narrowed the list from the view they arrived on?" - measured
  // against the defaults, not against "all", so the Clear button only lights up
  // when there is genuinely something to clear.
  const hasFilters =
    statusFilter !== DEFAULT_STATUS_FILTER ||
    dateFilter !== DEFAULT_DATE_FILTER ||
    Boolean(fromDate || toDate);

  const resetFilters = () => {
    setStatusFilter(DEFAULT_STATUS_FILTER);
    setDateFilter(DEFAULT_DATE_FILTER);
    setFromDate('');
    setToDate('');
  };

  // A custom range needs both ends before it can hide anything.
  const customRangeIncomplete = dateFilter === 'custom' && (!fromDate || !toDate);

  // --- Load the orders assigned to me --------------------------------------
  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const list = await orderService.getRiderOrders();
      const safeList = Array.isArray(list) ? list : [];
      setOrders(safeList);

      // Open on the first order the rider can actually SEE.
      //
      // This used to just take the newest order in the list, which is invisible
      // from where the console now starts: a rider whose most recent delivery is
      // from last week would open the page to a detail pane for a job that is
      // not in the list under it, with an empty-looking queue beside it.
      //
      // Falls back to the newest order regardless, so the pane is never blank
      // when there ARE deliveries - the filters narrow what is *listed*, they
      // must not hide the fact that work exists.
      const f = filtersRef.current;
      const range = dateWindow(f.date, f.from, f.to);

      const firstVisible = safeList.find((order) => {
        if (!matchesStatus(order.status, f.status)) return false;
        if (!range) return true;

        const at = new Date(order.createdAt);
        if (Number.isNaN(at.getTime())) return true; // undated: keep it visible
        return at >= range.from && at <= range.to;
      });

      const first =
        firstVisible ?? safeList[0] ?? null;

      setActiveId((current) => current ?? first?._id ?? first?.id ?? null);
    } catch (err) {
      setError(err.message || 'Could not load your deliveries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  // --- Load the store-related lists (invitations, pool, stores) -------------
  const loadExtras = useCallback(async () => {
    const [invitations, available, stores] = await Promise.all([
      storeService.listMyRequests().catch(() => []),
      storeService.getOrderPool().catch(() => []),
      storeService.listMyStores().catch(() => []),
    ]);

    setRequests(invitations);
    setPool(available);
    setMyStores(stores);
  }, []);

  useEffect(() => {
    loadExtras();
  }, [loadExtras]);

  // A store can reject an order after a rider has claimed it. The server
  // releases that rider's active-delivery lock; remove the rejected job here
  // as soon as its live status arrives and refresh the available pool.
  useEffect(() => {
    const rejectedIds = Object.entries(statusUpdates)
      .filter(([, update]) => update?.status === ORDER_STATUS.REJECTED)
      .map(([id]) => id);
    if (!rejectedIds.length) return;

    setOrders((current) => current.filter((order) =>
      !rejectedIds.includes(String(order._id || order.id)),
    ));
    setActiveId((current) =>
      rejectedIds.includes(String(current || '')) ? null : current,
    );
    loadExtras();
  }, [statusUpdates, loadExtras]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadOrders(), loadExtras()]);
  }, [loadOrders, loadExtras]);

  // Live "new order" notifications (order:new over the socket). A fresh ping
  // means new work for one of my stores, so the pool is refreshed right away.
  const pingCountRef = useRef(0);
  useEffect(() => {
    const count = Object.keys(newOrders).length;
    if (count > pingCountRef.current) loadExtras();
    pingCountRef.current = count;
  }, [newOrders, loadExtras]);

  useEffect(() => {
    if (Object.keys(storeUpdates).length) loadExtras();
  }, [storeUpdates, loadExtras]);

  // What the notification bell should render, newest first.
  const newOrderEntries = Object.entries(newOrders).sort(
    (a, b) => (b[1]?.at || 0) - (a[1]?.at || 0),
  );

  // --- Answer a store invitation -------------------------------------------
  const respond = async (requestId, action) => {
    setPoolBusy(true);
    setError('');

    try {
      await storeService.respondToRequest(requestId, action);
      const [invitations, stores] = await Promise.all([
        storeService.listMyRequests().catch(() => []),
        storeService.listMyStores().catch(() => []),
      ]);
      setRequests(invitations);
      setMyStores(stores);
    } catch (err) {
      setError(err.message || 'Could not answer that invitation.');
    } finally {
      setPoolBusy(false);
    }
  };

  // --- Take a delivery from the pool ----------------------------------------
  const claim = async (orderId) => {
    const currentId = activeDelivery?._id || activeDelivery?.id;
    if (activeDelivery && currentId !== orderId) {
      setClaimWarning(
        `Complete delivery #${String(currentId).slice(-6).toUpperCase()} and mark it delivered before taking another order.`,
      );
      setError('');
      return;
    }

    setPoolBusy(true);
    setError('');
    setClaimWarning('');

    try {
      const claimed = await storeService.claimOrder(orderId);
      const newId = claimed?._id || claimed?.id || orderId;

      // Keep the currently selected delivery in place and add this one to the
      // rider's assigned queue. Claiming another order must not replace or
      // hide deliveries already assigned to this rider.
      if (claimed) {
        setOrders((prev) => [
          claimed,
          ...prev.filter((order) => (order._id || order.id) !== newId),
        ]);
      }
      setActiveId(newId);
      clearNewOrder(orderId);
      // Refresh the pool from the server so any other available deliveries
      // remain immediately claimable after this one is accepted.
      await loadExtras();
    } catch (err) {
      if (err.message?.startsWith('Complete your current delivery')) {
        setClaimWarning(err.message);
      } else {
        setError(err.message || 'Could not take that delivery.');
      }
      loadExtras();
    } finally {
      setPoolBusy(false);
    }
  };

  // --- Join the socket room for the selected order --------------------------
  useEffect(() => {
    if (!activeId) return undefined;

    joinOrder(activeId);
    return () => leaveOrder(activeId);
  }, [activeId, joinOrder, leaveOrder]);

  // --- Broadcast my GPS while the toggle is on ------------------------------
  useEffect(() => {
    if (!broadcasting || !activeId) return undefined;

    if (!navigator.geolocation) {
      setLocationError('This browser cannot read your location.');
      return undefined;
    }

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const coords = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
          accuracy: position.coords.accuracy,
          heading: position.coords.heading,
          speed: position.coords.speed,
        };

        setMyPosition(coords);
        setLocationError('');

        // Throttle: one socket ping every few seconds is plenty.
        const now = Date.now();
        if (now - lastPingRef.current < PING_INTERVAL_MS) return;
        lastPingRef.current = now;

        broadcastLocation(activeId, coords);
      },
      (err) =>
        setLocationError(
          err?.message || 'Location permission denied — enable GPS to share.',
        ),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [broadcasting, activeId, broadcastLocation]);

  // --- Status helpers -------------------------------------------------------
  const nextStatus = (current) => {
    const index = ORDER_STATUS_FLOW.indexOf(current);
    if (index === -1 || index >= ORDER_STATUS_FLOW.length - 1) return null;
    return ORDER_STATUS_FLOW[index + 1];
  };

  const advanceStatus = async () => {
    if (!activeOrder) return;

    const target = nextStatus(activeOrder.status);
    if (!target) return;

    setBusy(true);
    setError('');

    try {
      const updated = await orderService.updateOrderStatus(activeId, target);
      setOrders((prev) =>
        prev.map((order) =>
          (order._id || order.id) === activeId
            ? { ...order, ...updated }
            : order,
        ),
      );
    } catch (err) {
      setError(err.message || 'Could not update the status.');
    } finally {
      setBusy(false);
    }
  };

  const markDelivered = async () => {
    if (!activeOrder) return;

    setBusy(true);
    setError('');

    try {
      const updated = await orderService.updateOrderStatus(
        activeId,
        ORDER_STATUS.DELIVERED,
      );
      setOrders((prev) =>
        prev.map((order) =>
          (order._id || order.id) === activeId
            ? { ...order, ...updated }
            : order,
        ),
      );
      setBroadcasting(false);
    } catch (err) {
      setError(err.message || 'Could not complete the delivery.');
    } finally {
      setBusy(false);
    }
  };

  const customerLocation =
    activeOrder?.location || activeOrder?.address?.location || null;
  const target = nextStatus(activeOrder?.status);

  if (loading) {
    return <LoadingSpinner fullPage label="Loading your deliveries…" />;
  }

  return (
    <div className="page">
      <header className="page__header">
        <div>
          <h1>Rider console</h1>
          <p className="muted">
            {orders.length} assigned {orders.length === 1 ? 'order' : 'orders'} ·{' '}
            {pool.length} available ·{' '}
            <span className={`live-dot ${connected ? 'live-dot--on' : ''}`}>
              {connected ? 'Live' : 'Offline'}
            </span>
          </p>
        </div>

        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={refreshAll}
        >
          Refresh
        </button>
      </header>

      {error ? <p className="alert alert--danger">{error}</p> : null}
      {claimWarning ? (
        <p className="alert alert--warn" role="alert">{claimWarning}</p>
      ) : null}

      {/* --- Invitations from stores/admins ----------------------------------- */}
      {requests.length > 0 ? (
        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">
              Store invitations ({requests.length})
            </h2>
          </div>

          <ul className="rider-list">
            {requests.map((request) => (
              <li key={request._id || request.id}>
                <div className="rider-list__item">
                  <span className="rider-list__id">
                    {request.store?.name || 'A store'}
                  </span>
                  <span className="muted small">
                    wants you to deliver for them
                  </span>
                  <span className="button-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={poolBusy}
                      onClick={() =>
                        respond(request._id || request.id, 'accept')
                      }
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={poolBusy}
                      onClick={() =>
                        respond(request._id || request.id, 'decline')
                      }
                    >
                      Decline
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* --- Live notifications: orders waiting to be accepted ----------------- */}
      {newOrderEntries.length > 0 ? (
        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">
              New orders ({newOrderEntries.length})
            </h2>
            <span className="live-dot live-dot--on">Live</span>
          </div>

          <ul className="rider-list">
            {newOrderEntries.map(([id, ping]) => (
              <li key={id}>
                <div className="rider-list__item">
                  <span className="rider-list__id">
                    {ping.orderNumber || `#${id.slice(-6).toUpperCase()}`}
                  </span>
                  <span className="muted small">
                    just arrived from {ping.storeName}
                    {ping.total != null
                      ? ` · ${formatCurrency(ping.total)}`
                      : ''}
                  </span>
                  <span className="button-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={poolBusy}
                      onClick={() => claim(id)}
                    >
                      Accept delivery
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => clearNewOrder(id)}
                    >
                      Dismiss
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* --- Stores I deliver for ---------------------------------------------- */}
      {myStores.length > 0 ? (
        <p className="muted small">
          Delivering for:{' '}
          {myStores.map((s) => s.name).join(', ')}
        </p>
      ) : null}

      {/* --- Unclaimed deliveries ---------------------------------------------- */}
      {pool.length > 0 ? (
        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Available deliveries</h2>
          </div>

          <ul className="rider-list">
            {pool.map((order) => {
              const id = order._id || order.id;
              return (
                <li key={id}>
                  <div className="rider-list__item">
                    <span className="rider-list__id">
                      #{String(id).slice(-6).toUpperCase()}
                    </span>
                    <span className="muted small">
                      {order.store?.name || 'General catalogue'} ·{' '}
                      {order.address?.line1 || 'No address'} ·{' '}
                      {order.items?.length || 0} item(s)
                    </span>
                    <span className="button-row">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-expanded={poolPreviewId === id}
                        onClick={() => setPoolPreviewId((current) => current === id ? null : id)}
                      >
                        {poolPreviewId === id ? 'Hide pick list' : 'View pick list'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={poolBusy}
                        onClick={() => claim(id)}
                      >
                        Take delivery
                      </button>
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          {poolPreview ? <OrderPickList order={poolPreview} /> : null}
        </section>
      ) : null}

      {orders.length === 0 ? (
        <p className="empty">
          Nothing assigned to you right now.{' '}
          {pool.length > 0
            ? 'Take an available delivery above to get started.'
            : 'New orders will appear here.'}
        </p>
      ) : (
        <div className="rider-grid">
          <aside className="panel rider-list">
            <h2 className="panel__title">Assigned to me</h2>

            <div className="rider-filters">
              <div className="rider-filters__row">
                <label className="field">
                  <span>Status</span>
                  <select
                    value={statusFilter}
                    onChange={(event) => setStatusFilter(event.target.value)}
                  >
                    {STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span>Date</span>
                  <select
                    value={dateFilter}
                    onChange={(event) => setDateFilter(event.target.value)}
                  >
                    {DATE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {dateFilter === 'custom' ? (
                <div className="rider-filters__row">
                  <label className="field">
                    <span>From</span>
                    <input
                      type="date"
                      value={fromDate}
                      max={toDate || undefined}
                      onChange={(event) => setFromDate(event.target.value)}
                    />
                  </label>

                  <label className="field">
                    <span>To</span>
                    <input
                      type="date"
                      value={toDate}
                      min={fromDate || undefined}
                      onChange={(event) => setToDate(event.target.value)}
                    />
                  </label>
                </div>
              ) : null}

              <div className="rider-filters__footer">
                <span className="muted small">
                  {hasFilters
                    ? `${visibleOrders.length} of ${orders.length} shown`
                    : `${orders.length} assigned`}
                </span>

                {hasFilters ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={resetFilters}
                  >
                    Clear filters
                  </button>
                ) : null}
              </div>
            </div>

            {visibleOrders.length === 0 ? (
              <p className="empty">
                {customRangeIncomplete
                  ? 'Pick both a from and a to date.'
                  : 'No deliveries match these filters.'}
              </p>
            ) : (
              <ul>
                {visibleOrders.map((order) => {
                  const id = order._id || order.id;
                  const isActive = id === activeId;

                  return (
                    <li key={id}>
                      <button
                        type="button"
                        className={`rider-list__item ${
                          isActive ? 'is-active' : ''
                        }`}
                        onClick={() => setActiveId(id)}
                      >
                        <span className="rider-list__id">
                          #{String(id).slice(-6).toUpperCase()}
                        </span>
                        <span
                          className={`badge badge--${
                            ORDER_STATUS_TONE[order.status] || 'info'
                          }`}
                        >
                          {formatStatus(order.status)}
                        </span>
                        <span className="muted small">
                          {formatDateTime(order.createdAt)}
                        </span>
                        <span className="muted small">
                          {order.address?.line1 || 'No address'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            {hasFilters &&
            activeOrder &&
            !visibleOrders.some((order) => (order._id || order.id) === activeId) ? (
              <p className="muted small rider-filters__note">
                The delivery you are viewing is hidden by these filters.
              </p>
            ) : null}
          </aside>

          <div className="rider-main">
            <section className="panel">
              <div className="panel__header">
                <h2 className="panel__title">
                  {activeOrder
                    ? `Delivering #${String(activeId).slice(-6).toUpperCase()}`
                    : 'Select an order'}
                </h2>

                <button
                  type="button"
                  className={`btn btn-sm ${
                    broadcasting ? 'btn-danger' : 'btn-primary'
                  }`}
                  onClick={() => setBroadcasting((on) => !on)}
                  disabled={
                    !activeId || activeOrder?.status === ORDER_STATUS.DELIVERED
                  }
                >
                  {broadcasting ? 'Stop sharing GPS' : 'Start sharing GPS'}
                </button>
              </div>

              {locationError ? (
                <p className="alert alert--warn">{locationError}</p>
              ) : null}

              <p className="muted small">
                {broadcasting && myPosition
                  ? `Sending ${myPosition.lat}, ${myPosition.lng} · accuracy ±${Math.round(
                      myPosition.accuracy || 0,
                    )} m`
                  : `GPS sharing is ${broadcasting ? 'starting…' : 'off'}.`}
              </p>

              <DeliveryMap
                customerLocation={customerLocation}
                riderLocation={myPosition}
                riderLabel="You"
              />

              <div className="button-row">
                {target ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={advanceStatus}
                    disabled={busy}
                  >
                    {busy ? 'Updating…' : `Mark as ${formatStatus(target)}`}
                  </button>
                ) : null}

                {activeOrder && activeOrder.status !== ORDER_STATUS.DELIVERED ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={markDelivered}
                    disabled={busy}
                  >
                    Mark delivered
                  </button>
                ) : null}
              </div>
            </section>

            {activeOrder ? (
              <section className="panel">
                <h2 className="panel__title">Drop-off</h2>
                <p>{activeOrder.address?.line1}</p>
                {activeOrder.address?.city ? (
                  <p>{activeOrder.address.city}</p>
                ) : null}
                {activeOrder.address?.phone ? (
                  <p className="muted">☎ {activeOrder.address.phone}</p>
                ) : null}
                {activeOrder.address?.notes ? (
                  <p className="muted small">“{activeOrder.address.notes}”</p>
                ) : null}
                <p className="price">
                  Collect {formatCurrency(activeOrder.total)} on delivery
                </p>
              </section>
            ) : null}

            {activeOrder ? <OrderPickList order={activeOrder} /> : null}
          </div>
        </div>
      )}
    </div>
  );
}
