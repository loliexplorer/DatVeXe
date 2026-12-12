const express = require('express');
const router = express.Router();
const controller = require('../controllers/scheduleController');
const { authenticateToken } = require('../middlewares/authMiddleware');
const { authorizeRoles } = require('../middlewares/roleMiddleware');

router.get('/admin/schedules', authenticateToken, authorizeRoles('ADMIN'), controller.listSchedules);
router.get('/admin/schedules/trips', authenticateToken, authorizeRoles('ADMIN'), controller.listGeneratedTrips);
router.patch('/admin/schedules/trips/:id/cancel', authenticateToken, authorizeRoles('ADMIN'), controller.cancelGeneratedTrip);
router.post('/admin/schedules', authenticateToken, authorizeRoles('ADMIN'), controller.createSchedule);
router.patch('/admin/schedules/:id', authenticateToken, authorizeRoles('ADMIN'), controller.updateSchedule);
router.post('/admin/schedules/generate', authenticateToken, authorizeRoles('ADMIN'), controller.generateNow);

module.exports = router;
