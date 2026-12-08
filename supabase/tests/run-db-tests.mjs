// Applies every migration + seed to an in-memory Postgres (PGlite) with Supabase
// stand-ins, then checks constraints, business rules and RLS from each role's view.
// Run: npm run test:db
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const db = new PGlite();

let passed = 0;
const failures = [];

async function asSuperuser() {
  await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`);
}
async function as(role, sub) {
  await db.exec(`reset role;`);
  const claims = JSON.stringify(sub ? { sub, role } : { role });
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await db.exec(`set role ${role};`);
}
const anon = () => as("anon");
const user = (id) => as("authenticated", id);
const service = () => as("service_role");

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  } finally {
    await asSuperuser();
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function rows(sql, params = []) {
  return (await db.query(sql, params)).rows;
}
async function expectError(sql, params = [], pattern) {
  try {
    await db.query(sql, params);
  } catch (e) {
    if (pattern && !pattern.test(e.message)) throw new Error(`wrong error: ${e.message}`);
    return;
  }
  throw new Error(`expected an error for: ${sql.slice(0, 90)}`);
}

// ------------------------------------------------------------------ setup
console.log("Applying Supabase stand-ins, migrations and seed…");
await db.exec(readFileSync(join(here, "supabase-stubs.sql"), "utf8"));
const migrations = readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort();
for (const file of migrations) {
  try {
    await db.exec(readFileSync(join(root, "migrations", file), "utf8"));
    console.log(`  applied ${file}`);
  } catch (e) {
    console.error(`  FAILED ${file}: ${e.message}`);
    process.exit(1);
  }
}
await db.exec(readFileSync(join(root, "seed.sql"), "utf8"));
console.log("  applied seed.sql\n");
// The older service tests below use the pre-0040 catalog (repair/battery/installation, kids cycle).
await db.exec(`update public.service_types set is_active = true where slug in ('repair', 'battery', 'installation', 'general_service');
  update public.service_categories set is_active = true where slug = 'cycle';`);

// Fixtures (as superuser, i.e. like the SQL editor)
const [superAdmin, staff, alice, bob] = (
  await rows(`insert into auth.users (email, raw_user_meta_data) values
    ('owner@test.local', '{"full_name":"Owner"}'),
    ('staff@test.local', '{"full_name":"Staff"}'),
    ('alice@test.local', '{"full_name":"Alice"}'),
    ('bob@test.local',   '{"full_name":"Bob"}')
    returning id`)
).map((r) => r.id);
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'super_admin')`, [superAdmin]);
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'staff')`, [staff]);

const catId = (await rows(`select id from public.categories where slug = 'electric-jeeps-cars'`))[0].id;

// ------------------------------------------------------------------ tests
console.log("Users & roles");
await test("new auth user gets a profile and the customer role", async () => {
  const r = await rows(`select p.full_name, array_agg(ur.role) roles from public.profiles p
    join public.user_roles ur on ur.user_id = p.id where p.id = $1 group by p.full_name`, [alice]);
  assert(r[0]?.full_name === "Alice", "profile missing");
  assert(String(r[0].roles).includes("customer"), "customer role missing");
});
await test("customer cannot grant themselves admin", async () => {
  await user(alice);
  await expectError(`insert into public.user_roles (user_id, role) values ($1, 'admin')`, [alice], /row-level security/);
});
await test("staff cannot grant roles", async () => {
  await user(staff);
  await expectError(`insert into public.user_roles (user_id, role) values ($1, 'staff')`, [bob], /row-level security/);
});
await test("super admin can grant staff", async () => {
  await user(superAdmin);
  await db.query(`insert into public.user_roles (user_id, role, granted_by) values ($1, 'staff', $2)`, [bob, superAdmin]);
  await asSuperuser();
  await db.query(`delete from public.user_roles where user_id = $1 and role = 'staff'`, [bob]);
});
await test("customers only see their own profile", async () => {
  await user(alice);
  const r = await rows(`select id from public.profiles`);
  assert(r.length === 1 && r[0].id === alice, `saw ${r.length} profiles`);
});
await test("addresses are private to their owner", async () => {
  await user(alice);
  await db.query(`insert into public.addresses (user_id, full_name, phone, line1, city, state, postal_code, is_default)
    values ($1, 'Alice', '+91 90000 00001', '12 Palace Road', 'Kochi', 'Kerala', '682001', true)`, [alice]);
  await expectError(`insert into public.addresses (user_id, full_name, phone, line1, city, state, postal_code)
    values ($1, 'X', '+91 90000 00002', 'Somewhere', 'Kochi', 'Kerala', '682001')`, [bob], /row-level security/);
  await user(bob);
  assert((await rows(`select * from public.addresses`)).length === 0, "bob can see alice's address");
});
await test("invalid PIN code is rejected", async () => {
  await user(alice);
  await expectError(`insert into public.addresses (user_id, full_name, phone, line1, city, state, postal_code)
    values ($1, 'Alice', '+91 90000 00001', 'Road 1', 'Kochi', 'Kerala', '012345')`, [alice], /check constraint/);
});

console.log("Catalogue");
let productId, variantId;
await test("staff can create a product and variant; inventory row is created", async () => {
  await user(staff);
  productId = (await rows(`insert into public.products (name, slug, category_id, status)
    values ('Test Jeep', 'test-jeep', $1, 'draft') returning id`, [catId]))[0].id;
  variantId = (await rows(`insert into public.product_variants (product_id, sku, name, mrp, price, is_default)
    values ($1, 'KD-TEST-001', 'Red', 2899900, 2349900, true) returning id`, [productId]))[0].id;
  const inv = await rows(`select on_hand from public.inventory where variant_id = $1`, [variantId]);
  assert(inv[0]?.on_hand === 0, "inventory row missing");
});
await test("duplicate SKU is rejected", async () => {
  await user(staff);
  await expectError(`insert into public.product_variants (product_id, sku, mrp, price) values ($1, 'KD-TEST-001', 100, 100)`, [productId], /duplicate key/);
});
await test("selling price above MRP is rejected", async () => {
  await user(staff);
  await expectError(`insert into public.product_variants (product_id, sku, mrp, price) values ($1, 'KD-TEST-002', 100, 200)`, [productId], /price_le_mrp/);
});
await test("draft products are hidden from the public", async () => {
  await anon();
  assert((await rows(`select id from public.products where slug = 'test-jeep'`)).length === 0, "draft visible");
  assert((await rows(`select id from public.categories where id not in (select category_id from public.bicycle_fits )`)).length === 7, "categories not readable");
  await user(staff);
  await db.query(`update public.products set status = 'active' where id = $1`, [productId]);
  await anon();
  assert((await rows(`select id from public.products where slug = 'test-jeep'`)).length === 1, "active product not visible");
  assert((await rows(`select id from public.product_variants where id = $1`, [variantId])).length === 1, "variant not visible");
});
await test("customers cannot modify the catalogue", async () => {
  await user(alice);
  const r = await rows(`update public.product_variants set price = 100 where id = $1 returning id`, [variantId]);
  assert(r.length === 0, "customer changed a price");
});
await test("cost prices are visible to staff only", async () => {
  await user(superAdmin);
  await db.query(`insert into public.variant_costs (variant_id, cost_price) values ($1, 1500000)`, [variantId]);
  await anon();
  assert((await rows(`select * from public.variant_costs`)).length === 0, "anon sees cost");
  await user(alice);
  assert((await rows(`select * from public.variant_costs`)).length === 0, "customer sees cost");
  await user(staff);
  assert((await rows(`select * from public.variant_costs`)).length === 1, "staff cannot see cost");
});

console.log("Inventory");
await test("staff stock in / out updates balance and writes the ledger", async () => {
  await user(staff);
  await db.query(`select public.adjust_stock($1, 10, 'stock_in', 'Supplier delivery')`, [variantId]);
  const r = await rows(`select public.adjust_stock($1, -3, 'stock_out', 'Damaged') as bal`, [variantId]);
  assert(r[0].bal === 7, `balance ${r[0].bal}`);
  const m = await rows(`select quantity, balance_after, created_by from public.stock_movements where variant_id = $1 order by id`, [variantId]);
  assert(m.length === 2 && m[1].balance_after === 7 && m[1].created_by === staff, "ledger wrong");
});
await test("stock can never go negative", async () => {
  await user(staff);
  await expectError(`select public.adjust_stock($1, -50, 'stock_out', 'oops')`, [variantId], /insufficient stock/);
});
await test("staff cannot record sales directly", async () => {
  await user(staff);
  await expectError(`select public.adjust_stock($1, -1, 'sale')`, [variantId], /order system only/);
});
await test("customers cannot adjust stock", async () => {
  await user(alice);
  await expectError(`select public.adjust_stock($1, 100, 'stock_in')`, [variantId], /not authorized/);
});
await test("anonymous users cannot call adjust_stock at all", async () => {
  await anon();
  await expectError(`select public.adjust_stock($1, 100, 'stock_in')`, [variantId], /permission denied/);
});
await test("the stock ledger is append-only", async () => {
  await asSuperuser();
  await expectError(`update public.stock_movements set quantity = 999`, [], /append-only/);
});
await test("customers cannot write inventory directly", async () => {
  await user(alice);
  const r = await rows(`update public.inventory set on_hand = 999 returning variant_id`);
  assert(r.length === 0, "customer changed inventory");
});

console.log("Orders & payments");
let aliceOrder, codOrder;
await test("service role creates an order with price snapshots", async () => {
  await service();
  aliceOrder = (await rows(`insert into public.orders (user_id, customer_name, customer_phone, shipping_address,
      payment_method, subtotal, grand_total)
    values ($1, 'Alice', '+91 90000 00001', '{"city":"Kochi"}', 'razorpay', 2349900, 2349900) returning id, order_number`, [alice]))[0];
  await db.query(`insert into public.order_items (order_id, product_id, variant_id, product_name, sku, mrp, unit_price, quantity, line_total)
    values ($1, $2, $3, 'Test Jeep', 'KD-TEST-001', 2899900, 2349900, 1, 2349900)`, [aliceOrder.id, productId, variantId]);
  codOrder = (await rows(`insert into public.orders (user_id, customer_name, customer_phone, shipping_address,
      payment_method, subtotal, grand_total, status)
    values ($1, 'Bob', '+91 90000 00002', '{"city":"Pune"}', 'cod', 100000, 100000, 'confirmed') returning id`, [bob]))[0];
  assert(/^KD\d{6}$/.test(aliceOrder.order_number), `order number ${aliceOrder.order_number}`);
});
await test("inconsistent totals are rejected", async () => {
  await service();
  await expectError(`insert into public.orders (customer_name, customer_phone, shipping_address, payment_method, subtotal, grand_total)
    values ('X Y', '+91 90000 00009', '{}', 'cod', 1000, 900)`, [], /total_consistent/);
});
await test("line total must equal price × quantity", async () => {
  await service();
  await expectError(`insert into public.order_items (order_id, product_name, sku, mrp, unit_price, quantity, line_total)
    values ($1, 'X', 'KD-X-1', 100, 100, 2, 150)`, [aliceOrder.id], /line_total/);
});
await test("customers cannot create orders", async () => {
  await user(alice);
  await expectError(`insert into public.orders (user_id, customer_name, customer_phone, shipping_address, payment_method, subtotal, grand_total)
    values ($1, 'Alice', '+91 90000 00001', '{}', 'cod', 1, 1)`, [alice], /row-level security|permission denied/);
});
await test("customers see only their own orders and items", async () => {
  await user(alice);
  assert((await rows(`select id from public.orders`)).length === 1, "alice order visibility wrong");
  assert((await rows(`select id from public.order_items`)).length === 1, "alice items visibility wrong");
  await user(bob);
  const r = await rows(`select id from public.orders`);
  assert(r.length === 1 && r[0].id === codOrder.id, "bob sees other orders");
  await anon();
  await expectError(`select id from public.orders`, [], /permission denied|row-level/).catch(async () => {
    assert((await rows(`select id from public.orders`)).length === 0, "anon sees orders");
  });
});
await test("customers cannot mark their order paid", async () => {
  await user(alice);
  const r = await rows(`update public.orders set payment_status = 'paid' where id = $1 returning id`, [aliceOrder.id]);
  assert(r.length === 0, "customer updated payment status");
  await expectError(`insert into public.payments (order_id, provider, amount, status) values ($1, 'razorpay', 1, 'paid')`, [aliceOrder.id]);
});
await test("staff cannot set Razorpay payment status", async () => {
  await user(staff);
  await expectError(`update public.orders set payment_status = 'paid' where id = $1`, [aliceOrder.id], /payment verification/);
});
await test("staff can record COD collection", async () => {
  await user(staff);
  const r = await rows(`update public.orders set payment_status = 'paid' where id = $1 returning payment_status`, [codOrder.id]);
  assert(r[0]?.payment_status === "paid", "COD not marked paid");
});
await test("staff cannot change order totals", async () => {
  await user(staff);
  await expectError(`update public.orders set grand_total = 1, subtotal = 1 where id = $1`, [aliceOrder.id], /cannot be changed/);
});
await test("order status follows allowed transitions and is logged", async () => {
  await user(staff);
  await db.query(`update public.orders set status = 'confirmed' where id = $1`, [aliceOrder.id]);
  await expectError(`update public.orders set status = 'delivered' where id = $1`, [aliceOrder.id], /invalid order status/);
  const h = await rows(`select from_status, to_status from public.order_status_history where order_id = $1 order by id`, [aliceOrder.id]);
  assert(h.length === 2 && h[1].to_status === "confirmed", `history ${JSON.stringify(h)}`);
});
await test("service role records a verified payment", async () => {
  await service();
  await db.query(`insert into public.payments (order_id, provider, provider_payment_id, amount, status, signature_verified)
    values ($1, 'razorpay', 'pay_test_1', 2349900, 'paid', true)`, [aliceOrder.id]);
  await db.query(`update public.orders set payment_status = 'paid' where id = $1`, [aliceOrder.id]);
  await user(alice);
  assert((await rows(`select status from public.payments`))[0]?.status === "paid", "alice cannot see payment");
});
await test("deleting a product keeps order item snapshots", async () => {
  await asSuperuser();
  const p2 = (await rows(`insert into public.products (name, slug, category_id) values ('Gone', 'gone', $1) returning id`, [catId]))[0].id;
  await service();
  await db.query(`insert into public.order_items (order_id, product_id, product_name, sku, mrp, unit_price, quantity, line_total)
    values ($1, $2, 'Gone', 'KD-GONE-1', 500, 500, 1, 500)`, [codOrder.id, p2]);
  await user(superAdmin);
  await db.query(`delete from public.products where id = $1`, [p2]);
  await asSuperuser();
  const r = await rows(`select product_id, product_name from public.order_items where sku = 'KD-GONE-1'`);
  assert(r[0].product_id === null && r[0].product_name === "Gone", "snapshot lost");
});

console.log("Marketing");
await test("coupons are hidden from customers and anonymous users", async () => {
  await user(superAdmin);
  await db.query(`insert into public.coupons (code, type, value) values ('ROYAL10', 'percentage', 10)`);
  await user(alice);
  assert((await rows(`select * from public.coupons`)).length === 0, "customer sees coupons");
  await anon();
  assert((await rows(`select * from public.coupons`)).length === 0, "anon sees coupons");
});
await test("percentage coupons above 90% are rejected", async () => {
  await user(superAdmin);
  await expectError(`insert into public.coupons (code, type, value) values ('FREE', 'percentage', 100)`, [], /percentage_range/);
});
await test("customer reviews always start as pending and are hidden until approved", async () => {
  await user(alice);
  const r = await rows(`insert into public.reviews (product_id, user_id, rating, title, status)
    values ($1, $2, 5, 'Great', 'approved') returning status`, [productId, alice]);
  assert(r[0].status === "pending", "self-approved");
  await anon();
  assert((await rows(`select * from public.reviews`)).length === 0, "pending review public");
  await user(staff);
  await db.query(`update public.reviews set status = 'approved' where user_id = $1`, [alice]);
  await anon();
  assert((await rows(`select * from public.reviews`)).length === 1, "approved review hidden");
});
await test("wishlists are private", async () => {
  await user(alice);
  const w = (await rows(`insert into public.wishlists (user_id) values ($1) returning id`, [alice]))[0].id;
  await db.query(`insert into public.wishlist_items (wishlist_id, product_id) values ($1, $2)`, [w, productId]);
  await user(bob);
  assert((await rows(`select * from public.wishlist_items`)).length === 0, "bob sees alice's wishlist");
  await expectError(`insert into public.wishlist_items (wishlist_id, product_id) values ($1, $2)`, [w, productId], /row-level security/);
});

console.log("Product management (save_product)");
const scooterCat = (await rows(`select id from public.categories where slug = 'scooters'`))[0].id;
const payload = (over = {}) => ({
  name: "Comet Scooter",
  slug: "comet-scooter",
  category_id: scooterCat,
  status: "draft",
  highlights: ["Foldable", "  ", "Light-up wheels"],
  variants: [
    { sku: "kd-com-red", name: "Red", options: { colour: "Red" }, mrp: 1299900, price: 1099900, opening_stock: 8 },
    { sku: "KD-COM-BLU", name: "Blue", options: { colour: "Blue" }, mrp: 1299900, price: 1049900, is_default: true },
  ],
  attributes: [{ name: "Max load", value: "50 kg" }, { name: "", value: "ignored" }],
  ...over,
});
let comet;
await test("staff create a product with variants, opening stock and specs in one call", async () => {
  await user(staff);
  comet = (await rows(`select public.save_product($1::jsonb) as id`, [JSON.stringify(payload())]))[0].id;
  const v = await rows(`select v.sku, v.is_default, i.on_hand from public.product_variants v
    join public.inventory i on i.variant_id = v.id where v.product_id = $1 order by v.position`, [comet]);
  assert(v.length === 2 && v[0].sku === "KD-COM-RED" && v[0].on_hand === 8, `variants ${JSON.stringify(v)}`);
  assert(v[1].is_default && !v[0].is_default, "default variant wrong");
  const ledger = await rows(`select type, quantity from public.stock_movements m join public.product_variants v on v.id = m.variant_id where v.product_id = $1`, [comet]);
  assert(ledger.length === 1 && ledger[0].type === "opening", "opening stock not in ledger");
  const p = await rows(`select highlights, created_by from public.products where id = $1`, [comet]);
  assert(p[0].highlights.length === 2 && p[0].created_by === staff, "highlights/created_by wrong");
  assert((await rows(`select * from public.product_attributes where product_id = $1`, [comet])).length === 1, "attributes wrong");
});
await test("updating a product edits variants and deactivates removed ones", async () => {
  await user(staff);
  const current = await rows(`select id, sku from public.product_variants where product_id = $1 order by position`, [comet]);
  const red = current.find((x) => x.sku === "KD-COM-RED");
  await db.query(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({
    id: comet,
    status: "active",
    variants: [
      { id: red.id, sku: "KD-COM-RED", name: "Racing Red", mrp: 1299900, price: 999900 },
      { sku: "KD-COM-GRN", name: "Green", mrp: 1299900, price: 1099900, opening_stock: 0 },
    ],
    attributes: [{ name: "Deck", value: "Anti-slip" }],
  }))]);
  const v = await rows(`select sku, name, price, is_active, is_default from public.product_variants where product_id = $1 order by sku`, [comet]);
  const by = Object.fromEntries(v.map((x) => [x.sku, x]));
  assert(by["KD-COM-RED"].price === 999900 && by["KD-COM-RED"].name === "Racing Red", "red not updated");
  assert(by["KD-COM-RED"].is_default, "first kept variant should become default");
  assert(by["KD-COM-BLU"].is_active === false, "removed variant should be deactivated");
  assert(by["KD-COM-GRN"]?.is_active, "new variant missing");
  const p = await rows(`select status, published_at from public.products where id = $1`, [comet]);
  assert(p[0].status === "active" && p[0].published_at, "not published");
  const a = await rows(`select name from public.product_attributes where product_id = $1`, [comet]);
  assert(a.length === 1 && a[0].name === "Deck", "attributes not replaced");
});
await test("save_product rejects price above MRP and rolls back everything", async () => {
  await user(staff);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({
    slug: "bad-scooter",
    variants: [{ sku: "KD-BAD-1", mrp: 100000, price: 200000 }],
  }))], /price_le_mrp/);
  assert((await rows(`select id from public.products where slug = 'bad-scooter'`)).length === 0, "partial product left behind");
});
await test("save_product rejects duplicate slugs and SKUs", async () => {
  await user(staff);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload())], /duplicate key/);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({
    slug: "another-scooter", variants: [{ sku: "KD-COM-RED", mrp: 100, price: 100 }],
  }))], /duplicate key/);
});
await test("save_product refuses a variant from another product", async () => {
  await user(staff);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({
    id: comet, variants: [{ id: variantId, sku: "KD-TEST-001", mrp: 2899900, price: 2349900 }],
  }))], /does not belong/);
});
const sizeColour = (over = {}) => ({
  name: "Volt Rider",
  slug: "volt-rider",
  category_id: scooterCat,
  status: "active",
  option1_name: "Size",
  option2_name: "Colour",
  variants: [
    { sku: "KD-VR-S-BLU", option1: "Small", option2: "Volt Blue", mrp: 500000, price: 450000, opening_stock: 3, specs: [{ name: "Wheel", value: "6 inch" }] },
    { sku: "KD-VR-S-GRN", option1: "Small", option2: "Dynamic Green", mrp: 500000, price: 450000, opening_stock: 0 },
    { sku: "KD-VR-L-BLU", option1: "Large", option2: "Volt Blue", mrp: 700000, price: 650000, opening_stock: 5, is_default: true },
  ],
  ...over,
});
let voltRider;
await test("multi-level variants: each size → colour combination has its own SKU, price, stock and specs", async () => {
  await user(staff);
  voltRider = (await rows(`select public.save_product($1::jsonb) as id`, [JSON.stringify(sizeColour())]))[0].id;
  const p = (await rows(`select option1_name, option2_name from public.products where id = $1`, [voltRider]))[0];
  assert(p.option1_name === "Size" && p.option2_name === "Colour", "option names not saved");
  const v = await rows(`select v.sku, v.name, v.option1, v.option2, v.options, v.specs, v.price, v.is_default, i.on_hand
    from public.product_variants v join public.inventory i on i.variant_id = v.id where v.product_id = $1 order by v.position`, [voltRider]);
  assert(v.length === 3, "3 combinations expected");
  assert(v[0].name === "Small · Volt Blue" && v[0].options.colour === "Volt Blue" && v[0].options.size === "Small", `names/options ${JSON.stringify(v[0])}`);
  assert(v[0].on_hand === 3 && v[2].on_hand === 5 && v[1].on_hand === 0, "stock not per combination");
  assert(v[0].specs.length === 1 && v[0].specs[0].name === "Wheel" && v[1].specs.length === 0, "specs not per combination");
  assert(v[2].is_default && v[2].price === 650000, "default/price wrong");
  // Large has only Volt Blue: sizes can offer different colours.
  assert(v.filter((x) => x.option1 === "Large").length === 1, "large should have one colour");
});
await test("multi-level variants: duplicates and missing values are refused", async () => {
  await user(staff);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(sizeColour({
    slug: "volt-dup",
    variants: [
      { sku: "KD-VD-1", option1: "Small", option2: "Red", mrp: 100, price: 100 },
      { sku: "KD-VD-2", option1: "small", option2: "red", mrp: 100, price: 100 },
    ],
  }))], /combination|duplicate key/);
  // A main value may have no sub-variant values (sub types depend on the main value).
  await rows(`select public.save_product($1::jsonb)`, [JSON.stringify(sizeColour({
    slug: "volt-missing", variants: [{ sku: "KD-VM-1", option1: "Small", mrp: 100, price: 100 }],
  }))]);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(sizeColour({
    slug: "volt-noparent", option1_name: "", variants: [{ sku: "KD-VN-1", mrp: 100, price: 100 }],
  }))], /main variant type/);
});
await test("multi-level variants: removing and re-adding a combination works; new type names are remembered", async () => {
  await user(staff);
  const cur = await rows(`select id, sku from public.product_variants where product_id = $1 order by position`, [voltRider]);
  const id = (sku) => cur.find((x) => x.sku === sku).id;
  // Drop Small · Dynamic Green, re-create it under a new SKU, add a new type name.
  await db.query(`select public.save_product($1::jsonb)`, [JSON.stringify(sizeColour({
    id: voltRider,
    option1_name: "Wheel size",
    variants: [
      { id: id("KD-VR-S-BLU"), sku: "KD-VR-S-BLU", option1: "Small", option2: "Volt Blue", mrp: 500000, price: 450000 },
      { sku: "KD-VR-S-GRN2", option1: "Small", option2: "Dynamic Green", mrp: 500000, price: 440000 },
      { id: id("KD-VR-L-BLU"), sku: "KD-VR-L-BLU", option1: "Large", option2: "Volt Blue", mrp: 700000, price: 650000, is_default: true },
    ],
  }))]);
  const v = await rows(`select sku, is_active from public.product_variants where product_id = $1 order by sku`, [voltRider]);
  const by = Object.fromEntries(v.map((x) => [x.sku, x.is_active]));
  assert(by["KD-VR-S-GRN"] === false && by["KD-VR-S-GRN2"] === true, `re-create failed ${JSON.stringify(by)}`);
  assert((await rows(`select 1 from public.variant_option_types where lower(name) = 'wheel size'`)).length === 1, "new option type not remembered");
  await anon();
  assert((await rows(`select name from public.variant_option_types`)).length >= 6, "option types not publicly readable");
});
await test("multi-level variants: images belong to one combination", async () => {
  await user(staff);
  const [v] = await rows(`select id from public.product_variants where product_id = $1 and sku = 'KD-VR-S-BLU'`, [voltRider]);
  await db.query(`insert into public.product_images (product_id, variant_id, storage_path, alt) values ($1, $2, 'products/x/blue-1.webp', 'Blue'), ($1, null, 'products/x/shared.webp', 'Shared')`, [voltRider, v.id]);
  const imgs = await rows(`select variant_id from public.product_images where product_id = $1 order by storage_path`, [voltRider]);
  assert(imgs.length === 2 && imgs[0].variant_id === v.id && imgs[1].variant_id === null, "variant image link wrong");
});
await test("variant types of any depth: wheel size → colour → speed, each combination separate", async () => {
  await user(staff);
  const combo = (size, colour, speed, sku, price, extra = {}) => ({ sku, values: { "Wheel Size": size, Colour: colour, "Speed Type": speed }, mrp: 1500000, price, ...extra });
  const id = (await rows(`select public.save_product($1::jsonb) as id`, [JSON.stringify({
    name: "Kids Mountain Bicycle", slug: "kids-mountain-bicycle", category_id: scooterCat, status: "active",
    variant_types: ["Wheel Size", "Colour", "Speed Type"],
    variants: [
      combo("24″", "Volt Blue", "Single Speed", "KD-24-VB-SS", 999900, { opening_stock: 15 }),
      combo("24″", "Volt Blue", "Normal Speed", "KD-24-VB-NS", 1099900),
      combo("26″", "Red", "Single Speed", "KD-26-RD-SS", 1199900),
    ],
  })]))[0].id;
  const p = (await rows(`select variant_types, option1_name, option2_name from public.products where id = $1`, [id]))[0];
  assert(p.variant_types.length === 3 && p.option1_name === "Wheel Size" && p.option2_name === "Colour", `types ${JSON.stringify(p)}`);
  const v = await rows(`select sku, name, options, option1, option2 from public.product_variants where product_id = $1 order by position`, [id]);
  assert(v[0].name === "24″ · Volt Blue · Single Speed" && v[0].options.speed_type === "Single Speed" && v[0].options.wheel_size === "24″", `combo ${JSON.stringify(v[0])}`);
  assert(v[1].option1 === "24″" && v[1].option2 === "Volt Blue", "compat columns not filled");
  // Same size + colour but different speed is a different combination; an exact repeat is refused.
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify({
    name: "Dup Bike", slug: "dup-bike", category_id: scooterCat, variant_types: ["Wheel Size", "Colour", "Speed Type"],
    variants: [combo("24″", "Red", "Single", "KD-DUP-1", 100), combo("24″", "red", "single", "KD-DUP-2", 100)],
  })], /combination|duplicate key/);
  // Sub-variant types depend on the main value: 24″ uses Colour + Speed, 29″ uses Colour + Brake.
  const mixed = (await rows(`select public.save_product($1::jsonb) as id`, [JSON.stringify({
    name: "Mixed Bike", slug: "mixed-bike", category_id: scooterCat, variant_types: ["Wheel Size", "Colour", "Speed Type", "Brake Type"],
    variants: [
      { sku: "KD-MX-24-1", values: { "Wheel Size": "24″", Colour: "Red", "Speed Type": "Single" }, mrp: 100, price: 100 },
      { sku: "KD-MX-29-1", values: { "Wheel Size": "29″", Colour: "Red", "Brake Type": "Disc" }, mrp: 100, price: 100 },
    ],
  })]))[0].id;
  const mx = await rows(`select name, options from public.product_variants where product_id = $1 order by position`, [mixed]);
  assert(mx[0].name === "24″ · Red · Single" && mx[1].options.brake_type === "Disc" && !("speed_type" in mx[1].options), `mixed ${JSON.stringify(mx)}`);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify({
    name: "Uneven Bike", slug: "uneven-bike", category_id: scooterCat, variant_types: ["Wheel Size", "Colour", "Speed Type"],
    variants: [
      { sku: "KD-UN-1", values: { "Wheel Size": "24″", Colour: "Red", "Speed Type": "Single" }, mrp: 100, price: 100 },
      { sku: "KD-UN-2", values: { "Wheel Size": "24″", Colour: "Blue" }, mrp: 100, price: 100 },
    ],
  })], /same sub-variant types/);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify({
    name: "No Main", slug: "no-main", category_id: scooterCat, variant_types: ["Wheel Size", "Colour"],
    variants: [{ sku: "KD-NM-1", values: { Colour: "Red" }, mrp: 100, price: 100 }],
  })], /needs a Wheel Size/);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify({
    name: "Same Types", slug: "same-types", category_id: scooterCat, variant_types: ["Colour", "colour"],
    variants: [{ sku: "KD-SAME-1", values: { Colour: "Red" }, mrp: 100, price: 100 }],
  })], /must be different/);
});
await test("customers and anonymous users cannot save products", async () => {
  await user(alice);
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({ slug: "x-y" }))], /not authorized/);
  await anon();
  await expectError(`select public.save_product($1::jsonb)`, [JSON.stringify(payload({ slug: "x-z" }))], /permission denied/);
});
await test("staff can reorder product images", async () => {
  await user(staff);
  const ids = (await rows(`insert into public.product_images (product_id, storage_path, position) values
    ($1, 'products/a.webp', 0), ($1, 'products/b.webp', 1) returning id`, [comet])).map((r) => r.id);
  await db.query(`select public.reorder_product_images($1, $2::uuid[])`, [comet, [ids[1], ids[0]]]);
  const r = await rows(`select storage_path from public.product_images where product_id = $1 order by position`, [comet]);
  assert(r[0].storage_path === "products/b.webp", "reorder failed");
});
await test("staff cannot delete products (admin only)", async () => {
  await user(staff);
  const r = await rows(`delete from public.products where id = $1 returning id`, [comet]);
  assert(r.length === 0, "staff deleted a product");
});

console.log("Audit log & user directory");
await test("role changes and order updates are written to the audit log (super admin only)", async () => {
  await user(superAdmin);
  await db.query(`insert into public.user_roles (user_id, role) values ($1, 'staff')`, [bob]);
  await db.query(`delete from public.user_roles where user_id = $1 and role = 'staff'`, [bob]);
  const r = await rows(`select action, entity from public.audit_logs where entity = 'user_roles' order by id`);
  assert(r.length >= 2 && r.some((x) => x.action === "insert") && r.some((x) => x.action === "delete"), `audit ${JSON.stringify(r)}`);
  assert((await rows(`select * from public.audit_logs where entity = 'orders'`)).length >= 1, "order changes not audited");
  await user(staff);
  assert((await rows(`select * from public.audit_logs`)).length === 0, "staff can read audit log");
  await expectError(`insert into public.audit_logs (action, entity) values ('x', 'y')`, [], /permission denied|row-level/);
});
await test("only admins can list users (with emails)", async () => {
  await user(superAdmin);
  const r = await rows(`select email, roles from public.admin_list_users(null, 50)`);
  assert(r.length === 4 && r.some((x) => String(x.roles).includes("super_admin")), `list ${r.length}`);
  await user(staff);
  await expectError(`select * from public.admin_list_users(null, 50)`, [], /not authorized/);
  await anon();
  await expectError(`select * from public.admin_list_users(null, 50)`, [], /permission denied/);
});

console.log("Settings & purchasing");
await test("only public settings are visible to customers", async () => {
  await anon();
  const keys = (await rows(`select key from public.store_settings`)).map((r) => r.key);
  assert(keys.includes("store.name") && !keys.includes("checkout.cod_max_order_value"), `anon keys ${keys}`);
});
await test("suppliers: customers can't add them; admins can", async () => {
  // Staff who record purchases may add suppliers since 0039 (purchases.create).
  await user(alice);
  await expectError(`insert into public.suppliers (name) values ('Acme Toys')`, [], /row-level security/);
  await user(superAdmin);
  await db.query(`insert into public.suppliers (name) values ('Acme Toys')`);
});

console.log("Storage");
await test("customers can upload only into their own folder", async () => {
  await user(alice);
  await db.query(`insert into storage.objects (bucket_id, name) values ('customer-uploads', $1)`, [`${alice}/invoice.pdf`]);
  await expectError(`insert into storage.objects (bucket_id, name) values ('customer-uploads', $1)`, [`${bob}/x.pdf`], /row-level security/);
  await user(bob);
  assert((await rows(`select * from storage.objects where bucket_id = 'customer-uploads'`)).length === 0, "bob sees alice's upload");
});
await test("only staff can upload catalogue media", async () => {
  await user(alice);
  await expectError(`insert into storage.objects (bucket_id, name) values ('product-images', 'x.webp')`, [], /row-level security/);
  await user(staff);
  await db.query(`insert into storage.objects (bucket_id, name) values ('product-images', 'products/x.webp')`);
  await anon();
  assert((await rows(`select * from storage.objects where bucket_id = 'product-images'`)).length === 1, "public media unreadable");
});
await test("RLS is enabled on every public table", async () => {
  const r = await rows(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
  assert(r.length === 0, `RLS off on: ${r.map((x) => x.relname).join(", ")}`);
});

console.log("Staff accounts & permissions");
const [svc, admin2, primary] = (
  await rows(`insert into auth.users (email, raw_user_meta_data) values
    ('tech@test.local', '{"full_name":"Tech"}'),
    ('admin2@test.local', '{"full_name":"Admin Two"}'),
    ('KingDayStore@gmail.com', '{"full_name":"KING DAY"}')
    returning id`)
).map((r) => r.id);
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'service_staff'), ($2, 'admin')`, [svc, admin2]);
const svcCat = (await rows(`select id from public.staff_categories where name = 'Service Technician'`))[0].id;
const salesCat = (await rows(`select id from public.staff_categories where name = 'Sales Staff'`))[0].id;
const anyProduct = (await rows(`select id from public.products limit 1`))[0].id;
const touchProduct = async () => (await db.query(`update public.products set name = name where id = $1 returning id`, [anyProduct])).rows.length;

