const BASE = 'https://servicodados.ibge.gov.br/api/v3';

const STATES = new Set([
  11,12,13,14,15,16,17,
  21,22,23,24,25,26,27,28,29,
  31,32,33,35,41,42,43,
  50,51,52,53
]);

async function fetchJson(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(60000),
    redirect: 'error'
  });
  if (!response.ok) {
    throw new Error(`IBGE HTTP ${response.status}`);
  }
  return response.json();
}

export async function fetchIbgeMunicipalities(uf) {
  uf = Number(uf);

  if (!STATES.has(uf)) {
    throw new Error('Invalid state code');
  }

  const geometryUrl =
    `${BASE}/malhas/estados/${uf}?` +
    'formato=application/vnd.geo+json&' +
    'qualidade=minima&intrarregiao=municipio';

  const populationUrl =
    `${BASE}/agregados/4714/periodos/2022/variaveis/93?` +
    `localidades=${encodeURIComponent(`N6[N3[${uf}]]`)}`;

  const [geometry, population] = await Promise.all([
    fetchJson(geometryUrl),
    fetchJson(populationUrl)
  ]);

  if (geometry.type !== 'FeatureCollection' ||
      !Array.isArray(geometry.features)) {
    throw new Error('Invalid IBGE geometry');
  }

  const series = population[0]?.resultados?.[0]?.series;

  if (!Array.isArray(series)) {
    throw new Error('Invalid IBGE population data');
  }

  const records = new Map(
    series.map(row => [String(row.localidade.id), row])
  );

  for (const feature of geometry.features) {
    const code = String(feature.properties.codarea);
    const record = records.get(code);
    const raw = record?.serie?.['2022'];
    const value = raw == null || raw === ''
      ? NaN : Number(raw);

    feature.properties = {
      ...feature.properties,
      name: record?.localidade?.nome ?? code,
      population: Number.isFinite(value) ? value : null,
      populationClass:
        !Number.isFinite(value) ? 'unknown' :
        value <= 10000 ? '1' :
        value <= 50000 ? '2' :
        value <= 100000 ? '3' :
        value <= 500000 ? '4' :
        value <= 1000000 ? '5' : '6',
      year: 2022,
      state: uf,
      source: 'IBGE'
    };
  }

  return geometry;
}

export async function fetchIbgeBrazil() {
  const states = [...STATES];
  const features = [];

  for (let i = 0; i < states.length; i += 3) {
    const batch = states.slice(i, i + 3);

    const results = await Promise.all(
      batch.map(uf => fetchIbgeMunicipalities(uf))
    );

    for (const result of results) {
      features.push(...result.features);
    }
  }

  return {
    type: 'FeatureCollection',
    features
  };
}
