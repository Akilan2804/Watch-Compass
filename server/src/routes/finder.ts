import { Router } from 'express';
import { preferenceFinder, getUniverse } from '../controllers/finderController';

const router = Router();

router.get('/', preferenceFinder);
router.get('/universe', getUniverse);

export default router;