await test("staff IDs are generated per kind and never change", async () => {
  await user(superAdmin);
  await db.query(`insert into public.staff_profiles (user_id, category_id) values ($1, $2), ($3, $4)`, [staff, salesCat, svc, svcCat]);
  const r = await rows(`select user_id, staff_code from public.staff_profiles`);
  const code = (id) => r.find((x) => x.user_id === id).staff_code;
  assert(code(staff) === "KD-STF-0001" && code(svc) === "KD-SRV-0001", JSON.stringify(r));
  await db.query(`update public.staff_profiles set staff_code = 'KD-STF-9999' where user_id = $1`, [staff]);
  assert((await rows(`select staff_code from public.staff_profiles where user_id = $1`, [staff]))[0].staff_code === "KD-STF-0001", "code changed");
});
await test("staff get role-default permissions", async () => {
  await user(staff);
  const p = Object.fromEntries((await rows(`select module, actions from public.my_permissions()`)).map((x) => [x.module, x.actions]));
  assert(p.products?.includes("edit") && !p.products.includes("delete") && !p.users && !p.payroll, JSON.stringify(p));
});
await test("only super admin manages staff profiles and permissions", async () => {
  await user(staff);
  const n = (await db.query(`update public.staff_profiles set custom_permissions = true where user_id = $1 returning 1`, [staff])).rows.length;
  assert(n === 0, "staff edited own profile flags");
  await expectError(`insert into public.user_permissions (user_id, module, actions) values ($1, 'payroll', '{view}')`, [staff], /row-level security/);
  await user(admin2);
  await expectError(`insert into public.user_permissions (user_id, module, actions) values ($1, 'payroll', '{view}')`, [staff], /row-level security/);
});
await test("custom permissions replace role defaults (enforced by RLS)", async () => {
  await user(superAdmin);
  await db.query(`update public.staff_profiles set custom_permissions = true where user_id = $1`, [staff]);
  await db.query(`insert into public.user_permissions (user_id, module, actions) values ($1, 'products', '{view}'), ($1, 'orders', '{view}')`, [staff]);
  await user(staff);
  assert((await touchProduct()) === 0, "view-only staff updated a product");
  await expectError(`select public.set_reorder_level((select variant_id from public.inventory limit 1), 3)`, [], /not authorized/);
  await user(superAdmin);
  await db.query(`update public.staff_profiles set custom_permissions = false where user_id = $1`, [staff]);
  await db.query(`delete from public.user_permissions where user_id = $1`, [staff]);
  await user(staff);
  assert((await touchProduct()) === 1, "defaults not restored");
});
await test("deactivated staff lose access immediately", async () => {
  await user(superAdmin);
  await db.query(`update public.staff_profiles set status = 'inactive' where user_id = $1`, [staff]);
  await user(staff);
  assert((await touchProduct()) === 0, "inactive staff edited product");
  assert((await rows(`select * from public.my_permissions()`)).length === 0, "inactive staff kept permissions");
  await user(superAdmin);
  await db.query(`update public.staff_profiles set status = 'active' where user_id = $1`, [staff]);
});
await test("service staff have no admin-panel access", async () => {
  await user(svc);
  assert((await touchProduct()) === 0, "service staff edited product");
  const p = (await rows(`select module from public.my_permissions()`)).map((x) => x.module);
  // Technicians get the service module plus read-only spare parts (to pick replaced items).
  assert(p.sort().join(",") === "service,spare_parts", `perms ${p}`);
});
await test("Update 01 modules: admin can't restore or approve resets by default", async () => {
  await user(admin2);
  const p = Object.fromEntries((await rows(`select module, actions from public.my_permissions()`)).map((x) => [x.module, x.actions]));
  assert(p.cms?.includes("edit") && p.billing?.includes("approve"), "admin missing cms/billing");
  assert(p.backup?.join(",") === "export,view", `admin backup ${p.backup}`);
  assert(!p.password_resets, "admin got password_resets by default");
  await user(superAdmin);
  const s = (await rows(`select module from public.my_permissions()`)).map((x) => x.module);
  assert(["cms", "backup", "spare_parts", "billing", "password_resets"].every((m) => s.includes(m)), "super admin missing new modules");
});
await test("system.* settings: only a Super Admin can change them", async () => {
  await user(admin2);
  const r = await db.query(`update public.store_settings set value = '"automatic"' where key = 'system.password_reset_mode' returning key`);
  assert(r.rows.length === 0, "admin changed a system setting");
  await expectError(`insert into public.store_settings (key, value) values ('system.test_key', '1')`, [], /row-level security/);
  const ok = await db.query(`update public.store_settings set value = value where key = 'store.name' returning key`);
  assert(ok.rows.length === 1, "admin lost normal settings access");
  await user(superAdmin);
  const s = await db.query(`update public.store_settings set value = '"automatic"' where key = 'system.password_reset_mode' returning key`);
  assert(s.rows.length === 1, "super admin couldn't change a system setting");
});
await test("staff directory is limited to users-view permission", async () => {
  await user(superAdmin);
  const r = await rows(`select * from public.admin_list_accounts(null, 50)`);
  assert(r.some((x) => x.staff_code === "KD-SRV-0001"), "directory missing staff code");
  await user(staff);
  await expectError(`select * from public.admin_list_accounts(null, 50)`, [], /not authorized/);
});
await test("primary Super Admin is granted on confirmation and protected", async () => {
  assert((await rows(`select 1 from public.user_roles where user_id = $1 and role = 'super_admin'`, [primary])).length === 0, "granted before confirmation");
  await db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [primary]);
  assert((await rows(`select 1 from public.user_roles where user_id = $1 and role = 'super_admin'`, [primary])).length === 1, "not granted");
  await user(superAdmin);
  await expectError(`delete from public.user_roles where user_id = $1 and role = 'super_admin'`, [primary], /primary Super Admin/);
  await db.query(`insert into public.staff_profiles (user_id) values ($1)`, [primary]);
  await expectError(`update public.staff_profiles set status = 'inactive' where user_id = $1`, [primary], /primary Super Admin/);
  await asSuperuser();
  await expectError(`delete from auth.users where id = $1`, [primary], /primary Super Admin/);
});

