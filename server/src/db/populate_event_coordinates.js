import { query } from './pool.js';

// Standard official geographic centroids and ISO codes for countries and cities
export const KNOWN_GEOGRAPHY = {
  'united states': { code: 'US', name: 'United States', lat: 37.0902, lng: -95.7129 },
  'us': { code: 'US', name: 'United States', lat: 37.0902, lng: -95.7129 },
  'usa': { code: 'US', name: 'United States', lat: 37.0902, lng: -95.7129 },
  'white house': { code: 'US', name: 'Washington D.C., USA', lat: 38.8977, lng: -77.0365 },
  'texas': { code: 'US', name: 'Texas, USA', lat: 31.9686, lng: -99.9018 },
  'florida': { code: 'US', name: 'Florida, USA', lat: 27.6648, lng: -81.5158 },
  'california': { code: 'US', name: 'California, USA', lat: 36.7783, lng: -119.4179 },
  'new york': { code: 'US', name: 'New York, USA', lat: 40.7128, lng: -74.0060 },
  'new hampshire': { code: 'US', name: 'New Hampshire, USA', lat: 43.1939, lng: -71.5724 },
  'uk': { code: 'GB', name: 'United Kingdom', lat: 55.3781, lng: -3.4360 },
  'britain': { code: 'GB', name: 'United Kingdom', lat: 55.3781, lng: -3.4360 },
  'british': { code: 'GB', name: 'United Kingdom', lat: 55.3781, lng: -3.4360 },
  'great britain': { code: 'GB', name: 'Great Britain', lat: 55.3781, lng: -3.4360 },
  'london': { code: 'GB', name: 'London, UK', lat: 51.5074, lng: -0.1278 },
  'london heathrow': { code: 'GB', name: 'London Heathrow, UK', lat: 51.4700, lng: -0.4543 },
  'england': { code: 'GB', name: 'England, UK', lat: 52.3555, lng: -1.1743 },
  'scotland': { code: 'GB', name: 'Scotland, UK', lat: 56.4907, lng: -4.2026 },
  'india': { code: 'IN', name: 'India', lat: 20.5937, lng: 78.9629 },
  'indian': { code: 'IN', name: 'India', lat: 20.5937, lng: 78.9629 },
  'delhi': { code: 'IN', name: 'New Delhi, India', lat: 28.6139, lng: 77.2090 },
  'mumbai': { code: 'IN', name: 'Mumbai, India', lat: 19.0760, lng: 72.8777 },
  'russia': { code: 'RU', name: 'Russia', lat: 61.5240, lng: 105.3188 },
  'russian': { code: 'RU', name: 'Russia', lat: 61.5240, lng: 105.3188 },
  'moscow': { code: 'RU', name: 'Moscow, Russia', lat: 55.7558, lng: 37.6173 },
  'ukraine': { code: 'UA', name: 'Ukraine', lat: 48.3794, lng: 31.1656 },
  'kyiv': { code: 'UA', name: 'Kyiv, Ukraine', lat: 50.4501, lng: 30.5234 },
  'china': { code: 'CN', name: 'China', lat: 35.8617, lng: 104.1954 },
  'chinese': { code: 'CN', name: 'China', lat: 35.8617, lng: 104.1954 },
  'beijing': { code: 'CN', name: 'Beijing, China', lat: 39.9042, lng: 116.4074 },
  'japan': { code: 'JP', name: 'Japan', lat: 36.2048, lng: 138.2529 },
  'tokyo': { code: 'JP', name: 'Tokyo, Japan', lat: 35.6762, lng: 139.6503 },
  'australia': { code: 'AU', name: 'Australia', lat: -25.2744, lng: 133.7751 },
  'sydney': { code: 'AU', name: 'Sydney, Australia', lat: -33.8688, lng: 151.2093 },
  'new south wales': { code: 'AU', name: 'New South Wales, Australia', lat: -31.8402, lng: 145.6128 },
  'germany': { code: 'DE', name: 'Germany', lat: 51.1657, lng: 10.4515 },
  'german': { code: 'DE', name: 'Germany', lat: 51.1657, lng: 10.4515 },
  'berlin': { code: 'DE', name: 'Berlin, Germany', lat: 52.5200, lng: 13.4050 },
  'france': { code: 'FR', name: 'France', lat: 46.2276, lng: 2.2137 },
  'french': { code: 'FR', name: 'France', lat: 46.2276, lng: 2.2137 },
  'paris': { code: 'FR', name: 'Paris, France', lat: 48.8566, lng: 2.3522 },
  'italy': { code: 'IT', name: 'Italy', lat: 41.8719, lng: 12.5674 },
  'italian': { code: 'IT', name: 'Italy', lat: 41.8719, lng: 12.5674 },
  'rome': { code: 'IT', name: 'Rome, Italy', lat: 41.9028, lng: 12.4964 },
  'spain': { code: 'ES', name: 'Spain', lat: 40.4637, lng: -3.7492 },
  'canada': { code: 'CA', name: 'Canada', lat: 56.1304, lng: -106.3468 },
  'israel': { code: 'IL', name: 'Israel', lat: 31.0461, lng: 34.8516 },
  'uae': { code: 'AE', name: 'United Arab Emirates', lat: 23.4241, lng: 53.8478 },
  'gaza': { code: 'PS', name: 'Gaza', lat: 31.3547, lng: 34.3088 },
  'iran': { code: 'IR', name: 'Iran', lat: 32.4279, lng: 53.6880 },
  'nigeria': { code: 'NG', name: 'Nigeria', lat: 9.0820, lng: 8.6753 },
  'nigerian': { code: 'NG', name: 'Nigeria', lat: 9.0820, lng: 8.6753 },
  'philippines': { code: 'PH', name: 'Philippines', lat: 12.8797, lng: 121.7740 },
  'portugal': { code: 'PT', name: 'Portugal', lat: 39.3999, lng: -8.2245 },
  'peru': { code: 'PE', name: 'Peru', lat: -9.1899, lng: -75.0152 },
  'congo': { code: 'CD', name: 'DR Congo', lat: -4.0383, lng: 21.7587 },
  'kenya': { code: 'KE', name: 'Kenya', lat: -0.0236, lng: 37.9062 },
  'south africa': { code: 'ZA', name: 'South Africa', lat: -30.5595, lng: 22.9375 },
  'venezuela': { code: 'VE', name: 'Venezuela', lat: 6.4238, lng: -66.5897 },
  'brazil': { code: 'BR', name: 'Brazil', lat: -14.2350, lng: -51.9253 },
  'mexico': { code: 'MX', name: 'Mexico', lat: 23.6345, lng: -102.5528 },
  'gambia': { code: 'GM', name: 'The Gambia', lat: 13.4432, lng: -15.3101 },
  'pakistan': { code: 'PK', name: 'Pakistan', lat: 30.3753, lng: 69.3451 },
  'nepal': { code: 'NP', name: 'Nepal', lat: 28.3949, lng: 84.1240 },
  'taiwan': { code: 'TW', name: 'Taiwan', lat: 23.6978, lng: 120.9605 },
  'korea': { code: 'KR', name: 'South Korea', lat: 35.9078, lng: 127.7669 },
  'poland': { code: 'PL', name: 'Poland', lat: 51.9194, lng: 19.1451 },
  'netherlands': { code: 'NL', name: 'Netherlands', lat: 52.1326, lng: 5.2913 },
  'switzerland': { code: 'CH', name: 'Switzerland', lat: 46.8182, lng: 8.2275 },
  'turkey': { code: 'TR', name: 'Turkey', lat: 38.9637, lng: 35.2433 }
};

