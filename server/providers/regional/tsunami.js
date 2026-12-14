import { XMLParser, XMLValidator } from 'fast-xml-parser';

const CENTERS = ['PAAQ', 'PHEB'];
const BASE = 'https://www.tsunami.gov';

const parser = new XMLParser({
  ignoreAttributes: true,
  removeNSPrefix: true,
  parseTagValue: false,
  processEntities: false,
});

const array = value =>
  value == null ? [] : Array.isArray(value) ? value : [value];

export function normalizeTsunamiCAP(xml, center, now = Date.now()) {
  if (typeof xml !== 'string' || xml.length > 2_000_000 ||
      /<!DOCTYPE|<!ENTITY/i.test(xml)) {
    throw new Error('Invalid CAP document');
  }

  if (XMLValidator.validate(xml) !== true)
    throw new Error('Malformed CAP document');

  const alert = parser.parse(xml)?.alert;

  if (!alert?.identifier)
    throw new Error('Missing CAP identifier');

  if (alert.status !== 'Actual' || alert.scope !== 'Public')
    return [];

  return array(alert.info).map((info, index) => {
    const params = Object.fromEntries(
      array(info.parameter).map(p => [p.valueName, p.value])
    );

    const coords = String(params.EventLatLon || '')
      .match(/^(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);

    const lat = coords ? Number(coords[1]) : null;
    const lon = coords ? Number(coords[2]) : null;

    const sent = Date.parse(alert.sent);
    const expires = Date.parse(info.expires);
    const event = String(info.event || '');

    const category =
      /warning/i.test(event) ? 'Warning' :
      /advisory/i.test(event) ? 'Advisory' :
      /watch/i.test(event) ? 'Watch' :
      /information/i.test(event) ? 'Information' :
      'Unknown';

    const cancelled =
      /cancel/i.test(alert.msgType || '') ||
      /cancel/i.test(event);

    const active = !cancelled &&
      Number.isFinite(sent) &&
      sent <= now &&
      Number.isFinite(expires) &&
      expires > now &&
      ['Alert', 'Update'].includes(alert.msgType) &&
      category !== 'Unknown';

    const magnitude = Number(params.EventPreliminaryMagnitude);

    return {
      id: `${center}:${alert.identifier}:${index}`,
      center,
      category,
      active,
      cancelled,
      sent: Number.isFinite(sent) ? sent : null,
      expires: Number.isFinite(expires) ? expires : null,
      lat,
      lon,
      magnitude: Number.isFinite(magnitude) ? magnitude : null,
      location: params.EventLocationName || 'Unknown location',
      depth: params.EventDepth || null,
      headline: info.headline || '',
      description: info.description || '',
      instruction: info.instruction || '',
      areas: array(info.area).map(a => a.areaDesc).filter(Boolean),
      source: 'NOAA',
      link: BASE,
    };
  });
}

export async function fetchTsunamiCenter(center) {
  if (!CENTERS.includes(center))
    throw new Error('Unknown tsunami center');

  const response = await fetch(
    `${BASE}/events/xml/${center}CAP.xml`,
    {
      signal: AbortSignal.timeout(10000),
      redirect: 'error',
    }
  );

  if (!response.ok)
    throw new Error(`NOAA HTTP ${response.status}`);

  return normalizeTsunamiCAP(await response.text(), center);
}

export async function fetchTsunamiSnapshot() {
  const results = await Promise.allSettled(
    CENTERS.map(fetchTsunamiCenter)
  );

  return {
    source: 'NOAA',
    fetchedAt: Date.now(),
    centers: CENTERS.map((center, i) => ({
      center,
      available: results[i].status === 'fulfilled',
    })),
    rows: results.flatMap(result =>
      result.status === 'fulfilled' ? result.value : []
    ),
  };
}