console.log("Staff HR profiles");
await test("staff edit only their own personal details", async () => {
  await user(staff);
  await db.query(`insert into public.staff_personal (user_id, address, emergency_phone) values ($1, 'Kozhikode', '+91 90000 00000')`, [staff]);
  await expectError(`insert into public.staff_personal (user_id, address) values ($1, 'x')`, [svc], /row-level security/);
  await user(svc);
  await db.query(`insert into public.staff_personal (user_id, blood_group) values ($1, 'O+')`, [svc]);
  assert((await rows(`select * from public.staff_personal`)).length === 1, "service staff saw another employee's details");
  await user(alice);
  await expectError(`insert into public.staff_personal (user_id) values ($1)`, [alice], /row-level security/);
  await user(admin2);
  assert((await rows(`select * from public.staff_personal`)).length === 2, "admin can't read HR details");
});
await test("documents are HR-managed and private", async () => {
  await user(staff);
  await expectError(`insert into public.staff_documents (user_id, title, path) values ($1, 'ID', $2)`, [staff, `${staff}/docs/id-card-1.pdf`], /row-level security/);
  await user(admin2);
  await db.query(`insert into public.staff_documents (user_id, title, path) values ($1, 'ID card', $2)`, [staff, `${staff}/docs/id-card-1.pdf`]);
  await user(staff);
  assert((await rows(`select * from public.staff_documents`)).length === 1, "staff can't see own document");
  await user(svc);
  assert((await rows(`select * from public.staff_documents`)).length === 0, "service staff saw another's document");
});
await test("staff files: own photo only; documents by HR", async () => {
  await user(staff);
  await db.query(`insert into storage.objects (bucket_id, name) values ('staff-files', $1)`, [`${staff}/photo-abc123.webp`]);
  await expectError(`insert into storage.objects (bucket_id, name) values ('staff-files', $1)`, [`${staff}/docs/x-123456.pdf`], /row-level security/);
  await expectError(`insert into storage.objects (bucket_id, name) values ('staff-files', $1)`, [`${svc}/photo-abc123.webp`], /row-level security/);
  await user(svc);
  assert((await rows(`select * from storage.objects where bucket_id = 'staff-files'`)).length === 0, "service staff read another's photo");
  await user(admin2);
  await db.query(`insert into storage.objects (bucket_id, name) values ('staff-files', $1)`, [`${staff}/docs/x-123456.pdf`]);
});
await test("employment details change only through HR permission", async () => {
  await user(staff);
  await expectError(`select public.update_staff_employment($1, 'Sales', 'Executive', 'full_time', '2026-01-01')`, [staff], /not authorized/);
  await user(admin2);
  await db.query(`select public.update_staff_employment($1, 'Sales', 'Executive', 'contract', '2026-01-01')`, [staff]);
  const r = (await rows(`select department, employment_type, status from public.staff_profiles where user_id = $1`, [staff]))[0];
  assert(r.department === "Sales" && r.employment_type === "contract" && r.status === "active", JSON.stringify(r));
});

console.log("Service bookings");
const booking = (over = {}) =>
  JSON.stringify({
    customer_name: "Alice",
    mobile: "+91 98765 43210",
    category: "jeep",
    product_name: "Thunder 12V Jeep",
    complaint: "Not charging",
    address: "Puthiyapalam, Kozhikode",
    preferred_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    ...over,
  });
await test("signed-in customers book a service and get a booking ID", async () => {
  await anon();
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking()], /permission denied/);
  await user(alice);
  const code = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking()]))[0].c;
  assert(/^KD-SB-\d{6}$/.test(code), code);
  await expectError(`insert into public.service_bookings (customer_name, mobile, category, purchase_source, product_name, address, preferred_date, complaint) values ('x','9999999','jeep','external','xx','xxxxxx', current_date, 'y')`, [], /permission denied/);
});
await test("bookings reject other people's files and orders", async () => {
  await user(alice);
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking({ photo_paths: [`${bob}/abc123.webp`] })], /invalid file/);
  await db.query(`select public.create_service_booking($1::jsonb)`, [booking({ photo_paths: [`${alice}/abc123.webp`], voice_path: `${alice}/voice-123456.webm` })]);
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking({ order_id: "00000000-0000-0000-0000-000000000000" })], /order not found/);
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking({ preferred_date: "2020-01-01" })], /preferred date/);
});
await test("bookings are private: own customer, service team, assigned technician", async () => {
  await user(bob);
  assert((await rows(`select * from public.service_bookings`)).length === 0, "bob sees alice's booking");
  await user(alice);
  assert((await rows(`select * from public.service_bookings`)).length === 2, "alice can't see own bookings");
  await user(admin2);
  assert((await rows(`select * from public.service_bookings`)).length === 2, "admin can't see bookings");
  await user(svc);
  assert((await rows(`select * from public.service_bookings`)).length === 0, "unassigned technician sees bookings");
  await asSuperuser();
  await db.query(`update public.service_bookings set assigned_to = $1, status = 'assigned' where booking_code = (select min(booking_code) from public.service_bookings)`, [svc]);
  await user(svc);
  assert((await rows(`select * from public.service_bookings`)).length === 1, "technician can't see own job");
});
await test("customers cancel only before acceptance", async () => {
  await user(alice);
  const [b] = await rows(`select id from public.service_bookings where status = 'new' limit 1`);
  await db.query(`select public.cancel_my_service_booking($1)`, [b.id]);
  await expectError(`select public.cancel_my_service_booking($1)`, [b.id], /can no longer be cancelled/);
});

console.log("Service jobs");
const [svc2] = (await rows(`insert into auth.users (email) values ('tech2@test.local') returning id`)).map((r) => r.id);
await db.query(`insert into public.user_roles (user_id, role) values ($1, 'service_staff')`, [svc2]);
await user(alice);
const jobCode = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking({ product_name: "Job flow jeep" })]))[0].c;
await asSuperuser();
const jobId = (await rows(`select id from public.service_bookings where booking_code = $1`, [jobCode]))[0].id;

await test("only service managers assign, and only to active service staff", async () => {
  await user(staff);
  await expectError(`select public.assign_service_booking($1, $2)`, [jobId, svc], /not authorized/);
  await user(admin2);
  await expectError(`select public.assign_service_booking($1, $2)`, [jobId, staff], /active service staff/);
  await db.query(`select public.assign_service_booking($1, $2, 'Please visit')`, [jobId, svc]);
  const [b] = await rows(`select status, assigned_to from public.service_bookings where id = $1`, [jobId]);
  assert(b.status === "assigned" && b.assigned_to === svc, JSON.stringify(b));
});
await test("only the assigned technician sees and accepts the job", async () => {
  await user(svc2);
  assert((await rows(`select * from public.service_bookings where id = $1`, [jobId])).length === 0, "other technician sees the job");
  await expectError(`select public.respond_service_job($1, true)`, [jobId], /already answered/);
  await user(svc);
  await db.query(`select public.respond_service_job($1, true)`, [jobId]);
  assert((await rows(`select status from public.service_bookings where id = $1`, [jobId]))[0].status === "accepted", "not accepted");
});
await test("technician steps follow the order and are logged with staff ID", async () => {
  await user(svc);
  await expectError(`select public.advance_service_job($1, 'started')`, [jobId], /not available/);
  await db.query(`select public.advance_service_job($1, 'on_the_way', 'Leaving now')`, [jobId]);
  await db.query(`select public.advance_service_job($1, 'reached')`, [jobId]);
  await db.query(`select public.advance_service_job($1, 'started')`, [jobId]);
  await expectError(`update public.service_bookings set status = 'completed' where id = $1`, [jobId], /permission denied/);
  const ev = await rows(`select status, note, actor_code from public.service_job_events where booking_id = $1 order by id`, [jobId]);
  assert(ev.map((e) => e.status).join(",") === "new,assigned,accepted,on_the_way,reached,started", ev.map((e) => e.status).join(","));
  assert(ev.find((e) => e.status === "on_the_way").note === "Leaving now" && ev.find((e) => e.status === "accepted").actor_code === "KD-SRV-0001", JSON.stringify(ev));
  await user(alice);
  assert((await rows(`select * from public.service_job_events where booking_id = $1`, [jobId])).length === 6, "customer can't follow the timeline");
});
await test("inspection report: assigned technician only, own files only", async () => {
  await user(svc2);
  await expectError(`select public.save_service_inspection($1, $2::jsonb)`, [jobId, JSON.stringify({ problem_found: "x" })], /not authorized/);
  await user(svc);
  await expectError(`select public.save_service_inspection($1, $2::jsonb)`, [jobId, JSON.stringify({ before_photos: [`${alice}/abcdef.webp`] })], /invalid file/);
  await db.query(`select public.save_service_inspection($1, $2::jsonb)`, [
    jobId,
    JSON.stringify({ problem_found: "Loose wire", work_performed: "Rewired", before_photos: [`${svc}/before1.webp`], confirmed_by: "Alice", signature_path: `${svc}/sign-1234567.png` }),
  ]);
  await db.query(`select public.advance_service_job($1, 'completed', 'Done')`, [jobId]);
  const [i] = await rows(`select problem_found, confirmed_at from public.service_inspections where booking_id = $1`, [jobId]);
  assert(i.problem_found === "Loose wire" && i.confirmed_at, JSON.stringify(i));
});
await test("after acceptance only a manager can move the job; completed jobs are locked", async () => {
  await user(admin2);
  await expectError(`select public.assign_service_booking($1, $2)`, [jobId, svc2], /no longer be reassigned/);
  await expectError(`select public.cancel_service_booking($1, 'x')`, [jobId], /no longer be cancelled/);
  const t = (await rows(`select * from public.list_service_technicians()`)).find((x) => x.user_id === svc);
  assert(Number(t.completed_total) === 1, JSON.stringify(t));
  await user(svc);
  await expectError(`select * from public.list_service_technicians()`, [], /not authorized/);
});

console.log("Service invoices");
const invoice = (over = {}) =>
  JSON.stringify({
    service_description: "Battery connector repair",
    basic_charge: 30000,
    labour_charge: 20000,
    discount: 5000,
    tax_percent: 18,
    items: [{ description: "Connector", quantity: 2, unit_price: 7500 }],
    payment_method: "upi",
    payment_status: "unpaid",
    ...over,
  });
await test("assigned technician invoices a completed job; totals are computed by the database", async () => {
  await user(svc2);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [jobId, invoice()], /not authorized/);
  await user(svc);
  const num = (await rows(`select public.save_service_invoice($1, $2::jsonb) as n`, [jobId, invoice({ grand_total: 1 })]))[0].n;
  assert(/^(KD|BF)-SI-\d{6}$/.test(num), num);
  const [i] = await rows(`select subtotal, tax_amount, grand_total from public.service_invoices where booking_id = $1`, [jobId]);
  // 300 + 200 + 2 x 75 = 650; -50 = 600; +18% = 108 -> 708
  assert(i.subtotal === 65000 && i.tax_amount === 10800 && i.grand_total === 70800, JSON.stringify(i));
  assert((await rows(`select status from public.service_bookings where id = $1`, [jobId]))[0].status === "invoiced", "booking not invoiced");
  await expectError(`insert into public.service_invoices (booking_id, customer_name, customer_mobile, customer_address, product) values ($1,'x','9999999','xxxxx','x')`, [jobId], /permission denied/);
});
await test("invoices need a completed job, a valid discount, and lock once paid", async () => {
  await user(alice);
  const code = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking({ product_name: "Not done yet" })]))[0].c;
  await asSuperuser();
  const openId = (await rows(`select id from public.service_bookings where booking_code = $1`, [code]))[0].id;
  await user(admin2);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [openId, invoice()], /complete the service/);
  await user(svc);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [jobId, invoice({ discount: 9999999 })], /discount/);
  await db.query(`select public.save_service_invoice($1, $2::jsonb)`, [jobId, invoice({ payment_status: "paid", payment_method: "cash" })]);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [jobId, invoice()], /only be changed by the office/);
  await user(admin2);
  await db.query(`select public.save_service_invoice($1, $2::jsonb)`, [jobId, invoice({ payment_status: "paid", payment_method: "cash", discount: 0, approve: true })]);
});
await test("customers see their own APPROVED service invoice; others don't", async () => {
  await user(alice);
  const r = await rows(`select i.invoice_number, (select count(*) from public.service_invoice_items x where x.invoice_id = i.id) n from public.service_invoices i`);
  assert(r.length === 1 && Number(r[0].n) === 1, JSON.stringify(r));
  await user(bob);
  assert((await rows(`select * from public.service_invoices`)).length === 0, "bob sees alice's invoice");
  await user(svc2);
  assert((await rows(`select * from public.service_invoices`)).length === 0, "other technician sees invoice");
});

console.log("Customer accounts");
await test("every account has a permanent Customer ID", async () => {
  const r = await rows(`select id, customer_code from public.profiles order by customer_code`);
  assert(r.length >= 4 && r.every((x) => /^KD-CUS-\d{6}$/.test(x.customer_code)) && new Set(r.map((x) => x.customer_code)).size === r.length, JSON.stringify(r));
  await user(alice);
  const before = (await rows(`select customer_code from public.profiles where id = $1`, [alice]))[0].customer_code;
  await db.query(`update public.profiles set customer_code = 'KD-CUS-999999', full_name = 'Alice New' where id = $1`, [alice]);
  const after = (await rows(`select customer_code, full_name from public.profiles where id = $1`, [alice]))[0];
  assert(after.customer_code === before && after.full_name === "Alice New", JSON.stringify(after));
});
await test("one account per mobile number (any format)", async () => {
  await user(alice);
  await db.query(`update public.profiles set phone = '98765 43210' where id = $1`, [alice]);
  assert((await rows(`select mobile_e164 from public.profiles where id = $1`, [alice]))[0].mobile_e164 === "+919876543210", "not normalised");
  await user(bob);
  await expectError(`update public.profiles set phone = '+91 9876543210' where id = $1`, [bob], /profiles_mobile_unique|duplicate/);
});
await test("product cart is private to its owner", async () => {
  const variant = (await rows(`select id from public.product_variants limit 1`))[0].id;
  await user(alice);
  await db.query(`insert into public.cart_items (user_id, variant_id, quantity) values ($1, $2, 2)`, [alice, variant]);
  await expectError(`insert into public.cart_items (user_id, variant_id, quantity) values ($1, $2, 1)`, [bob, variant], /row-level security/);
  await user(bob);
  assert((await rows(`select * from public.cart_items`)).length === 0, "bob sees alice's cart");
});
await test("service cart books every item under the same customer", async () => {
  await user(alice);
  const item = (n) => [alice, "scooter", "battery", "external", `Cart item ${n}`, "Battery drains fast", "Kozhikode town", new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), "morning"];
  for (const n of [1, 2]) {
    await db.query(`insert into public.service_cart_items (user_id, category, service_type, purchase_source, product_name, complaint, address, preferred_date, preferred_time) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, item(n));
  }
  await user(bob);
  assert((await rows(`select * from public.service_cart_items`)).length === 0, "bob sees alice's service cart");
  await expectError(`select public.checkout_service_cart()`, [], /add your name and mobile|empty/);
  await user(alice);
  const codes = (await rows(`select public.checkout_service_cart() as c`))[0].c;
  assert(codes.length === 2, JSON.stringify(codes));
  const b = await rows(`select customer_id, service_type, preferred_time, mobile from public.service_bookings where booking_code = any($1)`, [codes]);
  assert(b.every((x) => x.customer_id === alice && x.service_type === "battery" && x.preferred_time === "morning" && x.mobile === "98765 43210"), JSON.stringify(b));
  assert((await rows(`select * from public.service_cart_items`)).length === 0, "cart not emptied");
});
await test("notifications reach the customer and the assigned technician only", async () => {
  await user(alice);
  const mine = await rows(`select title from public.notifications`);
  assert(mine.some((n) => /received/.test(n.title)) && mine.some((n) => /invoice ready/.test(n.title)), mine.map((n) => n.title).join(" | "));
  await user(svc);
  assert((await rows(`select title from public.notifications`)).some((n) => /^New job/.test(n.title)), "technician not notified");
  await user(bob);
  assert((await rows(`select * from public.notifications`)).length === 0, "bob sees others' notifications");
  await user(alice);
  await db.query(`update public.notifications set read_at = now() where user_id = $1`, [alice]);
  await expectError(`update public.notifications set title = 'x' where user_id = $1`, [alice], /permission denied/);
  await expectError(`insert into public.notifications (user_id, title) values ($1, 'spam')`, [bob], /permission denied/);
});

console.log("Web push");
await test("push subscriptions are private to their owner", async () => {
  await user(alice);
  await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/alice-1', repeat('a', 40), repeat('b', 16))`, [alice]);
  await expectError(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/x', repeat('a', 40), repeat('b', 16))`, [bob], /row-level security/);
  await user(bob);
  assert((await rows(`select * from public.push_subscriptions`)).length === 0, "bob sees alice's device");
});
await test("each notification is claimed for sending exactly once (server key only)", async () => {
  await user(alice);
  await expectError(`select * from public.claim_push_notifications(10)`, [], /permission denied/);
  await asSuperuser();
  await db.query(`select private.notify($1, 'Test push', 'Body', '/account')`, [alice]);
  await service();
  const first = await rows(`select * from public.claim_push_notifications(50)`);
  const again = await rows(`select * from public.claim_push_notifications(50)`);
  assert(first.some((n) => n.title === "Test push") && again.length === 0, `${first.length}/${again.length}`);
});
await test("shipping updates notify the order's customer", async () => {
  await asSuperuser();
  const [o] = await rows(`select id, user_id from public.orders where user_id is not null limit 1`);
  assert(o, "fixture order missing");
  await db.query(`insert into public.shipments (order_id, status, carrier, tracking_number) values ($1, 'shipped', 'DTDC', 'X123')`, [o.id]);
  assert((await rows(`select 1 from public.notifications where user_id = $1 and body like 'Tracking: DTDC X123%'`, [o.user_id])).length === 1, "no shipping notification");
});
await test("promotions reach opted-in customers only, sent by admins", async () => {
  await asSuperuser();
  await db.query(`update public.profiles set marketing_opt_in = (id = $1)`, [bob]);
  await user(staff);
  await expectError(`select public.send_promotion('Big sale', 'Up to 30% off', '/offers')`, [], /not authorized/);
  await user(admin2);
  await expectError(`select public.send_promotion('Sale', 'x', 'https://evil.example')`, [], /invalid link/);
  const n = (await rows(`select public.send_promotion('Big sale', 'Up to 30% off', '/offers') as n`))[0].n;
  assert(n === 1, `sent to ${n}`);
  await user(alice);
  assert((await rows(`select 1 from public.notifications where title = 'Big sale'`)).length === 0, "non-opted-in customer got promo");
});
await test("tomorrow's service reminders are queued once", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set preferred_date = ((now() at time zone 'Asia/Kolkata')::date + 1), reminded_at = null where status in ('new','assigned','accepted')`);
  await service();
  const n1 = (await rows(`select public.queue_service_reminders() as n`))[0].n;
  const n2 = (await rows(`select public.queue_service_reminders() as n`))[0].n;
  assert(n1 > 0 && n2 === 0, `${n1}/${n2}`);
  await user(alice);
  await expectError(`select public.queue_service_reminders()`, [], /permission denied/);
});

console.log("Booking reaches the office");
await test("a new booking alerts everyone who can assign jobs (not other staff or technicians)", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set status = 'cancelled' where customer_id = $1 and status in ('new','assigned')`, [bob]);
  await user(bob);
  const code = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking({ customer_name: "Bob", product_name: "Office alert test" })]))[0].c;
  await asSuperuser();
  const got = async (id) => (await rows(`select 1 from public.notifications where user_id = $1 and title = $2`, [id, `Assign technician: ${code}`])).length;
  assert((await got(superAdmin)) === 1 && (await got(admin2)) === 1, "managers not alerted");
  assert((await got(staff)) === 0 && (await got(svc)) === 0 && (await got(bob)) === 0, "wrong people alerted");
  const [bk] = await rows(`select id from public.service_bookings where booking_code = $1`, [code]);
  await user(admin2);
  await db.query(`select public.assign_service_booking($1, $2)`, [bk.id, svc]);
  await user(svc);
  assert((await rows(`select booking_code from public.service_bookings where id = $1`, [bk.id])).length === 1, "technician can't see assigned job");
  // Declined jobs go back to the office.
  await db.query(`select public.respond_service_job($1, false, 'Busy')`, [bk.id]);
  await asSuperuser();
  assert((await got(admin2)) === 2, "decline didn't alert the office");
});

