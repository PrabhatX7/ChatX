import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load server/.env no matter which folder the server is started from.
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function required(name, hint = 'Copy server/.env.example to server/.env and fill it in.') {
  const value = (process.env[name] || '').trim();
  if (!value) {
    console.error(`Missing ${name} in server/.env. ${hint}`);
    process.exit(1);
  }
  return value;
}

const jwtSecret = required('JWT_SECRET', 'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"');
if (process.env.NODE_ENV === 'production' && jwtSecret.length < 32) {
  console.error('JWT_SECRET is too short. Use 32 or more random characters.');
  process.exit(1);
}

export const config = {
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/chatx',
  jwtSecret,

  // The account with this email is the admin. The admin's password is whatever they choose when they sign up
  // (it is never stored on the server, because the browser uses it to unlock the encryption keys).
  adminEmail: required(
    'ADMIN_EMAIL',
    'Add a line like ADMIN_EMAIL=you@example.com (or run: npm run init-env -- you@example.com).'
  ).toLowerCase(),

  // A secret only the admin knows. Needed once, to create the admin account, so nobody else can grab that email first.
  adminSetupCode: (process.env.ADMIN_SETUP_CODE || '').trim(),

  // Calls: free Google STUN works for most home networks. Strict networks (some mobile data and offices) need a
  // TURN relay: set TURN_URL (e.g. turn:turn.example.com:3478), TURN_USERNAME and TURN_CREDENTIAL. Optional.
  turn: {
    url: (process.env.TURN_URL || '').trim(),
    username: (process.env.TURN_USERNAME || '').trim(),
    credential: (process.env.TURN_CREDENTIAL || '').trim(),
  },

  // Ready-made relay from Metered (free plan: 20 GB a month): the app name (like chatx.metered.live) and its API key.
  metered: {
    domain: (process.env.METERED_DOMAIN || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, ''),
    apiKey: (process.env.METERED_API_KEY || '').trim(),
  },

  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  // Where encrypted files are kept: 'gridfs' (inside your MongoDB database, survives restarts and redeploys; the default)
  // or 'disk' (a folder on the server; on free hosting it is wiped on every restart).
  storage: ['disk', 'b2'].includes((process.env.STORAGE || '').trim().toLowerCase()) ? (process.env.STORAGE || '').trim().toLowerCase() : 'gridfs',
  // Size of the database in MB (Atlas free M0 = 512). Uploads stop a little before it is full (database storage only).
  storageLimitMB: Number(process.env.STORAGE_LIMIT_MB) || 512,
  // Backblaze B2 (STORAGE=b2): files live in a private bucket, only encrypted bytes. Free tier = 10 GB.
  b2: {
    endpoint: (process.env.B2_ENDPOINT || '').trim().replace(/\/+$/, ''),
    keyId: (process.env.B2_KEY_ID || '').trim(),
    appKey: (process.env.B2_APP_KEY || '').trim(),
    bucket: (process.env.B2_BUCKET || '').trim(),
    limitMB: Number(process.env.B2_LIMIT_MB) || 9500,
  },
  // The biggest file one person can send. B2: 800 MB by default. Database or disk storage: 25 MB.
  // (Keep the same number in MAX_FILE_MB in client/src/components/ChatWindow.jsx.)
  maxFileMB: Number(process.env.MAX_FILE_MB) || ((process.env.STORAGE || '').trim().toLowerCase() === 'b2' ? 800 : 25),
  // When the person who RECEIVED a file presses Download, the file is removed from storage afterwards (frees space).
  deleteAfterDownload: !/^(0|false|no|off)$/i.test((process.env.DELETE_AFTER_DOWNLOAD || 'true').trim()),
  // Where encrypted uploads are kept. On a host with a persistent disk, point this at the disk (for example /var/data/uploads).
  uploadDir: process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : path.resolve(__dirname, '../uploads'),
  // How many proxies sit in front of the server (1 = just the host, 2 = Cloudflare in front of the host).
  // It makes rate limits count real visitors instead of the proxy.
  trustProxy: Number(process.env.TRUST_PROXY) || 1,
  isProduction: process.env.NODE_ENV === 'production',
  clientDist: path.resolve(__dirname, '../../client/dist'),
};

if (config.jwtSecret.length < 32) {
  console.error('JWT_SECRET must be at least 32 characters.');
  process.exit(1);
}
if (config.adminSetupCode && config.adminSetupCode.length < 8) {
  console.error('ADMIN_SETUP_CODE must be at least 8 characters.');
  process.exit(1);
}
