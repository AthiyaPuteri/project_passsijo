/**
 * ILLUSTRATIVE figures for the order ticket tests (tests only; nothing in the application imports this file). They follow the FigCraft frame "Detail saham" and are shown by the ticket AS GIVEN.
 */
export const TICKET_FIGURES = Object.freeze({
  price: '5.500',
  lots: '5',
  priceRule: 'Kelipatan 25. Rentang harga hari ini 5.075 sampai 5.625.',
  lotExample: '5 lot = 500 lembar.',
  estimate: '2750000.00',
  feeNote: 'Dihitung setelah order dikirim',
  buyingPower: '4992500.00',
  sellable: '10 lot (1.000 lembar)',
  footnote: Object.freeze({
    BUY: 'Dana ditahan sampai order terisi, dibatalkan, atau kedaluwarsa di akhir hari.',
    SELL: 'Saham yang dijual ditahan sampai order terisi, dibatalkan, atau kedaluwarsa.',
  }),
});