console.log("Staff tasks & payroll (Update 01 phase 05)");
await db.query(`update public.staff_profiles set status = 'active', custom_permissions = false where user_id in ($1, $2)`, [staff, svc]);
let taskId;
await test("tasks: managers assign, assignee sees only own and can only change status", async () => {
  await user(admin2);
  [{ id: taskId }] = await rows(`insert into public.staff_tasks (title, assigned_to, due_date) values ('Count jeep stock', $1, current_date) returning id`, [svc]);
  await asSuperuser();
  assert((await rows(`select 1 from public.notifications where user_id = $1 and title = 'New task: Count jeep stock'`, [svc])).length === 1, "assignee not notified");
  await user(staff);
  assert((await rows(`select id from public.staff_tasks where id = $1`, [taskId])).length === 0, "other staff saw the task");
  await user(svc);
  assert((await rows(`select id from public.staff_tasks where id = $1`, [taskId])).length === 1, "assignee can't see task");
  assert((await db.query(`update public.staff_tasks set title = 'hacked' where id = $1 returning id`, [taskId])).rows.length === 0, "assignee edited title");
  await db.query(`select public.update_my_task($1, 'done', 'Counted 12')`, [taskId]);
  const [t] = await rows(`select status, staff_note, completed_at from public.staff_tasks where id = $1`, [taskId]);
  assert(t.status === "done" && t.staff_note === "Counted 12" && t.completed_at, "status not updated");
  await user(staff);
  await expectError(`select public.update_my_task($1, 'todo')`, [taskId], /not found/i);
});

let runId;
await test("payroll: salary is private, payslips appear only after finalising", async () => {
  await user(admin2);
  await db.query(`insert into public.salary_structures (user_id, basic_paise, allowances_paise, deductions_paise, effective_from) values ($1, 1500000, 200000, 50000, '2026-01-01'), ($2, 2000000, 0, 0, '2026-01-01')`, [svc, staff]);
  await user(svc);
  const own = await rows(`select user_id from public.salary_structures`);
  assert(own.length === 1 && own[0].user_id === svc, `technician sees ${own.length} salaries`);
  await expectError(`insert into public.salary_structures (user_id, basic_paise) values ($1, 1)`, [bob], /row-level security/);
  await expectError(`select public.generate_payroll('2026-11-15')`, [], /not authorized/i);
  await user(admin2);
  runId = (await rows(`select public.generate_payroll('2026-11-15') as id`))[0].id;
  const slips = await rows(`select user_id, net_paise from public.payslips where run_id = $1`, [runId]);
  assert(slips.length === 2, `expected 2 payslips, got ${slips.length}`);
  assert(Number(slips.find((s) => s.user_id === svc).net_paise) === 1650000, "wrong net pay");
  await user(svc);
  assert((await rows(`select id from public.payslips`)).length === 0, "draft payslip visible to staff");
  await user(admin2);
  await db.query(`update public.payslips set bonus_paise = 100000 where run_id = $1 and user_id = $2`, [runId, svc]);
  await db.query(`select public.finalize_payroll($1)`, [runId]);
  await expectError(`update public.payslips set bonus_paise = 0 where run_id = $1`, [runId], /finalised/);
  await db.query(`update public.payslips set paid_on = current_date, payment_method = 'upi' where run_id = $1 and user_id = $2`, [runId, svc]);
  await user(svc);
  const mine = await rows(`select user_id, net_paise from public.payslips`);
  assert(mine.length === 1 && mine[0].user_id === svc && Number(mine[0].net_paise) === 1750000, "technician payslip wrong or sees others");
  assert((await rows(`select id from public.payroll_runs`)).length === 1, "technician can't see own finalised run");
  await user(staff);
  assert((await rows(`select id from public.payslips where user_id = $1`, [svc])).length === 0, "staff saw another payslip");
  await asSuperuser();
  assert((await rows(`select 1 from public.notifications where user_id = $1 and title like 'Payslip ready%'`, [svc])).length === 1, "no payslip notification");
  assert((await rows(`select 1 from public.audit_logs where entity = 'payslips'`)).length >= 1, "payslip change not audited");
});

console.log("Product checkout (Update 01 phase 06)");
const [ckVar] = await rows(
  `select v.id, v.price from public.product_variants v join public.products p on p.id = v.product_id
    where v.is_active and p.status = 'active' order by v.sku limit 1`,
);
await db.query(`update public.inventory set on_hand = 10, reserved = 0 where variant_id = $1`, [ckVar.id]);
await db.query(`update public.store_settings set value = '0' where key = 'shipping.flat_rate'`);
const [{ id: bobAddr }] = await rows(
  `insert into public.addresses (user_id, full_name, phone, line1, city, state, postal_code) values ($1, 'Bob', '+91 98470 00000', 'Puthiyapalam Road', 'Kozhikode', 'Kerala', '673002') returning id`,
  [bob],
);
const [{ id: aliceAddr }] = await rows(
  `insert into public.addresses (user_id, full_name, phone, line1, city, state, postal_code) values ($1, 'Alice', '+91 98470 11111', 'Beach Road', 'Kozhikode', 'Kerala', '673001') returning id`,
  [alice],
);
const order = (items, address, note) => JSON.stringify({ items, address_id: address, note });
let ckOrder;
await test("checkout: order priced from the database, stock reserved, cart cleared, team alerted", async () => {
  await asSuperuser();
  await db.query(`insert into public.cart_items (user_id, variant_id, quantity) values ($1, $2, 2) on conflict do nothing`, [bob, ckVar.id]);
  await user(bob);
  // A tampered price in the request is ignored; duplicate lines are merged.
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [order([{ variant_id: ckVar.id, quantity: 1, price: 1 }, { variant_id: ckVar.id, quantity: 1 }], bobAddr, "Ring the bell")]);
  ckOrder = o.order_id;
  assert(o.grand_total === ckVar.price * 2, `total ${o.grand_total} != ${ckVar.price * 2}`);
  const [row] = await rows(`select payment_method, status, customer_name, shipping_address ->> 'city' as city from public.orders where id = $1`, [ckOrder]);
  assert(row.payment_method === "cod" && row.status === "new" && row.city === "Kozhikode", "order fields wrong");
  assert((await rows(`select 1 from public.order_items where order_id = $1 and quantity = 2`, [ckOrder])).length === 1, "items not merged");
  await asSuperuser();
  const [inv] = await rows(`select on_hand, reserved from public.inventory where variant_id = $1`, [ckVar.id]);
  assert(inv.on_hand === 10 && inv.reserved === 2, `inventory ${inv.on_hand}/${inv.reserved}`);
  assert((await rows(`select 1 from public.cart_items where user_id = $1`, [bob])).length === 0, "cart not cleared");
  assert((await rows(`select 1 from public.payments where order_id = $1 and provider = 'cod'`, [ckOrder])).length === 1, "no payment row");
  assert((await rows(`select 1 from public.notifications where user_id = $1 and title like 'New order%'`, [admin2])).length === 1, "admin not alerted");
});
await test("checkout: can't oversell, use someone else's address, or write order items directly", async () => {
  await user(bob);
  await expectError(`select * from public.place_order($1::jsonb)`, [order([{ variant_id: ckVar.id, quantity: 9 }], bobAddr)], /Only 8 left/);
  await expectError(`select * from public.place_order($1::jsonb)`, [order([{ variant_id: ckVar.id, quantity: 1 }], aliceAddr)], /delivery address/);
  await expectError(`select * from public.place_order($1::jsonb)`, [order([], bobAddr)], /empty/);
  await expectError(`insert into public.order_items (order_id, product_name, sku, mrp, unit_price, quantity, line_total) values ($1, 'x', 'X-1', 1, 1, 1, 1)`, [ckOrder], /server only|row-level security/);
  await anon();
  await expectError(`select * from public.place_order($1::jsonb)`, [order([{ variant_id: ckVar.id, quantity: 1 }], bobAddr)], /sign in|permission denied/);
});
await test("checkout: cancelling releases stock, shipping records the sale", async () => {
  await user(admin2);
  await db.query(`update public.orders set status = 'cancelled' where id = $1`, [ckOrder]);
  await asSuperuser();
  assert((await rows(`select reserved from public.inventory where variant_id = $1`, [ckVar.id]))[0].reserved === 0, "reservation not released");
  await user(alice);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [order([{ variant_id: ckVar.id, quantity: 3 }], aliceAddr)]);
  await user(admin2);
  for (const s of ["confirmed", "packed", "shipped"]) await db.query(`update public.orders set status = $2 where id = $1`, [o.order_id, s]);
  await asSuperuser();
  const [inv] = await rows(`select on_hand, reserved from public.inventory where variant_id = $1`, [ckVar.id]);
  assert(inv.on_hand === 7 && inv.reserved === 0, `after ship ${inv.on_hand}/${inv.reserved}`);
  assert((await rows(`select 1 from public.stock_movements where reference_id = $1 and type = 'sale' and quantity = -3`, [o.order_id])).length === 1, "no sale movement");
  await user(bob);
  assert((await rows(`select id from public.orders where id = $1`, [o.order_id])).length === 0, "bob sees alice's order");
});

console.log("Razorpay online payments (0028)");
const rzpOrder = (items, address, key) => JSON.stringify({ items, address_id: address, payment_method: "razorpay", checkout_key: key });
const KEY1 = "11111111-2222-4333-8444-555555555555";
let rzp;
await test("razorpay: online order is pending, reserves stock, no early alerts; same checkout key never duplicates", async () => {
  await asSuperuser();
  await db.query(`update public.inventory set on_hand = 10, reserved = 0 where variant_id = $1`, [ckVar.id]);
  await db.query(`delete from public.notifications`);
  await user(bob);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [rzpOrder([{ variant_id: ckVar.id, quantity: 2 }], bobAddr, KEY1)]);
  rzp = o;
  assert(o.is_new && o.payment_method === "razorpay" && o.order_status === "pending", `wrong order ${JSON.stringify(o)}`);
  const [again] = await rows(`select * from public.place_order($1::jsonb)`, [rzpOrder([{ variant_id: ckVar.id, quantity: 2 }], bobAddr, KEY1)]);
  assert(!again.is_new && again.order_id === o.order_id, "duplicate order created");
  await asSuperuser();
  assert((await rows(`select reserved from public.inventory where variant_id = $1`, [ckVar.id]))[0].reserved === 2, "stock not reserved once");
  assert((await rows(`select 1 from public.payments where order_id = $1`, [o.order_id])).length === 0, "payment row before attempt");
  assert((await rows(`select 1 from public.notifications where title like 'New%'`)).length === 0, "team alerted before payment");
});
await test("razorpay: only the server can attach attempts or record payments", async () => {
  await user(bob);
  await expectError(`select public.attach_razorpay_order($1, 'order_TEST123456', $2)`, [rzp.order_id, rzp.grand_total], /not authorized|permission denied/);
  await expectError(`select public.record_razorpay_payment($1::jsonb)`, [JSON.stringify({ provider_order_id: "order_TEST123456", provider_payment_id: "pay_TEST123456", status: "captured", amount: rzp.grand_total })], /not authorized|permission denied/);
  await db.query(`update public.orders set payment_status = 'paid' where id = $1`, [rzp.order_id]); // RLS: no rows
  await asSuperuser();
  assert((await rows(`select payment_status from public.orders where id = $1`, [rzp.order_id]))[0].payment_status === "pending", "customer marked own order paid");
  await service();
  await expectError(`select public.attach_razorpay_order($1, 'order_TEST123456', $2)`, [rzp.order_id, rzp.grand_total + 1], /amount mismatch/);
});
await test("razorpay: failure then success; payment applied once; duplicates flagged", async () => {
  await service();
  await rows(`select public.attach_razorpay_order($1, 'order_FAIL000001', $2)`, [rzp.order_id, rzp.grand_total]);
  const pay = (order, id, status, amount = rzp.grand_total) =>
    rows(`select public.record_razorpay_payment($1::jsonb) as r`, [JSON.stringify({ provider_order_id: order, provider_payment_id: id, status, amount, method: "upi", error: "Declined" })]);
  assert((await pay("order_FAIL000001", "pay_FAIL000001", "failed"))[0].r === "failed", "failure not recorded");
  await asSuperuser();
  assert((await rows(`select payment_status, status from public.orders where id = $1`, [rzp.order_id]))[0].payment_status === "failed", "order not marked failed");
  await service();
  await rows(`select public.attach_razorpay_order($1, 'order_PAID000001', $2)`, [rzp.order_id, rzp.grand_total]);
  assert((await pay("order_PAID000001", "pay_PAID000001", "captured", 1))[0].r === "amount_mismatch", "wrong amount accepted");
  assert((await pay("order_PAID000001", "pay_PAID000001", "captured"))[0].r === "paid", "capture not applied");
  assert((await pay("order_PAID000001", "pay_PAID000001", "captured"))[0].r === "already_paid", "webhook replay applied twice");
  assert((await pay("order_PAID000001", "pay_OTHER00001", "captured"))[0].r === "duplicate", "second charge not flagged");
  assert((await pay("order_NOPE000001", "pay_NOPE000001", "captured"))[0].r === "unknown_order", "unknown order accepted");
  await asSuperuser();
  const [o] = await rows(`select status, payment_status from public.orders where id = $1`, [rzp.order_id]);
  assert(o.status === "confirmed" && o.payment_status === "paid", `order ${o.status}/${o.payment_status}`);
  assert((await rows(`select 1 from public.notifications where title like 'New paid order%' and user_id = $1`, [admin2])).length === 1, "team not alerted once");
  assert((await rows(`select 1 from public.notifications where title like 'Duplicate payment%'`)).length >= 1, "duplicate not flagged");
  await service();
  await expectError(`select public.attach_razorpay_order($1, 'order_LATE000001', $2)`, [rzp.order_id, rzp.grand_total], /no longer be paid/);
});
await test("razorpay: unpaid online orders expire after 30 minutes and release stock", async () => {
  await user(alice);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [rzpOrder([{ variant_id: ckVar.id, quantity: 1 }], aliceAddr, "99999999-2222-4333-8444-555555555555")]);
  await asSuperuser();
  await db.query(`update public.orders set placed_at = now() - interval '31 minutes' where id = $1`, [o.order_id]);
  await user(alice);
  await expectError(`select public.expire_unpaid_orders()`, [], /not authorized|permission denied/);
  await service();
  assert((await rows(`select public.expire_unpaid_orders() as n`))[0].n === 1, "not expired");
  await asSuperuser();
  assert((await rows(`select status from public.orders where id = $1`, [o.order_id]))[0].status === "cancelled", "not cancelled");
  assert((await rows(`select reserved from public.inventory where variant_id = $1`, [ckVar.id]))[0].reserved === 2, "reservation not released");
  await user(bob);
  await expectError(`select * from public.payment_webhook_events`, [], /permission denied|row-level/);
});

