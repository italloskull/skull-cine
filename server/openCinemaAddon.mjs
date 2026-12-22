import express from 'express';

const OPEN_MOVIES = [
  {
    id: 'oc_bbb',
    type: 'movie',
    name: 'Big Buck Bunny',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c5/Big_buck_bunny_poster_big.jpg/600px-Big_buck_bunny_poster_big.jpg',
    background: 'https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217',
    releaseInfo: '2008',
    year: 2008,
    imdbRating: '6.5',
    runtime: '10 min',
    genres: ['Animação', 'Comédia', 'Aventura'],
    description:
      'Um coelho gigante e pacífico tem sua rotina tranquila na floresta interrompida por três roedores travessos. Quando eles passam dos limites, ele planeja uma divertida vingança criativa.',
    director: ['Sacha Goedegebure'],
    cast: ['Blender Foundation', 'Jan Morgenstern'],
    country: 'Holanda',
    trailers: [{ source: 'YE7VzlLtp-4', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\n1080p MP4',
        title: 'Big Buck Bunny • HD 1080p (Licença Aberta CC-BY)\nServidor Direto • Reprodução instantânea',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      },
      {
        name: 'Open Cinema\nHLS Adaptativo',
        title: 'Big Buck Bunny • Stream HLS (.m3u8) Multi-qualidade\nIdeal para conexões variáveis',
        url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      },
    ],
  },
  {
    id: 'oc_sintel',
    type: 'movie',
    name: 'Sintel',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Sintel_poster.jpg/600px-Sintel_poster.jpg',
    background: 'https://durian.blender.org/wp-content/uploads/2010/06/05.8b_comp_000272.jpg',
    releaseInfo: '2010',
    year: 2010,
    imdbRating: '7.5',
    runtime: '15 min',
    genres: ['Animação', 'Fantasia', 'Ação', 'Drama'],
    description:
      'Uma jovem solitária chamada Sintel faz amizade com um filhote de dragão ferido. Quando a criatura é sequestrada por um dragão adulto, ela inicia uma perigosa jornada para resgatá-lo.',
    director: ['Colin Levy'],
    cast: ['Halina Reijn', 'Thom Hoffman'],
    country: 'Holanda',
    trailers: [{ source: 'eRsGyueVLvQ', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'Sintel • HD (Blender Open Movie CC-BY)\nÁudio Original EN • Legendas PT-BR/EN',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
      },
      {
        name: 'Open Cinema\nHLS Backup',
        title: 'Sintel • Stream Adaptativo HLS (.m3u8)\nBitrate variável',
        url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
      },
    ],
  },
  {
    id: 'oc_tears',
    type: 'movie',
    name: 'Tears of Steel',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/70/Tears_of_Steel_poster.jpg/600px-Tears_of_Steel_poster.jpg',
    background: 'https://mango.blender.org/wp-content/uploads/2012/09/01_thom_celia_bridge.jpg',
    releaseInfo: '2012',
    year: 2012,
    imdbRating: '6.8',
    runtime: '12 min',
    genres: ['Ficção Científica', 'Ação', 'Drama'],
    description:
      'Em uma Amsterdã futurista ameaçada por robôs gigantes, um grupo de guerreiros e cientistas tenta recriar uma memória crucial para impedir a destruição da humanidade.',
    director: ['Ian Hubert'],
    cast: ['Derek de Lint', 'Sergio Hasselbaink', 'Denise Rebergen'],
    country: 'Holanda',
    trailers: [{ source: 'R6MlUcmOul8', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'Tears of Steel • HD (Blender Mango Project)\nLive-action + VFX • CC-BY',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
      },
    ],
  },
  {
    id: 'oc_elephants',
    type: 'movie',
    name: 'Elephants Dream',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/0/0c/Elephants_Dream_poster.jpg/600px-Elephants_Dream_poster.jpg',
    background: 'https://orange.blender.org/wp-content/themes/orange/images/media/gallery/s1_proog.jpg',
    releaseInfo: '2006',
    year: 2006,
    imdbRating: '5.8',
    runtime: '11 min',
    genres: ['Animação', 'Ficção Científica', 'Drama'],
    description:
      'O primeiro curta de animação de código aberto do mundo. Proog e Emo exploram uma misteriosa e gigantesca máquina surreal que desafia a percepção da realidade.',
    director: ['Bassam Kurdali'],
    cast: ['Tygo Gernandt', 'Cas Jansen'],
    country: 'Holanda',
    trailers: [{ source: 'TLkA0RELQ1g', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'Elephants Dream • HD (Blender Orange Project)\nÁudio Original EN • CC-BY',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
      },
    ],
  },
  {
    id: 'oc_cosmos',
    type: 'movie',
    name: 'Cosmos Laundromat',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/45/Cosmos_Laundromat_-_First_Cycle_poster.jpg/600px-Cosmos_Laundromat_-_First_Cycle_poster.jpg',
    background: 'https://gooseberry.blender.org/wp-content/uploads/2015/08/cosmos_laundromat_still_01.jpg',
    releaseInfo: '2015',
    year: 2015,
    imdbRating: '7.4',
    runtime: '12 min',
    genres: ['Animação', 'Ficção Científica', 'Comédia', 'Drama'],
    description:
      'Em uma ilha desolada, uma ovelha desiludida chamada Franck recebe a proposta de um vendedor misterioso: viver uma vida inteira diferente em um novo mundo por meio de uma máquina de lavar.',
    director: ['Mathieu Auvray'],
    cast: ['Pierre Bokma', 'Reinout Scholten van Aschat'],
    country: 'Holanda',
    trailers: [{ source: 'Y-rmzh0PI3c', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\n1080p MP4',
        title: 'Cosmos Laundromat: First Cycle • HD\nStream direto aberto CC-BY',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4',
      },
    ],
  },
  {
    id: 'oc_blaze',
    type: 'movie',
    name: 'For Bigger Blazes',
    poster: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&w=600&q=80',
    background: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&w=1400&q=80',
    releaseInfo: '2019',
    year: 2019,
    imdbRating: '7.1',
    runtime: '02 min',
    genres: ['Ação', 'Aventura'],
    description:
      'Curta de demonstração cinematográfica em alta definição para testar contraste, fluidez de reprodução e resposta instantânea do player.',
    director: ['Open Demo Studio'],
    cast: ['Elenco Aberto'],
    country: 'EUA',
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'For Bigger Blazes • MP4 Direto\nTeste rápido de vídeo',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
      },
    ],
  },
  {
    id: 'oc_escape',
    type: 'movie',
    name: 'For Bigger Escapes',
    poster: 'https://images.unsplash.com/photo-1469474968028-56623f02e42e?auto=format&fit=crop&w=600&q=80',
    background: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=1400&q=80',
    releaseInfo: '2020',
    year: 2020,
    imdbRating: '7.3',
    runtime: '02 min',
    genres: ['Aventura', 'Drama'],
    description:
      'Uma viagem visual por paisagens naturais impressionantes, perfeita para validar qualidade HD, tela cheia e atalhos de reprodução.',
    director: ['Open Demo Studio'],
    cast: ['Elenco Aberto'],
    country: 'EUA',
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'For Bigger Escapes • MP4 Direto\nAlta definição',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
      },
    ],
  },
  {
    id: 'oc_joyrides',
    type: 'movie',
    name: 'For Bigger Joyrides',
    poster: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=600&q=80',
    background: 'https://images.unsplash.com/photo-1492144534655-ae79c964c9d7?auto=format&fit=crop&w=1400&q=80',
    releaseInfo: '2021',
    year: 2021,
    imdbRating: '6.9',
    runtime: '02 min',
    genres: ['Ação', 'Comédia'],
    description:
      'Ação acelerada em estrada aberta em alta taxa de quadros. Ótimo para testar avanço rápido, velocidade 1.5x/2x e modo Picture-in-Picture.',
    director: ['Open Demo Studio'],
    cast: ['Elenco Aberto'],
    country: 'EUA',
    streams: [
      {
        name: 'Open Cinema\nHD MP4',
        title: 'For Bigger Joyrides • MP4 Direto\nStream instantâneo',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
      },
    ],
  },
  {
    id: 'oc_spring',
    type: 'movie',
    name: 'Spring',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3e/Spring_-_Blender_Open_Movie.jpg/600px-Spring_-_Blender_Open_Movie.jpg',
    background: 'https://images.unsplash.com/photo-1448375240586-882707db888b?auto=format&fit=crop&w=1400&q=80',
    releaseInfo: '2019',
    year: 2019,
    imdbRating: '7.8',
    runtime: '08 min',
    genres: ['Animação', 'Fantasia', 'Aventura'],
    description:
      'Uma jovem pastora e seu cão enfrentam espíritos antigos para manter o ciclo das estações em equilíbrio em uma floresta mística.',
    director: ['Andy Goralczyk'],
    cast: ['Blender Animation Studio'],
    country: 'Holanda',
    trailers: [{ source: 'WhWc3b3KhnY', type: 'Trailer' }],
    streams: [
      {
        name: 'Open Cinema\nHLS 1080p',
        title: 'Spring • Stream Adaptativo HLS (.m3u8)\nBlender Animation Studio',
        url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
      },
      {
        name: 'Open Cinema\nHD MP4',
        title: 'Spring • Fallback MP4 Direto',
        url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      },
    ],
  },
];

