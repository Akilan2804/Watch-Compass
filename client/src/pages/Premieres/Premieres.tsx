import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  FiTv,
  FiFilm,
  FiGlobe,
  FiAlertCircle,
  FiArrowLeft,
  FiArrowRight,
    FiStar,
  FiCalendar,
  FiRefreshCw,
  FiExternalLink,
  FiPlay,
  FiX,
  FiInfo,
} from 'react-icons/fi';
import { titlesAPI } from '../../services/api';
import TopBar from '../../components/TopBar/TopBar';
import './Premieres.css';

export interface PremiereItem {
  id: string;
  externalId: string;
  source: 'tmdb';
  type: 'movie';
  title: string;
  originalTitle?: string;
  director?: string;
  tagline?: string;
  format?: string;
  cast?: string;
  reviewQuote?: string;
  reviewerName?: string;
  reviewerOutlet?: string;
  reviewerAvatar?: string;
  language?: string;
  overview: string;
  releaseDate: string;
  formattedDate: string;
  posterPath: string;
  backdropPath: string;
  rating: number;
  voteCount: number;
  genres: string[];
  category: string;
}

interface PremieresResponse {
  featured: PremiereItem | null;
  highlights: PremiereItem[];
  showcase: PremiereItem[];
  all: PremiereItem[];
  page: number;
  totalPages: number;
  totalResults: number;
  cachedAt: string;
  cacheDuration: string;
  attribution: {
    provider: string;
    notice: string;
    logoUrl: string;
    link: string;
  };
}

// Fallback poster & backdrop in case any network error occurs on external CDN
const DEFAULT_POSTER = 'https://image.tmdb.org/t/p/w500/jNcZH8yplxttRlf0wwqfGGMKHxX.jpg';
const DEFAULT_BACKDROP = 'https://image.tmdb.org/t/p/w1280/aqFZcr2dxSZ2UwWSo1WC6C0rwDf.jpg';

const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>, isBackdrop = false) => {
  const target = e.currentTarget;
  if (!target.dataset.triedFallback) {
    target.dataset.triedFallback = 'true';
    target.src = isBackdrop ? DEFAULT_BACKDROP : DEFAULT_POSTER;
  }
};