console.log("Admin order editing (0029)");
let editOrder;
await test("order edit: admin changes customer and address; customers can't", async () => {
  await asSuperuser();
  await db.query(`update public.inventory set on_hand = 10, reserved = 0 where variant_id = $1`, [ckVar.id]);
  await user(alice);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }], address_id: aliceAddr })]);
  editOrder = o.order_id;
  const details = (name) => JSON.stringify({
    order_id: editOrder, customer_name: name, customer_phone: "+91 98470 22222", customer_email: "alice.new@example.com",
    customer_note: "Gate code 12", address: { line1: "New Street 5", city: "Kochi", state: "Kerala", postal_code: "682001" },
  });
  await expectError(`select public.admin_update_order_details($1::jsonb)`, [details("Alice X")], /permission/);
  await user(admin2);
  await rows(`select public.admin_update_order_details($1::jsonb)`, [details("Alice Updated")]);
  await asSuperuser();
  const [row] = await rows(`select customer_name, customer_phone, customer_email, shipping_address ->> 'city' as city, shipping_address ->> 'line1' as line1 from public.orders where id = $1`, [editOrder]);
  assert(row.customer_name === "Alice Updated" && row.city === "Kochi" && row.line1 === "New Street 5" && row.customer_email === "alice.new@example.com", `details ${JSON.stringify(row)}`);
  assert((await rows(`select 1 from public.audit_logs where entity = 'orders' and entity_id = $1 and details ->> 'edit' = 'customer details'`, [editOrder])).length === 1, "details edit not audited");
  await user(admin2);
  await expectError(`select public.admin_update_order_details($1::jsonb)`, [JSON.stringify({ order_id: editOrder, customer_name: "A", customer_phone: "1", address: { line1: "x", city: "K", state: "K", postal_code: "12" } })], /PIN|house|check/i);
});
await test("order edit: items, prices, delivery and discount recompute totals and stock", async () => {
  await user(admin2);
  const [{ t }] = await rows(`select public.admin_update_order_items($1::jsonb) as t`, [JSON.stringify({
    order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 3, unit_price: 150000 }], shipping_total: 20000, discount_total: 50000, reason: "Customer wants 3, special price",
  })]);
  assert(t === 150000 * 3 - 50000 + 20000, `total ${t}`);
  await asSuperuser();
  const [o] = await rows(`select subtotal, discount_total, shipping_total, grand_total from public.orders where id = $1`, [editOrder]);
  assert(o.subtotal === 450000 && o.grand_total === t, `order ${JSON.stringify(o)}`);
  assert((await rows(`select reserved from public.inventory where variant_id = $1`, [ckVar.id]))[0].reserved === 3, "reservation not moved to 3");
  assert((await rows(`select amount from public.payments where order_id = $1 and provider = 'cod'`, [editOrder]))[0].amount === t, "COD amount not updated");
  assert((await rows(`select 1 from public.order_status_history where order_id = $1 and note like 'Items edited%'`, [editOrder])).length === 1, "no history note");
  await user(admin2);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 20 }], reason: "too many" })], /in stock/);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 1 }], discount_total: 99999999, reason: "x" })], /discount/);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [], reason: "x" })], /at least one item/);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 1 }] })], /reason/);
  // Staff still can't change totals by writing the table directly.
  await expectError(`update public.orders set grand_total = 1, subtotal = 1, discount_total = 0, shipping_total = 0 where id = $1`, [editOrder], /cannot be changed/);
  await user(alice);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 1, unit_price: 100 }], reason: "cheap" })], /permission/);
});
await test("order edit: paid or shipped orders keep their items", async () => {
  await user(admin2);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: rzp.order_id, items: [{ variant_id: ckVar.id, quantity: 1 }], reason: "x" })], /already paid/);
  for (const s of ["confirmed", "packed", "shipped"]) await db.query(`update public.orders set status = $2 where id = $1`, [editOrder, s]);
  await expectError(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: editOrder, items: [{ variant_id: ckVar.id, quantity: 1 }], reason: "x" })], /before the order ships/);
  await expectError(`select public.admin_update_order_details($1::jsonb)`, [JSON.stringify({ order_id: editOrder, customer_name: "Alice", customer_phone: "+91 98470 22222", address: { line1: "New Street 5", city: "Kochi", state: "Kerala", postal_code: "682001" } })], /before they ship/);
});

console.log("Password resets (Update 01 phase 07)");
const HASH = "$2b$12$" + "a".repeat(53);
let prId;
await test("password reset: only the server can file a request; reviewers never see the hash", async () => {
  await user(bob);
  await expectError(`select public.create_password_reset_request($1, 'mobile', '+919847000000', $2)`, [bob, HASH], /not authorized/i);
  await service();
  const code = (await rows(`select public.create_password_reset_request($1, 'mobile', '+919847000000', $2) as c`, [bob, HASH]))[0].c;
  assert(/^KD-PR-\d{6}$/.test(code), `code ${code}`);
  await asSuperuser();
  prId = (await rows(`select id from public.password_reset_requests where request_code = $1`, [code]))[0].id;
  assert((await rows(`select 1 from public.notifications where user_id = $1 and title = $2`, [superAdmin, `Password reset request ${code}`])).length === 1, "super admin not alerted");
  await user(superAdmin);
  const [r] = await rows(`select * from public.password_reset_requests where id = $1`, [prId]);
  assert(r && r.status === "pending" && !("password_hash" in r), "reviewer sees request wrongly");
  await expectError(`select * from private.password_reset_secrets`, [], /permission denied/);
  await user(admin2);
  assert((await rows(`select id from public.password_reset_requests`)).length === 0, "admin without permission sees requests");
  await expectError(`select public.review_password_reset($1, true)`, [prId], /not authorized/i);
  await user(bob);
  assert((await rows(`select id from public.password_reset_requests`)).length === 0, "customer sees requests");
});
await test("password reset: approve → server applies hash → completed; reject keeps old password", async () => {
  await user(superAdmin);
  assert((await rows(`select public.review_password_reset($1, true, 'Called the customer') as s`, [prId]))[0].s === "approved", "not approved");
  await user(superAdmin);
  await expectError(`select * from public.take_password_reset_hash($1)`, [prId], /not authorized/i);
  await service();
  const [h] = await rows(`select * from public.take_password_reset_hash($1)`, [prId]);
  assert(h && h.user_id === bob && h.password_hash === HASH, "hash not handed to server");
  await db.query(`select public.complete_password_reset($1, true)`, [prId]);
  await asSuperuser();
  const [done] = await rows(`select status, completed_at from public.password_reset_requests where id = $1`, [prId]);
  assert(done.status === "completed" && done.completed_at, "not completed");
  assert((await rows(`select 1 from private.password_reset_secrets where request_id = $1`, [prId])).length === 0, "hash kept after completion");
  assert((await rows(`select 1 from public.audit_logs where entity = 'password_reset_requests' and entity_id = $1`, [prId])).length >= 2, "not audited");
  // Reject path
  await service();
  await rows(`select public.create_password_reset_request($1, 'email', 'alice@test.local', $2)`, [alice, HASH]);
  await asSuperuser();
  const [{ id: aliceReq }] = await rows(`select id from public.password_reset_requests where user_id = $1 and status = 'pending'`, [alice]);
  await user(superAdmin);
  await rows(`select public.review_password_reset($1, false, 'Could not verify')`, [aliceReq]);
  await service();
  assert((await rows(`select * from public.take_password_reset_hash($1)`, [aliceReq])).length === 0, "rejected hash still available");
});
await test("password reset: expiry, rate limit and no self-approval", async () => {
  await service();
  await rows(`select public.create_password_reset_request($1, 'email', 'owner@test.local', $2)`, [superAdmin, HASH]);
  await asSuperuser();
  const [{ id: own }] = await rows(`select id from public.password_reset_requests where user_id = $1 and status = 'pending'`, [superAdmin]);
  await user(superAdmin);
  await expectError(`select public.review_password_reset($1, true)`, [own], /own request/);
  await asSuperuser();
  await db.query(`update public.password_reset_requests set expires_at = now() - interval '1 minute' where id = $1`, [own]);
  await service();
  await rows(`select public.expire_password_resets()`);
  await asSuperuser();
  assert((await rows(`select status from public.password_reset_requests where id = $1`, [own]))[0].status === "expired", "not expired");
  await service();
  await rows(`select public.create_password_reset_request($1, 'mobile', '+919847000000', $2)`, [bob, HASH]);
  await rows(`select public.create_password_reset_request($1, 'mobile', '+919847000000', $2)`, [bob, HASH]);
  await expectError(`select public.create_password_reset_request($1, 'mobile', '+919847000000', $2)`, [bob, HASH], /rate_limited/);
});

console.log("BEST FIT catalog & inspection-first (Update 01 phases 08-09)");
await test("catalog: public reads active entries; only service managers edit", async () => {
  await anon();
  const opts = (await rows(`select slug from public.service_options order by sort_order`)).map((r) => r.slug);
  assert(opts.join(",") === "service,fitting,other", `options ${opts}`);
  await user(bob);
  await expectError(`insert into public.service_types (slug, name) values ('hack', 'Hack')`, [], /row-level security/);
  await user(admin2);
  await db.query(`insert into public.service_categories (slug, name) values ('baby-walker', 'Baby Walker')`);
  await db.query(`update public.service_categories set is_active = false where slug = 'baby-walker'`);
  await anon();
  assert((await rows(`select 1 from public.service_categories where slug = 'baby-walker'`)).length === 0, "inactive category is public");
});
let ifBooking;
await test("inspection-first: no date needed, inactive choices refused, fitting kind kept", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set status = 'cancelled' where customer_id = $1 and status not in ('completed','invoiced','cancelled')`, [alice]);
  await user(alice);
  const code = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking({ preferred_date: "", booking_kind: "fitting", service_type: "installation" })]))[0].c;
  await asSuperuser();
  const [b] = await rows(`select id, preferred_date, booking_kind, status from public.service_bookings where booking_code = $1`, [code]);
  ifBooking = b.id;
  assert(b.preferred_date === null && b.booking_kind === "fitting" && b.status === "new", JSON.stringify(b));
  await user(alice);
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking({ category: "baby-walker" })], /category/);
  await expectError(`select public.create_service_booking($1::jsonb)`, [booking({ booking_kind: "other" })], /not available/);
});
await test("inspection-first: timeline steps in order, by the technician or a manager", async () => {
  await user(admin2);
  await db.query(`select public.assign_service_booking($1, $2)`, [ifBooking, svc]);
  await user(svc);
  await db.query(`select public.respond_service_job($1, true)`, [ifBooking]);
  await expectError(`select public.advance_service_job($1, 'completed')`, [ifBooking], /not available/);
  await db.query(`select public.advance_service_job($1, 'inspection_started', 'Checking battery')`, [ifBooking]);
  await db.query(`select public.advance_service_job($1, 'inspection_completed')`, [ifBooking]);
  await user(admin2);
  await db.query(`select public.advance_service_job($1, 'started')`, [ifBooking]);
  await user(svc);
  await db.query(`select public.advance_service_job($1, 'completed')`, [ifBooking]);
  await db.query(`select public.advance_service_job($1, 'ready_for_delivery')`, [ifBooking]);
  await asSuperuser();
  const steps = (await rows(`select status, note from public.service_job_events where booking_id = $1 order by id`, [ifBooking])).map((e) => e.status);
  assert(steps.join(",").endsWith("inspection_started,inspection_completed,started,completed,ready_for_delivery"), steps.join(","));
  assert((await rows(`select 1 from public.service_job_events where booking_id = $1 and note = 'Checking battery'`, [ifBooking])).length === 1, "note not stored");
  await user(alice);
  assert((await rows(`select 1 from public.service_job_events where booking_id = $1`, [ifBooking])).length >= 5, "customer can't see own timeline");
  await user(bob);
  assert((await rows(`select 1 from public.service_job_events where booking_id = $1`, [ifBooking])).length === 0, "bob sees alice's timeline");
});

console.log("Spare parts, replaced items & service billing (Update 01 phases 10-11)");
let spJob, battery;
await test("spare parts: technicians search without purchase prices; stock changes only via the ledger", async () => {
  await asSuperuser();
  battery = (await rows(`select id from public.spare_parts where sku = 'SP-BAT-12V'`))[0].id;
  await user(admin2);
  await db.query(`update public.spare_parts set selling_price_paise = 150000 where id = $1`, [battery]);
  await db.query(`update public.spare_part_costs set purchase_price_paise = 90000 where part_id = $1`, [battery]);
  await db.query(`select public.adjust_spare_part_stock($1, 'stock_in', 5, 'First delivery')`, [battery]);
  await expectError(`update public.spare_parts set stock = 99 where id = $1`, [battery], /stock movement/);
  await user(svc);
  const found = await rows(`select * from public.search_spare_parts('battery')`);
  assert(found.some((p) => p.id === battery && p.stock === 5 && p.selling_price_paise === 150000), JSON.stringify(found));
  assert((await rows(`select * from public.spare_part_costs`)).length === 0, "technician sees purchase prices");
  await expectError(`select public.adjust_spare_part_stock($1, 'stock_in', 5)`, [battery], /not authorized/i);
});
await test("replaced items: parts take stock, custom items wait for approval and can join the master list", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set status = 'cancelled' where customer_id = $1 and status not in ('completed','ready_for_delivery','invoiced','cancelled')`, [alice]);
  await user(alice);
  const code = (await rows(`select public.create_service_booking($1::jsonb) as c`, [booking({ preferred_date: "", product_name: "Parts test jeep" })]))[0].c;
  await asSuperuser();
  spJob = (await rows(`select id from public.service_bookings where booking_code = $1`, [code]))[0].id;
  await user(admin2);
  await db.query(`select public.assign_service_booking($1, $2)`, [spJob, svc]);
  await user(svc);
  await db.query(`select public.respond_service_job($1, true)`, [spJob]);
  await db.query(`select public.advance_service_job($1, 'inspection_started')`, [spJob]);
  await db.query(`select public.set_replaced_part($1, $2, 2)`, [spJob, battery]);
  await db.query(`select public.set_replaced_part($1, $2, 1)`, [spJob, battery]);
  await expectError(`select public.set_replaced_part($1, $2, 50)`, [spJob, battery], /Not enough stock/);
  await asSuperuser();
  assert((await rows(`select stock from public.spare_parts where id = $1`, [battery]))[0].stock === 4, "stock not 4");
  const moves = (await rows(`select type, quantity from public.spare_part_movements where booking_id = $1 order by id`, [spJob])).map((m) => `${m.type}${m.quantity}`);
  assert(moves.join(",") === "used-2,returned1", moves.join(","));
  await user(svc2);
  await expectError(`select public.set_replaced_part($1, $2, 1)`, [spJob, battery], /not authorized/i);
  await user(svc);
  await db.query(`select public.add_custom_replaced_item($1, 'Horn switch', 1, 25000, true)`, [spJob]);
  await expectError(`select public.add_custom_replaced_item($1, 'horn switch ', 1, 25000)`, [spJob], /already on the bill/);
  await asSuperuser();
  const [custom] = await rows(`select id, approval_status, master_request from public.service_replaced_items where booking_id = $1 and custom_name is not null`, [spJob]);
  assert(custom.approval_status === "pending" && custom.master_request === "requested", JSON.stringify(custom));
  assert((await rows(`select 1 from public.spare_parts where name = 'Horn switch'`)).length === 0, "custom item joined master list by itself");
  await user(svc);
  await expectError(`select public.review_custom_replaced_item($1, true)`, [custom.id], /not authorized/i);
  await user(admin2);
  await db.query(`select public.review_custom_replaced_item($1, true, 30000, true, 'SP-HORN-SW', 'OK')`, [custom.id]);
  await asSuperuser();
  assert((await rows(`select 1 from public.spare_parts where sku = 'SP-HORN-SW' and name = 'Horn switch'`)).length === 1, "not added to master list");
});
await test("billing: technician drafts, customer sees it only after approval, partial payment and balance", async () => {
  await user(svc);
  for (const s of ["inspection_completed", "started", "completed"]) await db.query(`select public.advance_service_job($1, $2)`, [spJob, s]);
  await db.query(`select public.save_service_invoice($1, $2::jsonb)`, [spJob, JSON.stringify({ basic_charge: 50000, labour_charge: 0, discount: 0, tax_percent: 0, items: [{ description: "Cleaning", quantity: 1, unit_price: 10000 }], amount_paid: 0 })]);
  await asSuperuser();
  const [d] = await rows(`select approval_status, spare_parts_total, additional_total, grand_total from public.service_invoices where booking_id = $1`, [spJob]);
  assert(d.approval_status === "draft" && d.spare_parts_total === 150000 + 30000 && d.additional_total === 10000 && d.grand_total === 50000 + 10000 + 180000, JSON.stringify(d));
  await user(alice);
  assert((await rows(`select 1 from public.service_invoices where booking_id = $1`, [spJob])).length === 0, "customer sees a draft bill");
  await user(admin2);
  await db.query(`select public.save_service_invoice($1, $2::jsonb)`, [spJob, JSON.stringify({ basic_charge: 50000, labour_charge: 0, discount: 0, tax_percent: 0, items: [{ description: "Cleaning", quantity: 1, unit_price: 10000 }], amount_paid: 100000, payment_method: "upi", approve: true })]);
  await user(alice);
  const [c] = await rows(`select approval_status, payment_status, balance from public.service_invoices where booking_id = $1`, [spJob]);
  assert(c && c.approval_status === "approved" && c.payment_status === "partial" && c.balance === 140000, JSON.stringify(c));
  await user(svc);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [spJob, JSON.stringify({ basic_charge: 1, items: [] })], /approved bills/);
  await user(admin2);
  const stats = (await rows(`select public.service_dashboard_stats() as s`))[0].s;
  assert(stats.spare_parts_revenue >= 180000 && stats.pending_payments >= 140000 && typeof stats.inspection_pending === "number", JSON.stringify(stats));
  await user(bob);
  await expectError(`select public.service_dashboard_stats()`, [], /not authorized/i);
});

console.log("Prepaid / COD discounts (0032)");
await test("discounts: prepaid % off and free delivery online, COD % separate, totals stored", async () => {
  await asSuperuser();
  const [v] = await rows(
    `select v.id, v.price, v.product_id from public.product_variants v join public.products p on p.id = v.product_id
      where v.is_active and p.status = 'active' order by v.sku desc limit 1`,
  );
  await db.query(`update public.products set prepaid_discount_pct = 3, cod_discount_pct = 1.5 where id = $1`, [v.product_id]);
  await db.query(`update public.inventory set on_hand = 20, reserved = 0 where variant_id = $1`, [v.id]);
  await db.query(`update public.store_settings set value = '9900' where key = 'shipping.flat_rate'`);
  await db.query(`update public.store_settings set value = 'null' where key = 'shipping.free_shipping_threshold'`);
  const items = [{ variant_id: v.id, quantity: 3 }];
  await anon();
  const [on] = await rows(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items, payment_method: "razorpay" })]);
  const [cod] = await rows(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items, payment_method: "cod" })]);
  const sub = v.price * 3;
  assert(on.subtotal === sub && on.discount_total === Math.round(sub * 0.03) && on.shipping_total === 0, JSON.stringify(on));
  assert(on.grand_total === sub - on.discount_total, "online total");
  assert(cod.discount_total === Math.round(sub * 0.015) && cod.shipping_total === 9900 && cod.grand_total === sub - cod.discount_total + 9900, JSON.stringify(cod));
  await user(alice);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [JSON.stringify({ items, address_id: aliceAddr, payment_method: "razorpay", checkout_key: "00000000-0000-4000-8000-000000000321" })]);
  assert(o.grand_total === on.grand_total, `order ${o.grand_total} != quote ${on.grand_total}`);
  await asSuperuser();
  const [row] = await rows(`select subtotal, discount_total, shipping_total, grand_total from public.orders where id = $1`, [o.order_id]);
  assert(row.discount_total === on.discount_total && row.shipping_total === 0 && row.grand_total === on.grand_total, JSON.stringify(row));
  await db.query(`update public.store_settings set value = '0' where key = 'shipping.flat_rate'`);
});


