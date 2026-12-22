import { connectDB, disconnectDB } from '../src/config/db.js';
import Order from '../src/models/Order.js';
import Product from '../src/models/Product.js';
import Store from '../src/models/Store.js';
import User from '../src/models/User.js';
import StoreCustomer from '../src/models/StoreCustomer.js';
import { ORDER_STATUS, PAYMENT_STATUS, PAYMENT_PROVIDER } from '../src/utils/constants.js';
import { priceOrder } from '../src/utils/pricing.js';

const MARKER = 'sample-data:v1';

async function seedSampleOrders() {
  const customer = await User.findOne({ email: 'customer@example.com' });
  const rider = await User.findOne({ email: 'rider@example.com' });
  const store = await Store.findOne({ slug: 'joes-pizza' });
  if (!customer || !store) {
    throw new Error('Run `npm run seed` first to create the demo customer and store.');
  }

  const products = await Product.find({ store: store._id }).sort({ name: 1 });
  if (!products.length) throw new Error('No products found for the demo store.');

  await StoreCustomer.updateOne(
    { store: store._id, customer: customer._id },
    { $setOnInsert: { status: 'active', source: 'order', lastSeenAt: new Date() } },
    { upsert: true },
  );

  const existing = await Order.countDocuments({ store: store._id, 'statusHistory.note': MARKER });
  if (existing) return { created: 0, existing };

  const specs = [
    { status: ORDER_STATUS.PENDING, indices: [0, 3], quantities: [1, 2], mins: 5, rider: null },
    { status: ORDER_STATUS.PREPARING, indices: [1, 2], quantities: [1, 1], mins: 14, rider: null },
    { status: ORDER_STATUS.OUT_FOR_DELIVERY, indices: [0, 2, 3], quantities: [1, 1, 2], mins: 27, rider: rider?._id ?? null },
    { status: ORDER_STATUS.RECEIVED, indices: [1, 3], quantities: [2, 2], mins: 95, rider: rider?._id ?? null },
  ];

  const docs = specs.map((spec) => {
    const items = spec.indices.map((index, line) => {
      const product = products[index % products.length];
      return { product: product._id, name: product.name, price: product.price, quantity: spec.quantities[line] };
    });
    const totals = priceOrder(items);
    const at = new Date(Date.now() - spec.mins * 60_000);
    return {
      customer: customer._id,
      rider: spec.rider,
      store: store._id,
      items,
      ...totals,
      address: { label: 'Home', line1: '12 Market Street', city: 'Kathmandu', phone: customer.phone },
      location: { lat: 27.7172, lng: 85.324 },
      paymentMethod: 'cod',
      payment: { provider: PAYMENT_PROVIDER.COD, status: PAYMENT_STATUS.PENDING, amount: totals.total, currency: 'BDT' },
      status: spec.status,
      deliveredAt: spec.status === ORDER_STATUS.RECEIVED ? at : null,
      statusHistory: [{ status: spec.status, note: MARKER, by: customer._id, at }],
      createdAt: at,
      updatedAt: at,
    };
  });
  await Order.insertMany(docs);
  return { created: docs.length, existing: 0 };
}

try {
  await connectDB();
  const result = await seedSampleOrders();
  console.log(`[seed] sample orders created: ${result.created}; already present: ${result.existing}`);
} catch (error) {
  console.error('[seed] sample orders failed:', error.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
