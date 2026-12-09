// Seasonal decorations (snow, Santa hat, greeting). They switch on and off by date,
// so nothing has to be removed after the holidays.
// NEXT_PUBLIC_SEASON=christmas forces them on, NEXT_PUBLIC_SEASON=off forces them off.

/** 1 December – 6 January (UTC date, so server and browser agree). */
export function isChristmasSeason(date = new Date()) {
  const forced = process.env.NEXT_PUBLIC_SEASON;
  if (forced === 'off') return false;
  if (forced === 'christmas') return true;
  const month = date.getUTCMonth(); // 0 = January
  const day = date.getUTCDate();
  return month === 11 || (month === 0 && day <= 6);
}