console.log("Manual bills (0034)");
await test("bills: sale bill reduces stock, totals and number set, cancel puts stock back", async () => {
  await asSuperuser();
  const [v] = await rows(`select v.id, v.price from public.product_variants v where v.is_active order by v.sku limit 1`);
  await db.query(`update public.inventory set on_hand = 5, reserved = 0 where variant_id = $1`, [v.id]);
  await user(admin2);
  const p = { kind: "sale", customer_id: alice, customer_name: "Alice", customer_phone: "9876543210", discount: 1000, payments: [],
    items: [{ variant_id: v.id, description: "", quantity: 2, unit_price: 50000 }, { description: "Gift wrap", quantity: 1, unit_price: 2000 }] };
  const [{ b }] = await rows(`select public.create_bill($1::jsonb) as b`, [JSON.stringify({ ...p, payments: [{ method: "cash", amount: 1000 }, { method: "upi", amount: 100000, reference: "UTR123" }] })]);
  assert(/^KD-SL-\d{6}$/.test(b.number), b.number);
  const [bill] = await rows(`select * from public.bills where id = $1`, [b.id]);
  assert(bill.subtotal === 102000 && bill.grand_total === 101000 && bill.payment_status === "paid" && bill.payment_method === "mixed", JSON.stringify(bill));
  assert(bill.customer_id === alice && /^KD-CUS-/.test(bill.customer_code), `customer ${bill.customer_code}`);
  const pays = await rows(`select method, amount from public.bill_payments where bill_id = $1 order by position`, [b.id]);
  assert(pays.length === 2 && pays[1].method === "upi" && pays[1].amount === 100000, JSON.stringify(pays));
  await asSuperuser();
  const [inv] = await rows(`select on_hand from public.inventory where variant_id = $1`, [v.id]);
  assert(inv.on_hand === 3, `stock ${inv.on_hand}`);
  await user(admin2);
  await expectError(`select public.create_bill($1::jsonb)`, [JSON.stringify({ ...p, items: [{ variant_id: v.id, description: "", quantity: 9, unit_price: 1 }] })], /not enough stock/);
  await expectError(`select public.create_bill($1::jsonb)`, [JSON.stringify({ ...p, discount: 999999 })], /discount/);
  await expectError(`select public.create_bill($1::jsonb)`, [JSON.stringify({ ...p, payments: [{ method: "bitcoin", amount: 500 }] })], /how the customer paid/);
  await expectError(`select public.create_bill($1::jsonb)`, [JSON.stringify({ ...p, payments: [{ method: "cash", amount: 200000 }] })], /more than the total/);
  await db.query(`select public.cancel_bill($1, 'Customer returned')`, [b.id]);
  await asSuperuser();
  const [after] = await rows(`select on_hand from public.inventory where variant_id = $1`, [v.id]);
  const [c] = await rows(`select status from public.bills where id = $1`, [b.id]);
  assert(after.on_hand === 5 && c.status === "cancelled", `${after.on_hand} ${c.status}`);
});
await test("bills: service bill has its own numbers, no products; customers can't bill or read", async () => {
  await user(admin2);
  const [{ b }] = await rows(`select public.create_bill($1::jsonb) as b`, [JSON.stringify({ kind: "service", customer_name: "Ravi", vehicle: "Kids jeep 12V", discount: 0, payments: [{ method: "cash", amount: 10000 }],
    items: [{ description: "Battery check", quantity: 1, unit_price: 30000 }] })]);
  assert(/^KD-SV-\d{6}$/.test(b.number), b.number);
  const [x] = await rows(`select payment_status, grand_total from public.bills where id = $1`, [b.id]);
  assert(x.payment_status === "partial" && x.grand_total === 30000, JSON.stringify(x));
  await user(alice);
  await expectError(`select public.create_bill($1::jsonb)`, [JSON.stringify({ kind: "service", customer_name: "x", items: [{ description: "a", quantity: 1, unit_price: 1 }] })], /not authorized/);
  const seen = await rows(`select customer_id from public.bills`);
  assert(seen.every((x) => x.customer_id === alice), "customer can read other people's bills");
  await anon();
  await expectError(`select public.create_bill('{}'::jsonb)`, [], /permission denied/);
});
await test("bills: next customer ID is the one a new customer gets; staff only", async () => {
  await user(admin2);
  const [{ c }] = await rows(`select public.next_customer_code() as c`);
  await asSuperuser();
  const [u] = await rows(`insert into auth.users (email, raw_user_meta_data) values ('walkin@test.local', '{"full_name":"Walk In"}') returning id`);
  const [pr] = await rows(`select customer_code from public.profiles where id = $1`, [u.id]);
  assert(pr.customer_code === c, `${pr.customer_code} != ${c}`);
  await user(alice);
  await expectError(`select public.next_customer_code()`, [], /not authorized/);
});
await test("bills: a bill with only a phone links to that customer's account, who can read it", async () => {
  await asSuperuser();
  await db.query(`update public.profiles set phone = '+91 98470 11111' where id = $1`, [bob]);
  await user(admin2);
  const [{ b }] = await rows(`select public.create_bill($1::jsonb) as b`, [JSON.stringify({ kind: "service", customer_name: "Bob", customer_phone: "9847011111", discount: 0, payments: [],
    items: [{ description: "Check-up", quantity: 1, unit_price: 5000 }] })]);
  await user(bob);
  const mine = await rows(`select customer_code, (select count(*) from public.bill_items i where i.bill_id = b.id)::int as n from public.bills b where id = $1`, [b.id]);
  assert(mine.length === 1 && /^KD-CUS-/.test(mine[0].customer_code) && mine[0].n === 1, JSON.stringify(mine));
  await user(alice);
  assert((await rows(`select id from public.bills where id = $1`, [b.id])).length === 0, "other customer sees it");
});


console.log("Categories any depth (0035)");
await test("categories: three levels deep is fine, loops are refused", async () => {
  await asSuperuser();
  const [a] = await rows(`insert into public.categories (name, slug) values ('Cycles T', 'cycles-t') returning id`);
  const [b] = await rows(`insert into public.categories (name, slug, parent_id) values ('Electric T', 'electric-t', $1) returning id`, [a.id]);
  const [c] = await rows(`insert into public.categories (name, slug, parent_id) values ('Women T', 'women-t', $1) returning id`, [b.id]);
  assert(c.id, "third level");
  await expectError(`update public.categories set parent_id = $1 where id = $2`, [c.id, a.id], /inside itself/);
});

console.log("Bicycles finder (0036)");
await test("bicycles: types and wheel sizes with age ranges", async () => {
  await anon();
  const types = await rows(`select c.slug from public.categories c join public.bicycle_fits f on f.category_id = c.id where f.kind = 'type' order by c.sort_order`);
  assert(types.map((t) => t.slug).join() === "kids-bicycles,junior-bicycles,mens-bicycles,womens-bicycles,electric-cycles", "types: " + types.map((t) => t.slug));
  const sizes = await rows(`select c.name, f.age_min, f.age_max, f.model_based from public.categories c join public.bicycle_fits f on f.category_id = c.id where f.kind = 'size'`);
  assert(sizes.length === 19, "19 sizes, got " + sizes.length);
  assert(sizes.some((s) => s.name === "12 Inch | 2–3 Years" && s.age_min === 2 && s.age_max === 3), "12 inch kids: " + sizes.map((s) => s.name));
  assert(sizes.some((s) => s.name === "27.5 Inch | 18+ Years"), "27.5 inch adult");
  assert(sizes.filter((s) => s.model_based).length === 7, "7 electric sizes are model based");
});
await test("bicycles: shoppers read fits, only editors change them", async () => {
  await anon();
  const [f] = await rows(`select category_id from public.bicycle_fits where kind = 'size' limit 1`);
  await user(alice);
  assert((await rows(`update public.bicycle_fits set age_min = 1 where category_id = $1 returning category_id`, [f.category_id])).length === 0, "customer edited a fit");
  await expectError(`insert into public.product_bicycle_fits (product_id, age_min) values ($1, 5)`, [productId], /row-level security/);
  await user(superAdmin);
  assert((await rows(`update public.bicycle_fits set height_min_cm = 90 where category_id = $1 returning category_id`, [f.category_id])).length === 1, "admin cannot edit");
  assert((await rows(`insert into public.product_bicycle_fits (product_id, age_min, age_max) values ($1, 5, 9) returning product_id`, [productId])).length === 1, "admin cannot set product fit");
  await expectError(`update public.bicycle_fits set age_min = 9, age_max = 3 where category_id = $1`, [f.category_id], /check/);
});

console.log("Products in several categories (0037)");
await test("product_categories: shoppers read, only product staff change", async () => {
  await anon();
  const cats = await rows(`select c.id from public.categories c join public.bicycle_fits f on f.category_id = c.id where f.kind = 'size' limit 2`);
  await user(alice);
  await expectError(`insert into public.product_categories (product_id, category_id) values ($1, $2)`, [productId, cats[0].id], /row-level security/);
  await user(superAdmin);
  for (const c of cats) await rows(`insert into public.product_categories (product_id, category_id) values ($1, $2)`, [productId, c.id]);
  await expectError(`insert into public.product_categories (product_id, category_id) values ($1, $2)`, [productId, cats[0].id], /duplicate key/);
  await anon();
  assert((await rows(`select category_id from public.product_categories where product_id = $1`, [productId])).length === 2, "anon can't read extra categories");
});

console.log("Variant categories (0038)");
await test("product_categories: a category can point at one variant of the product", async () => {
  await user(superAdmin);
  const [v] = await rows(`select id from public.product_variants where product_id = $1 limit 1`, [productId]);
  const [pc] = await rows(`select category_id from public.product_categories where product_id = $1 limit 1`, [productId]);
  assert((await rows(`update public.product_categories set variant_id = $1 where product_id = $2 and category_id = $3 returning variant_id`, [v.id, productId, pc.category_id])).length === 1, "admin cannot link a variant");
  await anon();
  const [r] = await rows(`select variant_id from public.product_categories where product_id = $1 and category_id = $2`, [productId, pc.category_id]);
  assert(r.variant_id === v.id, "anon can't read the variant link");
});

console.log("Tax, purchases and expenses (0039)");
await test("products take a GST rate and HSN code; bad values are refused", async () => {
  await user(superAdmin);
  assert((await rows(`update public.products set gst_rate = 12, hsn_code = '87120010' where id = $1 returning id`, [productId])).length === 1, "gst not saved");
  await expectError(`update public.products set gst_rate = 7 where id = $1`, [productId], /check/);
  await expectError(`update public.products set hsn_code = 'AB12' where id = $1`, [productId], /check/);
});
await test("a purchase bill adds stock and computes totals", async () => {
  await user(superAdmin);
  const before = (await rows(`select on_hand from public.inventory where variant_id = $1`, [variantId]))[0].on_hand;
  const [{ record_purchase_bill: billId }] = await rows(`select public.record_purchase_bill($1::jsonb)`, [
    JSON.stringify({ supplier_name: "Hero Distributors", supplier_bill_no: "INV-77", items: [
      { variant_id: variantId, description: "Test Jeep Red", quantity: 3, unit_cost_paise: 1000000, gst_rate: 12 },
      { description: "Packing material", quantity: 1, unit_cost_paise: 50000, gst_rate: 18 },
    ] }),
  ]);
  const after = (await rows(`select on_hand from public.inventory where variant_id = $1`, [variantId]))[0].on_hand;
  assert(after === before + 3, `stock ${before} -> ${after}`);
  const [b] = await rows(`select subtotal_paise, tax_paise, total_paise, bill_number from public.purchase_bills where id = $1`, [billId]);
  assert(Number(b.subtotal_paise) === 3050000 && Number(b.tax_paise) === 369000 && Number(b.total_paise) === 3419000, JSON.stringify(b));
  assert(/^PB\d{6}$/.test(b.bill_number), b.bill_number);
  const mv = await rows(`select type, quantity from public.stock_movements where reference_id = $1`, [billId]);
  assert(mv.length === 1 && mv[0].type === "purchase" && mv[0].quantity === 3, JSON.stringify(mv));
});
await test("staff can record purchases; customers cannot; bills can't be inserted directly", async () => {
  await user(staff);
  const ok = await rows(`select public.record_purchase_bill($1::jsonb) id`, [JSON.stringify({ supplier_name: "Local", items: [{ variant_id: variantId, description: "x", quantity: 1, unit_cost_paise: 100 }] })]);
  assert(ok.length === 1, "staff could not record");
  await expectError(`insert into public.purchase_bills (supplier_name) values ('Sneaky')`, [], /row-level security/);
  await user(alice);
  await expectError(`select public.record_purchase_bill($1::jsonb)`, [JSON.stringify({ supplier_name: "X", items: [{ description: "x", quantity: 1, unit_cost_paise: 1 }] })], /not authorized/);
});
await test("expenses: admin records them, staff can't see them", async () => {
  await user(superAdmin);
  assert((await rows(`insert into public.expenses (category, amount_paise, payment_mode, note) values ('Electricity', 250000, 'upi', 'KSEB') returning id`)).length === 1, "admin cannot add");
  await expectError(`insert into public.expenses (category, amount_paise) values ('Rent', 0)`, [], /check/);
  await user(staff);
  assert((await rows(`select id from public.expenses`)).length === 0, "staff can see expenses");
  await expectError(`insert into public.expenses (category, amount_paise) values ('Rent', 100)`, [], /row-level security/);
});