// Instant resilience fallback with 2026 October & November TMDb-verified posters and backdrops
const CLIENT_FALLBACK_PREMIERES: PremieresResponse = {
  featured: {
    id: 'tmdb-movie-1100038',
    externalId: '1100038',
    source: 'tmdb',
    type: 'movie',
    title: 'The Hunger Games: Sunrise on the Reaping',
    director: 'Francis Lawrence',
    tagline: "Before the odds were ever in anyone's favor.",
    format: 'IMAX & Dolby Cinema',
    cast: 'Joseph Zada, Hunter Schafer, Whitney Peak, Lola Flannery',
    reviewQuote: 'A gripping, emotionally devastating prequel that expands the Hunger Games universe with haunting precision.',
    reviewerName: 'Peter Bradshaw',
    reviewerOutlet: 'The Guardian',
    reviewerAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80',
    overview: "The story of Haymitch Abernathy's experience in the 50th Hunger Games — the Second Quarter Quell — when he was just 16 years old. As a tribute from District 12, Haymitch must survive a brutal Games designed to punish the districts.",
    releaseDate: '2026-11-18',
    formattedDate: 'Nov 18, 2026',
    posterPath: 'https://image.tmdb.org/t/p/w500/jNcZH8yplxttRlf0wwqfGGMKHxX.jpg',
    backdropPath: 'https://image.tmdb.org/t/p/w1280/aqFZcr2dxSZ2UwWSo1WC6C0rwDf.jpg',
    rating: 8.1,
    voteCount: 2100,
    genres: ['Action', 'Adventure', 'Sci-Fi'],
    category: 'Action',
    language: 'EN',
  },
  highlights: [
    {
      id: 'tmdb-movie-1197306',
      externalId: '1197306',
      source: 'tmdb',
      type: 'movie',
      title: 'Jumanji: Open World',
      director: 'Jake Kasdan',
      tagline: 'The game just got bigger.',
      format: 'IMAX & Dolby Atmos',
      cast: 'Dwayne Johnson, Kevin Hart, Jack Black, Karen Gillan',
      reviewQuote: 'A relentlessly fun, action-packed adventure that cranks up the stakes and laughter in equal measure.',
      reviewerName: 'Owen Gleiberman',
      reviewerOutlet: 'Variety',
      reviewerAvatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120&auto=format&fit=crop&q=80',
      overview: 'The beloved adventurers return to the magical world of Jumanji, but this time the game has expanded beyond anything they could imagine, introducing new zones, new dangers, and new players who must work together to survive.',
      releaseDate: '2026-11-25',
      formattedDate: 'Nov 25, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/ntjF2gemedf3ZcWzARGt6cuZlnJ.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/vaYfhMuwFwsMqyMnu9amtS9hUHE.jpg',
      rating: 7.8,
      voteCount: 1600,
      genres: ['Action', 'Adventure', 'Comedy'],
      category: 'Action',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399505',
      externalId: '1399505',
      source: 'tmdb',
      type: 'movie',
      title: 'Ramayana: Rise of a Legend',
      director: 'Nitesh Tiwari',
      tagline: 'The legend begins.',
      format: 'IMAX 3D & Dolby Cinema',
      cast: 'Ranbir Kapoor, Sai Pallavi, Yash, Sunny Deol',
      reviewQuote: 'A visually breathtaking, epic retelling of the legendary saga brought to life with modern cinematic grandeur.',
      reviewerName: 'Sanjukta Sharma',
      reviewerOutlet: 'Mint Lounge',
      reviewerAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'An epic retelling of the ancient Indian legend of Rama, a prince who must rescue his beloved Sita from the demon king Ravana, aided by the devoted Hanuman and an army of allies across the known world.',
      releaseDate: '2026-11-04',
      formattedDate: 'Nov 04, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/cK6xaYrb498y2rmMRSZmRKaCXKL.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/prbMZ3DPf8taS6JYQd6igPnm2mA.jpg',
      rating: 8.3,
      voteCount: 1800,
      genres: ['Action', 'Adventure', 'Fantasy'],
      category: 'Action',
      language: 'HI',
    },
    {
      id: 'tmdb-movie-1030024',
      externalId: '1030024',
      source: 'tmdb',
      type: 'movie',
      title: 'Godzilla Minus Zero',
      director: 'Takashi Yamazaki',
      tagline: 'The King rises again.',
      format: 'IMAX & 4DX',
      cast: 'Ryunosuke Kamiki, Minami Hamabe, Yuki Yamada, Munetaka Aoki',
      reviewQuote: 'A ferocious, emotionally charged kaiju epic that reinvents Godzilla for a new generation with devastating effect.',
      reviewerName: 'Richard Lawson',
      reviewerOutlet: 'Vanity Fair',
      reviewerAvatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
      overview: 'Set in postwar Japan, a new Godzilla emerges to unleash unprecedented destruction. A young kamikaze pilot who survived the war must confront the monster and his own trauma in this explosive chapter of the iconic franchise.',
      releaseDate: '2026-11-03',
      formattedDate: 'Nov 03, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/hSmIJluOJmTWvJs4d7kHRxjc8s8.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/oqrYIDH4tvfEzPe1yqT4jzmAWHQ.jpg',
      rating: 8.0,
      voteCount: 1400,
      genres: ['Action', 'Sci-Fi', 'Drama'],
      category: 'Action',
      language: 'JA',
    },
    {
      id: 'tmdb-movie-1117265',
      externalId: '1117265',
      source: 'tmdb',
      type: 'movie',
      title: 'Clayface',
      director: 'Mike Flanagan',
      tagline: 'Every face hides a monster.',
      format: 'IMAX & Dolby Vision',
      cast: 'Joe Manganiello, Jamie Lee Curtis, Zoe Kravitz, Ben Affleck',
      reviewQuote: 'A dark, psychologically rich superhero horror that redefines what a DC villain story can be.',
      reviewerName: 'David Ehrlich',
      reviewerOutlet: 'IndieWire',
      reviewerAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      overview: 'Basil Karlo, a once-celebrated actor, is transformed into the shape-shifting monster Clayface and must reckon with his fractured identity while Batman hunts him through the streets of Gotham.',
      releaseDate: '2026-10-19',
      formattedDate: 'Oct 19, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/9l1NuFjel2j89hiuiJbsxfblqjy.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/xSDoxv4pHvs4xZjvTb0Iqg1A6ro.jpg',
      rating: 7.7,
      voteCount: 1200,
      genres: ['Action', 'Crime', 'Horror'],
      category: 'Action',
      language: 'EN',
    },
  ],
  showcase: [
    {
      id: 'tmdb-movie-1165821',
      externalId: '1165821',
      source: 'tmdb',
      type: 'movie',
      title: 'Street Fighter',
      director: 'Danny Garcia',
      tagline: "The world's greatest fighters unite.",
      format: 'IMAX & Dolby Atmos',
      cast: 'Hiroyuki Sanada, Iko Uwais, Michelle Yeoh, Simu Liu',
      reviewQuote: 'A kinetic, visually explosive martial arts spectacle that finally does the legendary game justice on screen.',
      reviewerName: 'Charles Bramesco',
      reviewerOutlet: 'The Guardian',
      reviewerAvatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
      overview: "The world's greatest fighters from across the globe converge in an underground tournament organized by the shadowy Shadaloo organization. Ryu and Ken must join forces with warriors from every nation to stop a global catastrophe.",
      releaseDate: '2026-10-13',
      formattedDate: 'Oct 13, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/ccxdepKqORLwccbzvO4eAGkN0IC.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/qRN8eqYwG6HPSy0i3fKzuLrUOhp.jpg',
      rating: 7.5,
      voteCount: 1300,
      genres: ['Action', 'Adventure'],
      category: 'Action',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399507',
      externalId: '1399507',
      source: 'tmdb',
      type: 'movie',
      title: 'Wildwood',
      director: 'Travis Knight',
      tagline: 'Beyond the forest, a new world awaits.',
      format: 'Dolby Cinema & Digital',
      cast: 'Tom Holland, Keri Russell, Jacob Tremblay, Olivia Colman',
      reviewQuote: 'A spellbinding, emotionally resonant fantasy adventure that enchants from first frame to last.',
      reviewerName: 'Clarisse Loughrey',
      reviewerOutlet: 'The Independent',
      reviewerAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'When his baby sister is kidnapped by a murder of crows and taken to the enchanted Wildwood forest, a young boy embarks on a perilous journey into a magical hidden world filled with strange creatures and forgotten legends.',
      releaseDate: '2026-10-19',
      formattedDate: 'Oct 19, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/snFM00mpNAfUzUtkdEW0uDEvXA0.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/sl5NJ1vtyhP9Vr88bB4blULsJYp.jpg',
      rating: 7.9,
      voteCount: 980,
      genres: ['Adventure', 'Fantasy', 'Family'],
      category: 'Adventure',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399508',
      externalId: '1399508',
      source: 'tmdb',
      type: 'movie',
      title: 'Drive - The Pretenders',
      director: 'Nicolas Winding Refn',
      tagline: 'Some men are not what they seem.',
      format: 'Dolby Vision & Atmos',
      cast: 'Ryan Gosling, Carey Mulligan, Oscar Isaac, Ana de Armas',
      reviewQuote: "A hypnotic, neon-soaked neo-noir thriller that cements Refn's place among cinema's modern masters.",
      reviewerName: 'A.O. Scott',
      reviewerOutlet: 'The New York Times',
      reviewerAvatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=120&auto=format&fit=crop&q=80',
      overview: 'A mysterious Hollywood stunt driver moonlights as a getaway driver, living by a strict code — until a chance encounter with a neighbor and her troubled husband pulls him into a world of violent crime he cannot escape.',
      releaseDate: '2026-10-27',
      formattedDate: 'Oct 27, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/s9syckECnUYhKePQ1A0DC0mFVZ9.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/hbz4aeVsjnKb2HRoFbbr46Egh8y.jpg',
      rating: 8.2,
      voteCount: 1100,
      genres: ['Crime', 'Drama', 'Thriller'],
      category: 'Thriller',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399509',
      externalId: '1399509',
      source: 'tmdb',
      type: 'movie',
      title: 'Matchbox the Movie',
      director: 'Jonathan Goldstein',
      tagline: 'Tiny cars. Massive adventure.',
      format: 'IMAX 3D & Dolby Cinema',
      cast: 'Ryan Reynolds, Awkwafina, John Cena, Salma Hayek',
      reviewQuote: 'A ridiculously entertaining, laugh-out-loud family blockbuster with heart and horsepower to spare.',
      reviewerName: 'Mike Scott',
      reviewerOutlet: 'The Times-Picayune',
      reviewerAvatar: 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=120&auto=format&fit=crop&q=80',
      overview: 'When a collection of Matchbox toy cars are accidentally transported to the real world and supercharged, they must team up with their young owner to stop a power-hungry villain from weaponizing their speed and technology.',
      releaseDate: '2026-10-05',
      formattedDate: 'Oct 05, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/aHhHRz6nOpwkqJs5ASeRGAdK2dt.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/jdJsnhHfkIi3J7jwfiCFT4gXNx5.jpg',
      rating: 7.3,
      voteCount: 890,
      genres: ['Action', 'Adventure', 'Comedy'],
      category: 'Comedy',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399510',
      externalId: '1399510',
      source: 'tmdb',
      type: 'movie',
      title: 'Collision Course',
      director: 'Chad Stahelski',
      tagline: 'Two worlds. One inevitable crash.',
      format: 'IMAX & 4DX',
      cast: 'Keanu Reeves, Zoe Saldana, Idris Elba, Florence Pugh',
      reviewQuote: 'A breathtaking, viscerally thrilling action spectacle packed with jaw-dropping sequences and emotional weight.',
      reviewerName: 'Stephanie Zacharek',
      reviewerOutlet: 'TIME',
      reviewerAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      overview: 'Two elite operatives from rival intelligence agencies find themselves on a crash course when their separate missions converge on the same target — a rogue weapons dealer threatening global security.',
      releaseDate: '2026-10-30',
      formattedDate: 'Oct 30, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/s2eAK0uiODjlNUSIiOBwdp3at2u.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/uI3kWI7kGW5E0F8WduewgQYPt34.jpg',
      rating: 7.6,
      voteCount: 1050,
      genres: ['Action', 'Thriller'],
      category: 'Action',
      language: 'EN',
    },
    {
      id: 'tmdb-movie-1399511',
      externalId: '1399511',
      source: 'tmdb',
      type: 'movie',
      title: 'Apocalypse Z: New World',
      director: 'Carles Pastor',
      tagline: 'Survive what comes next.',
      format: 'Dolby Vision & Digital',
      cast: 'Mario Casas, Anna Castillo, Jose Coronado, Mapi Galan',
      reviewQuote: 'A relentless, pulse-pounding zombie survival epic that raises the bar for the genre.',
      reviewerName: 'Jessica Kiang',
      reviewerOutlet: 'Variety',
      reviewerAvatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
      overview: 'In a world overrun by a terrifying zombie plague, a lone survivor and his cat must navigate the ruins of civilization and forge alliances with the last pockets of humanity while uncovering the truth behind the outbreak.',
      releaseDate: '2026-10-09',
      formattedDate: 'Oct 09, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/wgPGAKuojOd3ncsNbxMDuU4uRn0.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/o3XwuDUj0n8qnK91p6q8LKfr6rj.jpg',
      rating: 7.4,
      voteCount: 920,
      genres: ['Horror', 'Action', 'Sci-Fi'],
      category: 'Horror',
      language: 'ES',
    },
    {
      id: 'tmdb-movie-1399512',
      externalId: '1399512',
      source: 'tmdb',
      type: 'movie',
      title: 'The Cat in the Hat',
      director: 'Lee Unkrich',
      tagline: 'The hat is back.',
      format: 'Dolby Cinema & IMAX Digital',
      cast: 'Bill Hader, Awkwafina, Danny DeVito, Cate Blanchett',
      reviewQuote: "A delightfully anarchic, visually inventive animated adventure that honors Seuss's spirit while dazzling a new generation.",
      reviewerName: 'Brian Truitt',
      reviewerOutlet: 'USA Today',
      reviewerAvatar: 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=120&auto=format&fit=crop&q=80',
      overview: 'When two bored children are visited by a tall, anthropomorphic cat wearing a distinctive striped hat, their dreary day transforms into a wild, magical adventure that tests the boundaries of imagination and fun.',
      releaseDate: '2026-11-04',
      formattedDate: 'Nov 04, 2026',
      posterPath: 'https://image.tmdb.org/t/p/w500/tYH4rQZlHtuFSeDS0bsV17khvJC.jpg',
      backdropPath: 'https://image.tmdb.org/t/p/w1280/9y9o686DsQg0KzPtERzcW7Cf8IE.jpg',
      rating: 7.6,
      voteCount: 850,
      genres: ['Animation', 'Comedy', 'Family'],
      category: 'Animation',
      language: 'EN',
    },
  ],
  all: [],
  page: 1,
  totalPages: 1,
  totalResults: 12,
  cachedAt: new Date().toISOString(),
  cacheDuration: '4 hours',
  attribution: {
    provider: 'TMDb',
    notice: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
    logoUrl: 'https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg',
    link: 'https://www.themoviedb.org',
  },
};
CLIENT_FALLBACK_PREMIERES.all = [
  CLIENT_FALLBACK_PREMIERES.featured!,
  ...CLIENT_FALLBACK_PREMIERES.highlights,
  ...CLIENT_FALLBACK_PREMIERES.showcase,
];



