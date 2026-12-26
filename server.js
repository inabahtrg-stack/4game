require('dotenv').config();
const mongoose = require('mongoose');
const { createApp } = require('./src/app');
const { ensureAdmin } = require('./src/auth');

const PORT = process.env.PORT || 3000;

async function connect() {
  if (!process.env.MONGODB_URI) {
    console.error('MONGODB_URI is not set. The API will answer "database offline" until it is.');
    return;
  }
  try {
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
    console.log('Database connected');
    await ensureAdmin();
  } catch (err) {
    console.error('Database setup failed, trying again in 30 seconds:', err.message);
    await mongoose.disconnect().catch(() => {});
    setTimeout(connect, 30000);
  }
}

createApp().listen(PORT, () => console.log(`4Game API running on port ${PORT}`));
connect();