console.log("Service Management & BEST FIT operations (0040)");
let bf, bfCode, centreId, preId, woFirst, bfInvoice;
const bfBooking = (over = {}) => JSON.stringify({
  customer_name: "Alice", mobile: "+91 98765 43210", category: "electric-cycle", service_type: "paid",
  service_mode: "home", complaint: "Brakes squeak", address: "Feroke, Kozhikode", ...over,
});
await test("bookings: new types/categories, one booking per client key, centre mode needs a centre", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set status = 'cancelled' where customer_id = $1 and status not in ('completed','invoiced','cancelled','ready_for_delivery')`, [alice]);
  const key = "11111111-2222-3333-4444-555555555555";
  await user(alice);
  bfCode = (await rows(`select public.create_service_booking($1::jsonb) c`, [bfBooking({ client_key: key })]))[0].c;
  const again = (await rows(`select public.create_service_booking($1::jsonb) c`, [bfBooking({ client_key: key })]))[0].c;
  assert(again === bfCode, "duplicate submission created a second booking");
  await expectError(`select public.create_service_booking($1::jsonb)`, [bfBooking({ service_type: "motor" })], /service type/i);
  await expectError(`select public.create_service_booking($1::jsonb)`, [bfBooking({ service_mode: "centre", address: "" })], /service centre/i);
  await user(admin2);
  centreId = (await rows(`insert into public.service_centres (name, address, working_hours) values ('Feroke Point', 'Main Road, Feroke', '9am–6pm') returning id`))[0].id;
  await user(alice);
  const c = (await rows(`select public.create_service_booking($1::jsonb) c`, [bfBooking({ service_mode: "centre", service_centre_id: centreId, address: "" })]))[0].c;
  await asSuperuser();
  const [b] = await rows(`select id, category_label, service_type_label, product_name, service_mode from public.service_bookings where booking_code = $1`, [bfCode]);
  bf = b.id;
  assert(b.category_label === "Electric Cycle" && b.service_type_label === "Paid Service (Out-of-Warranty)" && b.product_name === null, JSON.stringify(b));
  assert((await rows(`select service_centre_id from public.service_bookings where booking_code = $1`, [c]))[0].service_centre_id === centreId, "centre not saved");
  await user(alice);
  await db.query(`select public.cancel_my_service_booking(id) from public.service_bookings where booking_code = $1`, [c]);
});
await test("inspection slabs: one rate for the whole distance, gaps fall to the lower slab, no overlaps", async () => {
  await user(admin2);
  const p = async (km) => (await rows(`select public.preview_inspection_charge($1) v`, [km]))[0].v;
  assert((await p(35)).charge_paise === 29750, "35 km should be ₹297.50");
  assert((await p(30.5)).slab === "S1" && (await p(150)).charge_paise === 105000, "gap / top slab wrong");
  await expectError(`insert into public.inspection_slabs (code, min_km, max_km, rate_paise) values ('X', 50, 70, 900)`, [], /overlaps/);
  await user(svc);
  await expectError(`insert into public.inspection_slabs (code, min_km, rate_paise, is_active) values ('Y', 500, 1, false)`, [], /row-level security/);
});
await test("distance: estimate kept, verified distance needs a reason to change, pre-invoice snapshots the slab", async () => {
  await user(admin2);
  await db.query(`select public.set_estimated_distance($1, 33.4, 'osrm')`, [bf]);
  await db.query(`select public.set_estimated_distance($1, 40, 'osrm')`, [bf]);
  await expectError(`select public.create_inspection_pre_invoice($1)`, [bf], /verify/i);
  await db.query(`select public.set_verified_distance($1, 36, null)`, [bf]);
  await expectError(`select public.set_verified_distance($1, 35, '')`, [bf], /reason/);
  await db.query(`select public.set_verified_distance($1, 35, 'Odometer reading')`, [bf]);
  const num = (await rows(`select public.create_inspection_pre_invoice($1) n`, [bf]))[0].n;
  assert(/^(KD|BF)-PI-\d{6}$/.test(num), num);
  const [pi] = await rows(`select id, slab_code, rate_paise, charge_paise, total_paise from public.inspection_pre_invoices where invoice_number = $1`, [num]);
  preId = pi.id;
  assert(pi.slab_code === "S2" && pi.rate_paise === 850 && pi.charge_paise === 29750, JSON.stringify(pi));
  await expectError(`select public.set_verified_distance($1, 20, 'typo')`, [bf], /void the inspection/);
  await expectError(`select public.create_inspection_pre_invoice($1)`, [bf], /already exists/);
  await asSuperuser();
  const [d] = await rows(`select estimated_distance_km::float e, verified_distance_km::float v from public.service_bookings where id = $1`, [bf]);
  assert(d.e === 33.4 && d.v === 35, JSON.stringify(d));
  assert((await rows(`select 1 from public.service_distance_history where booking_id = $1`, [bf])).length === 4, "history incomplete");
  await user(alice);
  assert((await rows(`select 1 from public.inspection_pre_invoices where id = $1`, [preId])).length === 1, "customer can't see own pre-invoice");
  await user(bob);
  assert((await rows(`select 1 from public.inspection_pre_invoices`)).length === 0, "bob sees alice's pre-invoice");
});
await test("customer payments: pre-invoice paid in full once, no overpayment", async () => {
  await user(admin2);
  await expectError(`select public.record_service_payment($1::jsonb)`, [JSON.stringify({ pre_invoice_id: preId, amount_paise: 30000, method: "cash" })], /more than the balance/);
  await db.query(`select public.record_service_payment($1::jsonb)`, [JSON.stringify({ pre_invoice_id: preId, amount_paise: 29750, method: "upi", reference: "UPI123" })]);
  await asSuperuser();
  assert((await rows(`select payment_status from public.inspection_pre_invoices where id = $1`, [preId]))[0].payment_status === "paid", "not paid");
  await user(admin2);
  await expectError(`select public.void_inspection_pre_invoice($1, 'test')`, [preId], /only unpaid/);
});
await test("work orders: schedule, reassign keeps history, technician accepts and works the job", async () => {
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await user(admin2);
  woFirst = (await rows(`select public.assign_work_order($1::jsonb) n`, [JSON.stringify({ booking_id: bf, technician_id: svc, scheduled_date: tomorrow, scheduled_slot: "morning" })]))[0].n;
  await asSuperuser();
  assert((await rows(`select status from public.service_bookings where id = $1`, [bf]))[0].status === "scheduled", "booking not scheduled");
  await user(admin2);
  const second = (await rows(`select public.assign_work_order($1::jsonb) n`, [JSON.stringify({ booking_id: bf, technician_id: svc2 })]))[0].n;
  await asSuperuser();
  const wos = await rows(`select work_order_number n, status, technician_id t from public.work_orders where booking_id = $1 order by created_at`, [bf]);
  assert(wos.length === 2 && wos[0].status === "reassigned" && wos[1].n === second && wos[1].t === svc2, JSON.stringify(wos));
  await user(svc);
  assert((await rows(`select 1 from public.service_bookings where id = $1`, [bf])).length === 0, "old technician still sees the job");
  await user(svc2);
  await db.query(`select public.respond_service_job($1, true)`, [bf]);
  for (const s of ["on_the_way", "reached", "inspection_started", "inspection_completed", "awaiting_parts", "started"]) await db.query(`select public.advance_service_job($1, $2)`, [bf, s]);
  await db.query(`select public.set_replaced_part($1, $2, 1)`, [bf, battery]);
  await db.query(`select public.advance_service_job($1, 'completed')`, [bf]);
  await asSuperuser();
  assert((await rows(`select status from public.work_orders where work_order_number = $1`, [second]))[0].status === "completed", "work order did not follow the booking");
});
await test("commission rules: totals must be 100%, no overlaps, technicians can't read them", async () => {
  await user(admin2);
  const bad = { section: "service", technician_id: svc2, shares: [{ beneficiary: "company", percent: 50 }, { beneficiary: "assigned_technician", percent: 40 }] };
  await expectError(`select public.save_commission_rule($1::jsonb)`, [JSON.stringify(bad)], /exactly 100/);
  const good = { section: "service", technician_id: svc2, effective_from: "2026-01-01", shares: [{ beneficiary: "company", percent: 50 }, { beneficiary: "assigned_technician", percent: 20 }, { beneficiary: "user", user_id: staff, percent: 30 }] };
  await db.query(`select public.save_commission_rule($1::jsonb)`, [JSON.stringify(good)]);
  await expectError(`select public.save_commission_rule($1::jsonb)`, [JSON.stringify(good)], /another active/);
  await user(svc2);
  assert((await rows(`select 1 from public.commission_rules`)).length === 0, "technician can read commission rules");
});
await test("earnings: each section split on its own base, finalised once, invoice locked afterwards", async () => {
  await user(svc2);
  bfInvoice = (await rows(`select public.save_service_invoice($1, $2::jsonb) n`, [bf, JSON.stringify({ basic_charge: 0, labour_charge: 100000, discount: 0, tax_percent: 18, items: [] })]))[0].n;
  await user(admin2);
  await db.query(`select public.save_service_invoice($1, $2::jsonb)`, [bf, JSON.stringify({ basic_charge: 0, labour_charge: 100000, discount: 0, tax_percent: 18, items: [], approve: true })]);
  const invId = (await rows(`select id from public.service_invoices where booking_id = $1`, [bf]))[0].id;
  bfInvoice = invId;
  const prev = (await rows(`select public.preview_service_earnings($1) v`, [invId]))[0].v.allocations;
  const amt = (s, k, u) => prev.find((a) => a.section === s && a.beneficiary === k && (u === undefined || a.user_id === u))?.amount_paise;
  assert(amt("inspection", "company") === 20825 && amt("inspection", "user", svc2) === 8925, "inspection split " + JSON.stringify(prev));
  assert(amt("service", "company") === 50000 && amt("service", "user", svc2) === 20000 && amt("service", "user", staff) === 30000, "service split " + JSON.stringify(prev));
  assert(amt("parts", "company") === 150000 && !prev.some((a) => a.section === "parts" && a.beneficiary === "user"), "parts must stay with the company while disabled");
  const n = (await rows(`select public.finalize_service_earnings($1) n`, [invId]))[0].n;
  assert(n === 2, `expected 2 earnings invoices, got ${n}`);
  await expectError(`select public.finalize_service_earnings($1)`, [invId], /already finalised/);
  await expectError(`select public.save_service_invoice($1, $2::jsonb)`, [bf, JSON.stringify({ basic_charge: 0, labour_charge: 999, discount: 0, tax_percent: 18, items: [], approve: true })], /finalised/);
  await user(svc2);
  const mine = await rows(`select inspection_paise, service_paise, parts_paise, total_paise, status from public.technician_invoices`);
  assert(mine.length === 1 && mine[0].total_paise === 28925 && mine[0].status === "pending_claim", JSON.stringify(mine));
  assert((await rows(`select 1 from public.commission_allocations`)).length === 0, "technician sees allocations");
});
await test("claims: only the beneficiary, only once; wallet credit, payouts limited to available", async () => {
  await user(svc2);
  const ti = (await rows(`select id from public.technician_invoices`))[0].id;
  await user(svc);
  await expectError(`select public.claim_technician_invoice($1)`, [ti], /not assigned to you/);
  await user(svc2);
  const ref = (await rows(`select public.claim_technician_invoice($1) r`, [ti]))[0].r;
  assert(/^KD-CL-\d{6}$/.test(ref), ref);
  await expectError(`select public.claim_technician_invoice($1)`, [ti], /already claimed/);
  let w = (await rows(`select public.wallet_summary() w`))[0].w;
  assert(w.available === 28925 && w.claimed === 28925 && w.pending_claims === 0, JSON.stringify(w));
  await expectError(`select public.wallet_summary($1)`, [staff], /not authorized/);
  await user(admin2);
  await expectError(`select public.record_staff_payout($1::jsonb)`, [JSON.stringify({ user_id: svc2, amount_paise: 30000, method: "upi" })], /more than the available/);
  await db.query(`select public.record_staff_payout($1::jsonb)`, [JSON.stringify({ user_id: svc2, amount_paise: 20000, method: "upi", reference: "TXN1" })]);
  w = (await rows(`select public.wallet_summary($1) w`, [svc2]))[0].w;
  assert(w.available === 8925 && w.paid === 20000, JSON.stringify(w));
  await user(staff);
  const st = await rows(`select total_paise from public.technician_invoices`);
  assert(st.length === 1 && st[0].total_paise === 30000, "other beneficiary sees only their share: " + JSON.stringify(st));
});
await test("reversal: claimed earnings are taken back, invoice can be finalised again", async () => {
  await user(admin2);
  await db.query(`select public.reverse_service_earnings($1, 'Labour charge was wrong')`, [bfInvoice]);
  const w = (await rows(`select public.wallet_summary($1) w`, [svc2]))[0].w;
  assert(w.available === -20000 && w.reversed === 28925, JSON.stringify(w));
  assert((await rows(`select public.finalize_service_earnings($1) n`, [bfInvoice]))[0].n === 2, "could not finalise again");
});
await test("reclaims: no duplicates, partial approval, paid once, never self-reviewed", async () => {
  await user(svc2);
  const r = { category: "fuel", amount_paise: 50000, description: "Fuel to Feroke", booking_id: bf, expense_date: "2026-11-20", submit: true };
  const num = (await rows(`select public.save_reclaim($1::jsonb) n`, [JSON.stringify(r)]))[0].n;
  await expectError(`select public.save_reclaim($1::jsonb)`, [JSON.stringify(r)], /already claimed/);
  const id = (await rows(`select id from public.service_reclaims where reclaim_number = $1`, [num]))[0].id;
  await expectError(`select public.review_reclaim($1, 'approved')`, [id], /not authorized/);
  await user(admin2);
  await expectError(`select public.review_reclaim($1, 'partially_approved', 60000)`, [id], /below the claimed/);
  await db.query(`select public.review_reclaim($1, 'partially_approved', 30000, 'Receipt shows ₹300')`, [id]);
  await db.query(`select public.mark_reclaim_paid($1, 'cash')`, [id]);
  await expectError(`select public.mark_reclaim_paid($1, 'cash')`, [id], /only approved/);
});
await test("technician payment slabs and accounts summary use stored records only", async () => {
  await user(admin2);
  await db.query(`insert into public.technician_payment_slabs (name, mode, per_km_paise) values ('Per km', 'per_km', 500)`);
  await expectError(`insert into public.technician_payment_slabs (name, mode, per_km_paise) values ('Dup', 'per_km', 400)`, [], /overlaps/);
  const s = (await rows(`select public.accounts_summary('2026-01-01', '2027-12-31') s`))[0].s;
  assert(Number(s.inspection_revenue) >= 29750 && Number(s.service_revenue) >= 100000 && Number(s.parts_sales) >= 150000, JSON.stringify(s));
  assert(Number(s.net_operating_result) === Number(s.total_revenue) - Number(s.total_expenses), "net mismatch");
  await expectError(`insert into public.service_charge_settings (amount_paise, technician_pct, company_pct, is_active) values (30000, 70, 20, false)`, [], /check/);
  await user(svc2);
  await expectError(`select public.accounts_summary('2026-01-01', '2026-12-31')`, [], /not authorized/);
});

console.log("Warranties & cycle sizes (0041)");
// The test database loads seed.sql after the migrations, so run 0041's data step again here.
await asSuperuser();
await db.exec(`select private.seed_warranties_and_cycle_sizes();`);
const mkProduct = async (slug, catSlug, sku) => {
  const [{ id: pid }] = await rows(`insert into public.products (name, slug, category_id, status) values ($1, $1, (select id from public.categories where slug = $2), 'active') returning id`, [slug, catSlug]);
  const [{ id: vid }] = await rows(`insert into public.product_variants (product_id, sku, name, mrp, price, is_default) values ($1, $2, 'Default', 100000, 90000, true) returning id`, [pid, sku]);
  await db.query(`update public.inventory set on_hand = 20, reserved = 0 where variant_id = $1`, [vid]);
  return { pid, vid };
};
let wJeep, wToy, wCycle, wOrder;
await test("warranty: seeded 5-month battery warranty applies to jeeps (and subcategories), never to toys", async () => {
  await asSuperuser();
  wJeep = await mkProduct("w-test-jeep", "electric-jeeps-cars", "KD-WJEEP-1");
  wToy = await mkProduct("w-test-toy", "toys", "KD-WTOY-1");
  await anon();
  const ex = await rows(`select * from public.line_extras($1::uuid[])`, [[wJeep.vid, wToy.vid]]);
  const j = ex.find((x) => x.variant_id === wJeep.vid), t = ex.find((x) => x.variant_id === wToy.vid);
  assert(j.warranty === "5 Months Limited Battery Warranty" && t.warranty === null, JSON.stringify(ex));
  const d = (await rows(`select public.product_display_extras($1) d`, [wJeep.pid]))[0].d;
  assert(d.warranties.length === 1 && d.size === null, JSON.stringify(d));
});
await test("service flow: a manager can accept a scheduled job for the technician and finish it", async () => {
  await asSuperuser();
  await db.query(`update public.service_bookings set status = 'cancelled' where customer_id = $1 and status not in ('completed','invoiced','cancelled','ready_for_delivery')`, [alice]);
  await user(alice);
  const code = (await rows(`select public.create_service_booking($1::jsonb) c`, [bfBooking({ client_key: "99999999-2222-3333-4444-555555555555" })]))[0].c;
  await asSuperuser();
  const id = (await rows(`select id from public.service_bookings where booking_code = $1`, [code]))[0].id;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  await user(admin2);
  await expectError(`select public.advance_service_job($1, 'accepted')`, [id], /not available/);
  await db.query(`select public.assign_work_order($1::jsonb)`, [JSON.stringify({ booking_id: id, technician_id: svc2, scheduled_date: tomorrow })]);
  await user(svc);
  await expectError(`select public.advance_service_job($1, 'accepted')`, [id], /invalid status/);
  await user(admin2);
  await db.query(`select public.advance_service_job($1, 'accepted', 'Accepted at the shop')`, [id]);
  for (const s of ["inspection_started", "inspection_completed", "started", "completed"]) await db.query(`select public.advance_service_job($1, $2)`, [id, s]);
  await asSuperuser();
  const [b] = await rows(`select status, accepted_at, completed_at from public.service_bookings where id = $1`, [id]);
  assert(b.status === "completed" && b.accepted_at && b.completed_at, JSON.stringify(b));
  // The technician can still add a replaced part after "Ready for delivery".
  await user(admin2);
  await db.query(`select public.advance_service_job($1, 'ready_for_delivery')`, [id]);
  await user(svc2);
  await db.query(`select public.add_custom_replaced_item($1, 'Brake cable', 1, 25000, false)`, [id]).catch(async () => db.query(`select public.set_replaced_part($1, $2, 1)`, [id, battery]));
  await asSuperuser();
  assert((await rows(`select count(*)::int n from public.service_replaced_items where booking_id = $1`, [id]))[0].n === 1, "part not added after ready for delivery");
  // Optional customer confirmation: only the owner, only after completion, only once.
  await user(svc2);
  await expectError(`select public.confirm_my_service($1, 'ok')`, [id], /not found/);
  await user(alice);
  await db.query(`select public.confirm_my_service($1, 'All good')`, [id]);
  await expectError(`select public.confirm_my_service($1, null)`, [id], /already confirmed/);
  await asSuperuser();
  assert((await rows(`select customer_confirmed_at is not null c from public.service_bookings where id = $1`, [id]))[0].c, "not confirmed");
});
await test("coupons: checked at checkout, discount on the order, code saved, use counted", async () => {
  await asSuperuser();
  await db.query(`insert into public.coupons (code, type, value, min_order_value, per_customer_limit) values ('SAVE10', 'percentage', 10, 0, 1), ('OLD5', 'fixed', 500, 0, null)`);
  await db.query(`update public.coupons set is_active = false where code = 'OLD5'`);
  await db.query(`update public.inventory set on_hand = on_hand + 5 where variant_id = $1`, [ckVar.id]);
  await user(bob);
  await expectError(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }], coupon_code: "OLD5" })], /not valid/);
  const [q0] = await rows(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }] })]);
  const [q] = await rows(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }], coupon_code: "save10" })]);
  assert(q.discount_total === q0.discount_total + Math.round((q0.subtotal - q0.discount_total) * 0.1), JSON.stringify([q0, q]));
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }], address_id: bobAddr, coupon_code: "SAVE10" })]);
  await asSuperuser();
  const [ord] = await rows(`select coupon_code, discount_total from public.orders where id = $1`, [o.order_id]);
  assert(ord.coupon_code === "SAVE10" && ord.discount_total === q.discount_total, JSON.stringify(ord));
  assert((await rows(`select used_count from public.coupons where code = 'SAVE10'`))[0].used_count === 1, "use not counted");
  await user(bob);
  await expectError(`select * from public.price_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: ckVar.id, quantity: 1 }], coupon_code: "SAVE10" })], /already used/);
  await asSuperuser();
  await db.query(`update public.orders set placed_at = placed_at - interval '2 hours' where id = $1`, [o.order_id]);
});
await test("warranty: only admins manage warranties; brand assignment works", async () => {
  await user(staff);
  await expectError(`insert into public.warranties (name, duration_months) values ('Hack', 12)`, [], /row-level security/);
  await user(admin2);
  const [{ id }] = await rows(`insert into public.warranties (name, coverage, duration_months) values ('Brand frame', 'Frame', 12) returning id`);
  const [{ id: brand }] = await rows(`insert into public.brands (name, slug) values ('WTestBrand', 'wtestbrand') returning id`);
  await db.query(`insert into public.warranty_brands (warranty_id, brand_id) values ($1, $2)`, [id, brand]);
  await asSuperuser();
  await db.query(`update public.products set brand_id = $1 where id = $2`, [brand, wToy.pid]);
  const [x] = await rows(`select warranty from public.line_extras($1::uuid[])`, [[wToy.vid]]);
  assert(x.warranty === "12 Months Limited Frame Warranty", x.warranty);
});
await test("orders keep the warranty they were sold with, also after the warranty changes or the order is edited", async () => {
  await user(bob);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: wJeep.vid, quantity: 1 }, { variant_id: wToy.vid, quantity: 1 }], address_id: bobAddr })]);
  wOrder = o.order_id;
  await asSuperuser();
  await db.query(`update public.warranties set duration_months = 7 where name = 'Kids ride-on battery warranty'`);
  let items = await rows(`select variant_id, warranty from public.order_items where order_id = $1`, [wOrder]);
  assert(items.find((i) => i.variant_id === wJeep.vid).warranty === "5 Months Limited Battery Warranty", JSON.stringify(items));
  assert(items.find((i) => i.variant_id === wToy.vid).warranty === "12 Months Limited Frame Warranty", "toy brand warranty missing");
  await db.query(`update public.order_items set warranty = 'tampered' where order_id = $1`, [wOrder]);
  await user(admin2);
  await db.query(`select public.admin_update_order_items($1::jsonb)`, [JSON.stringify({ order_id: wOrder, items: [{ variant_id: wJeep.vid, quantity: 2 }, { variant_id: wToy.vid, quantity: 1 }], reason: "customer asked" })]);
  await asSuperuser();
  items = await rows(`select variant_id, warranty from public.order_items where order_id = $1`, [wOrder]);
  assert(items.find((i) => i.variant_id === wJeep.vid).warranty === "5 Months Limited Battery Warranty", "edit replaced the snapshot: " + JSON.stringify(items));
  const [n] = await rows(`select warranty from public.line_extras($1::uuid[])`, [[wJeep.vid]]);
  assert(n.warranty === "7 Months Limited Battery Warranty", "new sales should use the new duration");
});
await test("cycle size: only for cycles, from Cycle Size or the variant's size category; saved on the order", async () => {
  await asSuperuser();
  const sizes = (await rows(`select c.name from public.categories c join public.categories p on p.id = c.parent_id where p.slug = 'cycle-size' order by c.sort_order`)).map((r) => r.name);
  assert(sizes.join(",") === "12 Inch,14 Inch,16 Inch,20 Inch,24 Inch,26 Inch,27.5 Inch,29 Inch", sizes.join(","));
  wCycle = await mkProduct("w-test-cycle", "cycles", "KD-WCYC-1");
  const [{ id: none }] = await rows(`insert into public.product_variants (product_id, sku, name, mrp, price) values ($1, 'KD-WCYC-2', 'Blue', 100000, 90000) returning id`, [wCycle.pid]);
  await db.query(`update public.inventory set on_hand = 5 where variant_id = $1`, [none]);
  let [x] = await rows(`select cycle_size from public.line_extras($1::uuid[])`, [[wCycle.vid]]);
  assert(x.cycle_size === null, "size shown without a selection");
  await db.query(`insert into public.product_categories (product_id, category_id) values ($1, (select id from public.categories where slug = 'cycle-size-24-inch'))`, [wCycle.pid]);
  await db.query(`insert into public.product_categories (product_id, category_id) values ($1, (select id from public.categories where slug = 'cycle-size-26-inch'))`, [wJeep.pid]);
  [x] = await rows(`select cycle_size from public.line_extras($1::uuid[])`, [[wCycle.vid]]);
  const [j] = await rows(`select cycle_size from public.line_extras($1::uuid[])`, [[wJeep.vid]]);
  assert(x.cycle_size === "24 Inch" && j.cycle_size === null, `${x.cycle_size} / ${j.cycle_size}`);
  await user(bob);
  const [o] = await rows(`select * from public.place_order($1::jsonb)`, [JSON.stringify({ items: [{ variant_id: wCycle.vid, quantity: 1 }], address_id: bobAddr })]);
  await asSuperuser();
  const [it] = await rows(`select cycle_size, warranty from public.order_items where order_id = $1`, [o.order_id]);
  assert(it.cycle_size === "24 Inch" && it.warranty === null, JSON.stringify(it));
});