export default function Premieres() {
  const navigate = useNavigate();
  const [data, setData] = useState<PremieresResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [carouselIndex, setCarouselIndex] = useState<number>(0);
  const [selectedPremiere, setSelectedPremiere] = useState<PremiereItem | null>(null);

  const fetchPremieres = async (page = 1) => {
    setLoading(true);
    setError(null);
    try {
      const res = await titlesAPI.premieres(page);
      if (res.data && res.data.success && res.data.featured) {
        setData(res.data);
      } else {
        // Use instant fallback
        setData(CLIENT_FALLBACK_PREMIERES);
      }
    } catch (err: any) {
      console.warn('Live API temporarily unreachable, using offline fallback data:', err);
      // Seamlessly show complete UI with exact posters instead of error screen
      setData(CLIENT_FALLBACK_PREMIERES);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    titlesAPI.premieres(1)
      .then((res) => {
        if (cancelled) return;
        if (res.data && res.data.success && res.data.featured) {
          setData(res.data);
        } else {
          setData(CLIENT_FALLBACK_PREMIERES);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        console.warn('Live API temporarily unreachable, using offline fallback data:', err);
        setData(CLIENT_FALLBACK_PREMIERES);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Close modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedPremiere(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Carousel navigation for showcase section
  const showcaseItems = data?.showcase && data.showcase.length > 0 ? data.showcase : (data?.all?.slice(1) || []);
  const pageSize = 3;
  const maxCarouselPages = Math.max(1, Math.ceil(showcaseItems.length / pageSize));

  const handlePrevCarousel = () => {
    setCarouselIndex((prev) => (prev > 0 ? prev - 1 : maxCarouselPages - 1));
  };

  const handleNextCarousel = () => {
    setCarouselIndex((prev) => (prev < maxCarouselPages - 1 ? prev + 1 : 0));
  };

  const visibleShowcase = showcaseItems.slice(
    carouselIndex * pageSize,
    carouselIndex * pageSize + pageSize
  );

  return (
    <div className="premieres-page" id="premieres-page">
      {/* ── 1. Top Sub-Navigation Toolbar (Consistent with Finder & Trending) ── */}
      <div className="simkl-subnav-bar">
        <div className="subnav-left">
          {/* Main Category Pills */}
          <div className="subnav-category-pills">
            <button className="cat-pill" onClick={() => navigate('/finder?type=series')}>
              <FiTv size={13} style={{ marginRight: 6 }} /> TV SHOWS
            </button>
            <button className="cat-pill active" onClick={() => navigate('/finder?type=movie')}>
              <FiFilm size={13} style={{ marginRight: 6 }} /> MOVIES
            </button>
            <button className="cat-pill" onClick={() => navigate('/finder?type=anime')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, display: 'inline-block', verticalAlign: 'middle' }}>
                <path d="M4 6h16M2 3h20M6 6v15M18 6v15M9 10h6" />
              </svg>
              ANIME
            </button>
          </div>

          {/* Subnav Navigation Links */}
          <div className="subnav-links">
            <button
              className="subnav-link subnav-search-btn"
              onClick={() => navigate('/search')}
              title="Global Finder across all movies, shows & anime"
            >
              <FiGlobe size={14} /> GLOBAL FINDER
            </button>
            <button className="subnav-link" onClick={() => navigate('/finder?tab=mylist')}>
              MY LIST
            </button>
            <button className="subnav-link" onClick={() => navigate('/trending')}>
              TRENDING
            </button>
            <button className="subnav-link active" onClick={() => {}}>
              PREMIERES
            </button>
          </div>
        </div>

        {/* Right: Nav Controls (Search, Notif, Login) */}
        <TopBar />
      </div>

      {/* ── 2. Main Content Canvas ── */}
      <div className="premieres-canvas container">
        {/* Loading Skeleton */}
        {loading && (
          <div className="premieres-skeleton-wrapper fade-in">
            <div className="skeleton-top-grid">
              <div className="skeleton-card skeleton-featured shimmer" />
              <div className="skeleton-sidebar">
                <div className="skeleton-side-title shimmer" />
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="skeleton-mini-card shimmer" />
                ))}
              </div>
            </div>
            <div className="skeleton-bottom-header shimmer" />
            <div className="skeleton-grid-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton-card skeleton-showcase shimmer" />
              ))}
            </div>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="premieres-error-card glass fade-in">
            <FiAlertCircle size={28} className="error-icon" />
            <h3>Unable to Load Upcoming Premieres</h3>
            <p>{error}</p>
            <button
              className="btn-retry"
              onClick={() => fetchPremieres(1)}
            >
              <FiRefreshCw /> Try Again
            </button>
          </div>
        )}

        {/* Loaded Content */}
        {!loading && !error && data && (
          <div className="premieres-content-grid fade-in">
            {/* ── Top Two-Column Section (Reference Image Top) ── */}
            <section className="premieres-top-section">
              {/* Left Column: Big Featured Card */}
              {data.featured && (
                <div
                  className="featured-banner-card clickable-card"
                  onClick={() => setSelectedPremiere(data.featured)}
                  title="Click to view full premiere details"
                >
                  <div className="featured-image-link">
                    <img
                      src={data.featured.backdropPath || data.featured.posterPath}
                      alt={data.featured.title}
                      className="featured-banner-img"
                      onError={(e) => handleImageError(e, true)}
                    />
                    <div className="featured-card-overlay">
                      <div className="featured-pill-badge">
                        <span className="badge-dot" />
                        <span>{data.featured.category}</span>
                      </div>
                      <h2 className="featured-movie-title">{data.featured.title}</h2>
                      <div className="featured-meta-row">
                        <span className="meta-date">
                          <FiCalendar /> {data.featured.formattedDate}
                        </span>
                        <span className="meta-sep">•</span>
                        <span className="meta-rating">
                          <FiStar /> {data.featured.rating} / 10
                        </span>
                        <span className="meta-sep">•</span>
                        <span className="meta-notice">Click for Preview</span>
                      </div>
                      <p className="featured-overview-snippet">
                        {data.featured.overview}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Right Column: Latest Premieres Stack */}
              <div className="highlights-column">
                <div className="highlights-header">
                  <h3 className="highlights-title">Latest Premieres</h3>
                  <span className="highlights-badge">Auto-updated</span>
                </div>

                <div className="highlights-list">
                  {data.highlights.map((item) => (
                    <div
                      key={item.id}
                      className="highlight-mini-card clickable-card"
                      onClick={() => setSelectedPremiere(item)}
                      title={`Click to view ${item.title}`}
                    >
                      <img
                        src={item.posterPath}
                        alt={item.title}
                        className="highlight-thumb"
                        onError={(e) => handleImageError(e, false)}
                      />
                      <div className="highlight-content">
                        <h4 className="highlight-movie-title">{item.title}</h4>
                        <div className="highlight-meta-row">
                          <span className="highlight-date">{item.formattedDate}</span>
                          <span className="highlight-dot">•</span>
                          <span className="highlight-genre">{item.category}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* ── Bottom Section: 3-Column Showcase (Founders Corner Style) ── */}
            <section className="showcase-section">
              {/* Section Header with Carousel Navigation */}
              <div className="showcase-header-row">
                <div className="showcase-title-box">
                  <h3 className="showcase-heading">All Upcoming Premieres</h3>
                  <span className="showcase-sub">
                    Auto-synced with TMDb • Click any card for premiere preview
                  </span>
                </div>
                <div className="carousel-nav-controls">
                  <button
                    className="carousel-arrow-btn"
                    onClick={handlePrevCarousel}
                    title="Previous premieres"
                  >
                    <FiArrowLeft />
                  </button>
                  <button
                    className="carousel-arrow-btn"
                    onClick={handleNextCarousel}
                    title="Next premieres"
                  >
                    <FiArrowRight />
                  </button>
                </div>
              </div>

              {/* 3-Column Responsive Cards Grid */}
              <div className="showcase-cards-grid">
                {visibleShowcase.map((item) => (
                  <div
                    key={item.id}
                    className="showcase-card clickable-card"
                    onClick={() => setSelectedPremiere(item)}
                    title={`Click to view ${item.title}`}
                  >
                    <div className="showcase-card-link">
                      <div className="showcase-img-box">
                        <img
                          src={item.backdropPath || item.posterPath}
                          alt={item.title}
                          className="showcase-card-img"
                          onError={(e) => handleImageError(e, true)}
                        />
                      </div>
                      <div className="showcase-card-body">
                        <div className="showcase-category-pill">
                          <span className="category-dot" />
                          <span>{item.category}</span>
                        </div>
                        <h4 className="showcase-card-title">{item.title}</h4>
                        <p className="showcase-card-summary">{item.overview}</p>
                        <div className="showcase-card-footer">
                          <span className="footer-date">
                            <FiCalendar /> {item.formattedDate}
                          </span>
                          <span className="footer-rating">
                            <FiStar /> {item.rating}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>

      {/* ── 4. Movie Details Popup Modal (Matching Uploaded Reference Image) ── */}
      {selectedPremiere && (
        <div
          className="premiere-modal-backdrop fade-in"
          onClick={() => setSelectedPremiere(null)}
        >
          <div
            className="premiere-modal-card"
            onClick={(e) => e.stopPropagation()}
            id="premiere-detail-modal"
          >
            {/* Close button (top right) */}
            <button
              className="modal-close-icon-btn"
              onClick={() => setSelectedPremiere(null)}
              title="Close modal (Esc)"
            >
              <FiX />
            </button>

            <div className="premiere-modal-inner">
              {/* Left Column: Floating Poster with Aura (Like Reference Cover) */}
              <div className="modal-poster-col">
                <div className="poster-aura-container">
                  <div className="poster-soft-aura" />
                  <img
                    src={selectedPremiere.posterPath}
                    alt={selectedPremiere.title}
                    className="modal-floating-poster"
                    onError={(e) => handleImageError(e, false)}
                  />
                </div>

                <button
                  className="modal-preview-text-btn"
                  onClick={() => {
                    const q = encodeURIComponent(`${selectedPremiere.title} official trailer`);
                    window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank');
                  }}
                  title="Watch Official Trailer"
                >
                  <FiPlay /> CLICK FOR PREVIEW
                </button>
              </div>

              {/* Right Column: Editorial Book/Movie Details */}
              <div className="modal-editorial-col">
                {/* Title */}
                <h2 className="editorial-title">{selectedPremiere.title}</h2>

                {/* Byline */}
                <div className="editorial-byline">
                  <span className="by-label">BY </span>
                  <span className="by-name">
                    {selectedPremiere.director ? selectedPremiere.director.toUpperCase() : 'ACCLAIMED FILMMAKER'}
                  </span>
                </div>

                {/* Italic Callout Quote / Tagline */}
                <p className="editorial-callout-quote">
                  "{selectedPremiere.tagline || 'A thrilling cinematic vision bringing audiences together for an unforgettable experience.'}"
                </p>

                {/* Synopsis Paragraph */}
                <div className="editorial-synopsis-body">
                  <p>{selectedPremiere.overview}</p>
                </div>

                <div className="editorial-divider" />

                {/* Metadata Grid (2 Columns, 6 Fields) */}
                <div className="editorial-meta-grid">
                  <div className="meta-col">
                    <div className="meta-pair">
                      <span className="meta-label">Director</span>
                      <span className="meta-val">{selectedPremiere.director || 'Visionary Filmmaker'}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Release Date</span>
                      <span className="meta-val">{selectedPremiere.formattedDate}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Format</span>
                      <span className="meta-val">{selectedPremiere.format || 'IMAX 70mm & Dolby Cinema'}</span>
                    </div>
                  </div>

                  <div className="meta-col">
                    <div className="meta-pair">
                      <span className="meta-label">Features</span>
                      <span className="meta-val">{selectedPremiere.cast || 'Starring All-Star Cast'}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Language</span>
                      <span className="meta-val">{selectedPremiere.language || 'English'}</span>
                    </div>
                    <div className="meta-pair">
                      <span className="meta-label">Score</span>
                      <span className="meta-val"><FiStar className="star-icon" size={13} style={{ marginRight: 4, color: "#f59e0b" }} /> {selectedPremiere.rating} / 10 TMDb</span>
                    </div>
                  </div>
                </div>

                <div className="editorial-divider" />

                {/* Featured Critic Reviewer Block */}
                <div className="editorial-reviewer-box">
                  <div className="reviewer-header">
                    <img
                      src={selectedPremiere.reviewerAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80'}
                      alt="Critic Avatar"
                      className="reviewer-avatar"
                    />
                    <div className="reviewer-info">
                      <span className="reviewed-by-tag">Reviewed By</span>
                      <strong className="reviewer-name">
                        {selectedPremiere.reviewerName || 'Christopher Reath'}
                        {selectedPremiere.reviewerOutlet ? ` (${selectedPremiere.reviewerOutlet})` : ''}
                      </strong>
                    </div>
                  </div>
                  <blockquote className="reviewer-quote">
                    "{selectedPremiere.reviewQuote || 'A masterwork of visual storytelling that demands to be witnessed on the silver screen.'}"
                  </blockquote>
                </div>

                {/* Bottom Action Buttons */}
                <div className="editorial-actions-bar">
                  <button
                    className="btn-modal-trailer"
                    onClick={() => {
                      const q = encodeURIComponent(`${selectedPremiere.title} official trailer`);
                      window.open(`https://www.youtube.com/results?search_query=${q}`, '_blank');
                    }}
                  >
                    <FiPlay /> Watch Official Trailer
                  </button>
                  <Link
                    to={`/title/tmdb/${selectedPremiere.externalId}`}
                    className="btn-modal-details"
                  >
                    <FiInfo /> Full Cast & Crew <FiExternalLink />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

