const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { User } = require('./models');

const PLACEHOLDERS = ['your_secret_key_12345', 'secret', 'changeme'];
let secret = process.env.JWT_SECRET;
if (!secret || secret.length < 16 || PLACEHOLDERS.includes(secret)) {
  // A guessable secret lets anyone forge an admin login, so use a random one.
  // The only cost is that everyone signs in again after a restart.
  console.warn('JWT_SECRET is missing or too weak. Using a random one until the next restart.');
  secret = crypto.randomBytes(48).toString('hex');
}

const hash = (password) => bcrypt.hash(password, 10);

const signToken = (user) =>
  jwt.sign({ userId: user._id, v: user.tokenVersion }, secret, { expiresIn: '7d' });

const publicUser = (u) => ({ id: u._id, email: u.email, name: u.name, role: u.role });

// Sets req.user when a valid login is sent. The role is read from the database
// each time, so a removed or changed account loses access immediately.
async function readUser(req, res, next) {
  const token = (req.headers.authorization || '').split(' ')[1];
  if (!token) return next();
  let payload;
  try {
    payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  const user = await User.findById(payload.userId);
  if (!user || !user.active || user.tokenVersion !== payload.v) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in first.' });
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Your account is not allowed to do this.' });
  }
  next();
};

// Creates the first admin from the ADMIN_EMAIL and ADMIN_PASSWORD settings.
// Changing ADMIN_PASSWORD later resets that account, which covers a lost password.
async function ensureAdmin(email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD) {
  if (!email || !password) return;
  if (password.length < 8) {
    console.error('ADMIN_PASSWORD must have at least 8 characters. No admin was created.');
    return;
  }
  email = email.trim().toLowerCase();
  const user = await User.findOne({ email });
  if (user?.active && user.bootstrapHash && await bcrypt.compare(password, user.bootstrapHash)) return;
  const hashed = await hash(password);
  await User.updateOne({ email }, {
    $set: { password: hashed, bootstrapHash: hashed, role: 'admin', active: true },
    $setOnInsert: { name: 'Admin' },
    $inc: { tokenVersion: 1 }
  }, { upsert: true });
  console.log('Admin account is ready');
}

module.exports = { hash, signToken, publicUser, readUser, requireRole, ensureAdmin };
