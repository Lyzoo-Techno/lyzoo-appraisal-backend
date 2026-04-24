/**
 * Scoring helpers
 * Both departments score out of 100:
 *   Technical:        8 performance criteria + 3 testimonial criteria
 *   Customer Support: 8 performance criteria + 3 testimonial criteria
 */

const RATING_BANDS = [
  { min: 90, max: 100, label: 'Outstanding',           stars: 5, action: 'Promotion / Bonus / Award' },
  { min: 75, max: 89,  label: 'Exceeds Expectations',  stars: 4, action: 'Increment / Recognition' },
  { min: 60, max: 74,  label: 'Meets Expectations',    stars: 3, action: 'Standard Increment' },
  { min: 40, max: 59,  label: 'Needs Improvement',     stars: 2, action: 'Performance Improvement Plan' },
  { min: 0,  max: 39,  label: 'Unsatisfactory',        stars: 1, action: 'Warning / Probation' },
];

function ratingFromPoints(points) {
  const b = RATING_BANDS.find(x => points >= x.min && points <= x.max);
  return b || RATING_BANDS[RATING_BANDS.length - 1];
}

// Map days-late to the 15-point delivery scale (tasks)
function onTimePointsFromDays(daysDiff) {
  if (daysDiff <= -1) return 15;      // before deadline
  if (daysDiff === 0) return 12;      // on time
  if (daysDiff <= 2)  return 8;
  if (daysDiff <= 5)  return 4;
  return 1;
}

// Sum a scores JSON object (numeric values only)
function sumScores(obj) {
  if (!obj || typeof obj !== 'object') return 0;
  return Object.values(obj).reduce((a, v) => a + (Number(v) || 0), 0);
}

module.exports = { RATING_BANDS, ratingFromPoints, onTimePointsFromDays, sumScores };
