import { Router } from 'express';
import { protect } from '../middleware/auth';
import {
  getLibrary,
  addToLibrary,
  updateLibraryEntry,
  removeFromLibrary,
  markEpisodeWatched,
} from '../controllers/libraryController';

const router = Router();

router.use(protect);

router.get('/', getLibrary);
router.post('/', addToLibrary);
router.patch('/:id', updateLibraryEntry);
router.delete('/:id', removeFromLibrary);
router.post('/:id/episodes', markEpisodeWatched);

export default router;
