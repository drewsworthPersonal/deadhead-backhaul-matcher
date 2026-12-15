// City coordinates and road-mile estimates. No map API needed for the demo;
// swap milesBetween() for a routing API (PC*MILER, Google, HERE) in production.
export const CITIES = {
  "Dallas, TX": [32.78, -96.8], "Houston, TX": [29.76, -95.37], "San Antonio, TX": [29.42, -98.49], "Austin, TX": [30.27, -97.74],
  "El Paso, TX": [31.76, -106.49], "Laredo, TX": [27.51, -99.51], "Waco, TX": [31.55, -97.15], "Amarillo, TX": [35.22, -101.83],
  "Lubbock, TX": [33.58, -101.86], "Texarkana, TX": [33.43, -94.05], "Corpus Christi, TX": [27.8, -97.4],
  "Oklahoma City, OK": [35.47, -97.52], "Tulsa, OK": [36.15, -95.99], "Little Rock, AR": [34.75, -92.29], "Fort Smith, AR": [35.39, -94.4],
  "Memphis, TN": [35.15, -90.05], "Nashville, TN": [36.16, -86.78], "Chattanooga, TN": [35.05, -85.31], "Atlanta, GA": [33.75, -84.39],
  "Birmingham, AL": [33.52, -86.8], "Mobile, AL": [30.69, -88.04], "Jackson, MS": [32.3, -90.18], "New Orleans, LA": [29.95, -90.07],
  "Baton Rouge, LA": [30.45, -91.19], "Shreveport, LA": [32.53, -93.75], "Monroe, LA": [32.51, -92.12], "Kansas City, MO": [39.1, -94.58],
  "Springfield, MO": [37.21, -93.29], "Joplin, MO": [37.08, -94.51], "St. Louis, MO": [38.63, -90.2], "Wichita, KS": [37.69, -97.34],
  "Denver, CO": [39.74, -104.99], "Albuquerque, NM": [35.08, -106.65], "Phoenix, AZ": [33.45, -112.07], "Chicago, IL": [41.88, -87.63],
  "Indianapolis, IN": [39.77, -86.16], "Louisville, KY": [38.25, -85.76], "Charlotte, NC": [35.23, -80.84], "Jacksonville, FL": [30.33, -81.66],
  "Orlando, FL": [28.54, -81.38],
};

const ROAD_FACTOR = 1.18; // straight-line to road miles
export const AVG_MPH = 50;

export function coords(city) {
  const c = CITIES[city];
  if (!c) throw new Error(`Unknown city: ${city}`);
  return c;
}

export function milesBetween(a, b) {
  if (a === b) return 0;
  const [lat1, lon1] = coords(a), [lat2, lon2] = coords(b);
  const rad = Math.PI / 180, R = 3958.8;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * ROAD_FACTOR);
}

export const driveHours = (miles) => miles / AVG_MPH;
