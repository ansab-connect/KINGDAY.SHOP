/**
 * BEST FIT payment QR shown on pre-invoices (customer pays the balance by scanning).
 * Put the shop's QR image in /public and set its path here, e.g. "/best-fit-pay-qr.png". null = not shown.
 */
export const BEST_FIT_PAY_QR: string | null = "/best-fit-pay-qr.jpg";

/** UPI ID behind the QR: the "Pay now" button opens the customer's UPI app with the amount filled in. */
export const BEST_FIT_UPI_ID = "muhammed-ansab@ptyes";

export function upiPayLink(amountPaise: number, note: string) {
  const q = new URLSearchParams({ pa: BEST_FIT_UPI_ID, pn: "KING DAY", am: (amountPaise / 100).toFixed(2), cu: "INR", tn: note.slice(0, 50) });
  return `upi://pay?${q.toString()}`;
}
