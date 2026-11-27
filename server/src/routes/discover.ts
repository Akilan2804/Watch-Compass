import { Router } from 'express';
import { moodDiscover } from '../controllers/finderController';
import { searchPeople, getPersonDetails } from '../services/tmdbService';
import { Request, Response } from 'express';

const router = Router();

// Mood discover
router.get('/mood', moodDiscover);

// People search
router.get('/people/search', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) { res.status(400).json({ success: false, message: 'q is required' }); return; }
    const data = await searchPeople(q, parseInt(String(req.query.page || '1')));
    res.json({ success: true, ...data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'People search failed.' });
  }
});

// Person detail
router.get('/people/:id', async (req: Request, res: Response) => {
  try {
    const data = await getPersonDetails(String(req.params.id));
    res.json({ success: true, person: data });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: 'Failed to fetch person details.' });
  }
});

export default router;
