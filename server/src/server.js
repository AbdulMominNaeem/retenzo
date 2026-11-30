const mongoose = require('mongoose');
const app = require('./app');
const { startWorker } = require('./services/automationEngine');

(async () => {
  try {
    if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required');
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
    if (!mongoUri) throw new Error('MONGODB_URI is required');
    await mongoose.connect(mongoUri);
    await mongoose.syncIndexes();
    startWorker();
    app.listen(process.env.PORT || 4000, () => console.log('Retenzo API up'));
  } catch (error) {
    console.error('Failed to start Retenzo API:', error.message);
    await mongoose.disconnect().catch(() => {});
    process.exitCode = 1;
  }
})();
