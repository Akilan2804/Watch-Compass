import { Router } from 'express';
import {
  unifiedSearch,
  getTrending,
  getTopRated,
  getSeasonalContent,
  getTitleDetail,
  getGenres,
  getPremieres,
  getDailyTrending,
} from '../controllers/titlesController';

const router = Router();

router.get('/search', unifiedSearch);
router.get('/trending', getTrending);
router.get('/trending-daily', getDailyTrending);
router.get('/top-rated', getTopRated);
router.get('/seasonal', getSeasonalContent);
router.get('/genres', getGenres);
router.get('/premieres', getPremieres);
router.get('/:source/:id', getTitleDetail);

export default router;