const OPEN_SERIES = [
  {
    id: 'oc_blender_shorts',
    type: 'series',
    name: 'Blender Open Shorts',
    poster: 'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Sintel_poster.jpg/600px-Sintel_poster.jpg',
    background: 'https://mango.blender.org/wp-content/uploads/2012/09/01_thom_celia_bridge.jpg',
    releaseInfo: '2006-2026',
    year: 2026,
    imdbRating: '8.1',
    runtime: '12 min',
    genres: ['Animação', 'Ficção Científica', 'Ação', 'Fantasia'],
    description:
      'Coletânea em formato de série reunindo os clássicos curtas abertos produzidos pela comunidade Blender. Inclui suporte completo a temporadas, episódios assistidos, Continuar Assistindo e próximo episódio automático.',
    director: ['Blender Foundation'],
    cast: ['Comunidade Open Source'],
    country: 'Holanda',
    videos: [
      {
        id: 'oc_blender_shorts:1:1',
        title: 'Big Buck Bunny',
        season: 1,
        episode: 1,
        released: '2026-12-03T18:00:00.000Z',
        overview: 'Episódio inaugural com o icônico coelho gigante enfrentando três esquilos bagunceiros.',
        thumbnail: 'https://peach.blender.org/wp-content/uploads/title_anouncement.jpg?x11217',
        streams: [
          {
            name: 'Open Cinema\n1080p MP4',
            title: 'T1:E1 • Big Buck Bunny (HD MP4 Direto)',
            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
          },
          {
            name: 'Open Cinema\nHLS',
            title: 'T1:E1 • Big Buck Bunny (HLS Adaptativo)',
            url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
          },
        ],
      },
      {
        id: 'oc_blender_shorts:1:2',
        title: 'Sintel',
        season: 1,
        episode: 2,
        released: '2026-12-10T18:00:00.000Z',
        overview: 'Uma jornada épica de fantasia em busca de um dragão perdido nas montanhas congeladas.',
        thumbnail: 'https://durian.blender.org/wp-content/uploads/2010/06/05.8b_comp_000272.jpg',
        streams: [
          {
            name: 'Open Cinema\nHD MP4',
            title: 'T1:E2 • Sintel (HD MP4 Direto)',
            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4',
          },
        ],
      },
      {
        id: 'oc_blender_shorts:1:3',
        title: 'Tears of Steel',
        season: 1,
        episode: 3,
        released: '2026-12-17T18:00:00.000Z',
        overview: 'Ficção científica em Amsterdã combinando atores reais e efeitos visuais open source.',
        thumbnail: 'https://mango.blender.org/wp-content/uploads/2012/09/01_thom_celia_bridge.jpg',
        streams: [
          {
            name: 'Open Cinema\nHD MP4',
            title: 'T1:E3 • Tears of Steel (HD MP4 Direto)',
            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4',
          },
        ],
      },
      {
        id: 'oc_blender_shorts:1:4',
        title: 'Elephants Dream',
        season: 1,
        episode: 4,
        released: '2026-12-24T18:00:00.000Z',
        overview: 'O surreal primeiro filme aberto já feito, explorando os corredores infinitos da Máquina.',
        thumbnail: 'https://orange.blender.org/wp-content/themes/orange/images/media/gallery/s1_proog.jpg',
        streams: [
          {
            name: 'Open Cinema\nHD MP4',
            title: 'T1:E4 • Elephants Dream (HD MP4 Direto)',
            url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
          },
        ],
      },
    ],
  },
];

