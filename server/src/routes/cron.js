// Vercel has no background worker, so its scheduler calls this once a day (see server/vercel.json).
const router = require('express').Router();
const crypto = require('node:crypto');
const { sweepAll, processDue } = require('../services/automationEngine');

const hash = (s) => crypto.createHash('sha256').update(s).digest();

router.get('/send', async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !crypto.timingSafeEqual(hash(req.get('authorization') || ''), hash(`Bearer ${secret}`))) return res.status(401).json({ error: 'Not allowed' });
  try {
    await sweepAll();
    await processDue();
    res.json({ ok: true });
  } catch (e) {
    console.error('Daily send failed:', e.message);
    res.status(500).json({ error: 'Daily send failed' });
  }
});

module.exports = router;
