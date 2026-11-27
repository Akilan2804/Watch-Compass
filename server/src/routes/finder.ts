import { Router } from 'express';
import { preferenceFinder } from '../controllers/finderController';

const router = Router();

router.get('/', preferenceFinder);

export default router;