const ALL_ITEMS = [...OPEN_MOVIES, ...OPEN_SERIES];

function toPreview(item) {
  return {
    id: item.id,
    type: item.type,
    name: item.name,
    poster: item.poster,
    background: item.background,
    releaseInfo: item.releaseInfo,
    imdbRating: item.imdbRating,
    genres: item.genres,
    description: item.description,
    director: item.director,
    cast: item.cast,
  };
}

function parseExtra(extraStr) {
  const result = {};
  if (!extraStr) return result;
  const cleaned = extraStr.replace(/\.json$/i, '');
  for (const part of cleaned.split('&')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = decodeURIComponent(part.slice(0, idx));
    const val = decodeURIComponent(part.slice(idx + 1));
    result[key] = val;
  }
  return result;
}

function buildSampleVtt(lang, title) {
  if (lang === 'por') {
    return [
      'WEBVTT',
      '',
      '00:00:01.000 --> 00:00:05.500',
      `🎬 ${title} — Open Cinema (Local)`,
      '',
      '00:00:06.000 --> 00:00:11.000',
      'Legenda em Português carregada pelo protocolo oficial de addons do Stremio.',
      '',
      '00:00:12.000 --> 00:00:18.000',
      'Dica: use a tecla C para alternar legendas ou carregue seu próprio arquivo .srt/.vtt.',
      '',
      '00:00:19.000 --> 00:00:25.000',
      'Ajuste tamanho, cor e atraso (offset) diretamente no menu de legendas do player.',
      '',
    ].join('\n');
  }

  return [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:05.500',
    `🎬 ${title} — Open Cinema (Local)`,
    '',
    '00:00:06.000 --> 00:00:11.000',
    'English subtitle track delivered via the official Stremio addon protocol.',
    '',
    '00:00:12.000 --> 00:00:18.000',
    'Tip: press C to toggle subtitles or load your own .srt/.vtt file anytime.',
    '',
  ].join('\n');
}