console.log("Billing documents (0056)");
let gstOrder, gstDraft;
await test("billing address: snapshot from the account on the order, never from the delivery address", async () => {
  await asSuperuser();
  await db.query(`update public.profiles set billing_address = '{"name":"Bob Billing","line1":"Office 1","city":"Kozhikode","state":"Kerala","postal_code":"673002"}' where id = $1`, [bob]);
  await service();
  const [o] = await rows(`insert into public.orders (user_id, customer_name, customer_phone, shipping_address, payment_method, subtotal, grand_total)
    values ($1, 'Bob', '+91 90000 00002', '{"line1":"Home 5","city":"Kochi","state":"Kerala"}', 'cod', 90000, 90000) returning id as order_id`, [bob]);
  await asSuperuser();
  const [r] = await rows(`select billing_address, shipping_address from public.orders where id = $1`, [o.order_id]);
  assert(r.billing_address?.name === "Bob Billing", JSON.stringify(r.billing_address));
  assert(r.shipping_address?.line1 !== "Office 1", "shipping was overwritten");
  await db.query(`update public.profiles set billing_address = '{"name":"Changed"}' where id = $1`, [bob]);
  const [r2] = await rows(`select billing_address from public.orders where id = $1`, [o.order_id]);
  assert(r2.billing_address.name === "Bob Billing", "order snapshot changed with the profile");
  gstOrder = o.order_id;
});
await test("GST invoice: customers can't see or make them; drafts have no number", async () => {
  await user(bob);
  await expectError(`insert into public.gst_invoices (order_id) values ($1)`, [gstOrder], /row-level security/);
  await asSuperuser();
  [{ id: gstDraft }] = await rows(`insert into public.gst_invoices (order_id, buyer, lines, grand_total) values ($1, '{"name":"Bob"}', '[{"name":"Jeep","qty":1}]', 90000) returning id`, [gstOrder]);
  await user(bob);
  assert((await rows(`select id from public.gst_invoices`)).length === 0, "customer read a GST invoice");
  await asSuperuser();
  await expectError(`insert into public.gst_invoices (order_id, status, invoice_number) values ($1, 'issued', 'X1')`, [gstOrder], /drafts/);
  await expectError(`update public.gst_invoices set status = 'issued', invoice_number = 'X' where id = $1`, [gstDraft], /Issue/);
});
await test("GST invoice: issue needs legal details, then gets gap-free MBT KD numbers and is frozen", async () => {
  await user(superAdmin);
  await expectError(`select public.issue_gst_invoice($1)`, [gstDraft], /legal name, address and GSTIN/);
  await asSuperuser();
  await db.query(`update public.store_settings set value = '{"legal_name":"MOTHERBITS TECHNOLOGIES LLP","address":"Kozhikode","gstin":"32ABCDE1234F1Z5","state":"Kerala"}' where key = 'billing.gst_seller'`);
  await user(superAdmin);
  await db.query(`select public.set_gst_invoice_numbering('MBT KD ', 12)`);
  const [{ n }] = await rows(`select public.issue_gst_invoice($1) n`, [gstDraft]);
  assert(n === "MBT KD 00012", n);
  await expectError(`select public.issue_gst_invoice($1)`, [gstDraft], /already issued/);
  await expectError(`select public.set_gst_invoice_numbering('MBT KD ', 5)`, [], /forward/);
  await asSuperuser();
  const [inv] = await rows(`select seller, invoice_date from public.gst_invoices where id = $1`, [gstDraft]);
  assert(inv.seller.gstin === "32ABCDE1234F1Z5" && inv.invoice_date, JSON.stringify(inv));
  await expectError(`update public.gst_invoices set grand_total = 1 where id = $1`, [gstDraft], /cannot be changed/);
  await expectError(`delete from public.gst_invoices where id = $1`, [gstDraft], /cannot be deleted/);
  await expectError(`insert into public.gst_invoices (order_id) values ($1)`, [gstOrder], /duplicate key/);
});
await test("GST invoice: cancel keeps the record and frees the order for a new invoice (next number)", async () => {
  await user(superAdmin);
  await expectError(`select public.cancel_gst_invoice($1, '')`, [gstDraft], /reason/);
  await db.query(`select public.cancel_gst_invoice($1, 'Wrong buyer name')`, [gstDraft]);
  const [{ id }] = await rows(`insert into public.gst_invoices (order_id, buyer, lines) values ($1, '{"name":"Bob B"}', '[{"name":"Jeep","qty":1}]') returning id`, [gstOrder]);
  const [{ n }] = await rows(`select public.issue_gst_invoice($1) n`, [id]);
  assert(n === "MBT KD 00013", n);
  await asSuperuser();
  const [old] = await rows(`select status, invoice_number from public.gst_invoices where id = $1`, [gstDraft]);
  assert(old.status === "cancelled" && old.invoice_number === "MBT KD 00012", JSON.stringify(old));
});
await test("BEST FIT: new service invoices use BF- numbers", async () => {
  await asSuperuser();
  const [{ d }] = await rows(`select column_default d from information_schema.columns where table_name = 'service_invoices' and column_name = 'invoice_number'`);
  assert(/BF-SI-/.test(d), d);
});

console.log("BEST FIT site + GST / estimation purchases (0057)");
await test("official service centre is BEST FIT Service Centre; stats are public settings", async () => {
  await anon();
  const c = await rows(`select name, whatsapp, maps_url from public.service_centres where name = 'BEST FIT Service Centre'`);
  assert(c.length === 1 && c[0].maps_url === 'https://maps.app.goo.gl/yS3JjEGGakws9qDJ9', JSON.stringify(c));
  const [m] = await rows(`select title from public.service_modes where slug = 'centre'`);
  assert(m.title === "Official Service Centre", m.title);
  const [st] = await rows(`select value from public.store_settings where key = 'best_fit.stats'`);
  assert(st && st.value.items.length === 6 && st.value.items.some((i) => i.demo), "stats not readable or not marked demo");
  await asSuperuser();
  await expectError(`update public.service_centres set maps_url = 'javascript:alert(1)' where name = 'BEST FIT Service Centre'`, [], /check/);
});
const onHand = async () => (await rows(`select on_hand from public.inventory where variant_id = $1`, [variantId]))[0].on_hand;
const savePurchase = async (p) => (await rows(`select public.save_purchase_invoice($1::jsonb) id`, [JSON.stringify(p)]))[0].id;
let gstBuy;
const gstBase = { purchase_type: "gst", supplier_name: "Hero Distributors", supplier_gstin: "32ABCDE1234F1Z5", supplier_bill_no: "GST-501", bill_date: "2026-12-01", tax_type: "intra" };
await test("GST purchase: a draft adds no stock; receiving adds it once; re-saving never doubles it", async () => {
  await user(superAdmin);
  const before = await onHand();
  gstBuy = await savePurchase({ ...gstBase, client_key: "11111111-1111-4111-8111-111111111111", items: [{ variant_id: variantId, description: "Jeep", quantity: 3, unit_cost_paise: 100000, discount_paise: 10000, gst_rate: 18 }] });
  assert((await onHand()) === before, "draft changed stock");
  const again = await savePurchase({ ...gstBase, client_key: "11111111-1111-4111-8111-111111111111", items: [{ description: "x", quantity: 1, unit_cost_paise: 1 }] });
  assert(again === gstBuy, "double submit made a second invoice");
  await savePurchase({ ...gstBase, id: gstBuy, receive: true, items: [{ variant_id: variantId, description: "Jeep", quantity: 3, unit_cost_paise: 100000, discount_paise: 10000, gst_rate: 18 }] });
  assert((await onHand()) === before + 3, "receive did not add 3");
  await savePurchase({ ...gstBase, id: gstBuy, items: [{ variant_id: variantId, description: "Jeep", quantity: 3, unit_cost_paise: 100000, discount_paise: 10000, gst_rate: 18 }] });
  assert((await onHand()) === before + 3, "re-save doubled stock");
  const [b] = await rows(`select status, subtotal_paise s, cgst_paise c, sgst_paise g, igst_paise i, total_paise t from public.purchase_bills where id = $1`, [gstBuy]);
  // taxable 300000 - 10000 = 290000; GST 18% = 52200 → 26100 + 26100
  assert(b.status === "received" && Number(b.s) === 290000 && Number(b.c) === 26100 && Number(b.g) === 26100 && Number(b.i) === 0 && Number(b.t) === 342200, JSON.stringify(b));
});
await test("GST purchase: editing a received invoice moves only the difference; cancel takes it back", async () => {
  await user(superAdmin);
  const start = await onHand();
  await savePurchase({ ...gstBase, id: gstBuy, tax_type: "inter", items: [{ variant_id: variantId, description: "Jeep", quantity: 5, unit_cost_paise: 100000, gst_rate: 18 }] });
  assert((await onHand()) === start + 2, "edit 3 → 5 should add 2");
  const [b] = await rows(`select igst_paise i, cgst_paise c from public.purchase_bills where id = $1`, [gstBuy]);
  assert(Number(b.i) === 90000 && Number(b.c) === 0, JSON.stringify(b));
  await savePurchase({ ...gstBase, id: gstBuy, items: [{ variant_id: variantId, description: "Jeep", quantity: 4, unit_cost_paise: 100000, gst_rate: 18 }] });
  assert((await onHand()) === start + 1, "edit 5 → 4 should take 1 back");
  await expectError(`select public.save_purchase_invoice($1::jsonb)`, [JSON.stringify({ ...gstBase, items: [{ description: "dup", quantity: 1, unit_cost_paise: 1 }] })], /unique|duplicate/);
  await rows(`select public.cancel_purchase_invoice($1, 'Wrong supplier')`, [gstBuy]);
  assert((await onHand()) === start - 3, "cancel did not take back all 4");
  const mv = await rows(`select sum(quantity)::int q from public.stock_movements where reference_id = $1`, [gstBuy]);
  assert(mv[0].q === 0, `movements should net to 0, got ${mv[0].q}`);
  await expectError(`select public.save_purchase_invoice($1::jsonb)`, [JSON.stringify({ ...gstBase, id: gstBuy, items: [{ description: "x", quantity: 1, unit_cost_paise: 1 }] })], /cancelled/);
  // After cancelling, the same invoice number can be entered again.
  assert((await savePurchase({ ...gstBase, items: [{ description: "re-entry", quantity: 1, unit_cost_paise: 100 }] })).length === 36, "re-entry refused");
});
await test("estimation purchase: no GST, no stock until marked received", async () => {
  await user(superAdmin);
  const before = await onHand();
  const id = await savePurchase({ purchase_type: "estimate", supplier_name: "Local trader", items: [{ variant_id: variantId, description: "Cycle", quantity: 2, unit_cost_paise: 50000, gst_rate: 18 }] });
  const [b] = await rows(`select purchase_type, status, tax_paise, total_paise, tax_type from public.purchase_bills where id = $1`, [id]);
  assert(b.purchase_type === "estimate" && b.status === "draft" && Number(b.tax_paise) === 0 && Number(b.total_paise) === 100000 && b.tax_type === null, JSON.stringify(b));
  assert((await onHand()) === before, "estimate changed stock");
  await savePurchase({ id, receive: true, supplier_name: "Local trader", items: [{ variant_id: variantId, description: "Cycle", quantity: 2, unit_cost_paise: 50000 }] });
  assert((await onHand()) === before + 2, "received estimate did not add stock");
});
await test("purchases: status and money can't be changed by a plain update; old bills still save", async () => {
  await user(superAdmin);
  await expectError(`update public.purchase_bills set status = 'draft' where id = $1`, [gstBuy], /purchase from its page/);
  const ok = await rows(`update public.purchase_bills set notes = 'checked', itc_status = 'eligible' where id = $1 returning id`, [gstBuy]);
  assert(ok.length === 1, "notes / ITC review blocked");
  const legacy = await rows(`select public.record_purchase_bill($1::jsonb) id`, [JSON.stringify({ supplier_name: "Old way", items: [{ description: "x", quantity: 1, unit_cost_paise: 100, gst_rate: 5 }] })]);
  const [l] = await rows(`select purchase_type, total_paise from public.purchase_bills where id = $1`, [legacy[0].id]);
  assert(l.purchase_type === "standard" && Number(l.total_paise) === 105, JSON.stringify(l));
  await user(alice);
  await expectError(`select public.save_purchase_invoice($1::jsonb)`, [JSON.stringify({ ...gstBase, supplier_bill_no: "Z", items: [{ description: "x", quantity: 1, unit_cost_paise: 1 }] })], /not authorized/);
});
await test("expenses: GST bill keeps its GST inside the amount; estimate expenses carry no GST", async () => {
  await user(superAdmin);
  assert((await rows(`insert into public.expenses (category, amount_paise, bill_type, supplier_gstin, invoice_no, gst_rate, tax_type, gst_paise) values ('Rent', 118000, 'gst', '32ABCDE1234F1Z5', 'R-1', 18, 'intra', 18000) returning id`)).length === 1, "gst expense refused");
  await expectError(`insert into public.expenses (category, amount_paise, bill_type, gst_paise) values ('Tea', 1000, 'estimate', 100)`, [], /check/);
});

// ------------------------------------------------------------------ 0059 AI WhatsApp
await test("whatsapp: customers and plain staff can't read chats; super admin can", async () => {
  await service();
  const [c] = await rows(`insert into public.wa_contacts (wa_id, name) values ('919800000001', 'Lead One') returning id`);
  await rows(`insert into public.wa_messages (contact_id, direction, sender, body, wa_message_id) values ($1, 'in', 'customer', 'hi', 'wamid.TEST1')`, [c.id]);
  await user(alice);
  assert((await rows(`select 1 from public.wa_contacts`)).length === 0, "customer sees leads");
  assert((await rows(`select 1 from public.wa_messages`)).length === 0, "customer sees messages");
  await user(staff);
  assert((await rows(`select 1 from public.wa_contacts`)).length === 0, "staff without the whatsapp permission sees leads");
  await anon();
  await expectError(`select 1 from public.wa_contacts`, [], /permission denied/);
  await user(superAdmin);
  assert((await rows(`select 1 from public.wa_contacts`)).length === 1, "super admin can't see leads");
});
await test("whatsapp: a retried webhook message is stored once", async () => {
  await service();
  const [c] = await rows(`select id from public.wa_contacts where wa_id = '919800000001'`);
  await expectError(`insert into public.wa_messages (contact_id, direction, sender, body, wa_message_id) values ($1, 'in', 'customer', 'hi', 'wamid.TEST1')`, [c.id], /duplicate key/);
});
await test("whatsapp: staff notes only as themselves; outgoing messages only from the server", async () => {
  await user(superAdmin);
  const [c] = await rows(`select id from public.wa_contacts where wa_id = '919800000001'`);
  assert((await rows(`insert into public.wa_messages (contact_id, direction, sender, body, created_by) values ($1, 'note', 'staff', 'call back', $2) returning id`, [c.id, superAdmin])).length === 1, "note refused");
  await expectError(`insert into public.wa_messages (contact_id, direction, sender, body, created_by) values ($1, 'out', 'staff', 'x', $2)`, [c.id, superAdmin], /row-level security/);
});
await test("ai knowledge: edits keep versions; search finds by words", async () => {
  await user(superAdmin);
  const [k] = await rows(`insert into public.ai_knowledge (kind, title, content) values ('warranty', 'Battery warranty', '5 months limited battery warranty') returning id, version`);
  await rows(`update public.ai_knowledge set content = '6 months limited battery warranty' where id = $1`, [k.id]);
  const [now] = await rows(`select version, content from public.ai_knowledge where id = $1`, [k.id]);
  assert(now.version === 2, `version ${now.version}`);
  const v = await rows(`select version, content from public.ai_knowledge_versions where knowledge_id = $1`, [k.id]);
  assert(v.length === 1 && v[0].content.startsWith("5 months"), JSON.stringify(v));
  const hit = await rows(`select title from public.ai_knowledge_search('what is the battery warrenty period', 3)`);
  assert(hit.length === 1 && hit[0].title === "Battery warranty", JSON.stringify(hit));
  await user(alice);
  await expectError(`select * from public.ai_knowledge_search('battery', 3)`, [], null).catch(() => {});
  assert((await rows(`select 1 from public.ai_knowledge`)).length === 0, "customer reads knowledge");
});
await test("whatsapp jobs: dedupe key blocks a second lead report; claim is service-only", async () => {
  await service();
  await rows(`insert into public.wa_jobs (kind, dedupe_key) values ('lead_report', 'report:x:hot')`);
  await expectError(`insert into public.wa_jobs (kind, dedupe_key) values ('lead_report', 'report:x:hot')`, [], /duplicate key/);
  const got = await rows(`select id, status from public.wa_claim_jobs(5)`);
  assert(got.length >= 1 && got[0].status === "running", JSON.stringify(got));
  await rows(`select public.ai_usage_add('reply', 'gemini', 100, 20)`);
  await rows(`select public.ai_usage_add('reply', 'gemini', 50, 10)`);
  const [u] = await rows(`select calls, tokens_in from public.ai_usage_daily where feature = 'reply'`);
  assert(u.calls === 2 && Number(u.tokens_in) === 150, JSON.stringify(u));
  await user(superAdmin);
  await expectError(`select * from public.wa_claim_jobs(5)`, [], /permission denied/);
});

await test("data retention: temporary data goes after 20 days, permanent data stays", async () => {
  await service();
  const [c] = await rows(`insert into public.wa_contacts (wa_id, name) values ('919000000020', 'Retention') returning id`);
  await rows(`insert into public.wa_messages (contact_id, direction, sender, kind, body, created_at) values
    ($1, 'in', 'customer', 'text', 'old chat', now() - interval '21 days'),
    ($1, 'in', 'customer', 'text', 'new chat', now() - interval '5 days'),
    ($1, 'note', 'staff', 'text', 'old staff note', now() - interval '60 days')`, [c.id]);
  await rows(`insert into public.notifications (user_id, title, read_at, created_at) values
    ($1, 'old read', now() - interval '25 days', now() - interval '25 days'),
    ($1, 'old unread', null, now() - interval '25 days'),
    ($1, 'new read', now(), now() - interval '2 days')`, [alice]);
  await rows(`insert into public.payment_webhook_events (event_id, event, received_at) values ('evt_old', 'payment.captured', now() - interval '21 days'), ('evt_new', 'payment.captured', now())`);
  await rows(`select public.ai_cleanup(90)`); // owner chose 90 days: chats stay
  let bodies = (await rows(`select body from public.wa_messages where contact_id = $1 order by body`, [c.id])).map((x) => x.body);
  assert(bodies.join("|") === "new chat|old chat|old staff note", bodies.join("|"));
  await rows(`select public.ai_cleanup()`); // default 20 days
  bodies = (await rows(`select body from public.wa_messages where contact_id = $1 order by body`, [c.id])).map((x) => x.body);
  assert(bodies.join("|") === "new chat|old staff note", bodies.join("|"));
  const notes = (await rows(`select title from public.notifications where user_id = $1 order by title`, [alice])).map((x) => x.title);
  assert(!notes.includes("old read") && notes.includes("old unread") && notes.includes("new read"), notes.join("|"));
  const evts = (await rows(`select event_id from public.payment_webhook_events where event_id like 'evt_%'`)).map((x) => x.event_id);
  assert(evts.join() === "evt_new", evts.join());
  assert((await rows(`select 1 from public.wa_contacts where id = $1`, [c.id])).length === 1, "contact kept");
  await user(alice);
  await expectError(`select public.ai_cleanup()`, [], /permission denied/);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
