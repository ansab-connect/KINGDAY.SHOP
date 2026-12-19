import { describe, expect, it } from "vitest";
import { buildAdhocOrder, readPickups, readRates, readSrTrack, srDate, srTrackingUrl } from "./shiprocket-payload";
import type { DelhiveryOrderInput } from "./delhivery-payload";

const input: DelhiveryOrderInput = {
  orderNumber: "KD001030",
  placedAt: "2026-12-17T11:27:00Z",
  customer: { name: "Vishal Gupta", phone: "9523500718", line1: "Naudiha bazar", line2: "", landmark: "Gungun mobile", city: "Palamau", state: "Jharkhand", pin: "822113" },
  cod: false,
  grandTotal: 184300,
  codCollect: 0,
  lines: [{ name: "Kids JCB Ride-On", quantity: 1, hsn: null, pkg: { lengthCm: 60, widthCm: 30, heightCm: 35, weightKg: 5, type: null } }],
  box: { lengthCm: 60, widthCm: 30, heightCm: 35, weightKg: 5 },
  seller: { name: "KING DAY", address: "Kozhikode", gstin: "", phone: "9745939660" },
  pickupLocation: "warehouse",
  returnAddress: null,
  shippingMode: "Surface",
} as DelhiveryOrderInput;

describe("shiprocket payload", () => {
  it("builds a prepaid adhoc order that adds up", () => {
    const b = buildAdhocOrder(input, "warehouse", "a@b.in");
    expect(b).toMatchObject({ order_id: "KD001030", pickup_location: "warehouse", billing_customer_name: "Vishal", billing_last_name: "Gupta", billing_pincode: "822113", payment_method: "Prepaid", sub_total: 1843, weight: 5, length: 60 });
    expect(b.order_items[0]).toMatchObject({ units: 1, selling_price: 1843 });
    expect(srDate("2026-12-17T11:27:00Z")).toBe("2026-12-17 16:57");
  });
  it("reads rates cheapest first, pickups and tracking", () => {
    const r = readRates({ data: { recommended_courier_company_id: 2, available_courier_companies: [{ courier_company_id: 1, courier_name: "A", rate: 300 }, { courier_company_id: 2, courier_name: "B", rate: 250, cod_charges: 0, etd: "Dec 24" }] } });
    expect(r.recommended).toBe(2);
    expect(r.rates.map((x) => x.courierId)).toEqual([2, 1]);
    expect(readPickups({ data: { shipping_address: [{ pickup_location: "warehouse", pin_code: 673002, city: "Kozhikode", address: "Puthiyapalam" }] } })[0]).toEqual({ name: "warehouse", pin: "673002", city: "Kozhikode", address: "Puthiyapalam" });
    const t = readSrTrack({ tracking_data: { shipment_track: [{ current_status: "In Transit" }], shipment_track_activities: [{ date: "2026-12-20 10:00", activity: "Picked up", location: "Kozhikode" }] } });
    expect(t?.status).toBe("In Transit");
    expect(t?.scans[0].location).toBe("Kozhikode");
    expect(srTrackingUrl("123")).toBe("https://shiprocket.co/tracking/123");
  });
});