export function createOpenCinemaRouter() {
  const router = express.Router();

  router.get('/manifest.json', (_req, res) => {
    res.json({
      id: 'org.stremio.opencinema',
      version: '1.0.0',
      name: 'Open Cinema (Local)',
      description: 'Filmes e séries de domínio público e licença aberta em HD com reprodução imediata e legendas.',
      types: ['movie', 'series'],
      resources: ['catalog', 'meta', 'stream', 'subtitles'],
      idPrefixes: ['oc_'],
      catalogs: [
        {
          type: 'movie',
          id: 'open_cinema_movies',
          name: 'Cinema Livre HD',
          extra: [
            { name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Aventura', 'Fantasia', 'Comédia', 'Drama'] },
            { name: 'search' },
            { name: 'skip' },
          ],
        },
        {
          type: 'series',
          id: 'open_cinema_series',
          name: 'Séries Abertas',
          extra: [
            { name: 'genre', options: ['Animação', 'Ficção Científica', 'Ação', 'Fantasia'] },
            { name: 'search' },
            { name: 'skip' },
          ],
        },
      ],
    });
  });

  function handleCatalog(req, res) {
    const { type, id } = req.params;
    const extras = parseExtra(req.params.extra);
    let list = ALL_ITEMS.filter((item) => item.type === type);

    if (extras.genre) {
      const target = extras.genre.toLowerCase();
      list = list.filter((item) => item.genres.some((g) => g.toLowerCase() === target));
    }

    if (extras.search) {
      const q = extras.search.toLowerCase();
      list = list.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.genres.some((g) => g.toLowerCase().includes(q)) ||
          (item.director || []).some((d) => d.toLowerCase().includes(q)) ||
          (item.cast || []).some((c) => c.toLowerCase().includes(q))
      );
    }

    const skip = Number.parseInt(extras.skip || '0', 10) || 0;
    const paged = list.slice(skip, skip + 24).map(toPreview);

    res.json({ metas: paged, catalogId: id });
  }

  router.get('/catalog/:type/:id.json', handleCatalog);
  router.get('/catalog/:type/:id/:extra', handleCatalog);

  router.get('/meta/:type/:id.json', (req, res) => {
    const { type, id } = req.params;
    const item = ALL_ITEMS.find((entry) => entry.type === type && entry.id === id);
    if (!item) {
      return res.json({ meta: null });
    }

    const meta = {
      id: item.id,
      type: item.type,
      name: item.name,
      poster: item.poster,
      background: item.background,
      releaseInfo: item.releaseInfo,
      year: item.year,
      imdbRating: item.imdbRating,
      runtime: item.runtime,
      genres: item.genres,
      description: item.description,
      director: item.director,
      cast: item.cast,
      country: item.country,
      trailers: item.trailers || [],
      videos: item.videos
        ? item.videos.map(({ streams, ...video }) => video)
        : undefined,
    };

    return res.json({ meta });
  });

  router.get('/stream/:type/:id.json', (req, res) => {
    const { type, id } = req.params;

    if (type === 'movie') {
      const movie = OPEN_MOVIES.find((entry) => entry.id === id);
      return res.json({ streams: movie ? movie.streams : [] });
    }

    if (type === 'series') {
      const [metaId] = id.split(':');
      const series = OPEN_SERIES.find((entry) => entry.id === metaId);
      const episode = series?.videos?.find((v) => v.id === id);
      return res.json({ streams: episode ? episode.streams : [] });
    }

    return res.json({ streams: [] });
  });

  router.get('/subtitles/:type/:id.json', (req, res) => {
    const { id } = req.params;
    const baseUrl = `${req.protocol}://${req.get('host')}/addon/open-cinema/sub-file`;
    res.json({
      subtitles: [
        {
          id: `${id}_por`,
          url: `${baseUrl}/${encodeURIComponent(id)}_por.vtt`,
          lang: 'por',
        },
        {
          id: `${id}_eng`,
          url: `${baseUrl}/${encodeURIComponent(id)}_eng.vtt`,
          lang: 'eng',
        },
      ],
    });
  });

  router.get('/sub-file/:fileName', (req, res) => {
    const rawName = decodeURIComponent(req.params.fileName || '').replace(/\.vtt$/i, '');
    const isPor = rawName.endsWith('_por');
    const id = rawName.replace(/_(por|eng)$/i, '');
    const [metaId] = id.split(':');
    const item = ALL_ITEMS.find((entry) => entry.id === metaId);
    const title = item ? item.name : 'Vídeo';

    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.send(buildSampleVtt(isPor ? 'por' : 'eng', title));
  });

  return router;
}
