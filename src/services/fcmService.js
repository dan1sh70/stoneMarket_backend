const { initializeApp, cert, getApps, getApp } = require('firebase-admin/app');
const { getMessaging } = require('firebase-admin/messaging');
const fs = require('fs');
const path = require('path');

let fcmInitialized = false;

const initFCM = () => {
  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serviceAccountPath) return false;

  try {
    if (getApps().length > 0) {
      fcmInitialized = true;
      return true;
    }

    const resolvedPath = path.isAbsolute(serviceAccountPath)
      ? serviceAccountPath
      : path.resolve(process.cwd(), serviceAccountPath);

    if (!fs.existsSync(resolvedPath)) {
      console.warn(`Firebase service account file not found at: ${resolvedPath}`);
      return false;
    }

    const serviceAccount = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));

    initializeApp({
      credential: cert(serviceAccount)
    });
    fcmInitialized = true;
    console.log(`Firebase Admin initialized successfully with project: ${serviceAccount.project_id}`);
    return true;
  } catch (err) {
    console.error(`Firebase initialization failed: ${err.message}`);
    return false;
  }
};

const sendPushNotification = async (token, title, body, data = {}) => {
  if (!fcmInitialized) {
    const success = initFCM();
    if (!success) {
      console.log(`[MOCK FCM PUSH] To: ${token} | Title: ${title} | Body: ${body}`);
      return null;
    }
  }

  try {
    const messaging = getMessaging();
    const message = {
      notification: { title, body },
      data: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])
      ),
      token: token
    };
    const response = await messaging.send(message);
    return response;
  } catch (err) {
    console.error(`Firebase push send failed: ${err.message}`);
    console.log(`[FALLBACK FCM PUSH] To: ${token} | Title: ${title} | Body: ${body}`);
    return null;
  }
};

module.exports = { sendPushNotification, initFCM };
