import { Router } from 'express';
import { protect } from '../middleware/auth';
import { getRequests, submitRequest, updateRequestStatus } from '../controllers/requestController';

const router = Router();

router.use(protect);
router.get('/', getRequests);
router.post('/', submitRequest);
router.patch('/:id', updateRequestStatus);

export default router;
