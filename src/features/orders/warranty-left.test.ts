import { describe, expect, it } from "vitest";
import { deliveredAt, parseWarrantyMonths, warrantyDetails, warrantyLeft, warrantyTerms } from "./warranty-left";

const battery = { label: "5 Months Limited Battery Warranty", coverage: "Battery", months: 5 };
// 1 Jan 2027, 1:30 am India time (still 31 Dec in UTC).
const delivered = new Date("2026-12-31T20:00:00Z");

const at = (iso: string) => warrantyDetails(battery, delivered, new Date(iso));

describe("warranty days left", () => {
  it("counts India-time calendar days from the delivery day to the end date", () => {
    expect(warrantyLeft(delivered, 5, new Date("2027-02-09T06:00:00Z"))).toEqual({ daysLeft: 112, ended: false, startsOn: "1 Jan 2027", endsOn: "1 Jun 2027" });
    expect(at("2027-02-09T06:00:00Z")).toEqual({
      heading: "Warranty: Yes – 5 Months Limited Battery Warranty", startsOn: "1 Jan 2027", endsOn: "1 Jun 2027", status: "112 days left",
    });
  });
  it("says 1 day on the last day and ended on the end day", () => {
    expect(at("2027-05-31T10:00:00Z").status).toBe("1 day left");
    expect(at("2027-06-01T10:00:00Z").status).toBe("Ended on 1 Jun 2027");
    expect(at("2028-01-01T10:00:00Z").status).toBe("Ended on 1 Jun 2027");
  });
  it("clamps month ends (31 Jan + 1 month → 28 Feb)", () => {
    expect(warrantyLeft(new Date("2027-01-31T06:00:00Z"), 1, new Date("2027-02-01T06:00:00Z"))).toEqual({ daysLeft: 27, ended: false, startsOn: "31 Jan 2027", endsOn: "28 Feb 2027" });
  });
  it("shows the name and start date only when the length is unknown", () => {
    expect(warrantyDetails({ label: "Brand warranty", coverage: null, months: null }, delivered, delivered)).toEqual({
      heading: "Warranty: Yes – Brand warranty", startsOn: "1 Jan 2027", endsOn: null, status: null,
    });
  });
});

describe("warranty terms", () => {
  it("parses months and years", () => {
    expect(parseWarrantyMonths("5 Months Limited Battery Warranty")).toBe(5);
    expect(parseWarrantyMonths("1 Year Motor Warranty")).toBe(12);
    expect(parseWarrantyMonths("2 years")).toBe(24);
    expect(parseWarrantyMonths("Lifetime")).toBeNull();
  });
  it("prefers the order-time snapshot, else the label", () => {
    expect(warrantyTerms("x", [{ label: "5 Months Limited Battery Warranty", coverage: "Battery", months: 5 }])).toEqual([battery]);
    expect(warrantyTerms("5 Months Limited Battery Warranty · 1 Year Limited Frame Warranty", null)).toEqual([
      battery,
      { label: "1 Year Limited Frame Warranty", coverage: "Frame", months: 12 },
    ]);
    expect(warrantyTerms(null, null)).toEqual([]);
  });
});

describe("delivered date", () => {
  it("uses the last delivered status, else the shipment", () => {
    const h = [
      { to_status: "shipped", created_at: "2027-01-01T00:00:00Z" },
      { to_status: "delivered", created_at: "2027-01-03T00:00:00Z" },
    ];
    expect(deliveredAt(h)?.toISOString()).toBe("2027-01-03T00:00:00.000Z");
    expect(deliveredAt([], [{ delivered_at: "2027-01-04T00:00:00Z" }])?.toISOString()).toBe("2027-01-04T00:00:00.000Z");
    expect(deliveredAt([], [{ delivered_at: null }])).toBeNull();
  });
});
