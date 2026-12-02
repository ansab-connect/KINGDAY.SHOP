/** GST inside an amount that already includes GST (expense bills), rounded to the paisa. */
export const gstInside = (amountPaise: number, rate: number) => (rate > 0 ? amountPaise - Math.round((amountPaise * 100) / (100 + rate)) : 0);
