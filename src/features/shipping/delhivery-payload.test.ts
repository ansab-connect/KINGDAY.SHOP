import { describe, expect, it } from "vitest";
import { buildCreatePayload, clean, combineBox, istDateTime, phone10, pinFromText, readCreateResponse, readPincodeResponse, readTrackResponse, type DelhiveryOrderInput } from "./delhivery-payload";

const pkg = (l: number, w: number, h: number, kg: number) => ({ lengthCm: l, widthCm: w, heightCm: h, weightKg: kg, type: "Box" });

const input: DelhiveryOrderInput = {
  orderNumber: "KD-1001",
  placedAt: "2026-12-15T18:45:00.000Z",
  customer: { name: "Anu & Co", phone: "+91 98765 43210", line1: "House #12", line2: "MG Road", landmark: "", city: "Kochi", state: "Kerala", pin: "682001" },
  cod: true,
  grandTotal: 79900,
  codCollect: 79900,
  lines: [{ name: "Silicone Rabbit", quantity: 1, hsn: "9503", gst: true, pkg: pkg(20, 15, 10, 0.4) }],
  box: { lengthCm: 20, widthCm: 15, heightCm: 10, weightKg: 0.4 },
  seller: { name: "KING DAY", address: "Puthiyapalam, Kozhikode 673002", gstin: "32ABCDE1234F1Z5", phone: "9495902904" },
  pickupLocation: "KING DAY",
  returnAddress: { name: "KING DAY", address: "Puthiyapalam, Kozhikode 673002", city: "Kozhikode", state: "Kerala", pin: "673002", phone: "+91 94959 02904" },
  shippingMode: "Surface",
};

describe("delhivery payload", () => {
  it("builds a COD shipment with grams, cm and rupees", () => {
    const p = buildCreatePayload(input);
    const s = p.shipments[0];
    expect(p.pickup_location).toEqual({ name: "KING DAY" });
    expect(s.payment_mode).toBe("COD");
    expect(s.cod_amount).toBe(799);
    expect(s.total_amount).toBe(799);
    expect(s.weight).toBe(400);
    expect([s.shipment_length, s.shipment_width, s.shipment_height]).toEqual([20, 15, 10]);
    expect(s.phone).toBe("9876543210");
    expect(s.name).toBe("Anu and Co");
    expect(s.add).not.toMatch(/[&#%;\\]/);
    expect(s.return_pin).toBe("673002");
    expect(buildCreatePayload({ ...input, returnAddress: null }).shipments[0]).not.toHaveProperty("return_pin");
    expect(s.order_date).toBe("2026-12-16 00:15:00");
  });

  it("non-GST products send no HSN or GSTIN", () => {
    const s = buildCreatePayload({ ...input, lines: [{ ...input.lines[0], gst: false }] }).shipments[0];
    expect(s).not.toHaveProperty("hsn_code");
    expect(s).not.toHaveProperty("seller_gst_tin");
    expect(buildCreatePayload(input).shipments[0]).toMatchObject({ hsn_code: "9503", seller_gst_tin: "32ABCDE1234F1Z5" });
  });

  it("prepaid sends no COD amount", () => {
    const s = buildCreatePayload({ ...input, cod: false }).shipments[0];
    expect(s.payment_mode).toBe("Prepaid");
    expect(s.cod_amount).toBe(0);
  });

  it("combines boxes: max length/width, stacked height, added weight", () => {
    const b = combineBox([
      { name: "A", quantity: 2, hsn: null, pkg: pkg(20, 15, 10, 0.4) },
      { name: "B", quantity: 1, hsn: null, pkg: pkg(30, 10, 5, 1) },
    ]);
    expect(b).toEqual({ lengthCm: 30, widthCm: 15, heightCm: 25, weightKg: 1.8, missing: [] });
    const m = combineBox([{ name: "C", quantity: 1, hsn: null, pkg: { lengthCm: null, widthCm: null, heightCm: null, weightKg: null, type: null } }]);
    expect(m.missing).toEqual(["C"]);
    expect(m.weightKg).toBeNull();
  });

  it("helpers", () => {
    expect(clean("a & b # c")).toBe("a and b c");
    expect(phone10("919495902904")).toBe("9495902904");
    expect(pinFromText("Puthiyapalam, Kozhikode 673002")).toBe("673002");
    expect(istDateTime("2026-01-01T00:00:00Z")).toBe("2026-01-01 05:30:00");
  });

  it("reads create responses", () => {
    expect(readCreateResponse({ success: true, packages: [{ status: "Success", waybill: "1234567890123" }] })).toEqual({ ok: true, waybill: "1234567890123" });
    expect(readCreateResponse({ success: false, packages: [{ status: "Fail", remarks: ["Duplicate order id"] }] })).toEqual({ ok: false, error: "Duplicate order id" });
    expect(readCreateResponse({ success: false, rmk: "pincode is must" })).toEqual({ ok: false, error: "pincode is must" });
  });

  it("reads pincode responses", () => {
    expect(readPincodeResponse({ delivery_codes: [] }).serviceable).toBe(false);
    const r = readPincodeResponse({ delivery_codes: [{ postal_code: { pin: 682001, pre_paid: "Y", cash: "Y", cod: "N", pickup: "Y", is_oda: "N", district: "Ernakulam" } }] });
    expect(r).toEqual({ serviceable: true, prepaid: true, cod: false, pickup: true, oda: false, district: "Ernakulam" });
  });

  it("reads tracking responses", () => {
    const t = readTrackResponse({
      ShipmentData: [{ Shipment: { Status: { Status: "In Transit", StatusLocation: "Kochi_Hub", StatusDateTime: "2026-12-17T10:00:00" }, Scans: [
        { ScanDetail: { Scan: "Manifested", ScanDateTime: "2026-12-16T10:00:00", ScannedLocation: "Kozhikode", Instructions: "Manifest uploaded" } },
        { ScanDetail: { Scan: "In Transit", ScanDateTime: "2026-12-17T10:00:00", ScannedLocation: "Kochi_Hub", Instructions: "Shipment received" } },
      ] } }],
    });
    expect(t?.status).toBe("In Transit");
    expect(t?.scans[0].note).toBe("Shipment received");
    expect(readTrackResponse({ Error: "x" })).toBeNull();
  });
});

import { chargeableGrams, chargeText, readChargeResponse } from "./delhivery-payload";
describe("delhivery charges", () => {
  it("uses the higher of dead and volumetric weight", () => {
    expect(chargeableGrams({ lengthCm: 15, widthCm: 12, heightCm: 8, weightKg: 0.2 })).toBe(288);
    expect(chargeableGrams({ lengthCm: 10, widthCm: 10, heightCm: 10, weightKg: 0.5 })).toBe(500);
  });
  it("reads the rate answer", () => {
    const r = readChargeResponse([{ total_amount: 92.04, gross_amount: 78, charge_COD: 40, zone: "B", charged_weight: 500 }], 288);
    expect(r).toEqual({ total: 92.04, gross: 78, cod: 40, zone: "B", chargedWeightG: 500, sentWeightG: 288 });
    expect(chargeText(r!)).toBe("≈ ₹92.04 incl. GST (COD charge ₹40) · weight 500 g · zone B");
    expect(readChargeResponse({ error: "x" }, 1)).toBeNull();
  });
});