export async function populateEventCoordinates() {
  console.log('[GeoSync] Starting geographic coordinate alignment for events...');
  
  // 1. First, check events linked to entities of type country, city, location
  const entityEvents = await query(`
    SELECT DISTINCT ev.id, ev.title, ev.summary, e.name as entity_name, e.type as entity_type
    FROM events ev
    JOIN entity_events ee ON ev.id = ee.event_id
    JOIN entities e ON ee.entity_id = e.id
    WHERE e.type IN ('country', 'city', 'location')
  `);

  let updatedCount = 0;
  const processed = new Set();

  for (const row of entityEvents.rows) {
    if (processed.has(row.id)) continue;
    const nameLower = row.entity_name.toLowerCase().trim();
    const geo = KNOWN_GEOGRAPHY[nameLower];
    if (geo) {
      await query(`
        UPDATE events
        SET location_name = $1, country_code = $2, lat = $3, lng = $4
        WHERE id = $5
      `, [geo.name, geo.code, geo.lat, geo.lng, row.id]);
      processed.add(row.id);
      updatedCount++;
    }
  }

  // 2. For remaining events, search title and summary for verified country mentions
  const remainingEvents = await query(`
    SELECT id, title, summary
    FROM events
    WHERE lat IS NULL
  `);

  for (const ev of remainingEvents.rows) {
    const text = `${ev.title} ${ev.summary || ''}`.toLowerCase();
    for (const [kw, geo] of Object.entries(KNOWN_GEOGRAPHY)) {
      const regex = new RegExp(`\\b${kw}\\b`, 'i');
      if (regex.test(text)) {
        await query(`
          UPDATE events
          SET location_name = $1, country_code = $2, lat = $3, lng = $4
          WHERE id = $5
        `, [geo.name, geo.code, geo.lat, geo.lng, ev.id]);
        updatedCount++;
        break;
      }
    }
  }

  const finalCheck = await query(`
    SELECT count(*) as total, count(lat) as with_coords FROM events
  `);
  console.log(`[GeoSync] Completed. ${updatedCount} events aligned with real geographic coordinates.`);
  console.log(`[GeoSync] Final Database Stats:`, finalCheck.rows[0]);
}

if (process.argv[1]?.endsWith('populate_event_coordinates.js')) {
  populateEventCoordinates()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
